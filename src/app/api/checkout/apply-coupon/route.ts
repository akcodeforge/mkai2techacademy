import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { UserRole } from '@/lib/types';
import { CommerceService } from '@/lib/services/commerceService';

/**
 * Apply and validate coupon code for checkout
 * PRD §11:
 * - One coupon code per purchase
 * - Single-use per student globally
 * - Combined coupon + referral discount capped at 50%
 */
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req, [UserRole.STUDENT, UserRole.SUPER_ADMIN]);
  if (auth instanceof NextResponse) return auth;

  try {
    const body = await req.json();
    const { code, productType, productId, originalAmount, applyReferralDiscount = 0 } = body;

    if (!code || !code.trim()) {
      return NextResponse.json({ error: 'Coupon code is required.' }, { status: 400 });
    }

    if (!productType || !['COURSE', 'BATCH'].includes(productType)) {
      return NextResponse.json({ error: 'Valid product type (COURSE or BATCH) is required.' }, { status: 400 });
    }

    if (!productId) {
      return NextResponse.json({ error: 'Product ID is required.' }, { status: 400 });
    }

    const price = Number(originalAmount);
    if (isNaN(price) || price <= 0) {
      return NextResponse.json({ error: 'Invalid product amount.' }, { status: 400 });
    }

    // Validate coupon
    const validation = await CommerceService.validateCoupon(
      code,
      auth.user.id,
      productType,
      productId,
      price
    );

    if (!validation.isValid) {
      return NextResponse.json(
        {
          isValid: false,
          error: validation.reason,
        },
        { status: 400 }
      );
    }

    // Calculate stacked pricing breakdown
    const pricing = CommerceService.calculatePricing(
      price,
      validation.discountAmount,
      Number(applyReferralDiscount) || 0
    );

    return NextResponse.json({
      success: true,
      isValid: true,
      coupon: {
        code: validation.code,
        discountType: validation.discountType,
        discountValue: validation.discountValue,
        discountAmount: pricing.couponDiscount,
      },
      pricing,
    });
  } catch (error: any) {
    console.error('Coupon validation error:', error);
    return NextResponse.json(
      { error: 'Failed to validate coupon', details: error.message },
      { status: 500 }
    );
  }
}
