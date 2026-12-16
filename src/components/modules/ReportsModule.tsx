import React, { useMemo, useState } from 'react';
import { AccessDeniedBanner, PageHeader } from '../ui/CorporateUI';
import { useCRM } from '../../context/CRMContext';
import { exportToCsv } from '../../utils/exportCsv';
import { calcLineTotals } from '../../utils/permissions';
import { getLastMonthDateRange } from '../../utils/dateRange';

type ReportKey = 'sales' | 'people' | 'risk' | 'stock' | 'warranty' | 'service';
type ReportRow = Record<string, string | number>;
const REPORTS: { id: ReportKey; label: string }[] = [
  { id: 'sales', label: 'Satış & Teklif Dönüşüm' },
  { id: 'people', label: 'Plasiyer & Teknisyen Performansı' },
  { id: 'risk', label: 'Cari Risk & Alacak Yaşlandırma' },
  { id: 'stock', label: 'Depo & Stok Değerleme' },
  { id: 'warranty', label: 'Garanti Bitiş & Bakım Yenileme' },
  { id: 'service', label: 'Teknik Servis Hakediş & Yedek Parça' },
];

export const ReportsModule: React.FC = () => {
  const { state, activeUser, hasModulePerm, fieldAccess, formatAmount, canViewDept } = useCRM();
  const permission = hasModulePerm('reports');
  const [report, setReport] = useState<ReportKey>('sales');
  const [initialDateRange] = useState(getLastMonthDateRange);
  const [startDate, setStartDate] = useState(initialDateRange.startDate);
  const [endDate, setEndDate] = useState(initialDateRange.endDate);
  const [department, setDepartment] = useState('');
  const [owner, setOwner] = useState('');
  const financialAccess = fieldAccess('customerFinancials') !== 'hidden' && fieldAccess('unitPrice') !== 'hidden';
  const canSeeInvoices = hasModulePerm('invoices').view && financialAccess;
  const canSeeStartup = hasModulePerm('startup').view;
  const canSeeQuotes = hasModulePerm('quotes').view;
  const canSeeOrders = hasModulePerm('orders').view;
  const canSeeProducts = hasModulePerm('products').view;
  const canSeeDevices = hasModulePerm('devices').view && fieldAccess('warrantyTerms') !== 'hidden';
  const ownOnly = !activeUser.isSupervisor && !permission.approve;

  const rows = useMemo<ReportRow[]>(() => {
    const within = (value: string) => value >= startDate && value <= endDate;
    if (report === 'sales') {
      if (!canSeeQuotes) return [];
      const byCurrency = new Map<string, { total: number; count: number; approved: number; cancelled: number; pending: number }>();
      state.quotes.filter((quote) => within(quote.issueDate) && canViewDept(quote.ownerDepartmentId)).filter((quote) => {
        const user = state.users.find((candidate) => candidate.salesRepCode === quote.salesRepCode);
        return (!department || user?.departmentId === department) && (!owner || quote.salesRepCode === owner) && (!ownOnly || quote.salesRepCode === activeUser.salesRepCode);
      }).forEach((quote) => {
        const currency = quote.currency ?? 'TRY';
        const row = byCurrency.get(currency) ?? { total: 0, count: 0, approved: 0, cancelled: 0, pending: 0 };
        row.count += 1;
        if (quote.status === 'Onaylandı' || quote.status === 'Siparişe Çevrildi') row.approved += 1;
        if (quote.status === 'İptal Edildi') row.cancelled += 1;
        if (quote.status === 'Onay Bekliyor') row.pending += 1;
        if (financialAccess) {
          row.total += quote.items.reduce((sum, item) => {
            const net = item.quantity * item.unitPrice *
              (1 - item.discountPercent / 100) *
              (1 - (item.discount2Percent ?? 0) / 100);
            return sum + net * (item.exchangeRate ?? quote.exchangeRate ?? 1) / (quote.exchangeRate ?? 1);
          }, 0);
        }
        byCurrency.set(currency, row);
      });
      return [...byCurrency.entries()].map(([currency, value]) => ({
        Döviz: currency,
        'Teklif Sayısı': value.count,
        'Onay / Sipariş': value.approved,
        'İptal': value.cancelled,
        'Onay Bekliyor': value.pending,
        'Dönüşüm (%)': value.count ? Math.round((value.approved / value.count) * 100) : 0,
        'Teklif Hacmi': financialAccess ? Math.round(value.total) : 'Gizli',
      }));
    }
    if (report === 'people') {
      const performance = new Map<string, ReportRow>();
      const rowFor = (name: string) => performance.get(name) ?? {
        Sorumlu: name,
        Teklif: 0,
        'Onaylanan Teklif': 0,
        Sipariş: 0,
        'İş Emri': 0,
        'Teklif Hacmi (TL)': financialAccess ? 0 : 'Gizli',
        'Saha KM': 0,
        'Hakediş (TL)': fieldAccess('costMargin') !== 'hidden' ? 0 : 'Gizli',
        'Yedek Parça': 0,
      };
      if (canSeeQuotes) state.quotes.filter((item) => within(item.issueDate) && canViewDept(item.ownerDepartmentId)).forEach((item) => {
        const row = rowFor(item.salesRepCode);
        row.Teklif = Number(row.Teklif) + 1;
        if (item.status === 'Onaylandı' || item.status === 'Siparişe Çevrildi') row['Onaylanan Teklif'] = Number(row['Onaylanan Teklif']) + 1;
        if (financialAccess) row['Teklif Hacmi (TL)'] = Number(row['Teklif Hacmi (TL)']) + calcLineTotals(item.items, state.systemSettings?.exchangeRates).grandTotal;
        performance.set(item.salesRepCode, row);
      });
      if (canSeeOrders) state.orders.filter((item) => within(item.orderDate) && canViewDept(item.ownerDepartmentId)).forEach((item) => {
        const row = rowFor(item.salesRepCode);
        row.Sipariş = Number(row.Sipariş) + 1;
        performance.set(item.salesRepCode, row);
      });
      if (canSeeStartup) state.startups.filter((item) => within(item.commissionDate) && canViewDept(item.ownerDepartmentId)).forEach((item) => {
        const row = rowFor(item.engineerName);
        row['İş Emri'] = Number(row['İş Emri']) + 1;
        row['Saha KM'] = Number(row['Saha KM']) + (item.travelKm ?? 0);
        if (fieldAccess('costMargin') !== 'hidden') row['Hakediş (TL)'] = Number(row['Hakediş (TL)']) + (item.travelFeeTRY ?? 0);
        row['Yedek Parça'] = Number(row['Yedek Parça']) + (item.serviceParts?.length ?? 0);
        performance.set(item.engineerName, row);
      });
      return [...performance.values()].filter((row) => {
        const user = state.users.find((candidate) => candidate.salesRepCode === row.Sorumlu || candidate.name === row.Sorumlu);
        return (!department || user?.departmentId === department) && (!owner || row.Sorumlu === owner) && (!ownOnly || row.Sorumlu === activeUser.name || row.Sorumlu === activeUser.salesRepCode);
      });
    }
    if (report === 'risk') {
      if (!canSeeInvoices) return [];
      const today = new Date();
      return state.invoices.filter((invoice) => within(invoice.dueDate) && invoice.status !== 'Taslak' && invoice.grandTotal > invoice.paidAmount && canViewDept(invoice.ownerDepartmentId)).filter((invoice) => {
        const deptUsers = state.users.filter((candidate) => candidate.departmentId === invoice.ownerDepartmentId);
        const matchesOwner = !owner || deptUsers.some((u) => u.name === owner);
        const matchesOwn = !ownOnly || deptUsers.some((u) => u.id === activeUser.id);
        return (!department || invoice.ownerDepartmentId === department) && matchesOwner && matchesOwn;
      }).map((invoice) => {
        const age = Math.floor((today.getTime() - new Date(`${invoice.dueDate}T00:00:00`).getTime()) / 86400000);
        return {
          Fatura: invoice.invoiceNo,
          Cari: state.customers.find((customer) => customer.id === invoice.customerId)?.name ?? '',
          Vade: invoice.dueDate,
          'Açık Bakiye': Math.max(0, invoice.grandTotal - invoice.paidAmount),
          'Vade Yaşı': age < 0 ? 'Vadesi Gelmedi' : age <= 30 ? '0-30 gün' : age <= 60 ? '31-60 gün' : '60+ gün',
        };
      });
    }
    if (report === 'stock') {
      if (!canSeeProducts) return [];
      const warehouseTotals = new Map<string, { quantity: number; cost: number; list: number; products: number }>();
      let unassignedStock = 0;
      let unassignedProducts = 0;
      let unassignedListValue = 0;
      state.products.forEach((product) => {
        if (product.porkodWarehouseDataAvailable === false) {
          unassignedStock += product.stockQty;
          unassignedListValue += product.stockQty * product.listPrice;
          if (product.stockQty > 0) unassignedProducts += 1;
          return;
        }
        Object.entries(product.warehouseStock).forEach(([warehouse, quantity]) => {
          const stock = quantity ?? 0;
          const row = warehouseTotals.get(warehouse) ?? { quantity: 0, cost: 0, list: 0, products: 0 };
          row.quantity += stock;
          row.cost += product.porkodCostDataAvailable === false ? 0 : stock * product.costPrice;
          row.list += stock * product.listPrice;
          if (stock > 0) row.products += 1;
          warehouseTotals.set(warehouse, row);
        });
      });
      const rows = [...warehouseTotals.entries()].map(([warehouse, value]) => ({
        Depo: warehouse,
        'Stokta Ürün': value.products,
        'Toplam Adet': value.quantity,
        'Maliyet Değeri': fieldAccess('costMargin') !== 'hidden' ? value.cost : 'Gizli',
        'Liste Değeri': financialAccess ? value.list : 'Gizli',
      }));
      if (unassignedProducts > 0) {
        rows.push({
          Depo: 'Depo dağılımı ERP sorgusunda yok',
          'Stokta Ürün': unassignedProducts,
          'Toplam Adet': unassignedStock,
          'Maliyet Değeri': fieldAccess('costMargin') !== 'hidden' ? 'ERP verisi yok' : 'Gizli',
          'Liste Değeri': financialAccess ? unassignedListValue : 'Gizli',
        });
      }
      return rows;
    }
    if (report === 'warranty') {
      if (!canSeeDevices) return [];
      return state.devices.filter((device) => !device.noWarranty && (!startDate || device.warrantyEndDate >= startDate) && (!endDate || device.warrantyEndDate <= endDate) && canViewDept(device.ownerDepartmentId ?? state.customers.find((customer) => customer.id === device.customerId)?.ownerDepartmentId ?? '')).filter((device) => {
        const custDeptId = device.ownerDepartmentId ?? state.customers.find((customer) => customer.id === device.customerId)?.ownerDepartmentId;
        const deptUsers = state.users.filter((candidate) => candidate.departmentId === custDeptId);
        const matchesOwner = !owner || deptUsers.some((u) => u.name === owner);
        const matchesOwn = !ownOnly || deptUsers.some((u) => u.id === activeUser.id);
        return (!department || custDeptId === department) && matchesOwner && matchesOwn;
      }).map((device) => ({
        Seri: device.serialNo,
        Ürün: state.products.find((product) => product.id === device.productId)?.name ?? '',
        Cari: state.customers.find((customer) => customer.id === device.customerId)?.name ?? '',
        'Garanti Bitiş': device.warrantyEndDate,
        'Proje Kodu': device.projectCode,
      }));
    }
    if (!canSeeStartup) return [];
    return state.startups.filter((item) => within(item.commissionDate) && canViewDept(item.ownerDepartmentId)).filter((item) => {
      return (!department || item.ownerDepartmentId === department) && (!owner || item.engineerName === owner) && (!ownOnly || item.engineerName === activeUser.name);
    }).map((item) => ({
      'İş Emri': item.startupNo,
      Sorumlu: item.engineerName,
      Cari: state.customers.find((customer) => customer.id === item.customerId)?.name ?? item.externalCustomerName ?? '',
      Durum: item.status,
      KM: item.travelKm ?? 0,
      'Hakediş (TL)': fieldAccess('costMargin') !== 'hidden' ? item.travelFeeTRY ?? 0 : 'Gizli',
      'Parça Sayısı': item.serviceParts?.length ?? 0,
    }));
  }, [report, startDate, endDate, department, owner, state, canSeeQuotes, canSeeOrders, canSeeStartup, canSeeInvoices, canSeeProducts, canSeeDevices, financialAccess, fieldAccess, canViewDept, ownOnly, activeUser]);

  if (!permission.view) return <AccessDeniedBanner moduleName="Kurumsal Raporlama Merkezi" />;
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const title = REPORTS.find((item) => item.id === report)?.label ?? '';
  const userOptions = [...new Set(
    state.users
      .filter((user) => canViewDept(user.departmentId))
      .flatMap((user) => [user.salesRepCode, user.name])
      .filter((value): value is string => !!value),
  )].sort();
  const exportRows = rows.map((row) => columns.map((column) => row[column]));

  return (
    <div>
      <PageHeader title="Raporlar" />
      <div className="mb-4 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-3">
        <label className="text-[10px] font-semibold text-slate-600">Rapor<select value={report} onChange={(event) => setReport(event.target.value as ReportKey)} className="mt-1 block rounded border px-2 py-1.5 text-xs">{REPORTS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
        {report !== 'stock' && <label className="text-[10px] font-semibold text-slate-600">Başlangıç<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="mt-1 block rounded border px-2 py-1.5 text-xs" /></label>}
        {report !== 'stock' && <label className="text-[10px] font-semibold text-slate-600">Bitiş<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="mt-1 block rounded border px-2 py-1.5 text-xs" /></label>}
        {report !== 'stock' && <label className="text-[10px] font-semibold text-slate-600">Departman<select value={department} onChange={(event) => setDepartment(event.target.value)} className="mt-1 block rounded border px-2 py-1.5 text-xs"><option value="">Tümü</option>{state.departments.filter((item) => canViewDept(item.id)).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        {report !== 'stock' && !ownOnly && <label className="text-[10px] font-semibold text-slate-600">Sorumlu<select value={owner} onChange={(event) => setOwner(event.target.value)} className="mt-1 block rounded border px-2 py-1.5 text-xs"><option value="">Tümü</option>{userOptions.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>}
        <button type="button" onClick={() => exportToCsv(`tuncmatik_${report}_raporu`, columns, exportRows)} disabled={!columns.length} className="rounded bg-[#0056A4] px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Excel / CSV</button>
        <button type="button" onClick={() => window.print()} className="rounded border border-slate-300 px-3 py-2 text-xs font-semibold">Yazdır / PDF</button>
      </div>
      <div className="mb-2 flex items-center justify-between text-xs text-slate-600">
        <strong>{title}</strong><span>{rows.length} kayıt · {report === 'stock' ? 'Güncel anlık stok' : `${startDate} — ${endDate}`}</span>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500"><tr>{columns.map((column) => <th key={column} className="px-3 py-2">{column}</th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row, index) => <tr key={index}>{columns.map((column) => {
              const val = row[column];
              const isMoneyCol = typeof val === 'number' && /tl|bakiye|değeri|hacmi/i.test(column);
              return <td key={column} className="px-3 py-2">{isMoneyCol ? formatAmount(val as number) : val}</td>;
            })}</tr>)}
            {!rows.length && <tr><td colSpan={Math.max(columns.length, 1)} className="px-4 py-10 text-center text-slate-400">Bu rapor için yetkili olduğunuz kapsamda kayıt bulunamadı.</td></tr>}
          </tbody>
        </table>
      </div>
      <style>{'@media print { header, aside, button, select, input { display: none !important; } main { padding: 0 !important; } }'}</style>
    </div>
  );
};
