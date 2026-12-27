import { Heart, Plus, Star } from 'lucide-react';
import { formatUgx, getDiscountPercent, TONE_CLASSES } from '../data/catalog';
import type { Product } from '../types/marketplace';

interface ProductCardProps {
  product: Product;
  wishlisted: boolean;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (product: Product) => void;
  onSelect: (product: Product) => void;
}

export function ProductCard({
  product,
  wishlisted,
  onToggleWishlist,
  onAddToCart,
  onSelect,
}: ProductCardProps) {
  const discount = getDiscountPercent(product.priceUgx, product.compareAtUgx);
  const gradient = TONE_CLASSES[product.tone] || TONE_CLASSES.sky;

  return (
    <article className="group relative flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200/80 transition duration-200 hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative">
        <button
          type="button"
          onClick={() => onSelect(product)}
          aria-label={product.title}
          className={`relative flex aspect-square w-full items-center justify-center overflow-hidden bg-gradient-to-br ${gradient} focus-visible:outline-2 focus-visible:outline-brand`}
        >
          {product.images && product.images[0] ? (
            <img
              src={product.images[0]}
              alt={product.title}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <span
              className="text-5xl drop-shadow-sm transition duration-200 group-hover:scale-105 sm:text-6xl"
              aria-hidden="true"
            >
              {product.emoji}
            </span>
          )}
          {discount > 0 && (
            <span className="absolute left-2.5 top-2.5 rounded-md bg-brand-orange px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
              -{discount}%
            </span>
          )}
          {product.wholesale && (
            <span className="absolute bottom-2 left-2.5 rounded-md bg-white/95 px-1.5 py-0.5 text-[10px] font-semibold text-brand">
              Wholesale
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onToggleWishlist(product.id)}
          aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
          aria-pressed={wishlisted}
          className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full bg-white/95 text-slate-500 ring-1 ring-slate-200/80 transition active:scale-90 hover:text-rose-500"
        >
          <Heart className={`size-4 ${wishlisted ? 'fill-rose-500 text-rose-500' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col justify-between p-3">
        <button
          type="button"
          onClick={() => onSelect(product)}
          className="w-full text-left focus-visible:outline-2 focus-visible:outline-brand"
        >
          <p className="truncate text-[11px] text-slate-500">{product.district}</p>
          <h3 className="mt-0.5 line-clamp-2 min-h-[2.3rem] text-[13.5px] font-semibold leading-snug text-slate-900">
            {product.title}
          </h3>
        </button>

        <div className="mt-2.5 flex items-end justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-x-1.5">
              <span className="text-[14.5px] font-bold text-brand tabular-nums">
                {formatUgx(product.priceUgx)}
              </span>
              {product.compareAtUgx > product.priceUgx && (
                <span className="text-[11px] text-slate-400 line-through tabular-nums">
                  {formatUgx(product.compareAtUgx)}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
              <Star className="size-3 fill-amber-400 text-amber-400" aria-hidden="true" />
              <span className="font-medium text-slate-700">
                {product.rating && product.rating > 0 ? product.rating.toFixed(1) : 'New'}
              </span>
              {product.reviewCount && product.reviewCount > 0 ? (
                <span>({product.reviewCount})</span>
              ) : (
                <span>· {product.isLiveListing ? 'Seller listing' : 'In stock'}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onAddToCart(product)}
            disabled={product.stockQty < Math.max(1, product.minOrderQty || 1)}
            aria-label={
              product.stockQty < Math.max(1, product.minOrderQty || 1)
                ? `${product.title} is out of stock`
                : `Add ${product.title} to cart`
            }
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-orange text-white transition hover:bg-brand-orange-dark active:scale-90 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Plus className="size-4" strokeWidth={2.6} />
          </button>
        </div>
      </div>
    </article>
  );
}
