import React, { useState } from 'react';
import { CheckCircle2, CreditCard, FileSpreadsheet, Plus, Printer } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { Invoice, InvoiceStatus } from '../../types/crm';
import { formatCurrencyTRY } from '../../utils/permissions';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  RestrictedValue,
  StatusBadge,
} from '../ui/CorporateUI';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { CustomerLookup } from '../ui/SmartLookup';
import { PrintTemplateModal, PrintTemplatePayload } from '../ui/PrintTemplateModal';
import { exportToCsv } from '../../utils/exportCsv';
import { getLastMonthDateRange, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

export const InvoiceModule: React.FC = () => {
  const {
    state,
    activeCompany,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
    notify,
    addInvoice,
    updateInvoice,
    systemSettings,
  } = useCRM();
  const perm = hasModulePerm('invoices');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');
  const financialAccess = fieldAccess('customerFinancials');
  const invApprovalAccess = fieldAccess('invoiceApproval');
  const visibleCustomers = state.customers.filter((customer) => canViewDept(customer.ownerDepartmentId));
  const visibleInvoices = state.invoices.filter((invoice) => canViewDept(invoice.ownerDepartmentId));

  const [selected, setSelected] = useState<Invoice | null>(null);
  const [printPayload, setPrintPayload] = useState<PrintTemplatePayload | null>(null);
  const [paymentInput, setPaymentInput] = useState<string>('');
  const [createOpen, setCreateOpen] = useState(false);

  // Create invoice modal state (empty by default to prevent accidental wrong selections)
  const [newCustomerId, setNewCustomerId] = useState('');
  const [newInvType, setNewInvType] = useState<Invoice['invoiceType'] | ''>('');
  const [newEInvType, setNewEInvType] = useState<Invoice['eInvoiceType'] | ''>('');
  const [newSourceType, setNewSourceType] = useState<Invoice['sourceType'] | ''>('');
  const [newSourceRef, setNewSourceRef] = useState('');
  const [newSubTotal, setNewSubTotal] = useState(0);
  const [newDiscountTotal, setNewDiscountTotal] = useState(0);
  const [newDueDate, setNewDueDate] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const INV_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    invoiceNo: '',
    customer: '',
    sourceType: '',
    status: '',
  };
  const INV_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'invoiceNo', label: 'Fatura / Kaynak No', type: 'text', placeholder: 'TME / SVK...' },
    { key: 'customer', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'Firma adı...' },
    {
      key: 'sourceType',
      label: 'Kaynak Tipi',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Sevkiyat', label: 'Sevkiyat' },
        { value: 'Bakım / Garanti', label: 'Bakım / Garanti' },
      ],
    },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Taslak', label: 'Taslak' },
        { value: 'Onaylandı', label: 'Onaylandı' },
        { value: 'Kısmi Ödendi', label: 'Kısmi Ödendi' },
        { value: 'Ödendi', label: 'Ödendi' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(INV_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const filteredInvoices = appliedFilters
    ? visibleInvoices.filter((inv) => {
        const cust = state.customers.find((c) => c.id === inv.customerId);
        if (appliedFilters.startDate && inv.issueDate < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && inv.issueDate > appliedFilters.endDate) return false;
        if (appliedFilters.invoiceNo) {
          const n = appliedFilters.invoiceNo.trim().toLowerCase();
          if (
            !inv.invoiceNo.toLowerCase().includes(n) &&
            !inv.sourceRef.toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.customer) {
          const n = appliedFilters.customer.trim().toLowerCase();
          if (
            !(cust?.name || '').toLowerCase().includes(n) &&
            !(cust?.code || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.sourceType && inv.sourceType !== appliedFilters.sourceType) return false;
        if (appliedFilters.status && inv.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Fatura & Tahsilat" />;
  }

  const approvedInvoices = visibleInvoices.filter((i) => i.status !== 'Taslak');
  const totalGrand = approvedInvoices.reduce((s, i) => s + i.grandTotal, 0);
  const totalPaid = approvedInvoices.reduce((s, i) => s + i.paidAmount, 0);
  const totalRemaining = Math.max(0, totalGrand - totalPaid);

  const handleStatusChange = (inv: Invoice, status: InvoiceStatus) => {
    if (
      !perm.approve ||
      invApprovalAccess !== 'edit' ||
      priceAccess === 'hidden' ||
      financialAccess === 'hidden'
    ) return;
    const paidAmount = status === 'Ödendi' ? inv.grandTotal : inv.paidAmount;
    const updated = { ...inv, status, paidAmount };
    updateInvoice(updated);
    setSelected(updated);
  };

  return (
    <div>
      <PageHeader
        title="Fatura & Tahsilat"
        actions={
          perm.create && priceAccess !== 'hidden' && financialAccess !== 'hidden' && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Fatura Oluştur
            </button>
          )
        }
      />

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="text-xs text-slate-500">Toplam Fatura Tutarı ({state.displayCurrency})</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
            <RestrictedValue access={priceAccess}>{formatAmount(totalGrand)}</RestrictedValue>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="text-xs text-slate-500">Tahsil Edilen ({state.displayCurrency})</div>
          <div className="text-lg font-bold text-emerald-700 mt-1 tabular-nums">
            <RestrictedValue access={financialAccess}>{formatAmount(totalPaid)}</RestrictedValue>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs">
          <div className="text-xs text-slate-500">Açık Alacak ({state.displayCurrency})</div>
          <div className="text-lg font-bold text-[#D9232E] mt-1 tabular-nums">
            <RestrictedValue access={financialAccess}>
              {formatAmount(totalRemaining)}
            </RestrictedValue>
          </div>
        </div>
      </div>

      <PorkodFilterBar
        title="Filtreleme — Fatura & Tahsilat"
        fields={INV_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(INV_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredInvoices.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_faturalar',
            ['Fatura No', 'Tip', 'e-Fatura', 'Kaynak', 'Cari', 'Tarih', 'Vade', 'Genel Toplam', 'Tahsil Edilen', 'Durum'],
            filteredInvoices.map((inv) => [
              inv.invoiceNo,
              inv.invoiceType,
              inv.eInvoiceType,
              inv.sourceRef,
              state.customers.find((c) => c.id === inv.customerId)?.name ?? '',
              inv.issueDate,
              inv.dueDate,
              priceAccess !== 'hidden' ? inv.grandTotal : '',
              priceAccess !== 'hidden' ? inv.paidAmount : '',
              inv.status,
            ])
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Fatura Listesi Sorgu Bekliyor"
          description="Tarih aralığı, fatura no, cari, kaynak veya durum filtresini seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Fatura No</th>
                <th className="py-3 px-4">Kaynak</th>
                <th className="py-3 px-4">Cari</th>
                <th className="py-3 px-4">Tarih / Vade</th>
                <th className="py-3 px-4 text-right">İskonto</th>
                <th className="py-3 px-4 text-right">Genel Toplam</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Filtre kriterine uygun fatura bulunamadı.
                  </td>
                </tr>
              ) : filteredInvoices.map((inv) => {
                const cust = state.customers.find((c) => c.id === inv.customerId);
                return (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{inv.invoiceNo}</div>
                      <div className="text-[10px] text-slate-500">
                        {inv.invoiceType} • {inv.eInvoiceType}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="text-slate-700 font-medium">{inv.sourceType}</span>
                      <div className="text-[11px] font-mono text-slate-400">{inv.sourceRef}</div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{cust?.name}</td>
                    <td className="py-3.5 px-4 whitespace-nowrap tabular-nums text-slate-600">
                      <div>{inv.issueDate}</div>
                      <div className="text-[11px] text-slate-400">Vade: {inv.dueDate}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right tabular-nums text-red-600 whitespace-nowrap">
                      <RestrictedValue access={discountAccess} compact>
                        -{formatAmount(inv.discountTotal)}
                      </RestrictedValue>
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      <RestrictedValue access={priceAccess} compact>
                        {formatAmount(inv.grandTotal)}
                      </RestrictedValue>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={inv.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelected(inv)}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        İncele
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <Modal
        open={!!selected && canViewDept(selected.ownerDepartmentId)}
        onClose={() => {
          setSelected(null);
          setPaymentInput('');
        }}
        title={selected ? `${selected.invoiceNo} — Kurumsal Fatura & Tahsilat` : ''}
        subtitle={
          selected ? state.customers.find((c) => c.id === selected.customerId)?.name : undefined
        }
        maxWidth="max-w-2xl"
      >
        {selected && (() => {
          const remaining = Math.max(0, selected.grandTotal - selected.paidAmount);
          const pct =
            selected.grandTotal > 0
              ? Math.min(100, Math.round((selected.paidAmount / selected.grandTotal) * 100))
              : 0;
          const patchInv = (patch: Partial<Invoice>) => {
            if (!perm.edit) return;
            const updated = { ...selected, ...patch };
            updateInvoice(updated);
            setSelected(updated);
          };
          const recordPayment = (amount: number) => {
            if (
              !perm.approve ||
              invApprovalAccess !== 'edit' ||
              priceAccess === 'hidden' ||
              financialAccess === 'hidden' ||
              amount <= 0
            ) return;
            const nextPaid = Math.min(selected.grandTotal, selected.paidAmount + amount);
            const nextStatus: InvoiceStatus =
              nextPaid >= selected.grandTotal ? 'Ödendi' : 'Kısmi Ödendi';
            const updated: Invoice = { ...selected, paidAmount: nextPaid, status: nextStatus };
            updateInvoice(updated);
            setSelected(updated);
            setPaymentInput('');
          };
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-[#0056A4]" />
                  <StatusBadge status={selected.status} />
                </div>
                {perm.approve && invApprovalAccess === 'edit' && priceAccess !== 'hidden' && financialAccess !== 'hidden' ? (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['Taslak', 'Onaylandı', 'Kısmi Ödendi', 'Ödendi'] as InvoiceStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          onClick={() => handleStatusChange(selected, st)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium border ${
                            selected.status === st
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-400">
                    Fatura onay yetkisi bulunmuyor (Salt Okunur)
                  </span>
                )}
              </div>

              {/* Editable Header Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Fatura Tipi
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.invoiceType}
                    onChange={(e) =>
                      patchInv({ invoiceType: e.target.value as Invoice['invoiceType'] })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  >
                    <option value="Toptan">Toptan</option>
                    <option value="Perakende">Perakende</option>
                    <option value="Hizmet Faturası">Hizmet Faturası</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    e-Fatura Senaryosu
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.eInvoiceType}
                    onChange={(e) =>
                      patchInv({ eInvoiceType: e.target.value as Invoice['eInvoiceType'] })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  >
                    <option value="Ticari Fatura">Ticari Fatura</option>
                    <option value="Temel Fatura">Temel Fatura</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Vade Tarihi
                  </label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={selected.dueDate}
                    onChange={(e) => patchInv({ dueDate: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
              </div>

              {/* Totals & Collection Progress */}
              <div className="bg-white border border-slate-200 rounded-md p-4 space-y-2 tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Brüt Ara Toplam:</span>
                  <RestrictedValue access={priceAccess}>{formatCurrencyTRY(selected.subTotal)}</RestrictedValue>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>İskonto Tutarı:</span>
                  <RestrictedValue access={discountAccess}><span className="text-red-600">-{formatCurrencyTRY(selected.discountTotal)}</span></RestrictedValue>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>KDV (%20):</span>
                  <RestrictedValue access={priceAccess}>{formatCurrencyTRY(selected.vatTotal)}</RestrictedValue>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-2 border-t border-slate-200">
                  <span>Genel Toplam:</span>
                  <RestrictedValue access={priceAccess}>{formatCurrencyTRY(selected.grandTotal)}</RestrictedValue>
                </div>
                <div className="flex justify-between text-emerald-700 font-semibold pt-1">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Tahsil Edilen (%{pct}):
                  </span>
                  <RestrictedValue access={financialAccess}>{formatCurrencyTRY(selected.paidAmount)}</RestrictedValue>
                </div>
                <div className="flex justify-between text-[#D9232E] font-semibold">
                  <span>Kalan Açık Bakiye:</span>
                  <RestrictedValue access={financialAccess}>{formatCurrencyTRY(remaining)}</RestrictedValue>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden mt-1">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              {/* Record Partial / Full Payment */}
              {perm.approve && invApprovalAccess === 'edit' && priceAccess !== 'hidden' && financialAccess !== 'hidden' && remaining > 0 && (
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-md p-3">
                  <div className="text-[10px] font-bold uppercase text-emerald-800 mb-2 flex items-center gap-1.5">
                    <CreditCard className="w-3.5 h-3.5" />
                    Tahsilat / Kısmi Ödeme İşle
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={remaining}
                      placeholder={`Tutar (Maks ${Math.round(remaining)} TL)`}
                      value={paymentInput}
                      onChange={(e) => setPaymentInput(e.target.value)}
                      className="flex-1 min-w-[160px] border border-emerald-300 rounded px-2.5 py-1.5 bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => recordPayment(Number(paymentInput))}
                      className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                    >
                      Tahsilat Ekle
                    </button>
                    <button
                      type="button"
                      onClick={() => recordPayment(remaining)}
                      className="px-3 py-1.5 rounded bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
                    >
                      Tamamını Tahsil Et
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Fatura / Muhasebe Notu
                </label>
                <textarea
                  rows={2}
                  disabled={!perm.edit}
                  value={selected.notes}
                  onChange={(e) => patchInv({ notes: e.target.value })}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => setPrintPayload({ kind: 'invoice', data: selected })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5 text-[#0056A4]" />
                  Fatura Özeti Yazdır / PDF
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Create Standalone Invoice Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Kurumsal Fatura Oluştur"
        subtitle="e-Fatura / Hizmet Faturası kaydı açın"
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const cust = state.customers.find((c) => c.id === newCustomerId);
            if (!cust || !newInvType || !newEInvType || !newSourceType) {
              notify('warning', 'Eksik Bilgi', 'Lütfen Cari, Fatura Tipi, e-Fatura Senaryosu ve Kaynak Tipi alanlarını seçiniz.');
              return;
            }
            const net = Math.max(0, newSubTotal - newDiscountTotal);
            const vatRate = (systemSettings.defaultVatRate || 20) / 100;
            const vat = net * vatRate;
            const invoiceNo = generateDocumentNo(
              systemSettings.seriesPrefixes.invoice,
              'TME',
              state.invoices.map((i) => i.invoiceNo),
              { pad: 6, compact: true }
            );
            const inv: Invoice = {
              id: `inv-${Date.now()}`,
              invoiceNo,
              invoiceType: newInvType,
              eInvoice: true,
              eInvoiceType: newEInvType,
              responsibilityCenter: cust.responsibilityCenter,
              sourceType: newSourceType,
              sourceRef: newSourceRef || 'MANUEL',
              customerId: cust.id,
              ownerDepartmentId: 'dept-finance',
              issueDate: getLocalTodayISO(),
              dueDate: newDueDate,
              status: 'Taslak',
              subTotal: newSubTotal,
              discountTotal: newDiscountTotal,
              vatTotal: vat,
              grandTotal: net + vat,
              paidAmount: 0,
              notes: newNotes,
            };
            const res = await addInvoice(inv);
            if (!res.ok) {
              notify('warning', 'Fatura Oluşturulamadı', res.message);
              return;
            }
            notify('success', 'Taslak Fatura Oluşturuldu', res.message);
            setCreateOpen(false);
            setNewNotes('');
            setAppliedFilters((prev) => prev ?? { ...draftFilters });
            setSelected(inv);
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Cari *</label>
            <CustomerLookup
              customers={visibleCustomers}
              value={newCustomerId}
              onChange={setNewCustomerId}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Fatura Tipi *</label>
              <select
                required
                value={newInvType}
                onChange={(e) => setNewInvType(e.target.value as Invoice['invoiceType'] | '')}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="Toptan">Toptan</option>
                <option value="Perakende">Perakende</option>
                <option value="Hizmet Faturası">Hizmet Faturası</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">e-Fatura *</label>
              <select
                required
                value={newEInvType}
                onChange={(e) => setNewEInvType(e.target.value as Invoice['eInvoiceType'] | '')}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="Ticari Fatura">Ticari Fatura</option>
                <option value="Temel Fatura">Temel Fatura</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vade Tarihi</label>
              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kaynak Tipi *</label>
              <select
                required
                value={newSourceType}
                onChange={(e) => setNewSourceType(e.target.value as Invoice['sourceType'] | '')}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="Sevkiyat">Sevkiyat</option>
                <option value="Bakım / Garanti">Bakım / Garanti</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Referans Evrak No</label>
              <input
                type="text"
                value={newSourceRef}
                onChange={(e) => setNewSourceRef(e.target.value)}
                placeholder="Örn: SVK-2026-031"
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 font-mono"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ara Toplam (TL) *</label>
              <input
                type="number"
                min={1}
                value={newSubTotal}
                onChange={(e) => setNewSubTotal(Number(e.target.value) || 0)}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">İskonto Tutarı (TL)</label>
              <input
                type="number"
                min={0}
                value={newDiscountTotal}
                onChange={(e) => setNewDiscountTotal(Number(e.target.value) || 0)}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Fatura Notu</label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-4 py-2 rounded-md border border-slate-300 text-slate-700 font-medium"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Faturayı Oluştur
            </button>
          </div>
        </form>
      </Modal>

      <PrintTemplateModal
        payload={printPayload}
        onClose={() => setPrintPayload(null)}
        customers={visibleCustomers}
        products={state.products}
        companyFullName={activeCompany.fullName}
        hideFinancials={priceAccess === 'hidden' || financialAccess === 'hidden'}
      />
    </div>
  );
};
