import { X, Plus, Minus, Trash2, ShoppingBag, Truck, ArrowRight } from 'lucide-react';
import { formatUsd } from '../api/client';
import { useCart } from '../context/CartContext';

export default function CartDrawer({ onCheckout }) {
  const { cart, isOpen, closeCart, updateQuantity, removeItem, clearCart, busyId } = useCart();

  if (!isOpen) return null;

  const progressPct = Math.min(100, (cart.subtotal / (cart.freeDeliveryThreshold || 35)) * 100);
  const qualifiesFree = cart.subtotal >= (cart.freeDeliveryThreshold || 35);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[2px]" onClick={closeCart}>
      <aside
        className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col animate-slide-in-right"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-slate-900">Your Cart</h2>
              <p className="text-xs text-slate-500">
                {cart.itemCount} {cart.itemCount === 1 ? 'item' : 'items'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {cart.items.length > 0 && (
              <button
                onClick={clearCart}
                className="text-xs font-semibold text-slate-400 hover:text-rose-600 px-2 py-1 transition-colors"
              >
                Clear
              </button>
            )}
            <button
              onClick={closeCart}
              className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
              aria-label="Close cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Free delivery meter */}
        {cart.items.length > 0 && (
          <div className="px-5 py-3 bg-emerald-50/70 border-b border-emerald-100">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900 mb-2">
              <Truck className="w-4 h-4 text-emerald-600 shrink-0" />
              {qualifiesFree ? (
                <span>You unlocked <strong className="text-emerald-700">FREE delivery</strong> on this order!</span>
              ) : (
                <span>
                  Add <strong className="text-emerald-700">{formatUsd(cart.freeDeliveryRemaining)}</strong> more for <strong>FREE delivery</strong>
                </span>
              )}
            </div>
            <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
              <div
                className="h-full bg-emerald-600 rounded-full transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-5 py-4 divide-y divide-slate-100">
          {cart.items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h3 className="text-base font-bold text-slate-800">Your cart is empty</h3>
              <p className="text-sm text-slate-500 mt-1 max-w-xs">
                Explore fresh produce, artisan chocolates, dairy, bakery items, and household essentials.
              </p>
              <button
                onClick={closeCart}
                className="mt-5 px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-colors"
              >
                Start Shopping
              </button>
            </div>
          ) : (
            cart.items.map((item) => {
              const busy = busyId === item.productId;
              return (
                <div key={item.productId} className="py-3.5 first:pt-0 flex gap-3.5">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-16 h-16 rounded-xl object-cover bg-slate-50 border border-slate-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                        {item.name}
                      </h4>
                      <button
                        disabled={busy}
                        onClick={() => removeItem(item.productId)}
                        className="text-slate-300 hover:text-rose-500 transition-colors p-0.5"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5">
                      {formatUsd(item.price)} / {item.unit}
                    </p>
                    <div className="flex items-center justify-between mt-2.5">
                      <div className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 h-8">
                        <button
                          disabled={busy}
                          onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                          className="w-7 h-full flex items-center justify-center text-slate-600 hover:text-emerald-700"
                          aria-label="Decrease"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-bold text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          disabled={busy || item.quantity >= (item.stock || 99)}
                          onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                          className="w-7 h-full flex items-center justify-center text-slate-600 hover:text-emerald-700 disabled:opacity-40"
                          aria-label="Increase"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="text-sm font-extrabold text-slate-900">
                        {formatUsd(item.lineTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Summary footer */}
        {cart.items.length > 0 && (
          <div className="p-5 bg-slate-50 border-t border-slate-200 space-y-2.5">
            <div className="flex justify-between text-sm text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900">{formatUsd(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between text-sm text-slate-600">
              <span>Delivery Fee</span>
              <span className={`font-semibold ${cart.deliveryFee === 0 ? 'text-emerald-600' : 'text-slate-900'}`}>
                {cart.deliveryFee === 0 ? 'FREE' : formatUsd(cart.deliveryFee)}
              </span>
            </div>
            <div className="flex justify-between text-sm text-slate-600">
              <span>Estimated Tax ({((cart.taxRate || 0.0825) * 100).toFixed(2)}%)</span>
              <span className="font-semibold text-slate-900">{formatUsd(cart.tax)}</span>
            </div>
            <div className="pt-2.5 border-t border-slate-200 flex justify-between items-baseline">
              <span className="text-base font-extrabold text-slate-900">Total</span>
              <span className="text-xl font-extrabold text-slate-900">{formatUsd(cart.total)}</span>
            </div>
            <button
              onClick={() => {
                closeCart();
                onCheckout();
              }}
              className="mt-2 w-full h-12 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.99]"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
