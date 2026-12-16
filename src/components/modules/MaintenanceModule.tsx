import React, { useState } from 'react';
import { ArrowRight, FileSpreadsheet, Plus, ShieldCheck } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  MaintenanceQuote,
  MaintenanceQuoteStatus,
  MaintenanceQuoteType,
} from '../../types/crm';
import { calcLineTotals, formatCurrencyTRY } from '../../utils/permissions';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  RestrictedValue,
  StatusBadge,
} from '../ui/CorporateUI';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { CustomFieldsSection } from '../ui/CustomFieldsSection';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { exportToCsv } from '../../utils/exportCsv';
import { addLocalDaysISO, addLocalMonthsISO, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

export const MaintenanceModule: React.FC<{ onNavigateInvoices?: () => void }> = ({
  onNavigateInvoices,
}) => {
  const {
    state,
    activeUser,
    systemSettings,
    hasModulePerm,
    canViewDept,
    fieldAccess,
    formatAmount,
    notify,
    addMaintenanceQuote,
    updateMaintenanceQuote,
    addInvoice,
  } = useCRM();

  const perm = hasModulePerm('maintenance');
  const invPerm = hasModulePerm('invoices');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');
  const warrantyAccess = fieldAccess('warrantyTerms');

  const [selected, setSelected] = useState<MaintenanceQuote | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create quote form state
  const [customerId, setCustomerId] = useState(state.customers[0]?.id ?? '');
  const [type, setType] = useState<MaintenanceQuoteType>('Bakım + Garanti Uzatma');
  const [extensionYears, setExtensionYears] = useState(2);
  const [intervalMonths, setIntervalMonths] = useState(6);
  const [description, setDescription] = useState('UPS Periyodik Bakım & Garanti Uzatma Paketi');
  const [unitPrice, setUnitPrice] = useState(48000);
  const [discountPercent, setDiscountPercent] = useState(5);

  const MAINT_DEFAULT: Record<string, string> = {
    quoteNo: '',
    customer: '',
    type: '',
    slaTier: '',
    status: '',
  };
  const MAINT_FIELDS: PorkodFilterField[] = [
    { key: 'quoteNo', label: 'Teklif No', type: 'text', placeholder: 'BKM-2026...' },
    { key: 'customer', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'Firma adı...' },
    {
      key: 'type',
      label: 'Sözleşme Tipi',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Planlı Bakım', label: 'Planlı Bakım' },
        { value: 'Garanti Uzatma', label: 'Garanti Uzatma' },
        { value: 'Bakım + Garanti Uzatma', label: 'Bakım + Garanti Uzatma' },
      ],
    },
    { key: 'slaTier', label: 'SLA Seviyesi', type: 'text', placeholder: 'Gold, 7/24...' },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Taslak', label: 'Taslak' },
        { value: 'Gönderildi', label: 'Gönderildi' },
        { value: 'Onaylandı', label: 'Onaylandı' },
        { value: 'Faturalandı', label: 'Faturalandı' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(MAINT_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const scopedMaint = state.maintenanceQuotes.filter((q) => canViewDept(q.ownerDepartmentId));

  const filteredMaint = appliedFilters
    ? scopedMaint.filter((q) => {
        const cust = state.customers.find((c) => c.id === q.customerId);
        if (
          appliedFilters.quoteNo &&
          !q.quoteNo.toLowerCase().includes(appliedFilters.quoteNo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.customer) {
          const n = appliedFilters.customer.trim().toLowerCase();
          if (
            !(cust?.name || '').toLowerCase().includes(n) &&
            !(cust?.code || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.type && q.type !== appliedFilters.type) return false;
        if (
          appliedFilters.slaTier &&
          !q.slaTier.toLowerCase().includes(appliedFilters.slaTier.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.status && q.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Planlı Bakım & Garanti Uzatma Teklifi" />;
  }

  const handleStatusChange = (q: MaintenanceQuote, status: MaintenanceQuoteStatus) => {
    if (!perm.edit && !perm.approve) return;
    const updated = { ...q, status };
    updateMaintenanceQuote(updated);
    setSelected(updated);
  };

  const handleConvertToInvoice = async (q: MaintenanceQuote) => {
    if (!invPerm.create) return;
    const totals = calcLineTotals(q.items, systemSettings.exchangeRates);
    const issueDate = getLocalTodayISO();
    const dueDate = addLocalDaysISO(systemSettings.defaultPaymentDays || 30, issueDate);
    const invNo = generateDocumentNo(
      systemSettings.seriesPrefixes.invoice,
      'TME',
      state.invoices.map((i) => i.invoiceNo),
      { pad: 6, compact: true }
    );

    const res = await addInvoice({
      id: `inv-${Date.now()}`,
      invoiceNo: invNo,
      invoiceType: 'Hizmet Faturası',
      eInvoice: true,
      eInvoiceType: 'Ticari Fatura',
      responsibilityCenter: 'SRV - TEKNİK SERVİS & BAKIM',
      sourceType: 'Bakım / Garanti',
      sourceRef: q.quoteNo,
      customerId: q.customerId,
      ownerDepartmentId: 'dept-finance',
      issueDate,
      dueDate,
      status: 'Taslak',
      subTotal: totals.subTotal,
      discountTotal: totals.discountTotal,
      vatTotal: totals.vatTotal,
      grandTotal: totals.grandTotal,
      paidAmount: 0,
      notes: `${q.quoteNo} onaylı bakım/garanti uzatma teklifinden otomatik faturalandı.`,
    });
    if (!res.ok) {
      notify('warning', 'Fatura Oluşturulamadı', res.message);
      return;
    }
    updateMaintenanceQuote({ ...q, status: 'Faturalandı' });
    notify('success', 'Hizmet Faturası Oluşturuldu', `${invNo} taslak olarak açıldı.`);
    setSelected(null);
    onNavigateInvoices?.();
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const quoteNo = generateDocumentNo(
      systemSettings.seriesPrefixes.maintenance,
      'BKM',
      state.maintenanceQuotes.map((m) => m.quoteNo),
      { pad: 3 }
    );
    const todayISO = getLocalTodayISO();
    const nextMaintISO = addLocalMonthsISO(intervalMonths, todayISO);
    const validUntilISO = addLocalDaysISO(30, todayISO);

    addMaintenanceQuote({
      id: `mq-${Date.now()}`,
      quoteNo,
      customerId,
      ownerDepartmentId: activeUser.departmentId || 'dept-service',
      type,
      slaTier: 'Gold',
      autoRenew: true,
      extensionYears,
      maintenanceIntervalMonths: intervalMonths,
      nextMaintenanceDate: nextMaintISO,
      validUntil: validUntilISO,
      status: 'Taslak',
      items: [
        {
          id: `mqi-${Date.now()}`,
          description,
          quantity: 1,
          unitPrice: priceAccess === 'edit' ? unitPrice : 48000,
          discountPercent: discountAccess === 'edit' ? discountPercent : 0,
          vatRate: systemSettings.defaultVatRate ?? 20,
        },
      ],
      notes: 'Kurumsal bakım ve garanti uzatma teklifi.',
    });
    notify('success', 'Bakım Teklifi Oluşturuldu', `${quoteNo} taslak olarak kaydedildi.`);
    setCreateOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Planlı Bakım & Garanti Uzatma Teklifi"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Bakım / Garanti Teklifi
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Toplam Bakım Sözleşmesi',
            value: state.maintenanceQuotes.length,
            badge: `${state.maintenanceQuotes.filter((q) => q.autoRenew).length} Oto-Yenileme`,
            sublabel: `${state.maintenanceQuotes.filter((q) => q.slaTier === 'Platinum 7/24').length} Platinum 7/24 SLA`,
            accent: 'navy',
            icon: <ShieldCheck className="w-4 h-4" />,
          },
          {
            label: 'Onaylı / Faturalanan',
            value: state.maintenanceQuotes.filter(
              (q) => q.status === 'Onaylandı' || q.status === 'Faturalandı'
            ).length,
            badge: `%${
              state.maintenanceQuotes.length > 0
                ? Math.round(
                    (state.maintenanceQuotes.filter(
                      (q) => q.status === 'Onaylandı' || q.status === 'Faturalandı'
                    ).length /
                      state.maintenanceQuotes.length) *
                      100
                  )
                : 0
            }`,
            sublabel: 'Aktif yürürlükteki bakım sözleşmeleri',
            accent: 'emerald',
            icon: <FileSpreadsheet className="w-4 h-4" />,
          },
          ...(priceAccess !== 'hidden'
            ? [
                {
                  label: `Sözleşme Toplam Hacmi (${state.displayCurrency})`,
                  value: formatAmount(
                    state.maintenanceQuotes.reduce(
                      (s, q) => s + calcLineTotals(q.items).grandTotal,
                      0
                    )
                  ),
                  sublabel: 'KDV dahil yıllık bakım & garanti uzatma',
                  accent: 'blue' as const,
                  icon: <ArrowRight className="w-4 h-4" />,
                },
              ]
            : []),
        ]}
      />

      <PorkodFilterBar
        title="Filtreleme — Planlı Bakım & Garanti Teklifleri"
        fields={MAINT_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(MAINT_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredMaint.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_bakim_sozlesmeleri',
            ['Teklif No', 'Tip', 'SLA', 'Cari', 'Sonraki Bakım', 'Geçerlilik', 'Durum'],
            filteredMaint.map((m) => [
              m.quoteNo,
              m.type,
              m.slaTier,
              state.customers.find((c) => c.id === m.customerId)?.name ?? '',
              m.nextMaintenanceDate,
              m.validUntil,
              m.status,
            ])
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Bakım & Garanti Teklifleri Sorgu Bekliyor"
          description="Teklif no, cari, sözleşme tipi veya durum seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Teklif No</th>
                <th className="py-3 px-4">Cari</th>
                <th className="py-3 px-4">Kapsam & Periyot</th>
                <th className="py-3 px-4">Sonraki Bakım</th>
                <th className="py-3 px-4 text-right">Net / KDV Dahil</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredMaint.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Filtre kriterine uygun bakım/garanti teklifi bulunamadı.
                  </td>
                </tr>
              ) : filteredMaint.map((q) => {
                const cust = state.customers.find((c) => c.id === q.customerId);
                const totals = calcLineTotals(q.items);
                return (
                  <tr key={q.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{q.quoteNo}</div>
                      <div className="text-[11px] text-slate-400">Geçerlilik: {q.validUntil}</div>
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">{cust?.name}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-1.5">
                        <span className="font-medium text-slate-800">{q.type}</span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                          {q.slaTier}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <RestrictedValue access={warrantyAccess} compact>
                          +{q.extensionYears} Yıl Garanti • {q.maintenanceIntervalMonths} Ayda 1 Bakım
                        </RestrictedValue>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 tabular-nums text-slate-700 whitespace-nowrap">
                      {q.nextMaintenanceDate}
                    </td>
                    <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                      <RestrictedValue access={priceAccess} compact>
                        {formatAmount(totals.grandTotal)}
                      </RestrictedValue>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={q.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelected(q)}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        Teklif Detayı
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

      {/* Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.quoteNo} — ${selected.type}` : ''}
        subtitle={
          selected ? state.customers.find((c) => c.id === selected.customerId)?.name : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (() => {
          const totals = calcLineTotals(selected.items);
          return (
            <div className="space-y-5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0056A4]" />
                  <StatusBadge status={selected.status} />
                </div>
                {(perm.edit || perm.approve) && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      ['Taslak', 'Gönderildi', 'Onaylandı', 'Faturalandı'] as MaintenanceQuoteStatus[]
                    ).map((st) => (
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
                    ))}
                  </div>
                )}
              </div>

              {/* Editable Contract Terms */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    SLA Paketi
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.slaTier}
                    onChange={(e) => {
                      const updated = {
                        ...selected,
                        slaTier: e.target.value as MaintenanceQuote['slaTier'],
                      };
                      updateMaintenanceQuote(updated);
                      setSelected(updated);
                    }}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50 font-semibold"
                  >
                    <option value="Silver">Silver</option>
                    <option value="Gold">Gold</option>
                    <option value="Platinum 7/24">Platinum 7/24</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Bakım Periyodu (Ay)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={24}
                    disabled={!perm.edit}
                    value={selected.maintenanceIntervalMonths}
                    onChange={(e) => {
                      const updated = {
                        ...selected,
                        maintenanceIntervalMonths: Math.max(1, Number(e.target.value)),
                      };
                      updateMaintenanceQuote(updated);
                      setSelected(updated);
                    }}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Sonraki Bakım Tarihi
                  </label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={selected.nextMaintenanceDate}
                    onChange={(e) => {
                      const updated = { ...selected, nextMaintenanceDate: e.target.value };
                      updateMaintenanceQuote(updated);
                      setSelected(updated);
                    }}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Geçerlilik / Bitiş
                  </label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={selected.validUntil}
                    onChange={(e) => {
                      const updated = { ...selected, validUntil: e.target.value };
                      updateMaintenanceQuote(updated);
                      setSelected(updated);
                    }}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!perm.edit}
                  checked={selected.autoRenew}
                  onChange={(e) => {
                    const updated = { ...selected, autoRenew: e.target.checked };
                    updateMaintenanceQuote(updated);
                    setSelected(updated);
                  }}
                />
                <span>Dönem sonunda sözleşmeyi otomatik yenile</span>
              </label>

              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Hizmet / Garanti Kalemi</th>
                      <th className="py-2 px-3 text-right">Adet</th>
                      <th className="py-2 px-3 text-right">Birim Fiyat</th>
                      <th className="py-2 px-3 text-right">İskonto</th>
                      <th className="py-2 px-3 text-right">KDV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selected.items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2.5 px-3 font-medium text-slate-900">
                          {it.description}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">{it.quantity}</td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <RestrictedValue access={priceAccess} compact>
                            {formatCurrencyTRY(it.unitPrice)}
                          </RestrictedValue>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <RestrictedValue access={discountAccess} compact>
                            %{it.discountPercent}
                          </RestrictedValue>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">%{it.vatRate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-full sm:w-72 bg-slate-50 border border-slate-200 rounded-md p-3.5 space-y-1.5 tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>Ara Toplam:</span>
                    <RestrictedValue access={priceAccess} compact>
                      <span>{formatCurrencyTRY(totals.subTotal)}</span>
                    </RestrictedValue>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>İskonto Toplamı:</span>
                    <RestrictedValue access={discountAccess} compact>
                      <span className="text-red-600">-{formatCurrencyTRY(totals.discountTotal)}</span>
                    </RestrictedValue>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>KDV:</span>
                    <RestrictedValue access={priceAccess} compact>
                      <span>{formatCurrencyTRY(totals.vatTotal)}</span>
                    </RestrictedValue>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 text-sm pt-1.5 border-t border-slate-200">
                    <span>Genel Toplam:</span>
                    <RestrictedValue access={priceAccess} compact>
                      <span>{formatCurrencyTRY(totals.grandTotal)}</span>
                    </RestrictedValue>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Sözleşme & Bakım Notları
                </label>
                <textarea
                  rows={2}
                  disabled={!perm.edit}
                  value={selected.notes}
                  onChange={(e) => {
                    const updated = { ...selected, notes: e.target.value };
                    updateMaintenanceQuote(updated);
                    setSelected(updated);
                  }}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
                />
              </div>

              <CustomFieldsSection
                table="Sözleşmeler"
                values={selected.customFieldValues}
                onChange={(vals) => {
                  const updated = { ...selected, customFieldValues: vals };
                  updateMaintenanceQuote(updated);
                  setSelected(updated);
                }}
                readOnly={!perm.edit}
              />

              <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />

              {selected.status === 'Onaylandı' && invPerm.create && (
                <div className="pt-3 border-t border-slate-200 flex justify-end">
                  <button
                    onClick={() => handleConvertToInvoice(selected)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Fatura Oluştur
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Planlı Bakım & Garanti Uzatma Teklifi"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cari</label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {state.customers.filter((c) => canViewDept(c.ownerDepartmentId)).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Teklif Türü</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as MaintenanceQuoteType)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="Planlı Bakım">Planlı Bakım</option>
                <option value="Garanti Uzatma">Garanti Uzatma</option>
                <option value="Bakım + Garanti Uzatma">Bakım + Garanti Uzatma</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Garanti Uzatma (Yıl)</label>
              <input
                type="number"
                min={0}
                max={5}
                value={extensionYears}
                onChange={(e) => setExtensionYears(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bakım Periyodu (Ay)</label>
              <input
                type="number"
                min={3}
                max={12}
                value={intervalMonths}
                onChange={(e) => setIntervalMonths(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Teklif Kalemi Açıklaması</label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Birim Fiyat (TRY)</label>
              {priceAccess === 'edit' ? (
                <input
                  type="number"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-md px-3 py-2"
                />
              ) : (
                <div className="py-2">
                  <RestrictedValue access={priceAccess}>Salt Okunur</RestrictedValue>
                </div>
              )}
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">İskonto (%)</label>
              {discountAccess === 'edit' ? (
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={discountPercent}
                  onChange={(e) => setDiscountPercent(Number(e.target.value))}
                  className="w-full border border-slate-300 rounded-md px-3 py-2"
                />
              ) : (
                <div className="py-2">
                  <RestrictedValue access={discountAccess}>Salt Okunur</RestrictedValue>
                </div>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Teklifi Oluştur
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
