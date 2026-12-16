import React, { useMemo, useState } from 'react';
import { Search, Table2, X } from 'lucide-react';
import { Customer, Product } from '../../types/crm';
import { FieldAccess } from '../../types/crm';

/**
 * Corporate Customer Lookup:
 * - Type at least 3 characters to get live dropdown suggestions by Mikro Code, Name, VKN, or Sector.
 * - Click the Table icon on the right to open a full searchable Customer Table Modal.
 */
export const CustomerLookup: React.FC<{
  customers: Customer[];
  value: string; // customerId
  onChange: (customerId: string) => void;
  placeholder?: string;
}> = ({ customers, value, onChange, placeholder = 'Cari kodu veya unvanı yazın (en az 3 harf)...' }) => {
  const selected = customers.find((c) => c.id === value);
  const [query, setQuery] = useState(selected ? `${selected.code} — ${selected.name}` : '');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');

  // Keep input synced when value changes externally (including reset to '')
  React.useEffect(() => {
    if (!value) {
      setTimeout(() => setQuery(''), 0);
      return;
    }
    const cur = customers.find((c) => c.id === value);
    if (cur) {
      setTimeout(() => setQuery(`${cur.code} — ${cur.name}`), 0);
    }
  }, [value, customers]);

  // Close Table Modal on ESC without closing parent Modal
  React.useEffect(() => {
    if (!tableOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setTableOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [tableOpen]);

  const trimmed = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (trimmed.length < 3) return [];
    return customers.filter(
      (c) =>
        (c.code || '').toLowerCase().includes(trimmed) ||
        (c.name || '').toLowerCase().includes(trimmed) ||
        (c.taxNumber || '').toLowerCase().includes(trimmed) ||
        (c.sector || '').toLowerCase().includes(trimmed)
    );
  }, [customers, trimmed]);

  const modalMatches = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.code || '').toLowerCase().includes(q) ||
        (c.name || '').toLowerCase().includes(q) ||
        (c.taxNumber || '').toLowerCase().includes(q) ||
        (c.customerGroup || '').toLowerCase().includes(q) ||
        (c.sector || '').toLowerCase().includes(q)
    );
  }, [customers, modalSearch]);

  const handleSelect = (c: Customer) => {
    onChange(c.id);
    setQuery(`${c.code} — ${c.name}`);
    setDropdownOpen(false);
    setTableOpen(false);
  };

  return (
    <div className="relative">
      <div className="flex items-stretch">
        <input
          type="text"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onBlur={() => setTimeout(() => setDropdownOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder={placeholder}
          className="flex-1 border border-slate-300 rounded-l-md px-3 py-2 text-xs bg-white focus:outline-none focus:border-[#0056A4]"
        />
        <button
          type="button"
          onClick={() => {
            setModalSearch('');
            setTableOpen(true);
          }}
          title="Detaylı Cari Arama Tablosu"
          className="px-2.5 border border-l-0 border-slate-300 rounded-r-md bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
        >
          <Table2 className="w-4 h-4 text-[#0056A4]" />
        </button>
      </div>

      {/* 3-char Autocomplete Dropdown */}
      {dropdownOpen && trimmed.length >= 3 && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-52 overflow-y-auto">
          {matches.length === 0 ? (
            <div className="px-3 py-2.5 text-xs text-slate-400">
              &quot;{query}&quot; ile eşleşen cari bulunamadı. Detaylı arama için tablo ikonuna tıklayın.
            </div>
          ) : (
            matches.map((c) => (
              <button
                key={c.id}
                type="button"
                onMouseDown={() => handleSelect(c)}
                className="w-full text-left px-3 py-2 hover:bg-blue-50 border-b border-slate-100 last:border-0 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#0056A4]">{c.code}</span>
                  <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                    {c.customerGroup}
                  </span>
                </div>
                <div className="font-semibold text-slate-900 mt-0.5">{c.name}</div>
                <div className="text-[10px] text-slate-500">
                  VKN: {c.taxNumber} • {c.sector}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Detailed Customer Table Modal */}
      {tableOpen && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setTableOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[82vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Detaylı Cari Arama Tablosu
                </h3>
                <p className="text-[11px] text-slate-500">
                  Cari kodu, unvan, VKN, grup veya sektöre göre filtreleyip satıra tıklayarak seçin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTableOpen(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Mikro Cari Kodu (M1...), Unvan, VKN veya Sektör ara..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0056A4]"
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Mikro Kod</th>
                    <th className="py-2.5 px-4">Cari Unvanı</th>
                    <th className="py-2.5 px-4">VKN / Daire</th>
                    <th className="py-2.5 px-4">Grup</th>
                    <th className="py-2.5 px-4">Sorumluluk Mrk.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {modalMatches.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => handleSelect(c)}
                      className="hover:bg-blue-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#0056A4]">
                        {c.code}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{c.name}</td>
                      <td className="py-2.5 px-4 text-slate-600 font-mono text-[11px]">
                        {c.taxNumber}
                      </td>
                      <td className="py-2.5 px-4">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                          {c.customerGroup}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-600">{c.responsibilityCenter}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/**
 * Corporate Product Lookup:
 * - Type at least 3 characters to filter Mikro Products by SKU, Name, Category, or Power Rating.
 * - Click the Table icon on the right to open a full searchable Product Table Modal.
 */
export const ProductLookup: React.FC<{
  products: Product[];
  value: string; // productId
  onChange: (productId: string) => void;
  priceAccess?: FieldAccess;
  formatAmount?: (amountTRY: number) => string;
  placeholder?: string;
}> = ({
  products,
  value,
  onChange,
  priceAccess = 'read',
  formatAmount,
  placeholder = 'Stok kodu veya ürün adı yazın (en az 3 harf)...',
}) => {
  const selected = products.find((p) => p.id === value);
  const [query, setQuery] = useState(selected ? `${selected.sku} — ${selected.name}` : '');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [modalSearch, setModalSearch] = useState('');

  React.useEffect(() => {
    if (!value) {
      setTimeout(() => setQuery(''), 0);
      return;
    }
    const cur = products.find((p) => p.id === value);
    if (cur) {
      setTimeout(() => setQuery(`${cur.sku} — ${cur.name}`), 0);
    }
  }, [value, products]);

  // Close Table Modal on ESC without closing parent Modal
  React.useEffect(() => {
    if (!tableOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setTableOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [tableOpen]);

  const trimmed = query.trim().toLowerCase();
  const matches = useMemo(() => {
    if (trimmed.length < 3) return [];
    return products.filter(
      (p) =>
        (p.sku || '').toLowerCase().includes(trimmed) ||
        (p.name || '').toLowerCase().includes(trimmed) ||
        (p.category || '').toLowerCase().includes(trimmed) ||
        (p.powerRating || '').toLowerCase().includes(trimmed)
    );
  }, [products, trimmed]);

  const modalMatches = useMemo(() => {
    const q = modalSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        (p.sku || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.powerRating || '').toLowerCase().includes(q)
    );
  }, [products, modalSearch]);

  const handleSelect = (p: Product) => {
    onChange(p.id);
    setQuery(`${p.sku} — ${p.name}`);
    setDropdownOpen(false);
    setTableOpen(false);
  };

  return (
    <div className="relative">
      <div className="flex items-stretch">
        <input
          type="text"
          value={query}
          onFocus={() => setDropdownOpen(true)}
          onBlur={() => setTimeout(() => setDropdownOpen(false), 180)}
          onChange={(e) => {
            setQuery(e.target.value);
            setDropdownOpen(true);
          }}
          placeholder={placeholder}
          className="flex-1 border border-slate-300 rounded-l px-2.5 py-1.5 text-xs bg-white focus:outline-none focus:border-[#0056A4] min-w-0"
        />
        <button
          type="button"
          onClick={() => {
            setModalSearch('');
            setTableOpen(true);
          }}
          title="Detaylı Stok / Ürün Arama Tablosu"
          className="px-2 border border-l-0 border-slate-300 rounded-r bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors shrink-0"
        >
          <Table2 className="w-3.5 h-3.5 text-[#0056A4]" />
        </button>
      </div>

      {dropdownOpen && trimmed.length >= 3 && (
        <div className="absolute z-40 left-0 right-0 mt-1 bg-white border border-slate-200 rounded-md shadow-lg max-h-52 overflow-y-auto">
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-xs text-slate-400">
              Eşleşen stok bulunamadı. Tablo ikonundan tüm stokları arayabilirsiniz.
            </div>
          ) : (
            matches.map((p) => (
              <button
                key={p.id}
                type="button"
                onMouseDown={() => handleSelect(p)}
                className="w-full text-left px-3 py-2 hover:bg-blue-50 border-b border-slate-100 last:border-0 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[#0056A4]">{p.sku}</span>
                  <span className="text-[10px] text-emerald-700 font-semibold">
                    Stok: {p.stockQty}
                  </span>
                </div>
                <div className="font-semibold text-slate-900 mt-0.5 truncate">{p.name}</div>
                <div className="text-[10px] text-slate-500 flex justify-between mt-0.5">
                  <span>{p.category} • {p.powerRating}</span>
                  {priceAccess !== 'hidden' && formatAmount && (
                    <span className="font-semibold text-slate-700">{formatAmount(p.listPrice)}</span>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      )}

      {/* Detailed Product Table Modal */}
      {tableOpen && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setTableOpen(false);
          }}
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-lg shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[82vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Detaylı Stok / Ürün Arama Tablosu
                </h3>
                <p className="text-[11px] text-slate-500">
                  Stok kodu (TSK...), ürün adı, güç kapasitesi veya kategoriye göre arayarak seçin
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTableOpen(false)}
                className="p-1 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100 bg-slate-50">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={modalSearch}
                  onChange={(e) => setModalSearch(e.target.value)}
                  placeholder="Mikro Stok Kodu (TSK...), Ürün Adı, Kategori veya kVA ara..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0056A4]"
                />
              </div>
            </div>
            <div className="overflow-y-auto flex-1">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500 uppercase sticky top-0">
                  <tr>
                    <th className="py-2.5 px-4">Mikro Stok Kodu</th>
                    <th className="py-2.5 px-4">Ürün Adı</th>
                    <th className="py-2.5 px-4">Kategori / Güç</th>
                    <th className="py-2.5 px-4 text-right">Stok</th>
                    {priceAccess !== 'hidden' && (
                      <th className="py-2.5 px-4 text-right">Liste Fiyatı</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {modalMatches.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => handleSelect(p)}
                      className="hover:bg-blue-50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-4 font-mono font-semibold text-[#0056A4]">
                        {p.sku}
                      </td>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{p.name}</td>
                      <td className="py-2.5 px-4 text-slate-600">
                        {p.category} • {p.powerRating}
                      </td>
                      <td className="py-2.5 px-4 text-right font-semibold text-emerald-700 tabular-nums">
                        {p.stockQty} Adet
                      </td>
                      {priceAccess !== 'hidden' && (
                        <td className="py-2.5 px-4 text-right font-semibold text-slate-900 tabular-nums">
                          {formatAmount ? formatAmount(p.listPrice) : p.listPrice}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
