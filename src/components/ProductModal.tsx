import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import {
  Heart,
  MapPin,
  MessageSquare,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  X,
} from 'lucide-react';
import { CATEGORY_MAP, formatUgx, getDiscountPercent, TONE_CLASSES } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Product, ProductReview } from '../types/marketplace';
import { PhotoUploader } from './PhotoUploader';

interface ProductModalProps {
  product: Product;
  relatedProducts: Product[];
  user: User | null;
  wishlisted: boolean;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (product: Product, qty: number) => void;
  onBuyNow: (product: Product, qty: number) => void;
  onContactSeller: (sellerId: string, sellerName: string, productId: string, productTitle: string) => void;
  onSelectRelated: (product: Product) => void;
  onSignIn: () => Promise<void>;
  onClose: () => void;
}

export function ProductModal({
  product,
  relatedProducts,
  user,
  wishlisted,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onContactSeller,
  onSelectRelated,
  onSignIn,
  onClose,
}: ProductModalProps) {
  const minOrderQty = Math.max(1, product.minOrderQty || 1);
  const canPurchase = product.stockQty >= minOrderQty;
  const [qty, setQty] = useState(Math.min(minOrderQty, Math.max(1, product.stockQty)));
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revPhotos, setRevPhotos] = useState<string[]>([]);
  const [submittingRev, setSubmittingRev] = useState(false);
  const [revError, setRevError] = useState('');

  const images = product.images?.filter(Boolean) ?? [];
  const discount = getDiscountPercent(product.priceUgx, product.compareAtUgx);
  const category = CATEGORY_MAP[product.category];
  const gradient = TONE_CLASSES[product.tone] || TONE_CLASSES.sky;

  useEffect(() => {
    setActiveImgIdx(0);
    setQty(Math.min(minOrderQty, Math.max(1, product.stockQty)));
    let alive = true;
    const fetchReviews = async () => {
      setLoadingReviews(true);
      try {
        const q = query(
          collection(db, 'reviews'),
          where('productId', '==', product.id),
          limit(30),
        );
        const snap = await getDocs(q);
        if (!alive) return;
        const list: ProductReview[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<ProductReview, 'id'>),
          id: d.id,
        }));
        list.sort((a, b) => {
          const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setReviews(list);
      } catch {
        if (alive) setReviews([]);
      } finally {
        if (alive) setLoadingReviews(false);
      }
    };
    void fetchReviews();
    return () => {
      alive = false;
    };
  }, [product.id, product.minOrderQty, product.stockQty]);

  const avgRating =
    reviews.length > 0
      ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
      : product.rating || 0;

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      await onSignIn();
      return;
    }
    const comment = revComment.trim();
    if (comment.length < 2) {
      setRevError('Write a short review comment (at least 2 characters).');
      return;
    }
    setRevError('');
    setSubmittingRev(true);
    try {
      const payload: Record<string, unknown> = {
        productId: product.id,
        productTitle: product.title.slice(0, 120),
        buyerId: user.uid,
        buyerName: (user.displayName || user.email?.split('@')[0] || 'Verified Buyer').slice(0, 100),
        rating: revRating,
        comment: comment.slice(0, 600),
        createdAt: serverTimestamp(),
      };
      if (revPhotos[0]) payload.photoUrl = revPhotos[0];
      const ref = await addDoc(collection(db, 'reviews'), payload);
      setReviews((prev) => [
        {
          id: ref.id,
          productId: product.id,
          productTitle: product.title,
          buyerId: user.uid,
          buyerName: String(payload.buyerName),
          rating: revRating,
          comment: comment.slice(0, 600),
          photoUrl: revPhotos[0],
        },
        ...prev,
      ]);
      setRevComment('');
      setRevPhotos([]);
      setRevRating(5);
    } catch (error) {
      setRevError('Could not post review right now.');
      handleFirestoreError(error, OperationType.CREATE, 'reviews');
    } finally {
      setSubmittingRev(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-modal-title"
      onClick={onClose}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full bg-white/95 text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          <X className="size-5" />
        </button>

        <div className="grid sm:grid-cols-2">
          {/* Multi-image viewer */}
          <div className="flex flex-col">
            <div className={`relative flex aspect-square items-center justify-center overflow-hidden bg-gradient-to-br ${gradient}`}>
              {images[activeImgIdx] ? (
                <img
                  src={images[activeImgIdx]}
                  alt={product.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <span className="text-8xl drop-shadow-sm" aria-hidden="true">
                  {product.emoji}
                </span>
              )}
              {discount > 0 && (
                <span className="absolute left-4 top-4 rounded-md bg-brand-orange px-2 py-0.5 text-xs font-bold text-white tabular-nums">
                  Save {discount}%
                </span>
              )}
            </div>
            {images.length > 1 && (
              <div className="flex gap-2 p-3">
                {images.map((src, i) => (
                  <button
                    key={`${i}-${src.slice(-12)}`}
                    type="button"
                    onClick={() => setActiveImgIdx(i)}
                    className={`h-14 w-14 overflow-hidden rounded-xl border-2 transition ${
                      i === activeImgIdx ? 'border-brand-orange' : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img src={src} alt={`View ${i + 1}`} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col justify-between p-5 sm:p-6">
            <div>
              <p className="text-xs font-medium text-slate-500">
                {category?.label ?? product.category}
                {product.wholesale ? ' · Wholesale & Retail' : ' · Retail'}
              </p>
              <h2
                id="product-modal-title"
                className="mt-1.5 font-display text-xl font-bold text-slate-900"
              >
                {product.title}
              </h2>

              <div className="mt-2 flex items-center gap-1.5 text-xs">
                <Star className="size-3.5 fill-amber-400 text-amber-400" />
                <span className="font-bold text-slate-900 tabular-nums">
                  {avgRating > 0 ? avgRating.toFixed(1) : 'New'}
                </span>
                <span className="text-slate-500 tabular-nums">
                  ({reviews.length || product.reviewCount || 0} review{(reviews.length || product.reviewCount || 0) === 1 ? '' : 's'})
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-extrabold text-brand tabular-nums">
                  {formatUgx(product.priceUgx)}
                </span>
                {product.compareAtUgx > product.priceUgx && (
                  <span className="text-sm text-slate-400 line-through tabular-nums">
                    {formatUgx(product.compareAtUgx)}
                  </span>
                )}
              </div>

              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {product.description || 'Quality product sold on KISAKYE DIGITAL GADGETS with Uganda nationwide delivery.'}
              </p>

              <div className="mt-4 space-y-2 border-t border-slate-100 pt-3.5 text-xs text-slate-600">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Store className="size-4 text-brand" aria-hidden="true" />
                    <span className="font-semibold text-slate-800">{product.sellerShopName}</span>
                  </div>
                  {product.ownerId && (
                    <button
                      type="button"
                      onClick={() =>
                        onContactSeller(product.ownerId!, product.sellerShopName, product.id, product.title)
                      }
                      className="inline-flex items-center gap-1 text-xs font-bold text-brand hover:underline"
                    >
                      <MessageSquare className="size-3.5" /> Contact seller
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <MapPin className="size-4 text-brand-orange" aria-hidden="true" />
                  <span>Ships from {product.district}, Uganda</span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-emerald-600" aria-hidden="true" />
                  <span>
                    {product.stockQty > 0 ? `${product.stockQty} units in stock` : 'Out of stock'}
                    {product.minOrderQty > 1 ? ` · Min order ${product.minOrderQty}` : ''}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-2.5 border-t border-slate-100 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Quantity</span>
                <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-1">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={qty <= minOrderQty || !canPurchase}
                    onClick={() => setQty((q) => Math.max(minOrderQty, q - 1))}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Minus className="size-4" />
                  </button>
                  <span className="min-w-[2rem] text-center text-sm font-bold text-slate-900 tabular-nums">
                    {qty}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={!canPurchase || qty >= product.stockQty}
                    onClick={() => setQty((q) => Math.min(product.stockQty, q + 1))}
                    className="grid h-8 w-8 place-items-center rounded-lg bg-white text-slate-700 transition hover:bg-slate-50 disabled:opacity-40"
                  >
                    <Plus className="size-4" />
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onAddToCart(product, qty);
                    onClose();
                  }}
                  disabled={!canPurchase}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-50"
                >
                  <ShoppingCart className="size-4" />
                  Add · {formatUgx(product.priceUgx * qty)}
                </button>
                <button
                  type="button"
                  onClick={() => onToggleWishlist(product.id)}
                  aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-50"
                >
                  <Heart className={`size-5 ${wishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
                </button>
              </div>
              <button
                type="button"
                disabled={!canPurchase}
                onClick={() => {
                  onBuyNow(product, qty);
                  onClose();
                }}
                className="h-10 w-full rounded-xl bg-brand text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-50"
              >
                Buy now · Checkout immediately
              </button>
            </div>
          </div>
        </div>

        {/* Reviews & Ratings */}
        <div className="border-t border-slate-100 p-5 sm:p-6">
          <h3 className="font-display text-sm font-bold text-slate-900">
            Customer reviews ({reviews.length})
          </h3>

          <form onSubmit={handleSubmitReview} className="mt-3 space-y-3 rounded-2xl bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">Rate this product</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRevRating(star)}
                    aria-label={`${star} stars`}
                    className="p-0.5"
                  >
                    <Star
                      className={`size-5 transition ${
                        star <= revRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <textarea
              rows={2}
              maxLength={600}
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              placeholder="Share your honest experience with quality and delivery…"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-brand"
            />
            <PhotoUploader
              images={revPhotos}
              onChange={setRevPhotos}
              maxImages={1}
              label="Add a review photo (optional)"
              helper="Attach a quick photo from your gallery or camera."
            />
            {revError && <p className="text-xs text-rose-600">{revError}</p>}
            <button
              type="submit"
              disabled={submittingRev}
              className="h-9 rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
            >
              {!user ? 'Sign in to post review' : submittingRev ? 'Posting…' : 'Post review'}
            </button>
          </form>

          <div className="mt-4 space-y-3">
            {loadingReviews ? (
              <p className="text-xs text-slate-400">Loading reviews…</p>
            ) : reviews.length === 0 ? (
              <p className="text-xs text-slate-500">No written reviews yet. Be the first to review!</p>
            ) : (
              reviews.map((rev) => (
                <div key={rev.id} className="rounded-xl border border-slate-100 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900">{rev.buyerName}</span>
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          className={`size-3 ${i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'}`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="mt-1.5 text-slate-600">{rev.comment}</p>
                  {rev.photoUrl && (
                    <img
                      src={rev.photoUrl}
                      alt="Review photo"
                      className="mt-2 h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200"
                    />
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Related products */}
        {relatedProducts.length > 0 && (
          <div className="border-t border-slate-100 p-5 sm:p-6">
            <h3 className="font-display text-sm font-bold text-slate-900">Related products</h3>
            <div className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
              {relatedProducts.slice(0, 4).map((rp) => (
                <button
                  key={rp.id}
                  type="button"
                  onClick={() => onSelectRelated(rp)}
                  className="w-36 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-brand"
                >
                  <div className={`grid aspect-square place-items-center bg-gradient-to-br ${TONE_CLASSES[rp.tone] || TONE_CLASSES.sky}`}>
                    {rp.images?.[0] ? (
                      <img src={rp.images[0]} alt={rp.title} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-3xl">{rp.emoji}</span>
                    )}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-[11px] font-bold text-slate-900">{rp.title}</p>
                    <p className="text-[11px] font-semibold text-brand tabular-nums">
                      {formatUgx(rp.priceUgx)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
