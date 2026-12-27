import { useState, useRef, useEffect } from 'react';
import {
  ShoppingBag,
  Search,
  MapPin,
  User,
  Package,
  LogOut,
  X,
  ChevronDown,
  ShoppingCart,
} from 'lucide-react';
import { formatUsd } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';

export default function Navbar({
  searchQuery,
  onSearchChange,
  activeView,
  onNavigate,
  onOpenAuth,
  onOpenProfile,
}) {
  const { user, defaultAddress, isAuthenticated, logout } = useAuth();
  const { cart, openCart } = useCart();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const deliveryLabel = defaultAddress
    ? `${defaultAddress.city}, ${defaultAddress.zipCode}`
    : '94107, SF';

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
      {/* Top Promo Ribbon */}
      <div className="bg-emerald-700 text-white text-xs font-medium py-1.5 px-4 text-center">
        Free same-day delivery on orders <span className="font-bold">$35+</span> &bull; Fresh farm produce &amp; everyday essentials delivered in as little as 1 hour
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center gap-3 sm:gap-5">
        {/* Brand */}
        <button
          onClick={() => onNavigate('shop')}
          className="flex items-center gap-2.5 shrink-0 group focus:outline-none"
        >
          <div className="w-9 h-9 rounded-xl bg-emerald-600 group-hover:bg-emerald-700 transition-colors flex items-center justify-center shadow-sm">
            <ShoppingBag className="w-5 h-5 text-white" />
          </div>
          <div className="text-left leading-tight hidden sm:block">
            <div className="text-lg font-extrabold tracking-tight text-slate-900">
              Metro<span className="text-emerald-600">Mart</span>
            </div>
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Fresh Grocery
            </div>
          </div>
        </button>

        {/* Delivery ZIP badge */}
        <button
          onClick={() => (isAuthenticated ? onOpenProfile() : onOpenAuth('login'))}
          className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-slate-700 text-xs font-semibold transition-colors shrink-0"
          title="Change delivery address"
        >
          <MapPin className="w-3.5 h-3.5 text-emerald-600" />
          <span className="text-slate-400 font-normal">Deliver to</span>
          <span>{deliveryLabel}</span>
        </button>

        {/* Search Bar */}
        <div className="flex-1 max-w-2xl relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              onSearchChange(e.target.value);
              if (activeView !== 'shop') onNavigate('shop');
            }}
            placeholder="Search fresh broccoli, avocados, Lindt chocolate, milk..."
            className="w-full h-10 pl-10 pr-9 rounded-full bg-slate-100 border border-transparent focus:bg-white focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Orders button */}
          <button
            onClick={() => {
              if (!isAuthenticated) {
                onOpenAuth('login');
              } else {
                onNavigate(activeView === 'orders' ? 'shop' : 'orders');
              }
            }}
            className={`hidden md:flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-semibold transition-colors ${
              activeView === 'orders'
                ? 'bg-emerald-50 text-emerald-700'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Package className="w-4 h-4" />
            <span>Orders</span>
          </button>

          {/* Account Menu */}
          {isAuthenticated ? (
            <div className="relative" ref={menuRef}>
              <button
                onClick={() => setMenuOpen((o) => !o)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <div className="w-7 h-7 rounded-full bg-emerald-100 text-emerald-700 font-bold text-xs flex items-center justify-center">
                  {(user?.fullName || 'U').slice(0, 1).toUpperCase()}
                </div>
                <span className="hidden sm:inline max-w-[96px] truncate">
                  {user?.fullName?.split(' ')[0]}
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:inline" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-50 animate-fade-in-up">
                  <div className="px-4 py-2.5 border-b border-slate-100">
                    <p className="text-sm font-bold text-slate-900 truncate">{user?.fullName}</p>
                    <p className="text-xs text-slate-500 truncate">{user?.email}</p>
                  </div>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenProfile();
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    Profile &amp; Addresses
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigate('orders');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <Package className="w-4 h-4 text-slate-400" />
                    Order History
                  </button>
                  <div className="my-1 border-t border-slate-100" />
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                      onNavigate('shop');
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-sm text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="w-4 h-4" />
                    Sign Out
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => onOpenAuth('login')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full text-sm font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <User className="w-4 h-4" />
              <span className="hidden sm:inline">Sign in</span>
            </button>
          )}

          {/* Cart Button */}
          <button
            onClick={openCart}
            className="flex items-center gap-2 h-10 px-4 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-all active:scale-[0.98]"
          >
            <ShoppingCart className="w-4 h-4" />
            <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-white/20 text-xs font-bold">
              {cart.itemCount}
            </span>
            <span className="hidden sm:inline">{formatUsd(cart.subtotal)}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
