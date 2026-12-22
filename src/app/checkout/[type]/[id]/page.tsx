'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { TAX_CONFIG } from '@/lib/config/taxConfig';

export const dynamic = 'force-dynamic';

interface ProductData {
  id: string;
  type: 'COURSE' | 'BATCH';
  title: string;
  category: string;
  price: number;
  validityDays: number;
  features?: string[];
}

export default function CheckoutPage() {
  const params = useParams();
  const router = useRouter();
  const productType = (params.type as string)?.toUpperCase();
  const productId = params.id as string;

  const [product, setProduct] = useState<ProductData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Billing form state
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [state, setState] = useState('Uttar Pradesh');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [pincode, setPincode] = useState('');

  // Coupon & Referral state
  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
  } | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);

  const [availableReferralBalance, setAvailableReferralBalance] = useState(0);
  const [useReferral, setUseReferral] = useState(false);

  // Checkout submission state
  const [processing, setProcessing] = useState(false);
  const [showSimulatedModal, setShowSimulatedModal] = useState(false);
  const [pendingOrderDetails, setPendingOrderDetails] = useState<any>(null);
  const [utrNumber, setUtrNumber] = useState('');
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);

        // 1. Fetch user profile
        const profileRes = await fetch('/api/student/profile');
        if (profileRes.ok) {
          const profileData = await profileRes.json();
          const userProfile = profileData.profile || profileData.user;
          if (userProfile) {
            setFullName(userProfile.name || '');
            setEmail(userProfile.email || '');
            if (userProfile.studentProfile) {
              setMobile(userProfile.studentProfile.mobile || '');
              setState(userProfile.studentProfile.state || 'Uttar Pradesh');
              setCity(userProfile.studentProfile.city || '');
              setAddress(userProfile.studentProfile.addressLine || '');
              setPincode(userProfile.studentProfile.pincode || '');
            }
          }
        }

        // 2. Fetch referral balance
        const referralRes = await fetch('/api/student/referrals');
        if (referralRes.ok) {
          const refData = await referralRes.json();
          setAvailableReferralBalance(refData.stats?.availableBalance || 0);
        }

        // 3. Fetch product details
        if (productType === 'COURSE') {
          const courseRes = await fetch('/api/public/courses', { cache: 'no-store' });
          const data = await courseRes.json();
          const item = (data.courses || data.data || []).find((c: any) => c.id === productId || c.slug === productId);
          if (item) {
            setProduct({
              id: item.id,
              type: 'COURSE',
              title: item.title,
              category: item.category?.name || 'Computer Science',
              price: item.discountedPrice ?? item.basePrice,
              validityDays: item.validityDays || 365,
              features: ['Full curriculum access', 'View-only PDF study materials', 'Q&A doubt support'],
            });
          } else {
            setError('Course not found.');
          }
        } else {
          const batchRes = await fetch('/api/public/batches', { cache: 'no-store' });
          const data = await batchRes.json();
          const item = (data.batches || data.data || []).find((b: any) => b.id === productId || b.slug === productId);
          if (item) {
            setProduct({
              id: item.id,
              type: 'BATCH',
              title: item.name,
              category: item.targetExam || 'Competitive Exam',
              price: item.discountedPrice ?? item.basePrice,
              validityDays: item.validityDays || 365,
              features: ['Structured batch curriculum', 'Faculty mentorship', 'Batch announcements'],
            });
          } else {
            setError('Batch not found.');
          }
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load checkout details.');
      } finally {
        setLoading(false);
      }
    }

    loadData();
  }, [productType, productId]);

  // Apply Coupon Action
  const handleApplyCoupon = async () => {
    if (!couponCode.trim() || !product) return;
    setApplyingCoupon(true);
    setCouponError(null);

    try {
      const res = await fetch('/api/checkout/apply-coupon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponCode,
          productType: product.type,
          productId: product.id,
          originalAmount: product.price,
          applyReferralDiscount: useReferral ? availableReferralBalance : 0,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setCouponError(data.error || 'Failed to apply coupon.');
        setAppliedCoupon(null);
      } else {
        setAppliedCoupon({
          code: data.coupon.code,
          discountAmount: data.coupon.discountAmount,
        });
      }
    } catch (err: any) {
      setCouponError(err.message || 'Coupon validation failed.');
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponCode('');
    setCouponError(null);
  };

  // Pricing calculations
  const originalAmount = product?.price || 0;
  const rawCouponDiscount = appliedCoupon?.discountAmount || 0;
  const rawReferralDiscount = useReferral ? Math.min(availableReferralBalance, originalAmount) : 0;

  // Max 50% combined discount cap (PRD §11)
  const maxAllowedDiscount = Math.round(0.5 * originalAmount);
  const requestedTotalDiscount = rawCouponDiscount + rawReferralDiscount;
  const isDiscountCapped = requestedTotalDiscount > maxAllowedDiscount;

  let effectiveCouponDiscount = rawCouponDiscount;
  let effectiveReferralDiscount = rawReferralDiscount;

  if (isDiscountCapped) {
    effectiveCouponDiscount = Math.min(rawCouponDiscount, maxAllowedDiscount);
    const remaining = maxAllowedDiscount - effectiveCouponDiscount;
    effectiveReferralDiscount = Math.min(rawReferralDiscount, remaining);
  }

  const totalDiscount = effectiveCouponDiscount + effectiveReferralDiscount;
  const finalAmount = Math.max(0, originalAmount - totalDiscount);

  // Submit Order & Initiate Cashfree Checkout
  const handleProceedToPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;

    if (!fullName.trim() || !state.trim()) {
      alert('Please fill in your full name and state for billing.');
      return;
    }

    setProcessing(true);

    try {
      const res = await fetch('/api/checkout/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productType: product.type,
          productId: product.id,
          couponCode: appliedCoupon?.code || null,
          useReferralBalance: useReferral,
          billingDetails: {
            fullName,
            state,
            city,
            address,
            pincode,
          },
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        alert(data.error || 'Failed to create order.');
        setProcessing(false);
        return;
      }

      setPendingOrderDetails(data);
      setShowSimulatedModal(true);
    } catch (err: any) {
      alert(err.message || 'Checkout initiation failed.');
    } finally {
      setProcessing(false);
    }
  };

  // Submit Manual UPI UTR & Optional Screenshot
  const handleSubmitUpiProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingOrderDetails) return;
    setProofError(null);

    const normalizedUtr = utrNumber.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z0-9]{10,24}$/.test(normalizedUtr)) {
      setProofError('Please enter a valid 10–24 character alphanumeric UPI UTR / reference number.');
      return;
    }

    setProcessing(true);

    try {
      const formData = new FormData();
      formData.append('orderNumber', pendingOrderDetails.orderNumber);
      formData.append('utrNumber', normalizedUtr);
      if (screenshotFile) {
        formData.append('screenshot', screenshotFile);
      }

      const res = await fetch('/api/checkout/submit-upi-proof', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (res.ok && data.success) {
        router.push(`/student/orders?payment=verification_pending&order_id=${pendingOrderDetails.orderNumber}`);
      } else {
        setProofError(data.error || 'Could not submit payment reference. Please check and try again.');
      }
    } catch (err: any) {
      setProofError(err.message || 'Network error while submitting payment proof.');
    } finally {
      setProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-slate-400 text-sm">Preparing secure checkout...</p>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-lg font-bold">Product Unavailable</h2>
          <p className="text-sm text-slate-400">{error || 'Unable to locate product for checkout.'}</p>
          <Link
            href="/courses"
            className="inline-block bg-amber-500 text-slate-950 font-bold px-5 py-2.5 rounded-xl hover:bg-amber-400 transition"
          >
            Explore Courses
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white py-10 px-4 md:px-8">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* Header Breadcrumbs */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <span className="text-xs uppercase tracking-widest text-amber-500 font-bold">Secure Checkout</span>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight">Complete Your Enrollment</h1>
          </div>
          <Link
            href="/courses"
            className="text-xs text-slate-400 hover:text-white transition flex items-center gap-1.5"
          >
            ← Cancel and Return
          </Link>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left 2 Cols: Billing Form & Payment Options */}
          <div className="lg:col-span-2 space-y-6">
            {/* Student Billing Details */}
            <form onSubmit={handleProceedToPayment} className="space-y-6">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center font-bold">
                      1
                    </span>
                    Student Billing Information
                  </h2>
                  <span className="text-[11px] text-slate-400">Mandatory for GST Place of Supply</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                      placeholder="e.g. Amit Verma"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Email Address</label>
                    <input
                      type="email"
                      disabled
                      value={email}
                      className="w-full bg-slate-950/50 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-slate-400 cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Mobile Number *</label>
                    <input
                      type="tel"
                      required
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                      placeholder="10-digit mobile number"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">State (Place of Supply) *</label>
                    <select
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="Uttar Pradesh">Uttar Pradesh (UP - 09)</option>
                      <option value="Delhi">Delhi (DL - 07)</option>
                      <option value="Bihar">Bihar (BR - 10)</option>
                      <option value="Madhya Pradesh">Madhya Pradesh (MP - 23)</option>
                      <option value="Rajasthan">Rajasthan (RJ - 08)</option>
                      <option value="Haryana">Haryana (HR - 06)</option>
                      <option value="Maharashtra">Maharashtra (MH - 27)</option>
                      <option value="Other">Other State / UT</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-semibold text-slate-300 mb-1.5">Street Address</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-amber-500"
                      placeholder="e.g. Hazratganj Main Market"
                    />
                  </div>
                </div>
              </div>

              {/* Supported Payment Methods Notice */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-400 text-xs flex items-center justify-center font-bold">
                      2
                    </span>
                    Payment Method: Manual UPI QR
                  </h2>
                  <span className="text-[11px] text-emerald-400 font-semibold">Admin Verified</span>
                </div>

                <div className="grid grid-cols-3 gap-3 text-center">
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1">
                    <span className="text-base">📱</span>
                    <p className="text-xs font-bold text-white">Scan UPI QR</p>
                    <p className="text-[10px] text-slate-400">GPay, PhonePe, Paytm</p>
                  </div>
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1">
                    <span className="text-base">🔢</span>
                    <p className="text-xs font-bold text-white">Submit UTR</p>
                    <p className="text-[10px] text-slate-400">12-digit Transaction Ref</p>
                  </div>
                  <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1">
                    <span className="text-base">✅</span>
                    <p className="text-xs font-bold text-white">Admin Activation</p>
                    <p className="text-[10px] text-slate-400">Verified against bank</p>
                  </div>
                </div>

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  * Note: In compliance with PRD §3, wallets, EMI, and third-party installments are not supported.
                  Access is provisioned automatically upon verified server-side payment confirmation.
                </p>
              </div>

              {/* Submit Button (Desktop / Mobile) */}
              <button
                type="submit"
                disabled={processing}
                className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black py-4 rounded-xl text-base shadow-xl hover:shadow-amber-500/20 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {processing ? (
                  <>
                    <div className="w-5 h-5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                    <span>Initiating Payment...</span>
                  </>
                ) : (
                  <>
                    <span>Proceed to Pay ₹{finalAmount.toLocaleString('en-IN')}</span>
                    <span>→</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right Col: Product Summary, Coupons & Pricing Breakdown */}
          <div className="space-y-6">
            {/* Selected Product Card */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <span className="text-[10px] font-bold tracking-wider text-amber-400 uppercase bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-500/20">
                {product.type === 'COURSE' ? 'Course Enrollment' : 'Batch Enrollment'}
              </span>

              <div>
                <h3 className="font-extrabold text-base text-white">{product.title}</h3>
                <p className="text-xs text-slate-400 mt-1">{product.category}</p>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300 border-t border-slate-800/80 pt-3">
                <span>Access Duration:</span>
                <span className="font-semibold text-white">{product.validityDays} Days</span>
              </div>

              {product.features && (
                <ul className="text-[11px] text-slate-400 space-y-1.5 border-t border-slate-800/80 pt-3">
                  {product.features.map((f, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <span className="text-emerald-400">✓</span> {f}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Coupons Box */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Discount Coupon</h4>

              {appliedCoupon ? (
                <div className="flex items-center justify-between bg-emerald-950/40 border border-emerald-800/50 rounded-xl px-3.5 py-2.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-emerald-400">{appliedCoupon.code} Applied</p>
                    <p className="text-[11px] text-emerald-300">
                      Saved ₹{effectiveCouponDiscount.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveCoupon}
                    className="text-xs text-slate-400 hover:text-red-400 font-bold transition"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="Enter Coupon Code"
                      className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white uppercase focus:outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      disabled={applyingCoupon || !couponCode.trim()}
                      onClick={handleApplyCoupon}
                      className="bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white font-bold text-xs px-4 rounded-xl transition"
                    >
                      {applyingCoupon ? 'Checking...' : 'Apply'}
                    </button>
                  </div>
                  {couponError && <p className="text-[11px] text-red-400">{couponError}</p>}
                </div>
              )}

              {/* Referral Balance Toggle */}
              {availableReferralBalance > 0 && (
                <div className="border-t border-slate-800/80 pt-3 flex items-center justify-between">
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-slate-200">Referral Reward Balance</p>
                    <p className="text-[11px] text-slate-400">
                      Available: ₹{availableReferralBalance.toLocaleString('en-IN')}
                    </p>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useReferral}
                      onChange={(e) => setUseReferral(e.target.checked)}
                      className="sr-only peer"
                    />
                    <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500"></div>
                  </label>
                </div>
              )}
            </div>

            {/* Price Breakdown */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
              <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Price Summary</h4>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between text-slate-300">
                  <span>Tuition Fee</span>
                  <span>₹{originalAmount.toLocaleString('en-IN')}</span>
                </div>

                {effectiveCouponDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span>Coupon Discount</span>
                    <span>- ₹{effectiveCouponDiscount.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {effectiveReferralDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400 font-semibold">
                    <span>Referral Reward</span>
                    <span>- ₹{effectiveReferralDiscount.toLocaleString('en-IN')}</span>
                  </div>
                )}

                {isDiscountCapped && (
                  <p className="text-[10px] text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded p-1.5 leading-snug">
                    * Maximum combined discount is capped at 50% per PRD §11 policy.
                  </p>
                )}

                <div className="border-t border-slate-800 pt-3 flex justify-between items-baseline font-bold text-sm text-white">
                  <span>Final Payable Amount</span>
                  <span className="text-xl text-amber-400 font-black">
                    ₹{finalAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Provisional Tax Notice */}
              <div className="border-t border-slate-800/80 pt-3 text-[10px] text-slate-500 leading-relaxed">
                {TAX_CONFIG.checkoutNotice}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Manual UPI QR Payment & UTR Submission Modal */}
      {showSimulatedModal && pendingOrderDetails && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitUpiProof}
            className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 animate-in fade-in duration-200 my-8"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="space-y-0.5">
                <span className="text-[10px] uppercase font-mono tracking-wider text-amber-500 font-bold">
                  Manual UPI QR Checkout
                </span>
                <h3 className="text-base font-extrabold text-white">
                  {pendingOrderDetails.upiConfig?.displayName || 'M KAI² TECH ACADEMY'}
                </h3>
              </div>
              <span className="text-xs bg-slate-800 px-2.5 py-1 rounded text-slate-300 font-mono">
                {pendingOrderDetails.orderNumber}
              </span>
            </div>

            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center gap-4">
              {pendingOrderDetails.upiConfig?.qrImageUrl && (
                <div className="bg-white p-2 rounded-xl shrink-0">
                  <img
                    src={pendingOrderDetails.upiConfig.qrImageUrl}
                    alt="Academy UPI QR Code"
                    className="w-36 h-36 object-contain"
                  />
                </div>
              )}
              <div className="flex-1 space-y-2 text-xs w-full">
                <div className="flex justify-between text-slate-400">
                  <span>Exact Payable Amount:</span>
                  <span className="font-black text-amber-400 text-base">
                    ₹{Number(pendingOrderDetails.pricing.finalAmount).toLocaleString('en-IN')}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-400 gap-2">
                  <span>UPI ID:</span>
                  <span className="font-mono text-white font-semibold bg-slate-900 px-2 py-1 rounded border border-slate-800">
                    {pendingOrderDetails.upiConfig?.upiId}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                  {pendingOrderDetails.upiConfig?.studentInstructions}
                </p>
                {pendingOrderDetails.upiConfig?.supportContact && (
                  <p className="text-[11px] text-slate-500">
                    Support: {pendingOrderDetails.upiConfig.supportContact}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  UPI Transaction / UTR Reference Number <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={utrNumber}
                  onChange={(e) => setUtrNumber(e.target.value)}
                  placeholder="e.g. 432198765432"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono uppercase focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Payment Screenshot (Optional, PNG/JPG/WEBP, max 2 MB)
                </label>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setScreenshotFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-400 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 hover:file:bg-slate-700"
                />
              </div>
            </div>

            {proofError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                {proofError}
              </div>
            )}

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Your enrollment will remain <strong className="text-amber-400">Verification Pending</strong> until our administration verifies the UTR against bank records.
            </p>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowSimulatedModal(false)}
                className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold py-3 rounded-xl transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={processing}
                className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black py-3 rounded-xl transition shadow-lg"
              >
                {processing ? 'Submitting...' : 'Submit Payment Reference'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
