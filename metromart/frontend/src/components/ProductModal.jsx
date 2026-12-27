import { useState } from 'react';
import { X, Star, MapPin, Check, Plus, Minus, ShoppingCart, ShieldCheck } from 'lucide-react';
import { formatUsd } from '../api/client';
import { useCart } from '../context/CartContext';

export default function ProductModal({ product, onClose }) {
  const [qty, setQty] = useState(1);
  const { addItem, busyId } = useCart();

  if (!product) return null;
  const onSale = product.originalPrice && product.originalPrice > product.price;
  const savings = onSale ? product.originalPrice - product.price : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-3xl w-full overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-2 animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Left image */}
        <div className="relative bg-slate-50 flex items-center justify-center p-6">
          <img
            src={product.imageUrl}
            alt={product.name}
            className="w-full max-w-sm rounded-2xl object-cover shadow-md"
          />
          <button
            onClick={onClose}
            className="md:hidden absolute top-4 right-4 w-9 h-9 rounded-full bg-white shadow-md flex items-center justify-center text-slate-600"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Right details */}
        <div className="p-6 sm:p-7 flex flex-col relative">
          <button
            onClick={onClose}
            className="hidden md:flex absolute top-5 right-5 w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 items-center justify-center text-slate-600 transition-colors"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>

          <div className="flex flex-wrap items-center gap-2 mb-2 pr-10">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
              {product.categoryName}
            </span>
            {product.badges?.map((b) => (
              <span
                key={b}
                className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200"
              >
                {b}
              </span>
            ))}
          </div>

          <h2 className="text-2xl font-extrabold text-slate-900 leading-tight mb-1">
            {product.name}
          </h2>
          <p className="text-sm font-medium text-slate-500 mb-3">
            {product.brand} &bull; {product.unit}
          </p>

          <div className="flex items-center gap-3 mb-4">
            <span className="flex items-center gap-1 text-sm font-bold text-slate-800">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              {product.rating.toFixed(1)}
            </span>
            <span className="text-xs text-slate-400">({product.reviewCount} reviews)</span>
            {product.origin && (
              <span className="flex items-center gap-1 text-xs text-slate-500 ml-auto">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                {product.origin}
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-2.5 mb-4">
            <span className="text-3xl font-extrabold text-slate-900">
              {formatUsd(product.price)}
            </span>
            {onSale && (
              <>
                <span className="text-base text-slate-400 line-through">
                  {formatUsd(product.originalPrice)}
                </span>
                <span className="text-xs font-bold bg-rose-100 text-rose-700 px-2 py-0.5 rounded-full">
                  Save {formatUsd(savings)}
                </span>
              </>
            )}
          </div>

          <p className="text-sm text-slate-600 leading-relaxed mb-5">
            {product.description}
          </p>

          {product.nutritionHighlights?.length > 0 && (
            <div className="flex flex-wrap gap-2 mb-5">
              {product.nutritionHighlights.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-full"
                >
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  {tag}
                </span>
              ))}
            </div>
          )}

          <div className="mt-auto pt-4 border-t border-slate-100 flex items-center gap-3">
            <div className="flex items-center border border-slate-200 rounded-full h-11 bg-slate-50">
              <button
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="w-10 h-full flex items-center justify-center text-slate-700 hover:text-emerald-700"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-sm font-bold">{qty}</span>
              <button
                onClick={() => setQty((q) => Math.min(product.stock || 99, q + 1))}
                className="w-10 h-full flex items-center justify-center text-slate-700 hover:text-emerald-700"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              disabled={!product.inStock || busyId === product.id}
              onClick={async () => {
                await addItem(product, qty);
                onClose();
              }}
              className="flex-1 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-all"
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Add to Cart &bull; {formatUsd(product.price * qty)}</span>
            </button>
          </div>

          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>
              {product.inStock
                ? `${product.stock} in stock — Freshness guaranteed or your money back`
                : 'Currently out of stock'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
