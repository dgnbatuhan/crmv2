import React, { useState } from 'react';
import { Cpu, HardDrive, Plus, ShieldCheck, Wrench } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { DeviceRecord } from '../../types/crm';
import { MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { CustomFieldsSection } from '../ui/CustomFieldsSection';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { exportToCsv } from '../../utils/exportCsv';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

export const DevicesModule: React.FC<{ onNavigateStartup?: () => void }> = ({
  onNavigateStartup,
}) => {
  const {
    state,
    activeUser,
    systemSettings,
    hasModulePerm,
    canViewDept,
    fieldAccess,
    notify,
    addDevice,
    updateDevice,
    addStartup,
  } = useCRM();
  const perm = hasModulePerm('devices');
  const startupPerm = hasModulePerm('startup');
  const serialAccess = fieldAccess('serialNumbers');
  const warrantyAccess = fieldAccess('warrantyTerms');
  const priceAccess = fieldAccess('unitPrice');

  const [selected, setSelected] = useState<DeviceRecord | null>(null);
  const [detailTab, setDetailTab] = useState<'detay' | 'isemirleri' | 'hareketler'>('detay');
  const [createOpen, setCreateOpen] = useState(false);

  const [serialNo, setSerialNo] = useState('');
  const [productId, setProductId] = useState('');
  const [customerId, setCustomerId] = useState('');
  const selectedCust = state.customers.find((c) => c.id === customerId);
  const [addressId, setAddressId] = useState('');
  const [warehouse, setWarehouse] = useState<MikroWarehouse | ''>('');
  const [warrantyStart, setWarrantyStart] = useState('');
  const [warrantyEnd, setWarrantyEnd] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [waybillNo, setWaybillNo] = useState('');

  const DEV_DEFAULT: Record<string, string> = {
    serialNo: '',
    sku: '',
    customer: '',
    warehouse: '',
    warranty: '',
    docNo: '',
  };
  const DEV_FIELDS: PorkodFilterField[] = [
    { key: 'serialNo', label: 'Seri No', type: 'text', placeholder: 'TSK-2612...' },
    { key: 'sku', label: 'Stok Kodu / Ürün', type: 'text', placeholder: 'TSK...' },
    { key: 'customer', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'Firma adı...' },
    {
      key: 'warehouse',
      label: 'Depo',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w }))],
    },
    {
      key: 'warranty',
      label: 'Garanti Durumu',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'active', label: 'Garantili' },
        { value: 'expired', label: 'Garanti Bitti' },
        { value: 'none', label: 'Garantisiz' },
      ],
    },
    { key: 'docNo', label: 'Fatura / İrsaliye No', type: 'text', placeholder: 'TME / IRS...' },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(DEV_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);

  const scopedDevices = state.devices.filter((dev) => {
    if (dev.ownerDepartmentId) return canViewDept(dev.ownerDepartmentId);
    const cust = state.customers.find((c) => c.id === dev.customerId);
    return cust ? canViewDept(cust.ownerDepartmentId) : true;
  });

  const filteredDevices = appliedFilters
    ? scopedDevices.filter((dev) => {
        const prod = state.products.find((p) => p.id === dev.productId);
        const cust = state.customers.find((c) => c.id === dev.customerId);
        if (
          appliedFilters.serialNo &&
          !dev.serialNo.toLowerCase().includes(appliedFilters.serialNo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.sku) {
          const n = appliedFilters.sku.trim().toLowerCase();
          if (
            !(prod?.sku || '').toLowerCase().includes(n) &&
            !(prod?.name || '').toLowerCase().includes(n)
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
        if (appliedFilters.warehouse && dev.warehouse !== appliedFilters.warehouse) return false;
        if (appliedFilters.warranty) {
          const diff = new Date(dev.warrantyEndDate).getTime() - Date.now();
          if (appliedFilters.warranty === 'none' && !dev.noWarranty) return false;
          if (appliedFilters.warranty === 'active' && (dev.noWarranty || diff < 0)) return false;
          if (appliedFilters.warranty === 'expired' && (dev.noWarranty || diff >= 0)) return false;
        }
        if (appliedFilters.docNo) {
          const n = appliedFilters.docNo.trim().toLowerCase();
          if (
            !(dev.linkedInvoiceNo || '').toLowerCase().includes(n) &&
            !(dev.linkedWaybillNo || '').toLowerCase().includes(n)
          )
            return false;
        }
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Cihaz Sicil & Garanti" />;
  }

  const getWarrantyBadge = (endDate: string, noWarranty?: boolean) => {
    if (noWarranty) {
      return (
        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
          GARANTİSİ YOK
        </span>
      );
    }
    const diffDays = Math.ceil(
      (new Date(endDate).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
    );
    if (diffDays >= 0) {
      return (
        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
          GARANTİLİ ({diffDays} Gün Kaldı)
        </span>
      );
    }
    return (
      <span className="px-2 py-0.5 rounded bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold">
        GARANTİ BİTTİ ({Math.abs(diffDays)} Gün Geçti)
      </span>
    );
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialNo.trim() || !productId || !customerId || !warehouse) {
      notify('warning', 'Eksik Bilgi', 'Lütfen Seri Numarası, Ürün, Cari ve Depo alanlarını doldurunuz.');
      return;
    }
    const todayISO = getLocalTodayISO();
    addDevice({
      id: `dev-${Date.now()}`,
      serialNo: serialNo.trim().toUpperCase(),
      productId,
      customerId,
      ownerDepartmentId: activeUser.departmentId || 'dept-service',
      shippingAddressId: addressId || selectedCust?.addresses[0]?.id || '',
      warehouse,
      warrantyStartDate: warrantyStart || todayISO,
      warrantyEndDate: warrantyEnd || todayISO,
      linkedInvoiceNo: invoiceNo.trim() || undefined,
      linkedWaybillNo: waybillNo.trim() || undefined,
      projectCode: `PRJ-${new Date().getFullYear()}-${String(100 + state.devices.length)}`,
      responsibilityCenter: selectedCust?.responsibilityCenter || 'N01 - NORMAL SATIŞ',
      notes: '',
    });
    notify('success', 'Cihaz Sicili Oluşturuldu', `${serialNo.trim().toUpperCase()} kaydedildi.`);
    setSerialNo('');
    setInvoiceNo('');
    setWaybillNo('');
    setCreateOpen(false);
  };

  const handleCreateWorkOrder = (dev: DeviceRecord) => {
    if (!startupPerm.create) return;
    const startupNo = generateDocumentNo(
      systemSettings.seriesPrefixes.startup,
      'TS',
      state.startups.map((s) => s.startupNo),
      { pad: 3 }
    );
    const serviceEngineer =
      state.users.find((u) => u.departmentId === 'dept-service' && !u.isSupervisor) ??
      state.users.find((u) => u.departmentId === 'dept-service') ??
      activeUser;
    addStartup({
      id: `stp-${Date.now()}`,
      startupNo,
      serviceType: 'DEVREYE ALMA',
      requestSource: 'İç Operasyon',
      serviceMovement: 'Yerinde Teknik Servis',
      customerId: dev.customerId,
      shippingAddressId: dev.shippingAddressId,
      ownerDepartmentId: 'dept-service',
      engineerName: serviceEngineer.name,
      commissionDate: getLocalTodayISO(),
      warrantyEndDate: dev.warrantyEndDate,
      status: 'Planlandı',
      serialNumbers: [dev.serialNo],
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
      notes: `${dev.serialNo} Cihaz Sicil Kartından oluşturuldu.`,
    });
    notify('success', 'İş Emri Oluşturuldu', `${startupNo} (${serviceEngineer.name}) planlandı.`);
    setSelected(null);
    onNavigateStartup?.();
  };

  return (
    <div>
      <PageHeader
        title="Cihaz Sicil ve Garanti"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
            >
              <Plus className="w-4 h-4" />
              Yeni Cihaz Kaydı
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={(() => {
          const todayStr = getLocalTodayISO();
          const inWarranty = scopedDevices.filter(
            (d) => !d.noWarranty && d.warrantyEndDate >= todayStr
          ).length;
          const outWarranty = scopedDevices.length - inWarranty;
          const warrantyRate =
            scopedDevices.length > 0 ? Math.round((inWarranty / scopedDevices.length) * 100) : 0;
          return [
            {
              label: 'Kayıtlı Cihaz Sicili',
              value: scopedDevices.length,
              sublabel: 'Seri numarası takip edilen ünite',
              accent: 'navy' as const,
              icon: <HardDrive className="w-4 h-4" />,
            },
            {
              label: 'Garantisi Devam Eden',
              value: inWarranty,
              badge: `%${warrantyRate}`,
              sublabel: 'Aktif garanti kapsamındaki cihazlar',
              accent: 'emerald' as const,
              icon: <ShieldCheck className="w-4 h-4" />,
            },
            {
              label: 'Garanti Dışı / Sona Eren',
              value: outWarranty,
              badge: 'Bakım Fırsatı',
              sublabel: 'Garanti uzatma / bakım teklifi potansiyeli',
              accent: 'amber' as const,
              icon: <Wrench className="w-4 h-4" />,
            },
            {
              label: 'Bağlı İş Emri / Startup',
              value: state.startups.length,
              sublabel: 'Cihazlara bağlı teknik servis kayıtları',
              accent: 'blue' as const,
              icon: <Cpu className="w-4 h-4" />,
            },
          ];
        })()}
      />

      <PorkodFilterBar
        title="Filtreleme — Cihaz Sicil & Garanti"
        fields={DEV_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(DEV_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        resultCount={filteredDevices.length}
        onExport={() =>
          exportToCsv(
            'tuncmatik_cihaz_sicili',
            ['Seri No', 'Stok Kodu', 'Ürün', 'Cari', 'Depo', 'Garanti Başlangıç', 'Garanti Bitiş', 'Fatura No'],
            filteredDevices.map((d) => {
              const p = state.products.find((x) => x.id === d.productId);
              const c = state.customers.find((x) => x.id === d.customerId);
              return [
                serialAccess === 'hidden' ? '•••' : d.serialNo,
                p?.sku ?? '',
                p?.name ?? '',
                c?.name ?? '',
                d.warehouse,
                warrantyAccess === 'hidden' ? '•••' : d.warrantyStartDate,
                warrantyAccess === 'hidden' ? '•••' : d.warrantyEndDate,
                d.linkedInvoiceNo ?? '',
              ];
            })
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Cihaz Sicil Listesi Sorgu Bekliyor"
          description="Seri no, stok kodu, cari, depo veya garanti durumu seçip Ara butonuna tıklayın."
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-4">Seri No</th>
                <th className="py-3 px-4">Cihaz / Stok</th>
                <th className="py-3 px-4">Cari & Lokasyon</th>
                <th className="py-3 px-4">Garanti Durumu</th>
                <th className="py-3 px-4">Bağlı Fatura / İrsaliye</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDevices.map((dev) => {
                const prod = state.products.find((p) => p.id === dev.productId);
                const cust = state.customers.find((c) => c.id === dev.customerId);
                return (
                  <tr
                    key={dev.id}
                    onClick={() => {
                      setDetailTab('detay');
                      setSelected(dev);
                    }}
                    className="hover:bg-blue-50/40 cursor-pointer"
                  >
                    <td className="py-3.5 px-4 font-mono font-bold text-[#0056A4] whitespace-nowrap">
                      {serialAccess === 'hidden' ? '•••' : dev.serialNo}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <HardDrive className="w-3.5 h-3.5 text-slate-400" />
                        {prod?.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">{prod?.sku}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-800">{cust?.name}</div>
                      <div className="text-[11px] text-slate-500">{dev.warehouse}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {warrantyAccess === 'hidden' ? (
                        <span className="text-slate-400">•••</span>
                      ) : (
                        <>
                          {getWarrantyBadge(dev.warrantyEndDate, dev.noWarranty)}
                          <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                            {dev.warrantyStartDate} → {dev.warrantyEndDate}
                          </div>
                        </>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      <div>Fat: {dev.linkedInvoiceNo ?? '—'}</div>
                      <div>İrs: {dev.linkedWaybillNo ?? '—'}</div>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailTab('detay');
                          setSelected(dev);
                        }}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        Sicil Kartı
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredDevices.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    Seçili filtre kriterlerine uygun cihaz kaydı bulunamadı.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Porkod 3-Tab Device Detail Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Cihaz Sicil Kartı — ${selected.serialNo}` : ''}
        subtitle={
          selected ? state.products.find((p) => p.id === selected.productId)?.name : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (() => {
          const linkedStartups = state.startups.filter((s) =>
            s.serialNumbers.includes(selected.serialNo)
          );
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#0056A4]" />
                  {getWarrantyBadge(selected.warrantyEndDate, selected.noWarranty)}
                </div>
                {startupPerm.create && (
                  <button
                    onClick={() => handleCreateWorkOrder(selected)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    İş Emri / Startup Ekle
                  </button>
                )}
              </div>

              <div className="flex border-b border-slate-200 gap-1">
                {(
                  [
                    { id: 'detay', label: 'DETAY' },
                    { id: 'isemirleri', label: `İŞ EMİRLERİ (${linkedStartups.length})` },
                    { id: 'hareketler', label: 'CİHAZ HAREKETLERİ' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setDetailTab(t.id)}
                    className={`px-3.5 py-2 text-xs font-semibold border-b-2 ${
                      detailTab === t.id
                        ? 'border-[#0056A4] text-[#0056A4]'
                        : 'border-transparent text-slate-500'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {detailTab === 'detay' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Garanti Başlangıç
                      </label>
                      <input
                        type="date"
                        disabled={!perm.edit || warrantyAccess !== 'edit'}
                        value={warrantyAccess === 'hidden' ? '' : selected.warrantyStartDate}
                        onChange={(e) => {
                          const updated = { ...selected, warrantyStartDate: e.target.value };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Garanti Bitiş
                      </label>
                      <input
                        type="date"
                        disabled={!perm.edit || warrantyAccess !== 'edit'}
                        value={warrantyAccess === 'hidden' ? '' : selected.warrantyEndDate}
                        onChange={(e) => {
                          const updated = { ...selected, warrantyEndDate: e.target.value };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Bulunduğu Depo
                      </label>
                      <select
                        disabled={!perm.edit}
                        value={selected.warehouse}
                        onChange={(e) => {
                          const updated = {
                            ...selected,
                            warehouse: e.target.value as MikroWarehouse,
                          };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                      >
                        {MIKRO_WAREHOUSES.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Bağlı Fatura No
                      </label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.linkedInvoiceNo ?? ''}
                        onChange={(e) => {
                          const updated = { ...selected, linkedInvoiceNo: e.target.value };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        placeholder="TME2026..."
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Bağlı İrsaliye No
                      </label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.linkedWaybillNo ?? ''}
                        onChange={(e) => {
                          const updated = { ...selected, linkedWaybillNo: e.target.value };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        placeholder="IRS2026..."
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Proje Kodu
                      </label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.projectCode}
                        onChange={(e) => {
                          const updated = { ...selected, projectCode: e.target.value };
                          updateDevice(updated);
                          setSelected(updated);
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!perm.edit}
                      checked={Boolean(selected.noWarranty)}
                      onChange={(e) => {
                        const updated = { ...selected, noWarranty: e.target.checked };
                        updateDevice(updated);
                        setSelected(updated);
                      }}
                    />
                    <span>Garanti Kapsamı Dışı / Garantisiz Cihaz</span>
                  </label>

                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Cihaz Sicil Notu
                    </label>
                    <textarea
                      rows={2}
                      disabled={!perm.edit}
                      value={selected.notes}
                      onChange={(e) => {
                        const updated = { ...selected, notes: e.target.value };
                        updateDevice(updated);
                        setSelected(updated);
                      }}
                      className="w-full border border-slate-300 rounded-md px-3 py-1.5 bg-white disabled:bg-slate-50"
                    />
                  </div>

                  <CustomFieldsSection
                    table="Cihazlar"
                    values={selected.customFieldValues}
                    onChange={(vals) => {
                      const updated = { ...selected, customFieldValues: vals };
                      updateDevice(updated);
                      setSelected(updated);
                    }}
                    readOnly={!perm.edit}
                    compact
                  />

                  <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />
                </div>
              )}

              {detailTab === 'isemirleri' && (
                <div className="space-y-2">
                  {linkedStartups.length === 0 ? (
                    <div className="text-center py-6 text-slate-400">
                      Bu seri numarası için henüz teknik servis / startup iş emri açılmamış.
                    </div>
                  ) : (
                    linkedStartups.map((st) => (
                      <div
                        key={st.id}
                        className="border border-slate-200 rounded p-3 flex items-center justify-between"
                      >
                        <div>
                          <div className="font-mono font-bold text-[#0056A4] flex items-center gap-1.5">
                            <Cpu className="w-3.5 h-3.5" /> {st.startupNo}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            {st.serviceMovement} • {st.engineerName} • {st.commissionDate}
                          </div>
                        </div>
                        <span className="font-semibold text-slate-800">{st.status}</span>
                      </div>
                    ))
                  )}
                </div>
              )}

              {detailTab === 'hareketler' && (
                <div className="border border-slate-200 rounded p-4 text-slate-500">
                  Depo: <strong>{selected.warehouse}</strong> • Fatura:{' '}
                  <strong>{selected.linkedInvoiceNo ?? '—'}</strong> • İrsaliye:{' '}
                  <strong>{selected.linkedWaybillNo ?? '—'}</strong>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Create Device Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Cihaz Sicil Kartı Ekle"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Seri Numarası *</label>
              <input
                type="text"
                required
                placeholder="TSK1042-2612-0001"
                value={serialNo}
                onChange={(e) => setSerialNo(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Depo</label>
              <select
                value={warehouse}
                onChange={(e) => setWarehouse(e.target.value as MikroWarehouse)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {MIKRO_WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Ürün / Stok</label>
            <ProductLookup
              products={state.products}
              value={productId}
              onChange={setProductId}
              priceAccess={priceAccess}
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Cari</label>
            <CustomerLookup
              customers={state.customers.filter((c) => canViewDept(c.ownerDepartmentId))}
              value={customerId}
              onChange={(cid) => {
                setCustomerId(cid);
                const c = state.customers.find((x) => x.id === cid);
                setAddressId(c?.addresses[0]?.id ?? '');
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Garanti Başlangıç</label>
              <input
                type="date"
                value={warrantyStart}
                onChange={(e) => setWarrantyStart(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Garanti Bitiş</label>
              <input
                type="date"
                value={warrantyEnd}
                onChange={(e) => setWarrantyEnd(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bağlı Fatura No</label>
              <input
                type="text"
                placeholder="TME2026..."
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Bağlı İrsaliye No</label>
              <input
                type="text"
                placeholder="IRS2026..."
                value={waybillNo}
                onChange={(e) => setWaybillNo(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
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
              Cihazı Kaydet
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
