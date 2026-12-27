import { useEffect, useState } from 'react';
import {
  X,
  MapPin,
  CreditCard,
  Smartphone,
  Banknote,
  Clock,
  CheckCircle2,
  Loader2,
  Plus,
  Receipt,
  Bell,
} from 'lucide-react';
import { api, formatUsd } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';

const DELIVERY_WINDOWS = [
  { id: 'Express, 45–60 min', label: 'Express', detail: '45–60 min' },
  { id: 'Today, 2:00 PM - 4:00 PM', label: 'Today', detail: '2:00 – 4:00 PM' },
  { id: 'Tomorrow, 9:00 AM - 11:00 AM', label: 'Tomorrow', detail: '9:00 – 11:00 AM' },
];

export default function CheckoutModal({ onClose, onOrderComplete }) {
  const { user, addresses, defaultAddress, addAddress } = useAuth();
  const { cart, refreshCart } = useCart();
  const { showToast } = useToast();

  const [selectedAddressId, setSelectedAddressId] = useState(defaultAddress?.id || 'new');
  const [newAddress, setNewAddress] = useState({
    label: 'Home',
    recipientName: user?.fullName || '',
    street: '',
    aptSuite: '',
    city: 'San Francisco',
    state: 'CA',
    zipCode: '94107',
    deliveryInstructions: '',
  });
  const [saveAddress, setSaveAddress] = useState(true);
  const [deliveryWindow, setDeliveryWindow] = useState(DELIVERY_WINDOWS[0].id);
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [cardNumber, setCardNumber] = useState('4242 4242 4242 4242');
  const [cardExpiry, setCardExpiry] = useState('12/28');
  const [cardCvc, setCardCvc] = useState('424');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);

  useEffect(() => {
    if (defaultAddress && selectedAddressId === 'new' && addresses.length > 0) {
      setSelectedAddressId(defaultAddress.id);
    }
  }, [defaultAddress, addresses.length, selectedAddressId]);

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      let chosenAddress = addresses.find((a) => a.id === selectedAddressId);
      if (!chosenAddress) {
        if (!newAddress.street || !newAddress.city || !newAddress.state || !newAddress.zipCode) {
          throw new Error('Please fill in your street, city, state, and ZIP code');
        }
        chosenAddress = {
          ...newAddress,
          recipientName: newAddress.recipientName || user?.fullName || 'Customer',
        };
        if (saveAddress) {
          await addAddress({ ...chosenAddress, isDefault: addresses.length === 0 }).catch(() => {});
        }
      }

      const idempotencyKey = `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const result = await api.createOrder(
        {
          deliveryAddress: chosenAddress,
          deliveryWindow,
          paymentMethod,
          cardNumber: paymentMethod === 'card' ? cardNumber.replace(/\s+/g, '') : '',
          items: cart.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        },
        idempotencyKey
      );

      setConfirmation(result);
      await refreshCart();
      showToast(`Order ${result.order.orderNumber} placed!`, 'success');
    } catch (err) {
      setError(err.message || 'Could not place order');
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    const { order, payment } = confirmation;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
        <div className="bg-white rounded-3xl max-w-lg w-full p-7 shadow-2xl text-center animate-fade-in-up">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <h2 className="text-2xl font-extrabold text-slate-900">Order Confirmed!</h2>
          <p className="text-sm text-slate-500 mt-1">
            Thank you for shopping at MetroMart. Your fresh groceries are being prepared.
          </p>

          <div className="mt-5 p-4 rounded-2xl bg-slate-50 border border-slate-200 text-left space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Order Number</span>
              <span className="font-bold text-slate-900">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 flex items-center gap-1">
                <Receipt className="w-3.5 h-3.5" /> Receipt
              </span>
              <span className="font-mono text-xs font-bold text-slate-700">
                {payment?.receiptNumber || order.receiptNumber}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Payment</span>
              <span className="font-semibold text-slate-800">
                {order.paymentDisplay || order.paymentMethod}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Delivery Window</span>
              <span className="font-semibold text-emerald-700">{order.deliveryWindow}</span>
            </div>
            <div className="pt-2 border-t border-slate-200 flex justify-between text-base">
              <span className="font-bold text-slate-900">Total Paid</span>
              <span className="font-extrabold text-emerald-700">{formatUsd(order.total)}</span>
            </div>
          </div>

          <div className="mt-4 flex items-center justify-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
            <Bell className="w-4 h-4 shrink-0" />
            <span>Confirmation event published to RabbitMQ &amp; picked up by notification-worker</span>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <button
              onClick={onClose}
              className="h-11 rounded-full border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold text-sm"
            >
              Keep Shopping
            </button>
            <button
              onClick={() => {
                onClose();
                onOrderComplete?.();
              }}
              className="h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm"
            >
              Track Order
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl max-w-4xl w-full shadow-2xl overflow-hidden my-auto animate-fade-in-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">Checkout</h2>
            <p className="text-xs text-slate-500">Complete your delivery &amp; mock payment details</p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-5">
          {/* Left form */}
          <div className="lg:col-span-3 p-6 space-y-6 max-h-[75vh] overflow-y-auto">
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {error}
              </div>
            )}

            {/* 1. Delivery Address */}
            <section>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 mb-3">
                <MapPin className="w-4 h-4 text-emerald-600" />
                1. Delivery Address
              </h3>

              {addresses.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
                  {addresses.map((addr) => {
                    const active = selectedAddressId === addr.id;
                    return (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => setSelectedAddressId(addr.id)}
                        className={`text-left p-3 rounded-2xl border transition-all ${
                          active
                            ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-0.5">
                          <span className="text-xs font-bold text-slate-900">{addr.label}</span>
                          {addr.isDefault && (
                            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded-full">
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-snug">
                          {addr.street}{addr.aptSuite ? `, ${addr.aptSuite}` : ''}
                        </p>
                        <p className="text-xs text-slate-400">
                          {addr.city}, {addr.state} {addr.zipCode}
                        </p>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedAddressId('new')}
                    className={`p-3 rounded-2xl border border-dashed flex items-center justify-center gap-1.5 text-xs font-bold transition-all ${
                      selectedAddressId === 'new'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-300 text-slate-600 hover:border-emerald-400'
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                    Use a new address
                  </button>
                </div>
              )}

              {(selectedAddressId === 'new' || addresses.length === 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <input
                    required
                    placeholder="Street address"
                    value={newAddress.street}
                    onChange={(e) => setNewAddress({ ...newAddress, street: e.target.value })}
                    className="sm:col-span-2 h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-emerald-500"
                  />
                  <input
                    placeholder="Apt / Suite (optional)"
                    value={newAddress.aptSuite}
                    onChange={(e) => setNewAddress({ ...newAddress, aptSuite: e.target.value })}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    placeholder="City"
                    value={newAddress.city}
                    onChange={(e) => setNewAddress({ ...newAddress, city: e.target.value })}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    placeholder="State (e.g. CA)"
                    maxLength={2}
                    value={newAddress.state}
                    onChange={(e) => setNewAddress({ ...newAddress, state: e.target.value.toUpperCase() })}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    placeholder="ZIP Code"
                    value={newAddress.zipCode}
                    onChange={(e) => setNewAddress({ ...newAddress, zipCode: e.target.value })}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:border-emerald-500"
                  />
                  <label className="sm:col-span-2 flex items-center gap-2 text-xs font-medium text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveAddress}
                      onChange={(e) => setSaveAddress(e.target.checked)}
                      className="rounded text-emerald-600 focus:ring-emerald-500"
                    />
                    Save this address to my account
                  </label>
                </div>
              )}
            </section>

            {/* 2. Delivery Window */}
            <section>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 mb-3">
                <Clock className="w-4 h-4 text-emerald-600" />
                2. Delivery Window
              </h3>
              <div className="grid grid-cols-3 gap-2.5">
                {DELIVERY_WINDOWS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => setDeliveryWindow(w.id)}
                    className={`p-3 rounded-2xl border text-center transition-all ${
                      deliveryWindow === w.id
                        ? 'border-emerald-600 bg-emerald-50 ring-2 ring-emerald-100'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-xs font-extrabold text-slate-900">{w.label}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{w.detail}</div>
                  </button>
                ))}
              </div>
            </section>

            {/* 3. Payment Method */}
            <section>
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-slate-900 mb-3">
                <CreditCard className="w-4 h-4 text-emerald-600" />
                3. Payment Method (Simulated)
              </h3>
              <div className="grid grid-cols-3 gap-2.5 mb-3">
                {[
                  { id: 'card', label: 'Card', Icon: CreditCard },
                  { id: 'apple_pay', label: 'Apple Pay', Icon: Smartphone },
                  { id: 'cod', label: 'Cash on Delivery', Icon: Banknote },
                ].map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPaymentMethod(id)}
                    className={`p-3 rounded-2xl border flex flex-col items-center gap-1.5 text-xs font-bold transition-all ${
                      paymentMethod === id
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 ring-2 ring-emerald-100'
                        : 'border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {paymentMethod === 'card' && (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Card Number (ending in 0002 simulates decline)
                    </label>
                    <input
                      required
                      value={cardNumber}
                      onChange={(e) => setCardNumber(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono outline-none focus:border-emerald-500"
                    />
                  </div>
                  <input
                    required
                    placeholder="MM/YY"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono outline-none focus:border-emerald-500"
                  />
                  <input
                    required
                    placeholder="CVC"
                    value={cardCvc}
                    onChange={(e) => setCardCvc(e.target.value)}
                    className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-mono outline-none focus:border-emerald-500"
                  />
                </div>
              )}

              {paymentMethod === 'apple_pay' && (
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white text-xs font-medium flex items-center justify-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  Apple Pay simulated token will be authorized instantly on submit
                </div>
              )}

              {paymentMethod === 'cod' && (
                <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium">
                  Pay with cash or tap-to-pay directly when your courier arrives.
                </div>
              )}
            </section>
          </div>

          {/* Right Order Summary */}
          <div className="lg:col-span-2 bg-slate-50 border-t lg:border-t-0 lg:border-l border-slate-200 p-6 flex flex-col">
            <h3 className="text-sm font-extrabold text-slate-900 mb-4">
              Order Summary ({cart.itemCount} items)
            </h3>

            <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1 mb-5">
              {cart.items.map((item) => (
                <div key={item.productId} className="flex items-center gap-2.5 text-xs">
                  <img
                    src={item.imageUrl}
                    alt={item.name}
                    className="w-10 h-10 rounded-lg object-cover bg-white border border-slate-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{item.name}</p>
                    <p className="text-slate-400">Qty {item.quantity}</p>
                  </div>
                  <span className="font-bold text-slate-900">{formatUsd(item.lineTotal)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-sm border-t border-slate-200 pt-4 mt-auto">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-900">{formatUsd(cart.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery Fee</span>
                <span className={`font-semibold ${cart.deliveryFee === 0 ? 'text-emerald-600' : 'text-slate-900'}`}>
                  {cart.deliveryFee === 0 ? 'FREE' : formatUsd(cart.deliveryFee)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Estimated Tax</span>
                <span className="font-semibold text-slate-900">{formatUsd(cart.tax)}</span>
              </div>
              <div className="pt-3 border-t border-slate-200 flex justify-between items-baseline">
                <span className="font-extrabold text-slate-900">Order Total</span>
                <span className="text-2xl font-extrabold text-emerald-700">{formatUsd(cart.total)}</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting || cart.items.length === 0}
              className="mt-5 w-full h-12 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md transition-all"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Processing Order...</span>
                </>
              ) : (
                <span>Place Order &bull; {formatUsd(cart.total)}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
