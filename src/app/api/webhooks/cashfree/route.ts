import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { CashfreeService } from '@/lib/payments/cashfree';
import { CommerceService } from '@/lib/services/commerceService';

const EXPECTED_ORDER_CURRENCY = 'INR';

/**
 * Cashfree Payment Gateway Webhook Receiver
 * PRD §12:
 * - Fails closed when CASHFREE_SECRET_KEY is not configured
 * - Cryptographically verifies webhook signature using HMAC-SHA256
 * - Confirms paymentGateway === 'CASHFREE', order identity, amount, and currency
 * - Enforces idempotency against duplicate deliveries
 * - Transaction-safe order fulfillment & entitlement provisioning
 */
export async function POST(req: NextRequest) {
  try {
    if (!CashfreeService.isWebhookConfigured()) {
      return NextResponse.json(
        { error: 'Cashfree webhook verification is not configured.' },
        { status: 503 }
      );
    }

    const rawBody = await req.text();

    const signature =
      req.headers.get('x-webhook-signature') ||
      req.headers.get('x-cf-signature') ||
      req.headers.get('x-signature');

    const timestamp =
      req.headers.get('x-webhook-timestamp') ||
      req.headers.get('x-cf-timestamp') ||
      req.headers.get('x-timestamp');

    // 1. Cryptographic Signature Verification
    const isSignatureValid = CashfreeService.verifyWebhookSignature(
      rawBody,
      signature,
      timestamp
    );

    if (!isSignatureValid) {
      console.warn('Cashfree webhook rejected: Invalid or missing HMAC signature.');
      return NextResponse.json(
        { error: 'Unauthorized: Webhook signature verification failed.' },
        { status: 401 }
      );
    }

    // 2. Parse Webhook Payload safely
    let payload: any;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid webhook JSON payload.' }, { status: 400 });
    }

    const eventType = typeof payload?.type === 'string'
      ? payload.type
      : typeof payload?.event === 'string'
        ? payload.event
        : null;
    const data = payload?.data || {};

    const orderId =
      typeof data.order?.order_id === 'string'
        ? data.order.order_id.trim()
        : typeof data.order_id === 'string'
          ? data.order_id.trim()
          : '';
    const paymentOrderId =
      typeof data.payment?.order_id === 'string' ? data.payment.order_id.trim() : null;
    const cfOrderId = data.order?.cf_order_id ?? data.cf_order_id ?? null;

    const rawPaymentStatus = data.payment?.payment_status ?? data.payment_status ?? null;
    const paymentStatus =
      typeof rawPaymentStatus === 'string' ? rawPaymentStatus.trim().toUpperCase() : null;

    const gatewayTxnId = data.payment?.cf_payment_id ?? data.cf_payment_id ?? null;

    const rawPaymentAmount = data.payment?.payment_amount ?? data.order?.order_amount;
    const paymentAmount =
      typeof rawPaymentAmount === 'number' || typeof rawPaymentAmount === 'string'
        ? Number(rawPaymentAmount)
        : NaN;

    const rawCurrency =
      data.payment?.payment_currency ?? data.order?.order_currency ?? data.order_currency ?? null;
    const paymentCurrency =
      typeof rawCurrency === 'string' ? rawCurrency.trim().toUpperCase() : '';

    let paymentMethod = 'UPI';
    if (typeof data.payment?.payment_group === 'string') {
      const group = data.payment.payment_group.toUpperCase();
      if (group.includes('CARD')) paymentMethod = 'CARD';
      else if (group.includes('NET_BANKING') || group.includes('NETBANKING')) paymentMethod = 'NETBANKING';
    }

    if (!orderId) {
      return NextResponse.json({ error: 'Order ID missing in webhook payload.' }, { status: 400 });
    }

    if (paymentOrderId && paymentOrderId !== orderId) {
      return NextResponse.json({ error: 'Mismatched payment order identity.' }, { status: 400 });
    }

    // 3. Find Order in Database
    const order = await prisma.order.findUnique({
      where: { orderNumber: orderId },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found in database.' }, { status: 404 });
    }

    // 4. Confirm order belongs strictly to Cashfree gateway (never fulfill MANUAL_UPI via webhook)
    if (order.paymentGateway !== 'CASHFREE') {
      return NextResponse.json(
        { error: 'Forbidden: Order is not configured for Cashfree payment processing.' },
        { status: 400 }
      );
    }

    // 5. Require persisted, non-empty Cashfree order identity & exact equality
    const storedCfOrderId =
      typeof order.cashfreeOrderId === 'string' ? order.cashfreeOrderId.trim() : '';
    const incomingCfOrderId =
      cfOrderId !== null && cfOrderId !== undefined ? String(cfOrderId).trim() : '';

    if (!storedCfOrderId) {
      return NextResponse.json(
        { error: 'Cashfree order identity is not initialized on this order.' },
        { status: 400 }
      );
    }

    if (!incomingCfOrderId || incomingCfOrderId !== storedCfOrderId) {
      return NextResponse.json(
        { error: 'Cashfree order identity mismatch.' },
        { status: 400 }
      );
    }

    // 6. Process Payment Success Event strictly when status === 'SUCCESS'
    if (paymentStatus === 'SUCCESS') {
      if (eventType && eventType !== 'PAYMENT_SUCCESS_WEBHOOK') {
        return NextResponse.json(
          { error: 'Unexpected webhook event type for payment fulfillment.' },
          { status: 400 }
        );
      }

      if (!gatewayTxnId || !String(gatewayTxnId).trim()) {
        return NextResponse.json(
          { error: 'Gateway transaction ID is required for payment fulfillment.' },
          { status: 400 }
        );
      }

      if (!Number.isFinite(paymentAmount) || paymentAmount < 0) {
        return NextResponse.json({ error: 'Invalid payment amount in webhook.' }, { status: 400 });
      }

      const expectedPaise = Math.round(Number(order.finalAmount) * 100);
      const receivedPaise = Math.round(paymentAmount * 100);
      if (receivedPaise !== expectedPaise) {
        return NextResponse.json(
          { error: 'Payment amount does not match stored order total.' },
          { status: 400 }
        );
      }

      if (paymentCurrency !== EXPECTED_ORDER_CURRENCY) {
        return NextResponse.json(
          { error: 'Payment currency does not match expected INR currency.' },
          { status: 400 }
        );
      }

      const result = await CommerceService.fulfillOrder(order.id, {
        gatewayTxnId: String(gatewayTxnId).trim(),
        method: paymentMethod,
        amount: Number(order.finalAmount),
        rawWebhookData: rawBody,
        enrolmentSource: 'CASHFREE_ONLINE',
      });

      return NextResponse.json({
        success: true,
        message: result.isAlreadyFulfilled
          ? 'Order was already fulfilled (idempotent duplicate).'
          : 'Order successfully fulfilled and access provisioned.',
      });
    }

    // 7. Process Payment Failure Event (atomic conditional PENDING -> FAILED; never overwrites SUCCESSFUL/REFUNDED)
    if (paymentStatus === 'FAILED' || paymentStatus === 'USER_DROPPED') {
      const updated = await prisma.order.updateMany({
        where: {
          id: order.id,
          paymentGateway: 'CASHFREE',
          status: 'PENDING',
        },
        data: { status: 'FAILED' },
      });

      return NextResponse.json({
        success: true,
        message:
          updated.count === 1
            ? 'Order marked as FAILED based on gateway notification.'
            : `Order status '${order.status}' preserved; failure notification did not overwrite state.`,
      });
    }

    return NextResponse.json({
      success: true,
      message: `Event '${eventType || 'UNKNOWN'}' acknowledged with non-fulfillment status '${paymentStatus || 'UNKNOWN'}'.`,
    });
  } catch (error) {
    console.error('Cashfree webhook processing failed.');
    return NextResponse.json(
      { error: 'Internal server error processing webhook.' },
      { status: 500 }
    );
  }
}
