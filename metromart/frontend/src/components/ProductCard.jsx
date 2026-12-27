import { Plus, Minus, Star, Loader2 } from 'lucide-react';
import { formatUsd } from '../api/client';
import { useCart } from '../context/CartContext';

const BADGE_STYLES = {
  Organic: 'bg-emerald-600 text-white',
  Fresh: 'bg-teal-100 text-teal-800',
  'Best Seller': 'bg-amber-100 text-amber-900',
  Sale: 'bg-rose-600 text-white',
};

export default function ProductCard({ product, onSelect }) {
  const { addItem, updateQuantity, getItemQuantity, busyId } = useCart();
  const qty = getItemQuantity(product.id);
  const isBusy = busyId === product.id;
  const onSale = product.originalPrice && product.originalPrice > product.price;

  return (
    <div className="group bg-white rounded-2xl border border-slate-200/80 shadow-card hover:shadow-card-hover hover:border-emerald-200 transition-all duration-200 flex flex-col overflow-hidden">
      {/* Image area */}
      <button
        onClick={() => onSelect(product)}
        className="relative aspect-[5/4] w-full overflow-hidden bg-slate-50 focus:outline-none"
      >
        <img
          src={product.imageUrl}
          alt={product.name}
          loading="lazy"
          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
        />

        {/* Badges */}
        {product.badges?.length > 0 && (
          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5">
            {product.badges.slice(0, 2).map((badge) => (
              <span
                key={badge}
                className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full shadow-sm ${
                  BADGE_STYLES[badge] || 'bg-slate-800 text-white'
                }`}
              >
                {badge}
              </span>
            ))}
          </div>
        )}

        {/* Low stock / Out of stock tag */}
        {!product.inStock ? (
          <span className="absolute bottom-2.5 right-2.5 text-[11px] font-bold bg-slate-900/85 text-white px-2.5 py-1 rounded-full">
            Out of Stock
          </span>
        ) : product.stock <= 15 ? (
          <span className="absolute bottom-2.5 right-2.5 text-[11px] font-semibold bg-amber-500/95 text-white px-2.5 py-0.5 rounded-full shadow-sm">
            Only {product.stock} left
          </span>
        ) : null}
      </button>

      {/* Content */}
      <div className="p-4 flex flex-col flex-1">
        <div className="flex items-center justify-between gap-2 mb-1">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 truncate">
            {product.brand}
          </span>
          <span className="flex items-center gap-0.5 text-xs font-semibold text-slate-600 shrink-0">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {product.rating.toFixed(1)}
          </span>
        </div>

        <button
          onClick={() => onSelect(product)}
          className="text-left font-bold text-slate-900 group-hover:text-emerald-700 transition-colors line-clamp-2 text-[15px] leading-snug mb-1"
        >
          {product.name}
        </button>

        <p className="text-xs text-slate-500 mb-3">
          {product.unit} &bull; {product.categoryName}
        </p>

        {/* Price + Action */}
        <div className="mt-auto flex items-end justify-between gap-2 pt-2 border-t border-slate-100">
          <div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-slate-900">
                {formatUsd(product.price)}
              </span>
              {onSale && (
                <span className="text-xs text-slate-400 line-through font-medium">
                  {formatUsd(product.originalPrice)}
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium text-emerald-700">
              {product.inStock ? 'In stock' : 'Unavailable'}
            </span>
          </div>

          {qty === 0 ? (
            <button
              disabled={!product.inStock || isBusy}
              onClick={() => addItem(product, 1)}
              className="h-9 px-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-sm font-bold flex items-center gap-1 shadow-sm transition-all active:scale-95"
            >
              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>Add</span>
            </button>
          ) : (
            <div className="flex items-center h-9 rounded-full bg-emerald-600 text-white shadow-sm overflow-hidden">
              <button
                disabled={isBusy}
                onClick={() => updateQuantity(product.id, qty - 1)}
                className="w-8 h-full flex items-center justify-center hover:bg-emerald-700 transition-colors"
                aria-label="Decrease quantity"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <span className="min-w-[26px] text-center text-sm font-bold">
                {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin mx-auto" /> : qty}
              </span>
              <button
                disabled={isBusy || qty >= product.stock}
                onClick={() => updateQuantity(product.id, qty + 1)}
                className="w-8 h-full flex items-center justify-center hover:bg-emerald-700 disabled:opacity-50 transition-colors"
                aria-label="Increase quantity"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
