import React, { useState } from 'react';
import { ArrowRight, Cpu, FileSpreadsheet, MapPin, Plus, Printer, Truck } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { ShipmentRecord, ShipmentStatus } from '../../types/crm';
import { calcLineTotals, resolveItemRateTRY } from '../../utils/permissions';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  RestrictedValue,
  StatusBadge,
} from '../ui/CorporateUI';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { PrintTemplateModal, PrintTemplatePayload } from '../ui/PrintTemplateModal';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { exportToCsv } from '../../utils/exportCsv';
import { MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
import {
  addLocalDaysISO,
  addLocalYearsISO,
  getLastMonthDateRange,
  getLocalTodayISO,
} from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

export const ShipmentModule: React.FC<{ onNavigateStartup?: () => void }> = ({
  onNavigateStartup,
}) => {
  const {
    state,
    activeUser,
    activeCompany,
    hasModulePerm,
    canViewDept,
    fieldAccess,
    formatAmount,
    notify,
    addShipment,
    updateShipment,
    addStartup,
    addInvoice,
    addTimelineEntry,
    systemSettings,
  } = useCRM();
  const perm = hasModulePerm('shipment');
  const startupPerm = hasModulePerm('startup');
  const invPerm = hasModulePerm('invoices');
  const priceAccess = fieldAccess('unitPrice');
  const addrAccess = fieldAccess('shippingAddress');
  const serialAccess = fieldAccess('serialNumbers');

  const [selected, setSelected] = useState<ShipmentRecord | null>(null);
  const [printPayload, setPrintPayload] = useState<PrintTemplatePayload | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Create shipment modal state (empty by default to prevent accidental wrong selections)
  const [newCustomerId, setNewCustomerId] = useState('');
  const newCust = state.customers.find((c) => c.id === newCustomerId);
  const [newAddressId, setNewAddressId] = useState('');
  const [newProductId, setNewProductId] = useState('');
  const [newQty, setNewQty] = useState(1);
  const [newWarehouse, setNewWarehouse] = useState<MikroWarehouse | ''>('');
  const [newCarrier, setNewCarrier] = useState('');
  const [newPlate, setNewPlate] = useState('');
  const [newNotes, setNewNotes] = useState('');

  const SHIP_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    docNo: '',
    customer: '',
    city: '',
    warehouse: '',
    carrier: '',
    status: '',
  };
  const SHIP_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'docNo', label: 'Sevkiyat / İrsaliye No', type: 'text', placeholder: 'SVK / IRS...' },
    { key: 'customer', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'Firma adı...' },
    { key: 'city', label: 'Sevk İli / İlçesi', type: 'text', placeholder: 'İstanbul, Ankara...' },
    {
      key: 'warehouse',
      label: 'Çıkış Deposu',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w }))],
    },
    { key: 'carrier', label: 'Nakliye / Plaka', type: 'text', placeholder: 'Plaka veya kargo...' },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Sevk Bekliyor', label: 'Sevk Bekliyor' },
        { value: 'Yolda', label: 'Yolda' },
        { value: 'Teslim Edildi', label: 'Teslim Edildi' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(SHIP_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const scopedShipments = state.shipments.filter((s) =>
    canViewDept(s.ownerDepartmentId)
  );
  const filteredShipments = appliedFilters
    ? scopedShipments.filter((s) => {
        const cust = state.customers.find((c) => c.id === s.customerId);
        const addr = cust?.addresses.find((a) => a.id === s.shippingAddressId);
        if (appliedFilters.startDate && s.dispatchDate < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && s.dispatchDate > appliedFilters.endDate) return false;
        if (appliedFilters.docNo) {
          const n = appliedFilters.docNo.trim().toLowerCase();
          if (
            !s.shipmentNo.toLowerCase().includes(n) &&
            !s.waybillNo.toLowerCase().includes(n)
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
        if (appliedFilters.city) {
          const n = appliedFilters.city.trim().toLowerCase();
          if (
            !(addr?.city || '').toLowerCase().includes(n) &&
            !(addr?.district || '').toLowerCase().includes(n) &&
            !(addr?.label || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.warehouse && s.sourceWarehouse !== appliedFilters.warehouse) return false;
        if (appliedFilters.carrier) {
          const n = appliedFilters.carrier.trim().toLowerCase();
          if (
            !s.carrier.toLowerCase().includes(n) &&
            !s.vehiclePlate.toLowerCase().includes(n)
          )
            return false;
        }
        if (appliedFilters.status && s.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Ürün Sevkiyat" />;
  }

  const handleStatusChange = (ship: ShipmentRecord, status: ShipmentStatus) => {
    if (!perm.edit) return;
    const updated: ShipmentRecord = {
      ...ship,
      status,
      deliveredDate:
        status === 'Teslim Edildi' ? getLocalTodayISO() : ship.deliveredDate,
    };
    updateShipment(updated);
    setSelected(updated);
  };

  const handleCreateStartup = (ship: ShipmentRecord) => {
    if (!startupPerm.create) return;
    const existingStartup = state.startups.find((st) => st.shipmentId === ship.id);
    if (existingStartup) {
      notify(
        'warning',
        'Startup Kaydı Zaten Mevcut',
        `${ship.shipmentNo} için ${existingStartup.startupNo} numaralı iş emri zaten açılmış.`
      );
      return;
    }
    const serials = ship.items.flatMap((i) => i.serialNumbers);
    const todayISO = getLocalTodayISO();
    const warrantyEndISO = addLocalYearsISO(2, todayISO);
    const startupNo = generateDocumentNo(
      systemSettings.seriesPrefixes.startup,
      'TS',
      state.startups.map((s) => s.startupNo),
      { pad: 3 }
    );
    const serviceEngineer =
      state.users.find(
        (u) => u.departmentId === 'dept-service' && !u.isSupervisor
      ) ??
      state.users.find((u) => u.departmentId === 'dept-service') ??
      activeUser;

    addStartup({
      id: `stp-${Date.now()}`,
      startupNo,
      serviceType: 'DEVREYE ALMA',
      shipmentId: ship.id,
      requestSource: 'İç Operasyon',
      serviceMovement: 'Yerinde Teknik Servis',
      customerId: ship.customerId,
      shippingAddressId: ship.shippingAddressId,
      ownerDepartmentId: 'dept-service',
      engineerName: serviceEngineer.name,
      commissionDate: todayISO,
      warrantyEndDate: warrantyEndISO,
      status: 'Planlandı',
      serialNumbers: serials,
      measurementsAvailable: false,
      measurements: {
        inputVoltageV: 0,
        outputVoltageV: 0,
        frequencyHz: 0,
        loadPercent: 0,
        batteryVoltageV: 0,
        ambientTempC: 0,
        groundingOk: false,
      },
      customerSignatory: '',
      notes: `${ship.shipmentNo} sevkiyatı teslim alındı, devreye alma planlandı.`,
    });
    notify('success', 'Startup İş Emri Açıldı', `${startupNo} (${serviceEngineer.name}) oluşturuldu.`);
    setSelected(null);
    onNavigateStartup?.();
  };

  const patchSelected = (patch: Partial<ShipmentRecord>) => {
    if (!selected || !perm.edit) return;
    const updated = { ...selected, ...patch };
    updateShipment(updated);
    setSelected(updated);
  };

  const handleCreateInvoiceFromShipment = async (ship: ShipmentRecord) => {
    if (!invPerm.create) return;
    const existingInvoice = state.invoices.find(
      (inv) => inv.sourceType === 'Sevkiyat' && inv.sourceRef === ship.shipmentNo
    );
    if (existingInvoice) {
      notify(
        'warning',
        'Fatura Zaten Mevcut',
        `${ship.shipmentNo} için ${existingInvoice.invoiceNo} numaralı fatura zaten oluşturulmuş.`
      );
      return;
    }
    const cust = state.customers.find((c) => c.id === ship.customerId);
    const totals = calcLineTotals(ship.items, systemSettings.exchangeRates);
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
      invoiceType: 'Toptan',
      eInvoice: true,
      eInvoiceType: cust?.eInvoiceType ?? 'Ticari Fatura',
      responsibilityCenter: cust?.responsibilityCenter ?? 'N01 - NORMAL SATIŞ',
      sourceType: 'Sevkiyat',
      sourceRef: ship.shipmentNo,
      customerId: ship.customerId,
      ownerDepartmentId: 'dept-finance',
      issueDate,
      dueDate,
      status: 'Taslak',
      subTotal: totals.subTotal,
      discountTotal: totals.discountTotal,
      vatTotal: totals.vatTotal,
      grandTotal: totals.grandTotal,
      paidAmount: 0,
      notes: `${ship.shipmentNo} / İrsaliye ${ship.waybillNo} üzerinden oluşturuldu.`,
    });
    if (!res.ok) {
      notify('warning', 'Fatura Oluşturulamadı', res.message);
      return;
    }
    addTimelineEntry({
      entityId: ship.id,
      type: 'system',
      content: `${invNo} taslak faturası sevkiyattan oluşturuldu.`,
    });
    notify('success', 'Fatura Oluşturuldu', `${invNo} Fatura & Tahsilat modülüne eklendi.`);
  };

  const handleCreateShipment = (e: React.FormEvent) => {
    e.preventDefault();
    const prod = state.products.find((p) => p.id === newProductId);
    if (!prod || !newCust || !newWarehouse) {
      notify('warning', 'Eksik Bilgi', 'Lütfen Cari, Ürün ve Çıkış Deposu alanlarını seçiniz.');
      return;
    }
    const avail = prod.warehouseStock[newWarehouse] ?? prod.stockQty ?? 0;
    if (avail < newQty) {
      notify(
        'error',
        'Yetersiz Depo Stoğu',
        `${prod.sku} için ${newWarehouse} stoğu yetersiz (Mevcut: ${avail}, İstenen: ${newQty}).`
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
    const newShip: ShipmentRecord = {
      id: `ship-${Date.now()}`,
      shipmentNo,
      waybillNo,
      sourceWarehouse: newWarehouse,
      shipmentType: 'Normal',
      customerId: newCust.id,
      shippingAddressId: newAddressId || newCust.addresses[0]?.id || '',
      ownerDepartmentId: activeUser.departmentId || 'dept-logistics',
      carrier: newCarrier,
      vehiclePlate: newPlate,
      dispatchDate: getLocalTodayISO(),
      status: 'Sevk Bekliyor',
      items: [
        {
          id: `sli-${Date.now()}`,
          productId: prod.id,
          quantity: newQty,
          unitPrice: prod.listPrice,
          discountPercent: 0,
          vatRate: prod.vatRate || systemSettings.defaultVatRate,
          serialNumbers: Array.from(
            { length: newQty },
            (_, idx) => `${prod.sku.replace(/[^A-Z0-9]/gi, '').slice(0, 8)}-${new Date().getFullYear().toString().slice(-2)}-${String(100 + idx)}`
          ),
        },
      ],
      notes: newNotes,
    };
    addShipment(newShip);
    notify('success', 'Sevkiyat Oluşturuldu', `${shipmentNo} kaydı eklendi.`);
    setCreateOpen(false);
    setNewNotes('');
    setAppliedFilters((prev) => prev ?? { ...draftFilters });
    setSelected(newShip);
  };

  return (
    <div>
      <PageHeader
        title="Ürün Sevkiyat"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Sevkiyat Oluştur
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Toplam Sevkiyat',
            value: state.shipments.length,
            badge: `${state.shipments.filter((s) => s.status === 'Yolda').length} Yolda`,
            sublabel: `${state.shipments.filter((s) => s.status === 'Sevk Bekliyor').length} Sevk Bekliyor`,
            accent: 'navy',
            icon: <Truck className="w-4 h-4" />,
          },
          {
            label: 'Teslim Edilen Sevkiyat',
            value: state.shipments.filter((s) => s.status === 'Teslim Edildi').length,
            badge: `%${
              state.shipments.length > 0
                ? Math.round(
                    (state.shipments.filter((s) => s.status === 'Teslim Edildi').length /
                      state.shipments.length) *
                      100
                  )
                : 0
            }`,
            sublabel: 'Teslimat tamamlanma oranı',
            accent: 'emerald',
            icon: <MapPin className="w-4 h-4" />,
          },
          ...(priceAccess !== 'hidden'
            ? [
                {
                  label: `Toplam Sevk Tutarı (${state.displayCurrency})`,
                  value: formatAmount(
                    state.shipments.reduce((s, sh) => s + calcLineTotals(sh.items).grandTotal, 0)
                  ),
                  sublabel: 'İrsaliyeli sevk edilen toplam değer',
                  accent: 'blue' as const,
                  icon: <FileSpreadsheet className="w-4 h-4" />,
                },
              ]
            : []),
          {
            label: 'Sevk Edilen Cihaz Adedi',
            value: `${state.shipments.reduce((s, sh) => s + sh.items.reduce((is, i) => is + i.quantity, 0), 0)} Adet`,
            sublabel: 'Toplam sevk edilen ürün kalemi',
            accent: 'amber',
            icon: <Cpu className="w-4 h-4" />,
          },
        ]}
      />

      <PorkodFilterBar
        title="Filtreleme — Ürün Sevkiyat & Sevk Adresi"
        fields={SHIP_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(SHIP_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredShipments.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_sevkiyatlar',
            ['Sevkiyat No', 'İrsaliye No', 'Cari', 'Depo', 'Nakliye', 'Plaka', 'Sevk Tarihi', 'Teslim', 'Durum'],
            filteredShipments.map((s) => [
              s.shipmentNo,
              s.waybillNo,
              state.customers.find((c) => c.id === s.customerId)?.name ?? '',
              s.sourceWarehouse,
              addrAccess === 'hidden' ? '•••' : s.carrier,
              addrAccess === 'hidden' ? '•••' : s.vehiclePlate,
              s.dispatchDate,
              s.deliveredDate ?? '',
              s.status,
            ])
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Sevkiyat Listesi Sorgu Bekliyor"
          description="İrsaliye no, cari, sevk ili/adresi, depo veya durum seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Sevkiyat / İrsaliye</th>
                <th className="py-3 px-4">Cari & Sevk Adresi</th>
                <th className="py-3 px-4">Nakliye & Plaka</th>
                <th className="py-3 px-4">Sevk Tarihi</th>
                {priceAccess !== 'hidden' && (
                  <th className="py-3 px-4 text-right">Sevkiyat Tutarı</th>
                )}
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredShipments.length === 0 ? (
                <tr>
                  <td colSpan={priceAccess !== 'hidden' ? 7 : 6} className="py-8 text-center text-slate-400">
                    Filtre kriterine uygun sevkiyat kaydı bulunamadı.
                  </td>
                </tr>
              ) : filteredShipments.map((s) => {
                const cust = state.customers.find((c) => c.id === s.customerId);
                const addr = cust?.addresses.find((a) => a.id === s.shippingAddressId);
                const totals = calcLineTotals(s.items);
                return (
                  <tr key={s.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{s.shipmentNo}</div>
                      <div className="text-[11px] font-mono text-slate-400">{s.waybillNo}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{cust?.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-slate-400" />
                        <RestrictedValue access={addrAccess} compact>
                          {addr?.label} • {addr?.district}/{addr?.city}
                        </RestrictedValue>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="text-slate-800 font-medium">{s.carrier}</div>
                      <div className="text-[11px] font-mono text-slate-500">{s.vehiclePlate}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-600 tabular-nums">
                      <div>{s.dispatchDate}</div>
                      {s.deliveredDate && (
                        <div className="text-[11px] text-emerald-700">
                          Teslim: {s.deliveredDate}
                        </div>
                      )}
                    </td>
                    {priceAccess !== 'hidden' && (
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatAmount(totals.grandTotal)}
                      </td>
                    )}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={s.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        onClick={() => setSelected(s)}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        Yönet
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
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.shipmentNo} — Sevkiyat & İrsaliye Yönetimi` : ''}
        subtitle={
          selected
            ? `${state.customers.find((c) => c.id === selected.customerId)?.name ?? ''} • İrsaliye: ${selected.waybillNo}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (() => {
          const cust = state.customers.find((c) => c.id === selected.customerId);
          const addr = cust?.addresses.find((a) => a.id === selected.shippingAddressId);
          const totals = calcLineTotals(selected.items);
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#0056A4]" />
                  <StatusBadge status={selected.status} />
                </div>
                {perm.edit && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['Sevk Bekliyor', 'Yolda', 'Teslim Edildi'] as ShipmentStatus[]).map((st) => (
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

              {/* Editable Logistics & Waybill Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    İrsaliye No
                  </label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.waybillNo}
                    onChange={(e) => patchSelected({ waybillNo: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Çıkış Deposu
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.sourceWarehouse}
                    onChange={(e) =>
                      patchSelected({ sourceWarehouse: e.target.value as MikroWarehouse })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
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
                    Nakliye / Kargo Firması
                  </label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.carrier}
                    onChange={(e) => patchSelected({ carrier: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Araç Plakası / Takip Kodu
                  </label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.vehiclePlate}
                    onChange={(e) => patchSelected({ vehiclePlate: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Sevk Tarihi
                  </label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={selected.dispatchDate}
                    onChange={(e) => patchSelected({ dispatchDate: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Teslim Tarihi
                  </label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={selected.deliveredDate ?? ''}
                    onChange={(e) => patchSelected({ deliveredDate: e.target.value || undefined })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
              </div>

              {/* Shipping Address Selector */}
              <div className="border border-slate-200 rounded-md p-3 bg-slate-50/50">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-500">
                    Sevk Adresi & Teslimat Yetkilisi
                  </span>
                  {perm.edit && addrAccess === 'edit' && cust && cust.addresses.length > 1 && (
                    <select
                      value={selected.shippingAddressId}
                      onChange={(e) => patchSelected({ shippingAddressId: e.target.value })}
                      className="border border-slate-300 rounded px-2 py-0.5 text-[11px] bg-white"
                    >
                      {cust.addresses.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label} ({a.district}/{a.city})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <RestrictedValue access={addrAccess}>
                  <div className="font-semibold text-slate-900">{addr?.label ?? '—'}</div>
                  <div className="text-slate-600 mt-0.5">{addr?.fullAddress ?? '—'}</div>
                  <div className="text-slate-500 mt-1">
                    {addr?.contactName} • {addr?.contactPhone}
                  </div>
                </RestrictedValue>
              </div>

              {/* Shipped Items & Serial Numbers */}
              <div>
                <div className="text-[10px] font-bold uppercase text-slate-500 mb-1.5">
                  Sevk Edilen Ürün Kalemleri & Seri Numaraları ({selected.items.length} Kalem)
                </div>
                <div className="border border-slate-200 rounded-md overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Stok / Ürün</th>
                        <th className="py-2 px-3 text-right">Adet</th>
                        <th className="py-2 px-3">Seri Numaraları</th>
                        {priceAccess !== 'hidden' && (
                          <th className="py-2 px-3 text-right">Tutar</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selected.items.map((it) => {
                        const prod = state.products.find((p) => p.id === it.productId);
                        const rate = resolveItemRateTRY(it, systemSettings.exchangeRates);
                        const lineNetTRY =
                          it.quantity *
                          it.unitPrice *
                          rate *
                          (1 - it.discountPercent / 100) *
                          (1 - (it.discount2Percent ?? 0) / 100);
                        return (
                          <tr key={it.id}>
                            <td className="py-2 px-3">
                              <div className="font-semibold text-slate-900">{prod?.name ?? it.productId}</div>
                              <div className="text-[10px] font-mono text-slate-400">{prod?.sku}</div>
                            </td>
                            <td className="py-2 px-3 text-right font-semibold tabular-nums">
                              {it.quantity}
                            </td>
                            <td className="py-2 px-3">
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
                                    patchSelected({
                                      items: selected.items.map((x) =>
                                        x.id === it.id ? { ...x, serialNumbers: nextSerials } : x
                                      ),
                                    });
                                  }}
                                  placeholder="Seri no virgülle ayırın..."
                                  className="w-full border border-slate-200 rounded px-2 py-1 font-mono text-[11px] bg-white disabled:bg-slate-50"
                                />
                              </RestrictedValue>
                            </td>
                            {priceAccess !== 'hidden' && (
                              <td className="py-2 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                                {formatAmount(lineNetTRY)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                {priceAccess !== 'hidden' && (
                  <div className="text-right text-xs font-bold text-slate-900 mt-1.5 tabular-nums">
                    KDV Dahil Sevkiyat Toplamı: {formatAmount(totals.grandTotal)}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Lojistik / Teslimat Notu
                </label>
                <textarea
                  rows={2}
                  disabled={!perm.edit}
                  value={selected.notes}
                  onChange={(e) => patchSelected({ notes: e.target.value })}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
                />
              </div>

              <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />

              <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setPrintPayload({ kind: 'shipment', data: selected })}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                >
                  <Printer className="w-3.5 h-3.5 text-[#0056A4]" />
                  İrsaliye / Sevk Formu Yazdır
                </button>
                <div className="flex flex-wrap gap-2">
                {selected.status === 'Teslim Edildi' && invPerm.create && (
                  <button
                    type="button"
                    onClick={() => handleCreateInvoiceFromShipment(selected)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 font-semibold hover:bg-emerald-100"
                  >
                    <FileSpreadsheet className="w-4 h-4" />
                    Sevkiyattan Fatura Oluştur
                  </button>
                )}
                {selected.status === 'Teslim Edildi' && startupPerm.create && (
                  <button
                    type="button"
                    onClick={() => handleCreateStartup(selected)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                  >
                    <Cpu className="w-4 h-4" />
                    Startup (Devreye Alma) Formu Oluştur
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Create New Shipment Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Sevkiyat & İrsaliye Oluştur"
        subtitle="Depo çıkışı, araç/kargo ataması ve irsaliye kaydı açın"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateShipment} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Cari Seçimi *</label>
            <CustomerLookup
              customers={state.customers.filter((c) => canViewDept(c.ownerDepartmentId))}
              value={newCustomerId}
              onChange={(cid) => {
                setNewCustomerId(cid);
                const c = state.customers.find((x) => x.id === cid);
                setNewAddressId(c?.addresses[0]?.id ?? '');
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sevk Adresi</label>
              <select
                value={newAddressId}
                onChange={(e) => setNewAddressId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Sevk Adresi Seçiniz...</option>
                {(newCust?.addresses ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.district}/{a.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Çıkış Deposu *</label>
              <select
                required
                value={newWarehouse}
                onChange={(e) => setNewWarehouse(e.target.value as MikroWarehouse | '')}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Depo Seçiniz...</option>
                {MIKRO_WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Sevk Edilecek Ürün *</label>
              <ProductLookup
                products={state.products}
                value={newProductId}
                onChange={setNewProductId}
                priceAccess={priceAccess}
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Adet *</label>
              <input
                type="number"
                min={1}
                value={newQty}
                onChange={(e) => setNewQty(Math.max(1, Number(e.target.value)))}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Nakliye / Kargo Firması</label>
              <input
                type="text"
                value={newCarrier}
                onChange={(e) => setNewCarrier(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Araç Plakası / Takip No</label>
              <input
                type="text"
                value={newPlate}
                onChange={(e) => setNewPlate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Lojistik Notu</label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Randevulu teslimat, vinç/forklift notu vb."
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
              Sevkiyatı Oluştur
            </button>
          </div>
        </form>
      </Modal>

      <PrintTemplateModal
        payload={printPayload}
        onClose={() => setPrintPayload(null)}
        customers={state.customers}
        products={state.products}
        companyFullName={activeCompany.fullName}
        hideFinancials={priceAccess === 'hidden'}
      />
    </div>
  );
};
