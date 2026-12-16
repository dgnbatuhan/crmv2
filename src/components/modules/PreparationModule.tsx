import React, { useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  Plus,
  Square,
  Truck,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { PreparationForm, PrepStatus } from '../../types/crm';
import { calcLineTotals, formatCurrencyTRY, resolveItemRateTRY } from '../../utils/permissions';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  RestrictedValue,
  StatusBadge,
} from '../ui/CorporateUI';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { UserSelect } from '../ui/UserSelect';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { exportToCsv } from '../../utils/exportCsv';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
import { getLastMonthDateRange, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';
import {
  canManagePreparationAssignment,
  getPreparationTeamLead,
  getPreparationTeamMembers,
} from '../../utils/preparationWorkflow';

const QC_LABELS: { key: keyof PreparationForm['qcChecklist']; label: string }[] = [
  { key: 'physicalCheck', label: 'Fiziksel / Kasa Kontrolü' },
  { key: 'batteryTest', label: 'Akü Şarj & Yük Testi' },
  { key: 'firmwareUpdated', label: 'Firmware & SNMP Güncelleme' },
  { key: 'accessoriesComplete', label: 'Kablo & Aksesuar Seti Tam' },
  { key: 'packagingVerified', label: 'Paletleme & Koruyucu Ambalaj' },
];

export const PreparationModule: React.FC<{ onNavigateShipment?: () => void }> = ({
  onNavigateShipment,
}) => {
  const {
    state,
    activeUser,
    activeRole,
    systemSettings,
    hasModulePerm,
    canViewDept,
    fieldAccess,
    formatAmount,
    notify,
    addPreparation,
    updatePreparation,
    assignPreparationStaff,
    addShipment,
  } = useCRM();

  const perm = hasModulePerm('preparation');
  const shipPerm = hasModulePerm('shipment');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');
  const serialAccess = fieldAccess('serialNumbers');
  const addrAccess = fieldAccess('shippingAddress');

  const [selected, setSelected] = useState<PreparationForm | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState('');
  const [assignmentError, setAssignmentError] = useState('');

  // Create form state (empty by default to prevent accidental wrong selections)
  const [customerId, setCustomerId] = useState('');
  const selectedCustomer = state.customers.find((c) => c.id === customerId);
  const [addressId, setAddressId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [discountPercent, setDiscountPercent] = useState(0);
  const [targetDate, setTargetDate] = useState('');
  const [notes, setNotes] = useState('');
  const preparationTeamMembers = getPreparationTeamMembers(state.users, state.roles);
  const canManageTeam =
    perm.approve &&
    (activeUser.departmentId === 'dept-ops' || activeUser.departmentId === 'dept-exec');
  const visiblePreparations = state.preparations.filter(
    (form) =>
      canViewDept(form.ownerDepartmentId) &&
      (canManageTeam ||
        form.assignedToUserId === activeUser.id ||
        form.assignedTo === activeUser.name)
  );
  const pendingAssignmentPreparations = visiblePreparations.filter(
    (form) =>
      !form.assignedToUserId &&
      !form.assignedTo &&
      canManagePreparationAssignment(activeUser, activeRole, form.teamLeadUserId)
  );

  const PREP_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    formNo: '',
    customer: '',
    warehouse: '',
    assignedTo: '',
    status: '',
  };
  const PREP_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Kayıt / Termin Başlangıcı', type: 'date' },
    { key: 'endDate', label: 'Kayıt / Termin Bitişi', type: 'date' },
    { key: 'formNo', label: 'Form / Proje / Sipariş No', type: 'text', placeholder: 'HZR / SIP...' },
    { key: 'customer', label: 'Cari / Şehir', type: 'text', placeholder: 'Firma veya şehir...' },
    {
      key: 'warehouse',
      label: 'Depo',
      type: 'select',
      options: [{ value: '', label: 'Tüm Depolar' }, ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w }))],
    },
    { key: 'assignedTo', label: 'Sorumlu', type: 'text', placeholder: 'Personel...' },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Planlandı', label: 'Planlandı' },
        { value: 'Hazırlanıyor', label: 'Hazırlanıyor' },
        { value: 'Kalite Kontrolde', label: 'Kalite Kontrolde' },
        { value: 'Sevke Hazır', label: 'Sevke Hazır' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(PREP_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>({
    ...PREP_DEFAULT,
  });

  const filteredPreps = appliedFilters
    ? visiblePreparations.filter((form) => {
        const cust = state.customers.find((c) => c.id === form.customerId);
        const addr = cust?.addresses.find((a) => a.id === form.shippingAddressId);
        const matchesDateRange = (value: string | undefined) =>
          Boolean(
            value &&
              (!appliedFilters.startDate || value >= appliedFilters.startDate) &&
              (!appliedFilters.endDate || value <= appliedFilters.endDate)
          );
        if (
          (appliedFilters.startDate || appliedFilters.endDate) &&
          !matchesDateRange(form.createdAt) &&
          !matchesDateRange(form.targetDate)
        )
          return false;
        if (appliedFilters.formNo) {
          const n = appliedFilters.formNo.trim().toLowerCase();
          if (
            !form.formNo.toLowerCase().includes(n) &&
            !(form.orderRef || '').toLowerCase().includes(n) &&
            !(form.projectCode || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.customer) {
          const n = appliedFilters.customer.trim().toLowerCase();
          if (
            !(cust?.name || '').toLowerCase().includes(n) &&
            !(cust?.code || '').toLowerCase().includes(n) &&
            !(addr?.city || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (
          appliedFilters.warehouse &&
          form.sourceWarehouse !== appliedFilters.warehouse &&
          form.targetWarehouse !== appliedFilters.warehouse
        )
          return false;
        if (
          appliedFilters.assignedTo &&
          !(form.assignedTo || '').toLowerCase().includes(appliedFilters.assignedTo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.status && form.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Ürün Hazırlık Formu" />;
  }

  const handleToggleQC = (
    form: PreparationForm,
    key: keyof PreparationForm['qcChecklist']
  ) => {
    if (!perm.edit || serialAccess !== 'edit') return;
    const updated: PreparationForm = {
      ...form,
      qcChecklist: {
        ...form.qcChecklist,
        [key]: !form.qcChecklist[key],
      },
    };
    updatePreparation(updated);
    if (selected?.id === form.id) setSelected(updated);
  };

  const handleStatusChange = (form: PreparationForm, status: PrepStatus) => {
    if (!perm.edit) return;
    if (status === 'Sevke Hazır') {
      const qcAllDone = Object.values(form.qcChecklist).every(Boolean);
      if (!qcAllDone) {
        notify(
          'warning',
          'Kalite Kontrol Eksik',
          'Sevke Hazır durumuna geçmek için 5/5 kalite kontrol maddesi tamamlanmalıdır.'
        );
        return;
      }
      const missingSerial = form.items.some(
        (it) => !it.serialNumbers || it.serialNumbers.length === 0
      );
      if (missingSerial) {
        notify(
          'warning',
          'Seri Numarası Gerekli',
          'Sevke Hazır durumuna geçmeden önce tüm ürün kalemleri için seri numarası giriniz.'
        );
        return;
      }
    }
    const updated = { ...form, status };
    updatePreparation(updated);
    if (selected?.id === form.id) setSelected(updated);
  };

  const handleAssignStaff = (staffUserId: string) => {
    if (!selected) return;
    const result = assignPreparationStaff(selected.id, staffUserId);
    if (!result.ok) {
      setAssignmentError(result.message);
      return;
    }

    const staff = state.users.find((user) => user.id === staffUserId);
    if (!staff) return;
    setSelected({
      ...selected,
      assignedTo: staff.name,
      assignedToUserId: staff.id,
      assignedByUserId: activeUser.id,
      assignedAt: new Date().toLocaleString('tr-TR'),
    });
    setAssignmentError('');
  };

  const handleTransferToShipment = (form: PreparationForm) => {
    if (!shipPerm.create) return;
    const existingShipment = state.shipments.find(
      (s) => s.preparationFormId === form.id
    );
    if (existingShipment) {
      notify(
        'warning',
        'Zaten Sevkiyata Aktarılmış',
        `${form.formNo} için ${existingShipment.shipmentNo} numaralı sevkiyat kaydı zaten mevcut.`
      );
      return;
    }
    const shipmentNo = generateDocumentNo(
      systemSettings.seriesPrefixes.shipment,
      'SVK',
      state.shipments.map((s) => s.shipmentNo),
      { pad: 3 }
    );
    const waybillNo = generateDocumentNo(
      'IRS',
      'IRS',
      state.shipments.map((s) => s.waybillNo),
      { pad: 6, compact: true }
    );
    addShipment({
      id: `ship-${Date.now()}`,
      shipmentNo,
      preparationFormId: form.id,
      orderRef: form.orderRef,
      sourceWarehouse: form.targetWarehouse || 'ÜRÜN HAZIRLIK',
      shipmentType: form.orderType || 'Normal',
      customerId: form.customerId,
      shippingAddressId: form.shippingAddressId,
      ownerDepartmentId: 'dept-logistics',
      waybillNo,
      carrier: 'Tunçmatik Kurumsal Filo',
      vehiclePlate: '34 TMC 502',
      dispatchDate: getLocalTodayISO(),
      status: 'Sevk Bekliyor',
      items: form.items,
      notes: `${form.formNo} ürün hazırlık formundan aktarıldı.`,
    });
    notify('success', 'Sevkiyat Kaydı Oluşturuldu', `${shipmentNo} sevkiyata aktarıldı.`);
    setSelected(null);
    onNavigateShipment?.();
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const prod = state.products.find((p) => p.id === productId);
    if (!prod || !selectedCustomer) return;
    const teamLead = getPreparationTeamLead(state.users, state.roles, state.departments);
    if (!teamLead) {
      setCreateError('Ürün Hazırlık ekibinde görev ataması yapabilecek bir sorumlu tanımlı değil.');
      return;
    }
    const formNo = generateDocumentNo(
      systemSettings.seriesPrefixes.preparation,
      'HZR',
      state.preparations.map((p) => p.formNo),
      { pad: 3 }
    );
    const newForm: PreparationForm = {
      id: `prep-${Date.now()}`,
      formNo,
      projectCode: `PRJ-${new Date().getFullYear()}-${String(100 + state.preparations.length)}`,
      responsibilityCenter: selectedCustomer.responsibilityCenter,
      salesRepCode: selectedCustomer.salesRepCode,
      sourceWarehouse: systemSettings.defaultWarehouse || 'Merkez Depo',
      targetWarehouse: 'ÜRÜN HAZIRLIK',
      customerId: selectedCustomer.id,
      shippingAddressId: addressId || selectedCustomer.addresses[0]?.id || '',
      ownerDepartmentId: 'dept-ops',
      assignedTo: '',
      teamLeadUserId: teamLead.id,
      customizationNotes: notes.trim() || undefined,
      createdAt: getLocalTodayISO(),
      targetDate,
      status: 'Planlandı',
      items: [
        {
          id: `li-${Date.now()}`,
          productId: prod.id,
          quantity,
          unitPrice: prod.listPrice,
          discountPercent: discountAccess === 'edit' ? discountPercent : 0,
          vatRate: prod.vatRate,
          serialNumbers: [],
        },
      ],
      qcChecklist: {
        physicalCheck: false,
        batteryTest: false,
        firmwareUpdated: false,
        accessoriesComplete: false,
        packagingVerified: false,
      },
      notes,
    };
    addPreparation(newForm);
    setCreateOpen(false);
    setCreateError('');
    setNotes('');
  };

  return (
    <div>
      <PageHeader
        title="Ürün Hazırlık Formu"
        actions={
          perm.create && (
            <button
              onClick={() => {
                setCreateError('');
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] transition-colors shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Hazırlık Formu
            </button>
          )
        }
      />

      {perm.approve && pendingAssignmentPreparations.length > 0 && (
        <section className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-amber-950">
              Personel Ataması Bekleyen İşler ({pendingAssignmentPreparations.length})
            </h2>
            <span className="text-[11px] text-amber-800">
              Sorumlu olduğunuz talepleri ekip personeline atayın.
            </span>
          </div>
          <div className="space-y-2">
            {pendingAssignmentPreparations.map((form) => (
              <div
                key={form.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-amber-200 bg-white p-3"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900">
                    {form.formNo} {form.orderRef ? `· ${form.orderRef}` : ''}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-600">
                    {state.customers.find((customer) => customer.id === form.customerId)?.name ?? 'Cari bilgisi yok'}
                    {' · '}
                    {form.items.map((item) => {
                      const product = state.products.find((candidate) => candidate.id === item.productId);
                      return `${item.quantity}× ${product?.sku ?? 'Ürün'}`;
                    }).join(' · ')}
                    {' · '}Termin: {form.targetDate || 'Belirtilmedi'}
                  </div>
                  {form.customizationNotes && (
                    <p className="mt-1 truncate text-[11px] text-amber-900">
                      {form.customizationNotes}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAssignmentError('');
                    setSelected(form);
                  }}
                  className="shrink-0 rounded-md bg-[#0B1F3A] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#143057]"
                >
                  Personele Ata
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <ModuleKpiStrip
        items={(() => {
          const totalQc = visiblePreparations.length * 5;
          const doneQc = visiblePreparations.reduce(
            (s, p) => s + Object.values(p.qcChecklist).filter(Boolean).length,
            0
          );
          const qcPct = totalQc > 0 ? Math.round((doneQc / totalQc) * 100) : 0;
          return [
            {
              label: 'Toplam Hazırlık Formu',
              value: visiblePreparations.length,
              badge: `${visiblePreparations.filter((p) => p.status === 'Kalite Kontrolde').length} Kalite Kontrolde`,
              sublabel: `${visiblePreparations.filter((p) => p.status === 'Hazırlanıyor').length} Hazırlanıyor`,
              accent: 'navy' as const,
              icon: <CheckSquare className="w-4 h-4" />,
            },
            {
              label: 'Sevke Hazır Formlar',
              value: visiblePreparations.filter((p) => p.status === 'Sevke Hazır').length,
              sublabel: 'Sevkiyata aktarılmaya hazır',
              accent: 'emerald' as const,
              icon: <Truck className="w-4 h-4" />,
            },
            ...(perm.approve
              ? [{
                  label: 'Personel Ataması Bekleyen',
                  value: pendingAssignmentPreparations.length,
                  sublabel: 'Ürün Hazırlık ekibi iş kuyruğu',
                  accent: 'amber' as const,
                  icon: <CheckSquare className="w-4 h-4" />,
                }]
              : []),
            {
              label: 'Ortalama Kalite Kontrol',
              value: `%${qcPct}`,
              badge: `${doneQc}/${totalQc} Kontrol`,
              sublabel: '5 adımlı kalite kontrol listesi',
              accent: 'blue' as const,
              icon: <CheckSquare className="w-4 h-4" />,
            },
            {
              label: 'Hazırlanan Cihaz Adedi',
              value: `${visiblePreparations.reduce((s, p) => s + p.items.reduce((is, i) => is + i.quantity, 0), 0)} Adet`,
              sublabel: 'Seri numarası atanan toplam ünite',
              accent: 'amber' as const,
              icon: <Square className="w-4 h-4" />,
            },
          ];
        })()}
      />

      <PorkodFilterBar
        title="Filtreleme — Ürün Hazırlık Formları"
        fields={PREP_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        helperText="Hazırlık formları varsayılan tarih aralığıyla otomatik listelenir; Ara ile filtreleri güncelleyebilirsiniz."
        onReset={() => {
          setDraftFilters(PREP_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredPreps.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_urun_hazirlik',
            ['Form No', 'Proje', 'Cari', 'Kaynak Depo', 'Hedef Depo', 'Sorumlu', 'Hedef Tarih', 'Durum'],
            filteredPreps.map((p) => [
              p.formNo,
              p.projectCode,
              state.customers.find((c) => c.id === p.customerId)?.name ?? '',
              p.sourceWarehouse,
              p.targetWarehouse,
              p.assignedTo,
              p.targetDate,
              p.status,
            ])
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Ürün Hazırlık Listesi Sorgu Bekliyor"
          description="Form no, cari, depo veya durum filtresini seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Form No</th>
                <th className="py-3 px-4">Cari & Sevk Lokasyonu</th>
                <th className="py-3 px-4">Ürün Kalemleri</th>
                <th className="py-3 px-4">Kalite Kontrol</th>
                {priceAccess !== 'hidden' && (
                  <th className="py-3 px-4 text-right">Toplam Tutar</th>
                )}
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredPreps.length === 0 ? (
                <tr>
                  <td colSpan={priceAccess !== 'hidden' ? 7 : 6} className="py-8 text-center text-slate-400">
                    Seçili filtre kriterlerine uygun hazırlık formu bulunamadı.
                  </td>
                </tr>
              ) : filteredPreps.map((form) => {
                const cust = state.customers.find((c) => c.id === form.customerId);
                const addr = cust?.addresses.find((a) => a.id === form.shippingAddressId);
                const qcDone = Object.values(form.qcChecklist).filter(Boolean).length;
                const totals = calcLineTotals(form.items);
                return (
                  <tr key={form.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{form.formNo}</div>
                      <div className="text-[11px] text-slate-400">
                        {form.projectCode} • {form.sourceWarehouse} → {form.targetWarehouse}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{cust?.name}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        <RestrictedValue access={addrAccess} compact>
                          {addr?.label} ({addr?.city})
                        </RestrictedValue>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      {form.items.map((it) => {
                        const prod = state.products.find((p) => p.id === it.productId);
                        return (
                          <div key={it.id} className="text-slate-700">
                            <span className="font-semibold">{it.quantity}x</span> {prod?.sku}
                          </div>
                        );
                      })}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <div className="w-20 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full transition-all"
                            style={{ width: `${(qcDone / 5) * 100}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-600 tabular-nums">
                          {qcDone}/5
                        </span>
                      </div>
                    </td>
                    {priceAccess !== 'hidden' && (
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatAmount(totals.grandTotal)}
                      </td>
                    )}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={form.status} />
                      <div className="mt-1 text-[10px] text-slate-500">
                        {form.assignedTo || 'Personel ataması bekliyor'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => {
                          setAssignmentError('');
                          setSelected(form);
                        }}
                        className="text-xs font-semibold text-[#0056A4] hover:text-[#0B1F3A] hover:underline"
                      >
                        Detay & Kontrol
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

      {/* Detail & QC Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.formNo} — Ürün Hazırlık & Kalite Kontrol Formu` : ''}
        subtitle={
          selected
            ? state.customers.find((c) => c.id === selected.customerId)?.name
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-5">
            {/* Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-500">Durum:</span>
                <StatusBadge status={selected.status} />
              </div>
              {perm.edit && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    ['Planlandı', 'Hazırlanıyor', 'Kalite Kontrolde', 'Sevke Hazır'] as PrepStatus[]
                  ).map((st) => (
                    <button
                      key={st}
                      onClick={() => handleStatusChange(selected, st)}
                      className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors ${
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

            <section className="space-y-3 rounded-md border border-blue-200 bg-blue-50/60 p-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Üretim & Hazırlık Yetkilisi
                  </div>
                  <div className="mt-1 font-semibold text-slate-800">
                    {state.users.find((user) => user.id === selected.teamLeadUserId)?.name ??
                      'Ekip sorumlusu atanmadı'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Atanan Personel
                  </div>
                  {perm.approve &&
                  (selected.teamLeadUserId === activeUser.id ||
                    activeUser.departmentId === 'dept-exec') ? (
                    <UserSelect
                      value={
                        selected.assignedToUserId ??
                        state.users.find((user) => user.name === selected.assignedTo)?.id ??
                        ''
                      }
                      valueMode="userId"
                      allowedUserIds={preparationTeamMembers.map((user) => user.id)}
                      allowUnlistedValue={false}
                      clearable={false}
                      disabled={preparationTeamMembers.length === 0}
                      onChange={handleAssignStaff}
                      placeholder="Ekip personeli seçin..."
                    />
                  ) : (
                    <div className="mt-1 font-semibold text-slate-800">
                      {selected.assignedTo || 'Yetkili personel ataması bekleniyor'}
                    </div>
                  )}
                  {selected.assignedByUserId && selected.assignedAt && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Atayan: {state.users.find((user) => user.id === selected.assignedByUserId)?.name ?? 'Kullanıcı bulunamadı'}
                      {' · '}{selected.assignedAt}
                    </p>
                  )}
                  {preparationTeamMembers.length === 0 && perm.approve && (
                    <p className="mt-1 text-[10px] text-amber-800">
                      Atanabilir Ürün Hazırlık personeli bulunamadı.
                    </p>
                  )}
                </div>
              </div>
              {assignmentError && (
                <div role="alert" className="rounded border border-red-200 bg-red-50 p-2 text-red-800">
                  {assignmentError}
                </div>
              )}
              {selected.customizationNotes && (
                <div className="border-t border-blue-200 pt-2">
                  <div className="text-[10px] font-bold uppercase text-slate-500">
                    Özelleştirme / Hazırlık Talimatı
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-slate-800">
                    {selected.customizationNotes}
                  </p>
                </div>
              )}
            </section>

            {/* Editable Operational Header Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Kaynak Depo
                </label>
                <select
                  disabled={!perm.edit}
                  value={selected.sourceWarehouse}
                  onChange={(e) => {
                    const updated = {
                      ...selected,
                      sourceWarehouse: e.target.value as MikroWarehouse,
                    };
                    updatePreparation(updated);
                    setSelected(updated);
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-50"
                >
                  {MIKRO_WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Hedef Depo
                </label>
                <select
                  disabled={!perm.edit}
                  value={selected.targetWarehouse}
                  onChange={(e) => {
                    const updated = {
                      ...selected,
                      targetWarehouse: e.target.value as MikroWarehouse,
                    };
                    updatePreparation(updated);
                    setSelected(updated);
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-50"
                >
                  {MIKRO_WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Hedef Tarih
                </label>
                <input
                  type="date"
                  disabled={!perm.edit}
                  value={selected.targetDate}
                  onChange={(e) => {
                    const updated = { ...selected, targetDate: e.target.value };
                    updatePreparation(updated);
                    setSelected(updated);
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-50"
                />
              </div>
            </div>

            {/* Line Items */}
            <div>
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                Hazırlanacak Cihazlar & Seri Numaraları
              </h4>
              <div className="border border-slate-200 rounded-md overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2 px-3">Ürün</th>
                      <th className="py-2 px-3 text-right">Adet</th>
                      <th className="py-2 px-3">Seri Numaraları</th>
                      {priceAccess !== 'hidden' && (
                        <th className="py-2 px-3 text-right">Birim Fiyat</th>
                      )}
                      {discountAccess !== 'hidden' && (
                        <th className="py-2 px-3 text-right">İskonto</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selected.items.map((it) => {
                      const prod = state.products.find((p) => p.id === it.productId);
                      const unitPriceTRY =
                        it.unitPrice * resolveItemRateTRY(it, systemSettings.exchangeRates);
                      return (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3 font-medium text-slate-900">
                            {prod?.name}
                            <div className="text-[11px] font-mono text-slate-400">{prod?.sku}</div>
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums">{it.quantity}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px] text-slate-600">
                            <RestrictedValue access={serialAccess} compact>
                              <input
                                type="text"
                                disabled={!perm.edit || serialAccess !== 'edit'}
                                value={it.serialNumbers.join(', ')}
                                onChange={(e) => {
                                  const nextSerials = e.target.value
                                    .split(',')
                                    .map((x) => x.trim())
                                    .filter(Boolean);
                                  const updated = {
                                    ...selected,
                                    items: selected.items.map((x) =>
                                      x.id === it.id ? { ...x, serialNumbers: nextSerials } : x
                                    ),
                                  };
                                  updatePreparation(updated);
                                  setSelected(updated);
                                }}
                                placeholder="Seri numaralarını virgülle girin..."
                                className="w-full border border-slate-200 rounded px-2 py-1 font-mono text-[11px] bg-white disabled:bg-slate-50"
                              />
                            </RestrictedValue>
                          </td>
                          {priceAccess !== 'hidden' && (
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              {formatAmount(unitPriceTRY)}
                            </td>
                          )}
                          {discountAccess !== 'hidden' && (
                            <td className="py-2.5 px-3 text-right tabular-nums">
                              %{it.discountPercent}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* QC Checklist */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Kalite Kontrol Onay Listesi
                </h4>
                {(!perm.edit || serialAccess !== 'edit') && (
                  <span className="text-[11px] text-slate-400">Salt Okunur</span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {QC_LABELS.map((qc) => {
                  const checked = selected.qcChecklist[qc.key];
                  return (
                    <button
                      key={qc.key}
                      type="button"
                      disabled={!perm.edit || serialAccess !== 'edit'}
                      onClick={() => handleToggleQC(selected, qc.key)}
                      className={`flex items-center gap-2.5 p-2.5 rounded-md border text-xs text-left transition-colors ${
                        checked
                          ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      } disabled:opacity-70 disabled:cursor-not-allowed`}
                    >
                      {checked ? (
                        <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span>{qc.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="text-xs">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Teknik Hazırlık & Kalite Kontrol Notu
              </label>
              <textarea
                rows={2}
                disabled={!perm.edit}
                value={selected.notes}
                onChange={(e) => {
                  const updated = { ...selected, notes: e.target.value };
                  updatePreparation(updated);
                  setSelected(updated);
                }}
                placeholder="Cihaz konfigürasyon, akü testi veya paketleme notu..."
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
              />
            </div>

            <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />

            {/* Transfer to Shipment Action */}
            {selected.status === 'Sevke Hazır' && shipPerm.create && (
              <div className="pt-3 border-t border-slate-200 flex justify-end">
                <button
                  onClick={() => handleTransferToShipment(selected)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0056A4] text-white text-xs font-semibold hover:bg-[#004485] transition-colors"
                >
                  <Truck className="w-4 h-4" />
                  Sevkiyat Kaydı Oluştur
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Ürün Hazırlık Formu Oluştur"
        subtitle="Cari, sevk adresi ve hazırlanacak ürün kalemini belirleyin"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Cari (En az 3 harf yazın veya tablo ikonundan seçin)
              </label>
              <CustomerLookup
                customers={state.customers}
                value={customerId}
                onChange={(newCid) => {
                  setCustomerId(newCid);
                  const c = state.customers.find((x) => x.id === newCid);
                  setAddressId(c?.addresses[0]?.id ?? '');
                }}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sevk Adresi</label>
              <select
                value={addressId}
                onChange={(e) => setAddressId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {selectedCustomer?.addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Ürün (Stok Kodu / Adı)</label>
              <ProductLookup
                products={state.products}
                value={productId}
                priceAccess={priceAccess}
                formatAmount={formatAmount}
                onChange={setProductId}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Adet</label>
              <input
                type="number"
                min={1}
                max={20}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Hedef Hazırlık Tarihi</label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                İskonto Oranı (%)
              </label>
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
                  <RestrictedValue access={discountAccess}>Salt Okunur (%0)</RestrictedValue>
                </div>
              )}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Hazırlık & Konfigürasyon Notu</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opsiyonel kart, paralel bağlantı veya akü kabini notları..."
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>

          {createError && (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2.5 text-red-800">
              {createError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium hover:bg-slate-50"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Formu Kaydet
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
