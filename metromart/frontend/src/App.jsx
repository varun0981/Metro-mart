import { useCallback, useEffect, useState } from 'react';
import {
  Leaf,
  Tag,
  ArrowUpDown,
  Sparkles,
  Truck,
  SearchX,
  RefreshCw,
  Wheat,
  ArrowRight,
} from 'lucide-react';
import { api } from './api/client';
import { useAuth } from './context/AuthContext';
import Navbar from './components/Navbar';
import CategoryBar from './components/CategoryBar';
import ProductCard from './components/ProductCard';
import ProductModal from './components/ProductModal';
import CartDrawer from './components/CartDrawer';
import AuthModal from './components/AuthModal';
import CheckoutModal from './components/CheckoutModal';
import OrdersView from './components/OrdersView';
import ProfileModal from './components/ProfileModal';
import Footer from './components/Footer';

export default function App() {
  const { isAuthenticated } = useAuth();

  const [activeView, setActiveView] = useState('shop'); // 'shop' | 'orders'
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [totalProducts, setTotalProducts] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Filters
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [sortBy, setSortBy] = useState('popular');
  const [organicOnly, setOrganicOnly] = useState(false);
  const [saleOnly, setSaleOnly] = useState(false);

  // Modals
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [authModal, setAuthModal] = useState(null); // null | { mode, afterSuccess }
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // Debounce search input
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery.trim()), 250);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Load categories once
  useEffect(() => {
    api.getCategories()
      .then((d) => {
        setCategories(d.categories || []);
        const total = (d.categories || []).reduce((s, c) => s + (c.productCount || 0), 0);
        setTotalProducts(total);
      })
      .catch(() => {});
  }, []);

  // Load products whenever filters change
  const loadProducts = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const data = await api.getProducts({
        category: selectedCategory !== 'all' ? selectedCategory : undefined,
        search: debouncedSearch || undefined,
        sort: sortBy,
        organic: organicOnly || undefined,
        sale: saleOnly || undefined,
        limit: 100,
      });
      setProducts(data.products || []);
    } catch (err) {
      setLoadError(err.message || 'Unable to reach MetroMart API Gateway.');
    } finally {
      setLoading(false);
    }
  }, [selectedCategory, debouncedSearch, sortBy, organicOnly, saleOnly]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  const handleCheckoutRequest = () => {
    if (!isAuthenticated) {
      setAuthModal({ mode: 'login', afterSuccess: () => setCheckoutOpen(true) });
    } else {
      setCheckoutOpen(true);
    }
  };

  const activeCategoryName =
    selectedCategory === 'all'
      ? 'All Groceries & Essentials'
      : categories.find((c) => c.slug === selectedCategory)?.name || 'Products';

  const hasFilters = selectedCategory !== 'all' || debouncedSearch || organicOnly || saleOnly;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenAuth={(mode = 'login') => setAuthModal({ mode })}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {activeView === 'orders' ? (
        <div className="flex-1">
          <OrdersView onBack={() => setActiveView('shop')} />
        </div>
      ) : (
        <>
          <CategoryBar
            categories={categories}
            selectedCategory={selectedCategory}
            onSelect={(slug) => setSelectedCategory(slug)}
            totalCount={totalProducts}
          />

          <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
            {/* Hero Banner (shown on unfiltered home view) */}
            {!debouncedSearch && selectedCategory === 'all' && !organicOnly && !saleOnly && (
              <section className="mb-8 rounded-3xl overflow-hidden bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-600 text-white shadow-lg relative">
                <div className="absolute -right-12 -top-12 w-72 h-72 rounded-full bg-white/10 blur-2xl pointer-events-none" />
                <div className="absolute right-24 bottom-0 w-48 h-48 rounded-full bg-emerald-400/20 blur-xl pointer-events-none" />

                <div className="relative p-7 sm:p-10 lg:p-12 grid grid-cols-1 lg:grid-cols-5 gap-6 items-center">
                  <div className="lg:col-span-3 space-y-4">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-sm text-xs font-bold tracking-wide">
                      <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                      <span>SAME-DAY US GROCERY DELIVERY</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-[1.1]">
                      Fresh groceries &amp; pantry favorites, delivered in an hour.
                    </h1>
                    <p className="text-emerald-50/90 text-sm sm:text-base max-w-xl leading-relaxed">
                      Shop farm-fresh vegetables, crisp fruits, artisan chocolates, dairy, bakery loaves, and household essentials at everyday neighborhood prices.
                    </p>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <button
                        onClick={() => setSelectedCategory('fresh-vegetables')}
                        className="px-5 py-2.5 rounded-full bg-white text-emerald-800 hover:bg-emerald-50 font-bold text-sm shadow-sm transition-all"
                      >
                        Shop Fresh Produce
                      </button>
                      <button
                        onClick={() => setSelectedCategory('biscuits')}
                        className="px-5 py-2.5 rounded-full bg-emerald-900/40 hover:bg-emerald-900/60 border border-white/25 text-white font-bold text-sm transition-all"
                      >
                        Explore Biscuits
                      </button>
                      <button
                        onClick={() => setSaleOnly(true)}
                        className="px-5 py-2.5 rounded-full bg-emerald-900/40 hover:bg-emerald-900/60 border border-white/25 text-white font-bold text-sm transition-all"
                      >
                        Browse Weekly Deals
                      </button>
                    </div>
                  </div>

                  <div className="hidden lg:grid lg:col-span-2 grid-cols-2 gap-3">
                    {[
                      { emoji: '🥦', title: 'Organic Produce', sub: 'Picked fresh daily' },
                      { emoji: '🍫', title: 'Fine Chocolates', sub: 'Lindt & Ferrero' },
                      { emoji: '🥛', title: 'Dairy & Bakery', sub: 'Local farmstead' },
                      { emoji: '🚚', title: 'Free Delivery', sub: 'Orders $35+' },
                    ].map((card) => (
                      <div
                        key={card.title}
                        className="rounded-2xl bg-white/12 backdrop-blur-sm border border-white/15 p-4"
                      >
                        <div className="text-2xl mb-1.5">{card.emoji}</div>
                        <div className="font-bold text-sm">{card.title}</div>
                        <div className="text-xs text-emerald-100">{card.sub}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Featured Biscuits Section on Unfiltered Homepage */}
            {!loading && !loadError && !hasFilters && products.some((p) => p.categorySlug === 'biscuits') && (() => {
              const biscuitItems = products.filter((p) => p.categorySlug === 'biscuits');
              return (
                <section className="mb-10 rounded-3xl bg-amber-50/70 border border-amber-200/70 p-5 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center">
                        <Wheat className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
                          Biscuits &amp; Tea-Time Favorites
                        </h2>
                        <p className="text-xs text-slate-600">
                          Digestives, cream sandwiches, crunchy cookies &amp; savory crackers
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => setSelectedCategory('biscuits')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white border border-amber-200 hover:border-emerald-400 hover:text-emerald-700 text-xs font-bold text-slate-800 shadow-sm transition-all"
                    >
                      <span>View all {biscuitItems.length} Biscuits</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {biscuitItems.slice(0, 4).map((product) => (
                      <ProductCard
                        key={`featured-${product.id}`}
                        product={product}
                        onSelect={setSelectedProduct}
                      />
                    ))}
                  </div>
                </section>
              );
            })()}

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                  {debouncedSearch ? `Results for "${debouncedSearch}"` : activeCategoryName}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {loading ? 'Loading catalog...' : `${products.length} item${products.length === 1 ? '' : 's'} available`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setOrganicOnly((v) => !v)}
                  className={`h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all ${
                    organicOnly
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300'
                  }`}
                >
                  <Leaf className="w-3.5 h-3.5" />
                  Organic
                </button>

                <button
                  onClick={() => setSaleOnly((v) => !v)}
                  className={`h-9 px-3.5 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all ${
                    saleOnly
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-rose-300'
                  }`}
                >
                  <Tag className="w-3.5 h-3.5" />
                  On Sale
                </button>

                <div className="relative flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="h-9 pl-8 pr-4 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-700 outline-none focus:border-emerald-500 cursor-pointer"
                  >
                    <option value="popular">Popular / Featured</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                    <option value="rating">Highest Rated</option>
                    <option value="name">Name: A to Z</option>
                  </select>
                </div>

                {hasFilters && (
                  <button
                    onClick={() => {
                      setSelectedCategory('all');
                      setSearchQuery('');
                      setOrganicOnly(false);
                      setSaleOnly(false);
                    }}
                    className="h-9 px-3 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Error State */}
            {loadError ? (
              <div className="bg-white rounded-3xl border border-rose-200 p-10 text-center">
                <p className="text-rose-600 font-bold text-base mb-1">Couldn’t load products</p>
                <p className="text-sm text-slate-500 mb-4">{loadError}</p>
                <button
                  onClick={loadProducts}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  <RefreshCw className="w-4 h-4" />
                  Try Again
                </button>
              </div>
            ) : loading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="bg-white rounded-2xl border border-slate-200 overflow-hidden animate-pulse">
                    <div className="aspect-[5/4] bg-slate-100" />
                    <div className="p-4 space-y-2.5">
                      <div className="h-3 w-20 bg-slate-100 rounded" />
                      <div className="h-4 w-3/4 bg-slate-100 rounded" />
                      <div className="h-3 w-1/2 bg-slate-100 rounded" />
                      <div className="pt-3 flex justify-between items-center">
                        <div className="h-5 w-16 bg-slate-100 rounded" />
                        <div className="h-9 w-20 bg-slate-100 rounded-full" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
                <SearchX className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <h3 className="text-lg font-extrabold text-slate-800">No matching groceries found</h3>
                <p className="text-sm text-slate-500 mt-1 mb-5">
                  Try clearing your search term or switching categories.
                </p>
                <button
                  onClick={() => {
                    setSelectedCategory('all');
                    setSearchQuery('');
                    setOrganicOnly(false);
                    setSaleOnly(false);
                  }}
                  className="px-5 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  Show All Groceries
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {products.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    onSelect={setSelectedProduct}
                  />
                ))}
              </div>
            )}

            {/* Quick delivery trust strip */}
            <div className="mt-12 rounded-2xl bg-emerald-50 border border-emerald-200/70 p-4 flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm font-semibold text-emerald-900">
              <Truck className="w-4 h-4 text-emerald-600" />
              <span>Free delivery on orders $35+ &bull; 8.25% estimated US sales tax calculated transparently at checkout</span>
            </div>
          </main>
        </>
      )}

      <Footer />

      {/* Overlays & Modals */}
      <CartDrawer onCheckout={handleCheckoutRequest} />

      {selectedProduct && (
        <ProductModal product={selectedProduct} onClose={() => setSelectedProduct(null)} />
      )}

      {authModal && (
        <AuthModal
          initialMode={authModal.mode}
          onClose={() => setAuthModal(null)}
          onSuccess={authModal.afterSuccess}
        />
      )}

      {checkoutOpen && (
        <CheckoutModal
          onClose={() => setCheckoutOpen(false)}
          onOrderComplete={() => setActiveView('orders')}
        />
      )}

      {profileOpen && <ProfileModal onClose={() => setProfileOpen(false)} />}
    </div>
  );
}
