import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  Filter,
  Loader2,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { CRMState } from '../../types/crm';

export interface PorkodFilterOption {
  value: string;
  label: string;
}

export interface PorkodFilterField {
  key: string;
  label: string;
  type: 'text' | 'date' | 'select';
  placeholder?: string;
  options?: PorkodFilterOption[];
}

interface FilterLookupRow {
  id: string;
  value: string;
  col1: string;
  col2: string;
  col3: string;
  searchText: string;
}

interface FilterLookupDataset {
  headers: [string, string, string];
  rows: FilterLookupRow[];
}

function dedupeRows(rows: FilterLookupRow[]): FilterLookupRow[] {
  const seen = new Set<string>();
  const out: FilterLookupRow[] = [];
  for (const row of rows) {
    const norm = row.value.trim().toLowerCase();
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    out.push(row);
  }
  return out;
}

function buildLookupDataset(
  field: PorkodFilterField,
  barTitle: string,
  state: CRMState,
  canViewDept: (deptId: string) => boolean
): FilterLookupDataset {
  const key = field.key;
  const titleLower = barTitle.toLowerCase();

  const customers = state.customers.filter((c) => canViewDept(c.ownerDepartmentId));
  const customerById = new Map(state.customers.map((c) => [c.id, c]));
  const productById = new Map(state.products.map((p) => [p.id, p]));
  const deptById = new Map(state.departments.map((d) => [d.id, d]));

  const makeRow = (id: string, value: string, col1: string, col2: string, col3 = ''): FilterLookupRow => ({
    id,
    value,
    col1,
    col2,
    col3,
    searchText: `${value} ${col1} ${col2} ${col3}`.toLowerCase(),
  });

  // 1. Customer / Cari fields
  if (key === 'customerCode' || key === 'customer' || (key === 'code' && titleLower.includes('cari'))) {
    return {
      headers: ['Cari Kodu', 'Firma Unvanı', 'Şehir / VKN'],
      rows: dedupeRows(
        customers.map((c) => {
          const primaryCity = c.addresses?.[0]?.city || '—';
          return makeRow(c.id, c.code || c.name, c.code || '—', c.name, `${primaryCity}${c.taxNumber ? ` · ${c.taxNumber}` : ''}`);
        })
      ),
    };
  }

  if (key === 'customerName' || (key === 'name' && titleLower.includes('cari'))) {
    return {
      headers: ['Firma Unvanı', 'Cari Kodu', 'Şehir / Sektör'],
      rows: dedupeRows(
        customers.map((c) => {
          const primaryCity = c.addresses?.[0]?.city || '—';
          return makeRow(c.id, c.name, c.name, c.code || '—', `${primaryCity}${c.sector ? ` · ${c.sector}` : ''}`);
        })
      ),
    };
  }

  if (key === 'taxNumber') {
    return {
      headers: ['VKN / TCKN', 'Firma Unvanı', 'Cari Kodu'],
      rows: dedupeRows(
        customers
          .filter((c) => c.taxNumber)
          .map((c) => makeRow(c.id, c.taxNumber, c.taxNumber, c.name, c.code))
      ),
    };
  }

  // 2. Customer Addresses & Geography
  if (key === 'label' || key === 'text') {
    const rows: FilterLookupRow[] = [];
    for (const c of customers) {
      for (const a of c.addresses ?? []) {
        const val = key === 'label' ? a.label : a.fullAddress || a.contactName || a.label;
        rows.push(
          makeRow(
            `${c.id}-${a.id}`,
            val,
            a.label || 'Adres',
            c.name,
            `${a.city || '—'}${a.district ? ` / ${a.district}` : ''}`
          )
        );
      }
    }
    return { headers: ['Adres / Şube', 'Cari Unvanı', 'İl / İlçe'], rows: dedupeRows(rows) };
  }

  if (key === 'city') {
    const cityCounts = new Map<string, number>();
    for (const c of customers) {
      for (const a of c.addresses ?? []) {
        if (a.city) cityCounts.set(a.city, (cityCounts.get(a.city) ?? 0) + 1);
      }
    }
    return {
      headers: ['Şehir (İl)', 'Kayıt Sayısı', 'Kapsam'],
      rows: Array.from(cityCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([city, count]) => makeRow(city, city, city, `${count} kayıt`, 'Cari / Sevk Adresi')),
    };
  }

  if (key === 'district') {
    const rows: FilterLookupRow[] = [];
    for (const c of customers) {
      for (const a of c.addresses ?? []) {
        if (a.district) {
          rows.push(makeRow(`${a.city}-${a.district}`, a.district, a.district, a.city || '—', c.name));
        }
      }
    }
    return { headers: ['İlçe', 'İl', 'Örnek Cari'], rows: dedupeRows(rows) };
  }

  if (key === 'sector') {
    const counts = new Map<string, number>();
    for (const c of customers) {
      if (c.sector) counts.set(c.sector, (counts.get(c.sector) ?? 0) + 1);
    }
    for (const opp of state.opportunities) {
      if (opp.sectorGroup) counts.set(opp.sectorGroup, (counts.get(opp.sectorGroup) ?? 0) + 1);
    }
    return {
      headers: ['Sektör', 'Kayıt Sayısı', 'Tür'],
      rows: Array.from(counts.entries()).map(([sec, cnt]) =>
        makeRow(sec, sec, sec, `${cnt} kayıt`, 'Sektör Grubu')
      ),
    };
  }

  // 3. Products / Stock
  if (key === 'sku' || (key === 'name' && titleLower.includes('stok'))) {
    return {
      headers: key === 'sku' ? ['Stok Kodu', 'Ürün Adı', 'Kategori / Stok'] : ['Ürün Adı', 'Stok Kodu', 'Kategori / Stok'],
      rows: dedupeRows(
        state.products.map((p) =>
          makeRow(
            p.id,
            key === 'sku' ? p.sku : p.name,
            key === 'sku' ? p.sku : p.name,
            key === 'sku' ? p.name : p.sku,
            `${p.category} · ${p.stockQty} Adet`
          )
        )
      ),
    };
  }

  // 4. Users / Sales Reps / Technicians / Responsibles
  if (key === 'salesRepCode') {
    return {
      headers: ['Sorumlu Kodu', 'Personel Adı', 'Unvan / Departman'],
      rows: dedupeRows(
        state.users
          .filter((u) => u.salesRepCode)
          .map((u) =>
            makeRow(
              u.id,
              u.salesRepCode!,
              u.salesRepCode!,
              u.name,
              `${u.title || '—'} · ${deptById.get(u.departmentId)?.code ?? ''}`
            )
          )
      ),
    };
  }

  if (key === 'ownerName' || key === 'assignedTo' || key === 'engineerName' || key === 'responsibleName') {
    return {
      headers: ['Personel Adı', 'Sorumlu Kodu', 'Unvan / Departman'],
      rows: dedupeRows(
        state.users.map((u) =>
          makeRow(
            u.id,
            u.name,
            u.name,
            u.salesRepCode || '—',
            `${u.title || '—'} · ${deptById.get(u.departmentId)?.code ?? ''}`
          )
        )
      ),
    };
  }

  // 5. Quotes & Orders (seri, sira, belgeNo, quoteSeri, quoteSira, projectCode)
  if (key === 'quoteSeri' || (key === 'seri' && titleLower.includes('teklif'))) {
    const quotes = state.quotes.filter((q) => canViewDept(q.ownerDepartmentId));
    return {
      headers: ['Teklif Serisi', 'Örnek Teklif No', 'Cari'],
      rows: dedupeRows(
        quotes.map((q) => {
          const seri = q.porkodSeri || q.quoteNo.split('-')[0] || q.quoteNo;
          return makeRow(q.id, seri, seri, q.quoteNo, customerById.get(q.customerId)?.name ?? '—');
        })
      ),
    };
  }

  if (key === 'quoteSira' || (key === 'sira' && titleLower.includes('teklif'))) {
    const quotes = state.quotes.filter((q) => canViewDept(q.ownerDepartmentId));
    return {
      headers: ['Teklif Sıra No', 'Teklif No', 'Cari / Durum'],
      rows: dedupeRows(
        quotes.map((q) => {
          const sira = q.porkodSira || q.quoteNo;
          return makeRow(
            q.id,
            sira,
            sira,
            q.quoteNo,
            `${customerById.get(q.customerId)?.name ?? '—'} · ${q.status}`
          );
        })
      ),
    };
  }

  if (key === 'seri' && titleLower.includes('sipariş')) {
    const orders = state.orders.filter((o) => canViewDept(o.ownerDepartmentId));
    return {
      headers: ['Sipariş Serisi', 'Örnek Sipariş No', 'Cari'],
      rows: dedupeRows(
        orders.map((o) => {
          const seri = o.porkodSeri || o.orderNo.split('-')[0] || o.orderNo;
          return makeRow(o.id, seri, seri, o.orderNo, customerById.get(o.customerId)?.name ?? '—');
        })
      ),
    };
  }

  if (key === 'sira' && titleLower.includes('sipariş')) {
    const orders = state.orders.filter((o) => canViewDept(o.ownerDepartmentId));
    return {
      headers: ['Sipariş Sıra No', 'Sipariş No', 'Cari / Durum'],
      rows: dedupeRows(
        orders.map((o) => {
          const sira = o.porkodSira || o.orderNo;
          return makeRow(
            o.id,
            sira,
            sira,
            o.orderNo,
            `${customerById.get(o.customerId)?.name ?? '—'} · ${o.status}`
          );
        })
      ),
    };
  }

  if (key === 'belgeNo') {
    if (titleLower.includes('sipariş')) {
      const orders = state.orders.filter((o) => canViewDept(o.ownerDepartmentId));
      return {
        headers: ['Sipariş No', 'Cari Unvanı', 'Tarih / Durum'],
        rows: dedupeRows(
          orders.map((o) =>
            makeRow(o.id, o.orderNo, o.orderNo, customerById.get(o.customerId)?.name ?? '—', `${o.orderDate} · ${o.status}`)
          )
        ),
      };
    }
    const quotes = state.quotes.filter((q) => canViewDept(q.ownerDepartmentId));
    return {
      headers: ['Teklif No', 'Cari Unvanı', 'Tarih / Durum'],
      rows: dedupeRows(
        quotes.map((q) =>
          makeRow(q.id, q.quoteNo, q.quoteNo, customerById.get(q.customerId)?.name ?? '—', `${q.issueDate} · ${q.status}`)
        )
      ),
    };
  }

  if (key === 'projectCode') {
    const quotes = state.quotes.filter((q) => canViewDept(q.ownerDepartmentId) && q.projectCode);
    return {
      headers: ['Proje Kodu', 'Teklif No', 'Cari'],
      rows: dedupeRows(
        quotes.map((q) =>
          makeRow(q.id, q.projectCode, q.projectCode, q.quoteNo, customerById.get(q.customerId)?.name ?? '—')
        )
      ),
    };
  }

  // 6. Opportunities
  if (key === 'code' && titleLower.includes('fırsat')) {
    return {
      headers: ['Fırsat Kodu', 'Fırsat Başlığı', 'Cari / Durum'],
      rows: dedupeRows(
        state.opportunities.map((o) =>
          makeRow(o.id, o.code, o.code, o.title, `${customerById.get(o.customerId)?.name ?? '—'} · ${o.status}`)
        )
      ),
    };
  }

  if (key === 'source') {
    return {
      headers: ['Fırsat Kaynağı', 'Örnek Fırsat', 'Sorumlu'],
      rows: dedupeRows(state.opportunities.map((o) => makeRow(o.id, o.source, o.source, o.title, o.ownerName))),
    };
  }

  // 7. Preparation
  if (key === 'formNo') {
    const preps = state.preparations.filter((p) => canViewDept(p.ownerDepartmentId));
    return {
      headers: ['Form No', 'Cari / Sipariş', 'Durum / Termin'],
      rows: dedupeRows(
        preps.map((p) =>
          makeRow(
            p.id,
            p.formNo,
            p.formNo,
            `${customerById.get(p.customerId)?.name ?? '—'}${p.orderRef ? ` (${p.orderRef})` : ''}`,
            `${p.status} · ${p.targetDate || '—'}`
          )
        )
      ),
    };
  }

  // 8. Shipments
  if (key === 'docNo' && titleLower.includes('sevkiyat')) {
    const ships = state.shipments.filter((s) => canViewDept(s.ownerDepartmentId));
    return {
      headers: ['Sevkiyat / İrsaliye No', 'Cari Unvanı', 'Durum / Tarih'],
      rows: dedupeRows(
        ships.map((s) =>
          makeRow(
            s.id,
            s.shipmentNo,
            `${s.shipmentNo}${s.waybillNo ? ` / ${s.waybillNo}` : ''}`,
            customerById.get(s.customerId)?.name ?? '—',
            `${s.status} · ${s.dispatchDate}`
          )
        )
      ),
    };
  }

  if (key === 'carrier') {
    const ships = state.shipments.filter((s) => canViewDept(s.ownerDepartmentId));
    return {
      headers: ['Nakliye / Kargo', 'Plaka', 'Son Sevkiyat'],
      rows: dedupeRows(
        ships
          .filter((s) => s.carrier || s.vehiclePlate)
          .map((s) => makeRow(s.id, s.carrier || s.vehiclePlate, s.carrier || '—', s.vehiclePlate || '—', s.shipmentNo))
      ),
    };
  }

  // 9. Devices & Serial Numbers
  if (key === 'serialNo') {
    const rows: FilterLookupRow[] = [];
    for (const d of state.devices) {
      const warrantyText = d.noWarranty ? 'Garantisiz' : `Bitiş: ${d.warrantyEndDate}`;
      rows.push(
        makeRow(
          d.id,
          d.serialNo,
          d.serialNo,
          productById.get(d.productId)?.name ?? 'Cihaz',
          `${customerById.get(d.customerId)?.name ?? '—'} · ${warrantyText}`
        )
      );
    }
    for (const st of state.startups.filter((x) => canViewDept(x.ownerDepartmentId))) {
      for (const sn of st.serialNumbers) {
        rows.push(
          makeRow(
            `${st.id}-${sn}`,
            sn,
            sn,
            st.startupNo,
            (st.customerId ? customerById.get(st.customerId)?.name : undefined) ?? st.externalCustomerName ?? '—'
          )
        );
      }
    }
    return { headers: ['Seri No', 'Ürün / İş Emri', 'Cari / Durum'], rows: dedupeRows(rows) };
  }

  if (key === 'docNo' && titleLower.includes('cihaz')) {
    return {
      headers: ['Fatura / İrsaliye No', 'Cihaz Seri No', 'Cari'],
      rows: dedupeRows(
        state.devices
          .filter((d) => d.linkedInvoiceNo || d.linkedWaybillNo)
          .map((d) =>
            makeRow(
              d.id,
              d.linkedInvoiceNo || d.linkedWaybillNo || '',
              d.linkedInvoiceNo || d.linkedWaybillNo || '—',
              d.serialNo,
              customerById.get(d.customerId)?.name ?? '—'
            )
          )
      ),
    };
  }

  // 10. Startup / Technical Service
  if (key === 'trackingNo') {
    const startups = state.startups.filter((s) => canViewDept(s.ownerDepartmentId));
    return {
      headers: ['İş Emri No', 'Cari / Servis Tipi', 'Durum / Tarih'],
      rows: dedupeRows(
        startups.map((s) =>
          makeRow(
            s.id,
            s.startupNo,
            s.startupNo,
            `${(s.customerId ? customerById.get(s.customerId)?.name : undefined) ?? s.externalCustomerName ?? '—'}${s.serviceType ? ` · ${s.serviceType}` : ''}`,
            `${s.status}${s.commissionDate ? ` · ${s.commissionDate}` : ''}`
          )
        )
      ),
    };
  }

  // 11. Maintenance
  if (key === 'quoteNo') {
    const maints = state.maintenanceQuotes.filter((m) => canViewDept(m.ownerDepartmentId));
    return {
      headers: ['Bakım Teklif No', 'Cari Unvanı', 'SLA / Durum'],
      rows: dedupeRows(
        maints.map((m) =>
          makeRow(m.id, m.quoteNo, m.quoteNo, customerById.get(m.customerId)?.name ?? '—', `${m.slaTier} · ${m.status}`)
        )
      ),
    };
  }

  if (key === 'slaTier') {
    const maints = state.maintenanceQuotes.filter((m) => canViewDept(m.ownerDepartmentId));
    return {
      headers: ['SLA Seviyesi', 'Örnek Teklif', 'Durum'],
      rows: dedupeRows(maints.map((m) => makeRow(m.id, m.slaTier, m.slaTier, m.quoteNo, m.status))),
    };
  }

  // 12. Invoices
  if (key === 'invoiceNo') {
    const invs = state.invoices.filter((i) => canViewDept(i.ownerDepartmentId));
    return {
      headers: ['Fatura No', 'Cari Unvanı', 'Tarih / Durum'],
      rows: dedupeRows(
        invs.map((i) =>
          makeRow(i.id, i.invoiceNo, i.invoiceNo, customerById.get(i.customerId)?.name ?? '—', `${i.issueDate} · ${i.status}`)
        )
      ),
    };
  }

  // 13. Warehouse Transfers
  if (key === 'transferNo') {
    return {
      headers: ['Transfer No', 'Depo Güzergahı', 'Tarih / Sorumlu'],
      rows: dedupeRows(
        state.warehouseTransfers.map((t) =>
          makeRow(t.id, t.transferNo, t.transferNo, `${t.sourceWarehouse} → ${t.targetWarehouse}`, `${t.date} · ${t.responsibleName}`)
        )
      ),
    };
  }

  // 14. Audit Logs / Generic fallback
  return {
    headers: ['Kullanıcı', 'Modül / İşlem', 'Hedef Kayıt'],
    rows: dedupeRows(
      state.auditLogs.slice(0, 120).map((log) =>
        makeRow(log.id, log.entityRef || log.userName, log.userName, `${log.module} · ${log.action}`, log.entityRef)
      )
    ),
  };
}

interface PorkodFilterBarProps {
  title: string;
  fields: PorkodFilterField[];
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onSearch: () => void;
  onReset: () => void;
  loading?: boolean;
  hasSearched: boolean;
  resultCount?: number;
  totalInDb?: number;
  sourceLabel?: string;
  porkodLive?: boolean;
  warningText?: string | null;
  helperText?: string;
  onExport?: () => void;
  hasMore?: boolean;
  loadingMore?: boolean;
  onLoadMore?: () => void;
}

export const PorkodFilterBar: React.FC<PorkodFilterBarProps> = ({
  title,
  fields,
  values,
  onChange,
  onSearch,
  onReset,
  loading = false,
  hasSearched,
  resultCount = 0,
  totalInDb,
  sourceLabel,
  porkodLive = false,
  warningText,
  helperText = 'Kayıtlar Ara butonuna tıklandığında getirilir. 3 karakter yazınca öneriler açılır veya yandaki tablo simgesinden seçebilirsiniz.',
  onExport,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) => {
  const { state, canViewDept } = useCRM();
  const [collapsed, setCollapsed] = useState(false);
  const [focusedFieldKey, setFocusedFieldKey] = useState<string | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const [tableModalField, setTableModalField] = useState<PorkodFilterField | null>(null);
  const [tableQuery, setTableQuery] = useState('');
  const [localSearching, setLocalSearching] = useState(false);
  const searchPulseTimerRef = useRef<number | null>(null);
  const tableSearchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (searchPulseTimerRef.current !== null) {
        window.clearTimeout(searchPulseTimerRef.current);
      }
    };
  }, []);

  const isSearching = loading || localSearching;

  const datasetsByKey = useMemo(() => {
    const map: Record<string, FilterLookupDataset> = {};
    for (const field of fields) {
      if (field.type === 'text') {
        map[field.key] = buildLookupDataset(field, title, state, canViewDept);
      }
    }
    return map;
  }, [fields, title, state, canViewDept]);

  useEffect(() => {
    if (!tableModalField) return;
    setTimeout(() => tableSearchInputRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setTableModalField(null);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tableModalField]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFocusedFieldKey(null);
    if (searchPulseTimerRef.current !== null) {
      window.clearTimeout(searchPulseTimerRef.current);
    }
    setLocalSearching(true);
    searchPulseTimerRef.current = window.setTimeout(() => {
      setLocalSearching(false);
      searchPulseTimerRef.current = null;
    }, 320);
    onSearch();
  };

  const activeTableDataset = tableModalField ? datasetsByKey[tableModalField.key] : null;
  const filteredTableRows = useMemo(() => {
    if (!activeTableDataset) return [];
    const q = tableQuery.trim().toLowerCase();
    if (!q) return activeTableDataset.rows;
    return activeTableDataset.rows.filter((r) => r.searchText.includes(q));
  }, [activeTableDataset, tableQuery]);

  return (
    <>
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs mb-4">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="inline-flex items-center gap-2 text-xs font-bold text-[#0B1F3A] hover:text-[#0056A4]"
          >
            <Filter className="w-3.5 h-3.5 text-[#0056A4]" />
            <span>{title}</span>
            {collapsed ? (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          <div className="flex items-center gap-2 text-[11px]">
            {porkodLive && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                <Database className="w-3 h-3" />
                {sourceLabel || 'Canlı Sorgu'}
              </span>
            )}
            {hasSearched ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-[#0056A4] border border-blue-200 font-semibold tabular-nums">
                {resultCount} Kayıt
                {typeof totalInDb === 'number' && totalInDb > resultCount
                  ? ` / Toplam ${totalInDb}`
                  : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                Sorgu Bekleniyor
              </span>
            )}
            {hasSearched && hasMore && onLoadMore && (
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white text-[#0056A4] border border-blue-200 font-semibold hover:bg-blue-50 disabled:opacity-60"
              >
                {loadingMore && <Loader2 className="w-3 h-3 animate-spin" />}
                {loadingMore ? 'Yükleniyor...' : 'Daha Fazla Yükle'}
              </button>
            )}
            {hasSearched && onExport && resultCount > 0 && (
              <button
                type="button"
                onClick={onExport}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white text-emerald-700 border border-emerald-300 font-semibold hover:bg-emerald-50 transition-colors"
              >
                <Download className="w-3 h-3" />
                Excel / CSV
              </button>
            )}
          </div>
        </div>

        {!collapsed && (
          <form onSubmit={handleSubmit} className="p-3.5 space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
              {fields.map((field) => {
                const rawVal = values[field.key] ?? '';
                const dataset = field.type === 'text' ? datasetsByKey[field.key] : undefined;
                const trimmed = rawVal.trim().toLowerCase();
                const showSuggestions =
                  field.type === 'text' &&
                  focusedFieldKey === field.key &&
                  trimmed.length >= 3 &&
                  Boolean(dataset);
                const suggestions = showSuggestions
                  ? dataset!.rows.filter((r) => r.searchText.includes(trimmed)).slice(0, 10)
                  : [];

                return (
                  <div key={field.key} className="relative">
                    <label className="block text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
                      {field.label}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        value={rawVal}
                        onChange={(e) => onChange(field.key, e.target.value)}
                        className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0056A4]"
                      >
                        {(field.options ?? []).map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    ) : field.type === 'date' ? (
                      <input
                        type="date"
                        value={rawVal}
                        onChange={(e) => onChange(field.key, e.target.value)}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0056A4]"
                      />
                    ) : (
                      <div className="flex items-stretch">
                        <input
                          type="text"
                          value={rawVal}
                          onFocus={() => {
                            setFocusedFieldKey(field.key);
                            setHighlightedIdx(0);
                          }}
                          onBlur={() => {
                            setTimeout(() => {
                              setFocusedFieldKey((prev) => (prev === field.key ? null : prev));
                            }, 160);
                          }}
                          onChange={(e) => {
                            onChange(field.key, e.target.value);
                            setFocusedFieldKey(field.key);
                            setHighlightedIdx(0);
                          }}
                          onKeyDown={(e) => {
                            if (!showSuggestions || suggestions.length === 0) return;
                            if (e.key === 'ArrowDown') {
                              e.preventDefault();
                              setHighlightedIdx((i) => (i + 1) % suggestions.length);
                            } else if (e.key === 'ArrowUp') {
                              e.preventDefault();
                              setHighlightedIdx((i) => (i - 1 + suggestions.length) % suggestions.length);
                            } else if (e.key === 'Enter' && suggestions[highlightedIdx]) {
                              e.preventDefault();
                              onChange(field.key, suggestions[highlightedIdx].value);
                              setFocusedFieldKey(null);
                            } else if (e.key === 'Escape') {
                              setFocusedFieldKey(null);
                            }
                          }}
                          placeholder={field.placeholder}
                          className="min-w-0 flex-1 border border-r-0 border-slate-300 rounded-l px-2.5 py-1.5 bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0056A4]"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setTableQuery('');
                            setTableModalField(field);
                          }}
                          title={`${field.label} — Tablodan Listele ve Seç`}
                          aria-label={`${field.label} tablodan seç`}
                          className="shrink-0 inline-flex items-center justify-center px-2 border border-slate-300 rounded-r bg-slate-50 text-slate-600 hover:bg-blue-50 hover:text-[#0056A4] hover:border-[#0056A4] transition-colors"
                        >
                          <Table2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {/* 3+ Character Autocomplete Suggestions */}
                    {showSuggestions && (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-md shadow-xl z-40 max-h-60 overflow-y-auto divide-y divide-slate-100">
                        {suggestions.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-slate-400">
                            Eşleşen öneri bulunamadı.
                          </div>
                        ) : (
                          suggestions.map((row, idx) => (
                            <button
                              key={row.id}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                onChange(field.key, row.value);
                                setFocusedFieldKey(null);
                              }}
                              className={`w-full px-2.5 py-1.5 text-left transition-colors ${idx === highlightedIdx
                                  ? 'bg-blue-50 text-[#0B1F3A]'
                                  : 'hover:bg-slate-50 text-slate-800'
                                }`}
                            >
                              <div className="text-[11px] font-semibold truncate">{row.col1}</div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {row.col2}
                                {row.col3 ? ` · ${row.col3}` : ''}
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="text-[11px] text-slate-500">
                {isSearching ? (
                  <span className="inline-flex items-center gap-1.5 text-[#0056A4] font-semibold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Kayıtlar sorgulanıyor...
                  </span>
                ) : warningText ? (
                  <span className="text-amber-700 font-medium">{warningText}</span>
                ) : hasSearched && resultCount === 0 ? (
                  <span className="text-amber-700 font-medium">
                    Sorgu tamamlandı — kriterlere uyan kayıt bulunamadı (0).
                  </span>
                ) : (
                  <span>{helperText}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onReset}
                  disabled={isSearching}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-60"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Temizle
                </button>
                <button
                  type="submit"
                  disabled={isSearching}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-md bg-[#0056A4] text-white font-semibold hover:bg-[#004485] shadow-2xs disabled:opacity-60"
                >
                  {isSearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  {isSearching ? 'Sorgulanıyor...' : 'Ara'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Instant Pre-Loaded Lookup Table Popup */}
      {tableModalField &&
        activeTableDataset &&
        createPortal(
          <div
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setTableModalField(null);
            }}
            className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div className="bg-white border border-slate-200 rounded-lg shadow-2xl w-full max-w-3xl max-h-[82vh] flex flex-col overflow-hidden">
              <div className="px-4 py-3 bg-[#0B1F3A] text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Table2 className="w-4 h-4 text-sky-300 shrink-0" />
                  <h3 className="text-sm font-bold truncate">
                    {tableModalField.label} — Kayıt Seçimi ({filteredTableRows.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setTableModalField(null)}
                  aria-label="Kapat"
                  className="p-1 rounded hover:bg-white/10 text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={tableSearchInputRef}
                    type="text"
                    value={tableQuery}
                    onChange={(e) => setTableQuery(e.target.value)}
                    placeholder="Tablo içinde anlık ara..."
                    className="w-full pl-8 pr-7 py-1.5 border border-slate-300 rounded bg-white text-xs text-slate-800 focus:outline-none focus:border-[#0056A4]"
                  />
                  {tableQuery && (
                    <button
                      type="button"
                      onClick={() => setTableQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto">
                {filteredTableRows.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-400">
                    Kayıt bulunamadı.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-[10px] uppercase text-slate-600 font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">{activeTableDataset.headers[0]}</th>
                        <th className="py-2.5 px-3">{activeTableDataset.headers[1]}</th>
                        <th className="py-2.5 px-3">{activeTableDataset.headers[2]}</th>
                        <th className="py-2.5 px-3 text-right w-20">Seçim</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredTableRows.slice(0, 200).map((row) => (
                        <tr
                          key={row.id}
                          onClick={() => {
                            onChange(tableModalField.key, row.value);
                            setTableModalField(null);
                          }}
                          className="hover:bg-blue-50/70 cursor-pointer transition-colors"
                        >
                          <td className="py-2 px-3 font-semibold text-slate-900">{row.col1}</td>
                          <td className="py-2 px-3 text-slate-700">{row.col2}</td>
                          <td className="py-2 px-3 text-slate-500">{row.col3}</td>
                          <td className="py-2 px-3 text-right">
                            <span className="inline-block px-2 py-0.5 rounded bg-[#0056A4] text-white text-[10px] font-semibold">
                              Seç
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};

export const FilterIdleState: React.FC<{
  title: string;
  description?: string;
  onSearch: () => void;
  loading?: boolean;
}> = ({ title, description, onSearch, loading = false }) => {
  const [localSearching, setLocalSearching] = useState(false);
  const timerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);
  const isSearching = loading || localSearching;
  const handlePromptSearch = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setLocalSearching(true);
    timerRef.current = window.setTimeout(() => {
      setLocalSearching(false);
      timerRef.current = null;
    }, 320);
    onSearch();
  };
  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-2xs py-12 px-6 text-center">
      <div className="w-11 h-11 rounded-full bg-blue-50 text-[#0056A4] flex items-center justify-center mx-auto mb-3">
        {isSearching ? <Loader2 className="w-5 h-5 animate-spin" /> : <Search className="w-5 h-5" />}
      </div>
      <h3 className="text-sm font-bold text-slate-800">{title}</h3>
      <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
        {description ||
          'Sayfanın kasmaması için kayıtlar otomatik yüklenmez. Yukarıdaki filtreleri doldurup Ara butonuna tıklayarak ilgili kayıtları çağırabilirsiniz.'}
      </p>
      <button
        type="button"
        onClick={handlePromptSearch}
        disabled={isSearching}
        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-[#0056A4] text-white text-xs font-semibold hover:bg-[#004485] disabled:opacity-60"
      >
        {isSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
        {isSearching ? 'Sorgulanıyor...' : 'Ara ve Kayıtları Getir'}
      </button>
    </div>
  );
};
