'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Heart, Trash2, ArrowRight, ShoppingCart } from 'lucide-react';

export default function StudentWishlistPage() {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchWishlist();
  }, []);

  const fetchWishlist = async () => {
    try {
      const res = await fetch('/api/student/wishlist');
      if (res.ok) {
        const json = await res.json();
        setItems(json.data || []);
      }
    } catch (err) {
      console.error('Failed to load wishlist:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleRemove = async (id: string) => {
    try {
      await fetch(`/api/student/wishlist?id=${id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      console.error('Error removing from wishlist:', err);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm">Loading your saved courses...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-extrabold text-white flex items-center gap-2">
          <span>My Wishlist</span>
          <Heart className="w-6 h-6 text-rose-500 fill-rose-500" />
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Courses and classroom batches you have shortlisted for upcoming academic terms.
        </p>
      </div>

      {items.length === 0 ? (
        <div className="p-12 rounded-2xl bg-slate-900 border border-slate-800 text-center space-y-4">
          <Heart className="w-12 h-12 text-slate-700 mx-auto" />
          <h3 className="text-base font-bold text-white">Your wishlist is currently empty</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Browse our catalogue of engineering, medical coaching, and software masterclasses and click
            the heart icon to save them here.
          </p>
          <Link
            href="/courses"
            className="inline-block px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 transition-colors"
          >
            Explore Public Courses
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {items.map((item) => {
            const product = item.course || item.batch;
            const isCourse = item.productType === 'COURSE';
            const detailUrl = isCourse ? `/courses/${product.slug}` : `/batches/${product.slug}`;

            return (
              <div
                key={item.id}
                className="rounded-2xl bg-slate-900 border border-slate-800 overflow-hidden flex flex-col justify-between hover:border-slate-700 transition-all shadow-lg"
              >
                <div className="p-6 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-amber-400 uppercase tracking-wider bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                      {product.category}
                    </span>
                    <button
                      onClick={() => handleRemove(item.id)}
                      className="text-slate-500 hover:text-rose-400 p-1 rounded transition-colors"
                      title="Remove from wishlist"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <h3 className="font-bold text-base text-white line-clamp-2">
                    {product.title || product.name}
                  </h3>

                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                    {product.description}
                  </p>

                  <div className="pt-2 flex items-baseline gap-2">
                    <span className="text-lg font-black text-white">
                      ₹{(product.discountedPrice || product.basePrice).toLocaleString('en-IN')}
                    </span>
                    {product.discountedPrice && (
                      <span className="text-xs text-slate-500 line-through">
                        ₹{product.basePrice.toLocaleString('en-IN')}
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-4 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between gap-3">
                  <Link
                    href={detailUrl}
                    className="w-full text-center px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                  >
                    <span>View Curriculum</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
