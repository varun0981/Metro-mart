import {
  LayoutGrid,
  Leaf,
  Apple,
  Candy,
  Milk,
  Croissant,
  CupSoda,
  Wheat,
  Cookie,
  Utensils,
  Home,
} from 'lucide-react';

const ICON_MAP = {
  leaf: Leaf,
  apple: Apple,
  candy: Candy,
  milk: Milk,
  croissant: Croissant,
  'cup-soda': CupSoda,
  wheat: Wheat,
  cookie: Cookie,
  utensils: Utensils,
  home: Home,
};

export default function CategoryBar({ categories, selectedCategory, onSelect, totalCount }) {
  return (
    <div className="sticky top-[92px] z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            onClick={() => onSelect('all')}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-all border ${
              selectedCategory === 'all'
                ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>All Aisles</span>
            {totalCount > 0 && (
              <span
                className={`text-xs px-1.5 py-0.5 rounded-full ${
                  selectedCategory === 'all' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-600'
                }`}
              >
                {totalCount}
              </span>
            )}
          </button>

          {categories.map((cat) => {
            const Icon = ICON_MAP[cat.icon] || Leaf;
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                onClick={() => onSelect(cat.slug)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-sm font-semibold whitespace-nowrap shrink-0 transition-all border ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{cat.name}</span>
                <span
                  className={`text-xs px-1.5 py-0.5 rounded-full ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cat.productCount}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
