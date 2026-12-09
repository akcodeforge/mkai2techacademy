import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { validateUpiProofBuffer } from '@/lib/storage/upiProofStorage';

const UTR_REGEX = /^[A-Z0-9]{10,24}$/;

/**
 * POST: Student submits UPI UTR / transaction reference (+ optional private screenshot stored in PostgreSQL)
 * - Enforces price locking (never alters order pricing/coupons)
 * - Enforces DB-level UTR uniqueness (prevents reuse & concurrent duplicate submission)
 * - Validates and buffers screenshot before opening DB transaction
 * - Stores submission + binary proof atomically in one transaction
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT]);
  if (auth instanceof NextResponse) return auth;

  try {
    let orderNumber = '';
    let rawUtr = '';
    let screenshotFile: File | null = null;

    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      orderNumber = String(formData.get('orderNumber') || '').trim();
      rawUtr = String(formData.get('utrNumber') || '');
      const fileEntry = formData.get('screenshot');
      if (fileEntry && fileEntry instanceof File && fileEntry.size > 0) {
        screenshotFile = fileEntry;
      }
    } else {
      const body = await req.json();
      orderNumber = String(body.orderNumber || '').trim();
      rawUtr = String(body.utrNumber || '');
    }

    if (!orderNumber) {
      return NextResponse.json({ error: 'Order number is required.' }, { status: 400 });
    }

    const normalizedUtr = rawUtr.trim().toUpperCase().replace(/\s+/g, '');
    if (!UTR_REGEX.test(normalizedUtr)) {
      return NextResponse.json(
        { error: 'Invalid UTR / reference number. Must be 10–24 alphanumeric characters.' },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { orderNumber },
      include: { entitlement: true },
    });

    if (!order) {
      return NextResponse.json({ error: 'Order not found.' }, { status: 404 });
    }

    if (order.userId !== auth.user.id) {
      return NextResponse.json({ error: 'Forbidden: You do not own this order.' }, { status: 403 });
    }

    if (order.paymentGateway !== 'MANUAL_UPI') {
      return NextResponse.json({ error: 'This order is not configured for Manual UPI payment.' }, { status: 400 });
    }

    if (order.entitlement?.isActive || order.status === 'SUCCESSFUL') {
      return NextResponse.json({ error: 'Order is already paid and fulfilled.' }, { status: 400 });
    }

    if (order.status === 'VERIFICATION_PENDING') {
      return NextResponse.json(
        { error: 'Payment proof is already submitted and awaiting Super Admin verification.' },
        { status: 409 }
      );
    }

    if (order.status === 'REFUNDED') {
      return NextResponse.json({ error: 'Refunded orders cannot accept payment submissions.' }, { status: 400 });
    }

    if (order.status !== 'PENDING' && order.status !== 'FAILED') {
      return NextResponse.json({ error: `Order status '${order.status}' cannot accept UTR submission.` }, { status: 400 });
    }

    // Validate and buffer optional screenshot BEFORE opening database transaction
    let validatedProof: { mimeType: string; sizeBytes: number; data: Buffer } | null = null;
    if (screenshotFile) {
      const arrayBuf = await screenshotFile.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const checked = validateUpiProofBuffer({
        buffer,
        declaredMime: screenshotFile.type,
      });
      validatedProof = {
        mimeType: checked.mime,
        sizeBytes: checked.sizeBytes,
        data: buffer,
      };
    }

    // Atomic transition: claim PENDING/FAILED order & insert unique UTR submission + binary proof
    const submission = await prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: {
          id: order.id,
          status: { in: ['PENDING', 'FAILED'] },
        },
        data: {
          status: 'VERIFICATION_PENDING',
        },
      });

      if (claimed.count === 0) {
        throw new Error('ORDER_STATE_CONFLICT');
      }

      return tx.manualUpiSubmission.create({
        data: {
          orderId: order.id,
          utrNumber: normalizedUtr,
          status: 'PENDING_VERIFICATION',
          ...(validatedProof
            ? {
                proofFile: {
                  create: {
                    mimeType: validatedProof.mimeType,
                    sizeBytes: validatedProof.sizeBytes,
                    data: validatedProof.data,
                  },
                },
              }
            : {}),
        },
      });
    });

    return NextResponse.json({
      success: true,
      status: 'VERIFICATION_PENDING',
      submissionId: submission.id,
      utrNumber: submission.utrNumber,
      message:
        'Payment reference submitted. Your order is awaiting verification by M KAI² TECH ACADEMY administration.',
    });
  } catch (error: any) {
    if (error?.code === 'P2002') {
      return NextResponse.json(
        { error: 'Duplicate UTR: This transaction reference number has already been submitted.' },
        { status: 409 }
      );
    }

    if (error?.message === 'ORDER_STATE_CONFLICT') {
      return NextResponse.json(
        { error: 'Order status changed concurrently. Please refresh and check your order status.' },
        { status: 409 }
      );
    }

    const isValidationErr =
      error?.message?.includes('file') ||
      error?.message?.includes('signature') ||
      error?.message?.includes('2 MB');

    return NextResponse.json(
      { error: isValidationErr ? error.message : 'Failed to submit UPI payment proof.' },
      { status: isValidationErr ? 400 : 500 }
    );
  }
}
