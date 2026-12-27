import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  Receipt,
  MapPin,
  RefreshCw,
  Bell,
  ChevronRight,
} from 'lucide-react';
import { api, formatUsd } from '../api/client';
import { useToast } from '../context/ToastContext';

const STEPS = [
  { key: 'Pending', label: 'Pending', Icon: Clock },
  { key: 'Packed', label: 'Packed', Icon: Package },
  { key: 'Out for Delivery', label: 'Out for Delivery', Icon: Truck },
  { key: 'Delivered', label: 'Delivered', Icon: CheckCircle2 },
];

export default function OrdersView({ onBack }) {
  const [orders, setOrders] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [loading, setLoading] = useState(true);
  const [advancingId, setAdvancingId] = useState(null);
  const { showToast } = useToast();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [orderData, notifData] = await Promise.all([
        api.getOrders(),
        api.getNotifications().catch(() => ({ notifications: [] })),
      ]);
      setOrders(orderData.orders || []);
      setNotifications(notifData.notifications || []);
    } catch (err) {
      showToast(err.message || 'Failed to load orders', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAdvance = async (orderId) => {
    setAdvancingId(orderId);
    try {
      const res = await api.advanceOrderStatus(orderId);
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      showToast(`Order moved to "${res.order.status}"`, 'info');
      setTimeout(() => {
        api.getNotifications().then((d) => setNotifications(d.notifications || [])).catch(() => {});
      }, 400);
    } catch (err) {
      showToast(err.message || 'Could not update order status', 'error');
    } finally {
      setAdvancingId(null);
    }
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700 hover:text-emerald-800 mb-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Storefront
          </button>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">Your Orders</h1>
          <p className="text-sm text-slate-500">Live status tracking powered by RabbitMQ events</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowNotifs((s) => !s)}
            className="h-10 px-4 rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 flex items-center gap-2"
          >
            <Bell className="w-4 h-4 text-emerald-600" />
            <span>Worker Alerts ({notifications.length})</span>
          </button>
          <button
            onClick={loadData}
            className="h-10 w-10 rounded-full border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Simulated notification-worker log panel */}
      {showNotifs && (
        <div className="mb-6 bg-slate-900 text-slate-100 rounded-2xl p-5 border border-slate-800 animate-fade-in-up">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Bell className="w-4 h-4 text-emerald-400" />
              Recent notification-worker Events (RabbitMQ)
            </h3>
            <span className="text-[11px] font-mono text-emerald-400">order.created &bull; payment.completed</span>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400">No events processed yet. Place an order to watch async notifications appear here.</p>
          ) : (
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {notifications.slice(0, 10).map((n) => (
                <div key={n.id} className="p-3 rounded-xl bg-slate-800/80 border border-slate-700/60 text-xs">
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="font-bold text-emerald-300">{n.subject}</span>
                    <span className="text-[10px] font-mono text-slate-400">{n.queue}</span>
                  </div>
                  <p className="text-slate-300">{n.message}</p>
                  <p className="text-[10px] text-slate-500 mt-1">
                    To: {n.recipient} &bull; {new Date(n.processedAt).toLocaleTimeString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="h-52 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <div className="w-16 h-16 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-4">
            <Package className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-extrabold text-slate-900">No orders yet</h3>
          <p className="text-sm text-slate-500 mt-1 mb-5">
            Once you check out, your order receipts and delivery progress will show up here.
          </p>
          <button
            onClick={onBack}
            className="px-6 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm"
          >
            Start Shopping
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const stepIndex = Math.max(0, STEPS.findIndex((s) => s.key === order.status));
            const isDelivered = order.status === 'Delivered';

            return (
              <div key={order.id} className="bg-white rounded-3xl border border-slate-200 shadow-card overflow-hidden">
                {/* Order header */}
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-400">Order</p>
                      <p className="text-sm font-extrabold text-slate-900">{order.orderNumber}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-400">Placed</p>
                      <p className="text-sm font-semibold text-slate-700">
                        {new Date(order.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-semibold uppercase text-slate-400">Total</p>
                      <p className="text-sm font-extrabold text-emerald-700">{formatUsd(order.total)}</p>
                    </div>
                    {order.receiptNumber && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase text-slate-400 flex items-center gap-1">
                          <Receipt className="w-3 h-3" /> Receipt
                        </p>
                        <p className="text-xs font-mono font-bold text-slate-600">{order.receiptNumber}</p>
                      </div>
                    )}
                  </div>

                  {!isDelivered ? (
                    <button
                      disabled={advancingId === order.id}
                      onClick={() => handleAdvance(order.id)}
                      className="h-9 px-3.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <span>{advancingId === order.id ? 'Updating...' : 'Advance Status (Demo)'}</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold bg-emerald-600 text-white px-3 py-1 rounded-full">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Delivered
                    </span>
                  )}
                </div>

                {/* Progress Timeline */}
                <div className="px-6 py-5 border-b border-slate-100">
                  <div className="grid grid-cols-4 gap-2 relative">
                    <div className="hidden sm:block absolute top-4 left-[12.5%] right-[12.5%] h-1 bg-slate-200 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-600 transition-all duration-500"
                        style={{ width: `${(stepIndex / (STEPS.length - 1)) * 100}%` }}
                      />
                    </div>
                    {STEPS.map(({ key, label, Icon }, idx) => {
                      const done = idx <= stepIndex;
                      return (
                        <div key={key} className="relative z-10 flex flex-col items-center text-center">
                          <div
                            className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition-colors ${
                              done
                                ? 'bg-emerald-600 border-emerald-600 text-white'
                                : 'bg-white border-slate-200 text-slate-400'
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <span
                            className={`mt-1.5 text-[11px] sm:text-xs font-bold ${
                              done ? 'text-emerald-800' : 'text-slate-400'
                            }`}
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Items + Address */}
                <div className="px-6 py-4 grid grid-cols-1 md:grid-cols-3 gap-5">
                  <div className="md:col-span-2 flex flex-wrap gap-3">
                    {order.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center gap-2.5 pr-3 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-12 h-12 rounded-xl object-cover shrink-0"
                        />
                        <div className="py-1.5">
                          <p className="text-xs font-bold text-slate-800 line-clamp-1">{item.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {item.quantity} &times; {formatUsd(item.unitPrice)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="text-xs text-slate-600 space-y-1.5 md:border-l md:border-slate-100 md:pl-5">
                    <p className="font-bold text-slate-900 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      Delivery Details
                    </p>
                    <p>
                      {order.deliveryAddress?.street}
                      {order.deliveryAddress?.aptSuite ? `, ${order.deliveryAddress.aptSuite}` : ''}
                    </p>
                    <p>
                      {order.deliveryAddress?.city}, {order.deliveryAddress?.state} {order.deliveryAddress?.zipCode}
                    </p>
                    <p className="text-emerald-700 font-semibold">{order.deliveryWindow}</p>
                    <p className="text-slate-400">Paid via {order.paymentDisplay || order.paymentMethod}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </main>
  );
}
