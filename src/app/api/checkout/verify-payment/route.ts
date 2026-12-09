import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CashfreeConfigError, CashfreeService } from '@/lib/payments/cashfree';
import { CommerceService } from '@/lib/services/commerceService';

const EXPECTED_ORDER_CURRENCY = 'INR';

/**
 * Client-side Return Verification Endpoint
 * Backs up webhook reconciliation when student redirects back from payment gateway.
 * Never trusts client-supplied payment status and never uses mock PAID status.
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const orderNumber = typeof body?.orderNumber === 'string' ? body.orderNumber.trim() : '';

    if (!orderNumber) {
      return NextResponse.json({ error: 'Order number is required.' }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: {
        invoice: true,
        entitlement: true,
        course: true,
        batch: true,
      },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    // Security check: ensure student owns this order
    if (auth.user.role === UserRole.STUDENT && order.userId !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden: You cannot access this order.' }, { status: 403 });
    }

    // If order already marked SUCCESSFUL, return immediately
    if (order.status === 'SUCCESSFUL') {
      return NextResponse.json({
        success: true,
        status: 'SUCCESSFUL',
        order: {
          id: order.id,
          orderNumber: order.orderNumber,
          finalAmount: order.finalAmount,
          invoiceNumber: order.invoice?.invoiceNumber,
          productTitle: order.course?.title || order.batch?.name,
        },
      });
    }

    // Manual UPI / Admin orders must NEVER be auto-verified by client polling
    if (order.paymentGateway !== 'CASHFREE') {
      return NextResponse.json({
        success: true,
        status: order.status,
        paymentMode: order.paymentGateway,
        message: 'Manual UPI payments require verification by Academy Super Admin.',
      });
    }

    if (order.status !== 'PENDING' && order.status !== 'FAILED') {
      return NextResponse.json({
        success: true,
        status: order.status,
        message: `Order status '${order.status}' cannot be fulfilled automatically.`,
      });
    }

    // Require persisted, non-empty Cashfree order identity before server verification
    const storedCfOrderId =
      typeof order.cashfreeOrderId === 'string' ? order.cashfreeOrderId.trim() : '';
    if (!storedCfOrderId) {
      return NextResponse.json(
        { error: 'Cashfree order identity is not initialized on this order.' },
        { status: 400 }
      );
    }

    // Query authoritative server-side Cashfree API (fails closed if credentials missing)
    const cfStatus = await CashfreeService.getOrderStatus(order.orderNumber);

    const serverOrderId = typeof cfStatus?.order_id === 'string' ? cfStatus.order_id.trim() : '';
    const serverCfOrderId = cfStatus?.cf_order_id ? String(cfStatus.cf_order_id).trim() : null;
    const serverStatus =
      typeof cfStatus?.order_status === 'string' ? cfStatus.order_status.trim().toUpperCase() : '';
    const serverAmount =
      typeof cfStatus?.order_amount === 'number' || typeof cfStatus?.order_amount === 'string'
        ? Number(cfStatus.order_amount)
        : NaN;
    const serverCurrency =
      typeof cfStatus?.order_currency === 'string'
        ? cfStatus.order_currency.trim().toUpperCase()
        : '';

    const orderIdentityMatches =
      serverOrderId === order.orderNumber &&
      serverCfOrderId !== null &&
      serverCfOrderId === storedCfOrderId;

    const expectedPaise = Math.round(Number(order.finalAmount) * 100);
    const verifiedPaise = Number.isFinite(serverAmount) ? Math.round(serverAmount * 100) : -1;
    const amountMatches = verifiedPaise === expectedPaise && verifiedPaise >= 0;
    const currencyMatches = serverCurrency === EXPECTED_ORDER_CURRENCY;

    if (serverStatus === 'PAID' && orderIdentityMatches && amountMatches && currencyMatches) {
      const txnKey = serverCfOrderId
        ? `CF_VERIFIED_${serverCfOrderId}`
        : `CF_VERIFIED_${order.orderNumber}`;

      await CommerceService.fulfillOrder(order.id, {
        gatewayTxnId: txnKey,
        method: 'ONLINE',
        amount: Number(order.finalAmount),
        enrolmentSource: 'CASHFREE_ONLINE',
      });

      const updatedOrder = await prisma.order.findUnique({
        where: { id: order.id },
        include: { invoice: true, course: true, batch: true },
      });

      return NextResponse.json({
        success: true,
        status: 'SUCCESSFUL',
        order: {
          id: updatedOrder?.id,
          orderNumber: updatedOrder?.orderNumber,
          finalAmount: updatedOrder?.finalAmount,
          invoiceNumber: updatedOrder?.invoice?.invoiceNumber,
          productTitle: updatedOrder?.course?.title || updatedOrder?.batch?.name,
        },
      });
    }

    return NextResponse.json({
      success: true,
      status: order.status,
      message: 'Payment is pending or awaiting final confirmation from gateway.',
    });
  } catch (error) {
    if (error instanceof CashfreeConfigError) {
      return NextResponse.json(
        { error: 'Online gateway verification is unavailable.' },
        { status: 503 }
      );
    }
    console.error('Payment verification error.');
    return NextResponse.json(
      { error: 'Failed to verify payment.' },
      { status: 500 }
    );
  }
}
