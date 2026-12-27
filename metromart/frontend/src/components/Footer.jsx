import { ShoppingBag, ShieldCheck, Truck, Clock } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-slate-900 text-slate-300 mt-16 border-t border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pb-10 border-b border-slate-800">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">Free Delivery Over $35</h4>
              <p className="text-xs text-slate-400 mt-0.5">Cold-packed groceries straight to your doorstep.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">Express 1-Hour Windows</h4>
              <p className="text-xs text-slate-400 mt-0.5">Choose same-day or scheduled morning drop-offs.</p>
            </div>
          </div>
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h4 className="font-bold text-white text-sm">100% Freshness Promise</h4>
              <p className="text-xs text-slate-400 mt-0.5">Hand-selected produce with instant refund guarantee.</p>
            </div>
          </div>
        </div>

        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4 text-white" />
            </div>
            <span className="text-white font-bold text-sm">MetroMart</span>
            <span>&copy; {new Date().getFullYear()} MetroMart Grocery Marketplace</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px]">
            <span className="px-2.5 py-1 rounded-full bg-slate-800 text-emerald-400 font-semibold">
              Microservices Cloud-Native Demo
            </span>
            <span>PostgreSQL &bull; Redis &bull; RabbitMQ &bull; Express &bull; React</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
