import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Cpu,
  Gauge,
  Globe,
  Plus,
  Printer,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  ServiceWorkOrderType,
  StartupForm,
  StartupStatus,
} from '../../types/crm';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  RestrictedValue,
  StatusBadge,
} from '../ui/CorporateUI';
import { PrintTemplateModal, PrintTemplatePayload } from '../ui/PrintTemplateModal';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { CustomFieldsSection } from '../ui/CustomFieldsSection';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { UserSelect } from '../ui/UserSelect';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { exportToCsv } from '../../utils/exportCsv';
import {
  addLocalDaysISO,
  addLocalMonthsISO,
  addLocalYearsISO,
  getLastMonthDateRange,
  getLocalTodayISO,
} from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

const ALL_SERVICE_TYPES: ServiceWorkOrderType[] = [
  'DEVREYE ALMA',
  'ÜRÜN HAZIRLIK',
  'BAKIM',
  'ARIZA',
  'AKÜ DEĞİŞİMİ',
  'KEŞİF',
  'MONTAJ / DE-MONTAJ',
  'BAYİ SEVK',
  'YAZILIM GÜNCELLEME',
  'İÇ SERVİS',
  'TEKNİK SERVİS',
  'CİHAZ DEPOSU',
];

const ALL_STATUSES: StartupStatus[] = [
  'İlk Kayıt',
  'Planlandı',
  'Sahada',
  'TEKLİF VERİLECEK',
  'YEDEK PARÇA BEKLİYOR',
  'KARGO İÇİN PAKETLEME',
  'ARIZA TAMAMLANDI',
  'BAKIM YAPILDI',
  'ÜRÜN TESLİM HAZIR',
  'AKÜ DEĞİŞİMİ TAMAMLANDI',
  'Tamamlandı',
];

export const StartupModule: React.FC<{
  onNavigateMaintenance?: () => void;
  onOpenExternalPortal?: () => void;
}> = ({ onNavigateMaintenance, onOpenExternalPortal }) => {
  const {
    state,
    activeUser,
    activeCompany,
    systemSettings,
    hasModulePerm,
    canViewDept,
    fieldAccess,
    formatAmount,
    notify,
    addStartup,
    updateStartup,
    addMaintenanceQuote,
    searchPorkod,
    mikroLiveConnected,
  } = useCRM();
  const perm = hasModulePerm('startup');
  const maintPerm = hasModulePerm('maintenance');
  const serialAccess = fieldAccess('serialNumbers');
  const warrantyAccess = fieldAccess('warrantyTerms');
  const priceAccess = fieldAccess('unitPrice');
  const costAccess = fieldAccess('costMargin');

  const [selected, setSelected] = useState<StartupForm | null>(null);
  const [detailTab, setDetailTab] = useState<'detay' | 'islemler' | 'parca' | 'hakedis'>('detay');
  const [selectedStartupIds, setSelectedStartupIds] = useState<Set<string>>(new Set());
  const [bulkEngineer, setBulkEngineer] = useState('');
  const [bulkStartupStatus, setBulkStartupStatus] = useState<StartupStatus | ''>('');

  const STP_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    trackingNo: '',
    serialNo: '',
    customerCode: '',
    serviceType: '',
    status: '',
    engineerName: '',
  };
  const STP_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'trackingNo', label: 'İş Emri / Takip No', type: 'text', placeholder: 'TS- / STP-...' },
    { key: 'serialNo', label: 'Cihaz Seri No', type: 'text', placeholder: 'Seri no...' },
    { key: 'customerCode', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'M1... veya Firma' },
    {
      key: 'serviceType',
      label: 'Servis Tipi',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...ALL_SERVICE_TYPES.map((t) => ({ value: t, label: t }))],
    },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...ALL_STATUSES.map((s) => ({ value: s, label: s }))],
    },
    { key: 'engineerName', label: 'Teknisyen / Sorumlu', type: 'text', placeholder: 'Ad soyad...' },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(STP_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);
  const [searching, setSearching] = useState(false);
  const [totalInDb, setTotalInDb] = useState<number | undefined>(undefined);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [queryFilters, setQueryFilters] = useState<Record<string, string> | null>(null);
  const [liveStartupResultIds, setLiveStartupResultIds] = useState<Set<string> | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const handleStartupSearch = async () => {
    setSearching(true);
    setSearchWarning(null);
    const f = { ...draftFilters };
    const isCodeLike = /^[A-Za-z0-9.\-_]+$/.test(f.customerCode.trim());
    const query = {
      ...f,
      customerCode: isCodeLike ? f.customerCode.trim() : '',
      search: !isCodeLike && f.customerCode.trim() ? f.customerCode.trim() : '',
    };
    const slowQueryTimer = window.setTimeout(() => {
      setSearchWarning('Canlı ERP sorgusu beklenenden uzun sürüyor; tamamlanınca sonuçlar otomatik gösterilecek.');
    }, 8000);
    try {
      const res = await searchPorkod<StartupForm>('startups', query);
      if (res.fromLive) {
        setTotalInDb(res.totalInDb);
        setLoadedCount(res.nextOffset);
        setQueryFilters(query);
        setLiveStartupResultIds(new Set(res.items.map((startup) => startup.id)));
        if (f.serviceType && res.items.some((item) => !item.serviceType)) {
          setSearchWarning('Porkod kayıtlarında servis tipi eşlemesi bulunmadığından servis tipi seçimine uyan kayıtlar doğrulanamıyor.');
        } else {
          setSearchWarning(null);
        }
      } else {
        setTotalInDb(undefined);
        setLoadedCount(0);
        setQueryFilters(null);
        setLiveStartupResultIds(null);
        if (res.message) setSearchWarning(`Yerel veriden filtrelendi (${res.message})`);
      }
      setAppliedFilters(f);
    } finally {
      window.clearTimeout(slowQueryTimer);
      setSearching(false);
    }
  };

  const handleLoadMore = async () => {
    if (!queryFilters || loadingMore) return;
    setLoadingMore(true);
    const res = await searchPorkod<StartupForm>('startups', queryFilters, 50, loadedCount);
    if (res.fromLive) {
      setLoadedCount(res.nextOffset);
      setTotalInDb(res.totalInDb);
      setLiveStartupResultIds((current) =>
        new Set([...(current ?? []), ...res.items.map((startup) => startup.id)])
      );
    } else if (res.message) {
      setSearchWarning(`Daha fazla iş emri yüklenemedi: ${res.message}`);
    }
    setLoadingMore(false);
  };

  const scopedStartups = state.startups.filter((st) => canViewDept(st.ownerDepartmentId));

  const filteredStartups = appliedFilters
    ? scopedStartups
        .filter((startup) =>
          liveStartupResultIds ? liveStartupResultIds.has(startup.id) : true
        )
        .filter((st) => {
        const cust = state.customers.find((c) => c.id === st.customerId);
        if (appliedFilters.startDate && st.commissionDate < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && st.commissionDate > appliedFilters.endDate) return false;
        if (
          appliedFilters.trackingNo &&
          !st.startupNo.toLowerCase().includes(appliedFilters.trackingNo.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.serialNo &&
          !st.serialNumbers
            .join(' ')
            .toLowerCase()
            .includes(appliedFilters.serialNo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.customerCode) {
          const n = appliedFilters.customerCode.trim().toLowerCase();
          if (
            !(cust?.code || '').toLowerCase().includes(n) &&
            !(cust?.name || st.externalCustomerName || '').toLowerCase().includes(n)
          )
            return false;
        }
        if (
          appliedFilters.serviceType &&
          st.serviceType !== appliedFilters.serviceType
        )
          return false;
        if (appliedFilters.status && st.status !== appliedFilters.status) return false;
        if (
          appliedFilters.engineerName &&
          !st.engineerName.toLowerCase().includes(appliedFilters.engineerName.trim().toLowerCase())
        )
          return false;
        return true;
        })
    : [];
  const [printPayload, setPrintPayload] = useState<PrintTemplatePayload | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // Sub-tab inline composers
  const [newActionText, setNewActionText] = useState('');
  const [newPartProdId, setNewPartProdId] = useState(state.products[0]?.id ?? '');
  const [newPartQty, setNewPartQty] = useState(1);

  // Manual internal work order creation state (empty by default to prevent accidental wrong selections)
  const [custId, setCustId] = useState('');
  const selectedCust = state.customers.find((c) => c.id === custId);
  const [addrId, setAddrId] = useState('');
  const [serviceType, setServiceType] = useState<ServiceWorkOrderType | ''>('');
  const [serialInput, setSerialInput] = useState('');
  const [commDate, setCommDate] = useState('');
  const [engineer, setEngineer] = useState('');
  const [notes, setNotes] = useState('');

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Teknik Servis & Startup İş Emirleri" />;
  }

  const patchSelected = (patch: Partial<StartupForm>) => {
    if (!selected || !perm.edit) return;
    const updated = { ...selected, ...patch };
    updateStartup(updated);
    setSelected(updated);
  };

  const applyBulkStartupChanges = () => {
    if (!perm.edit) return;
    filteredStartups.filter((item) => selectedStartupIds.has(item.id)).forEach((item) => {
      updateStartup({
        ...item,
        ...(bulkEngineer ? { engineerName: bulkEngineer } : {}),
        ...(bulkStartupStatus ? { status: bulkStartupStatus } : {}),
      });
    });
    setSelectedStartupIds(new Set());
    setBulkEngineer('');
    setBulkStartupStatus('');
  };

  const handleMeasurementChange = (
    key: keyof StartupForm['measurements'],
    val: number | string | boolean
  ) => {
    if (!selected || !perm.edit || serialAccess !== 'edit') return;
    patchSelected({
      measurements: {
        ...selected.measurements,
        [key]: val,
      },
    });
  };

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !newActionText.trim()) return;
    const next = [
      {
        id: `act-${Date.now()}`,
        status: selected.status,
        staffName: activeUser.name,
        date: new Date().toLocaleString('tr-TR'),
        actionText: newActionText.trim(),
      },
      ...(selected.serviceActions ?? []),
    ];
    patchSelected({ serviceActions: next });
    setNewActionText('');
  };

  const handleAddPart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const prod = state.products.find((p) => p.id === newPartProdId);
    if (!prod) return;
    const next = [
      ...(selected.serviceParts ?? []),
      {
        id: `prt-${Date.now()}`,
        lineType: 'Stok' as const,
        productId: prod.id,
        description: `${prod.sku} — ${prod.name}`,
        quantity: newPartQty,
        unitPrice: prod.listPrice,
        status: 'Kullanıldı' as const,
      },
    ];
    patchSelected({ serviceParts: next });
    setNewPartQty(1);
  };

  const handleCreateMaintenanceQuote = (form: StartupForm) => {
    if (!maintPerm.create) return;
    const existingMq = state.maintenanceQuotes.find((mq) => mq.startupFormId === form.id);
    if (existingMq) {
      notify(
        'warning',
        'Bakım Teklifi Zaten Mevcut',
        `${form.startupNo} için ${existingMq.quoteNo} numaralı sözleşme teklifi zaten oluşturulmuş.`
      );
      return;
    }
    const quoteNo = generateDocumentNo(
      systemSettings.seriesPrefixes.maintenance,
      'BKM',
      state.maintenanceQuotes.map((m) => m.quoteNo),
      { pad: 3 }
    );
    const todayISO = getLocalTodayISO();
    const nextMaintISO = addLocalMonthsISO(6, todayISO);
    const validUntilISO = addLocalDaysISO(30, todayISO);

    addMaintenanceQuote({
      id: `mq-${Date.now()}`,
      quoteNo,
      startupFormId: form.id,
      customerId: form.customerId ?? state.customers[0]?.id ?? '',
      ownerDepartmentId: activeUser.departmentId || 'dept-service',
      type: 'Bakım + Garanti Uzatma',
      slaTier: 'Gold',
      autoRenew: true,
      extensionYears: 2,
      maintenanceIntervalMonths: 6,
      nextMaintenanceDate: nextMaintISO,
      validUntil: validUntilISO,
      status: 'Taslak',
      items: [
        {
          id: `mqi-${Date.now()}-1`,
          description: `${form.startupNo} Kapsamı +2 Yıl Garanti Uzatma Paketi`,
          quantity: form.serialNumbers.length || 1,
          unitPrice: 32000,
          discountPercent: 5,
          vatRate: systemSettings.defaultVatRate ?? 20,
        },
      ],
      notes: `${form.startupNo} devreye alma kaydı sonrası oluşturuldu.`,
    });
    notify('success', 'Bakım Teklifi Oluşturuldu', `${quoteNo} taslak olarak açıldı.`);
    setSelected(null);
    onNavigateMaintenance?.();
  };

  const handleManualCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialInput.trim() || !serviceType || !custId) {
      notify('warning', 'Eksik Bilgi', 'Lütfen Servis Tipi, Cari ve Cihaz Seri No alanlarını doldurunuz.');
      return;
    }
    const startupNo = generateDocumentNo(
      systemSettings.seriesPrefixes.startup,
      'TS',
      state.startups.map((s) => s.startupNo),
      { pad: 3 }
    );
    const baseCommDate = commDate || getLocalTodayISO();
    const wEndISO = addLocalYearsISO(2, baseCommDate);
    addStartup({
      id: `stp-${Date.now()}`,
      startupNo,
      serviceType,
      requestSource: 'İç Operasyon',
      serviceMovement: 'Yerinde Teknik Servis',
      customerId: custId,
      shippingAddressId: addrId || selectedCust?.addresses[0]?.id,
      ownerDepartmentId: activeUser.departmentId || 'dept-service',
      engineerName: engineer || activeUser.name,
      commissionDate: baseCommDate,
      warrantyEndDate: wEndISO,
      status: 'İlk Kayıt',
      serialNumbers: serialInput
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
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
      travelBranch: 'Merkez Servis',
      travelKm: 0,
      travelFeeTRY: 0,
      customerSignatory: '',
      notes,
    });
    notify('success', 'İş Emri Açıldı', `${startupNo} oluşturuldu.`);
    setSerialInput('');
    setNotes('');
    setCreateOpen(false);
  };

  return (
    <div>
      <PageHeader
        title="Teknik Servis İş Emirleri"
        actions={
          <div className="flex items-center gap-2">
            {onOpenExternalPortal && (
              <button
                onClick={onOpenExternalPortal}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-blue-200 bg-blue-50 text-[#0056A4] text-xs font-semibold hover:bg-blue-100"
              >
                <Globe className="w-4 h-4" />
                Dış Talep Portalı
              </button>
            )}
            {perm.create && (
              <button
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
              >
                <Plus className="w-4 h-4" />
                Yeni İş Emri / Startup
              </button>
            )}
          </div>
        }
      />

      <ModuleKpiStrip
        items={(() => {
          const visibleStartups = appliedFilters ? filteredStartups : state.startups;
          const done = visibleStartups.filter(
            (s) =>
              s.status === 'Tamamlandı' ||
              s.status === 'ARIZA TAMAMLANDI' ||
              s.status === 'BAKIM YAPILDI'
          ).length;
          const pct = visibleStartups.length > 0 ? Math.round((done / visibleStartups.length) * 100) : 0;
          const waitingParts = visibleStartups.filter((s) => s.status === 'YEDEK PARÇA BEKLİYOR').length;
          const startupsWithTravelKm = visibleStartups.filter((startup) => startup.travelKm !== undefined);
          const totalKm = startupsWithTravelKm.reduce((sum, startup) => sum + (startup.travelKm ?? 0), 0);
          const hasMoreLiveRecords = totalInDb !== undefined && loadedCount < totalInDb;
          return [
            {
              label: 'Toplam İş Emri',
              value: totalInDb ?? visibleStartups.length,
              badge: hasMoreLiveRecords ? `${loadedCount} yüklendi` : undefined,
              sublabel: hasMoreLiveRecords
                ? 'ERP toplamı; oranlar yüklenen kayıtları kapsar'
                : 'Filtreye uyan iş emirleri',
              accent: 'navy' as const,
              icon: <Cpu className="w-4 h-4" />,
            },
            {
              label: 'Tamamlanan İş Emirleri',
              value: `${done} / ${visibleStartups.length}`,
              badge: `%${pct}`,
              sublabel: 'Yüklenen kayıtların tamamlanma oranı',
              accent: 'emerald' as const,
              icon: <CheckCircle2 className="w-4 h-4" />,
            },
            {
              label: 'Yedek Parça Bekleyen',
              value: waitingParts,
              badge: waitingParts > 0 ? 'Öncelikli' : 'Temiz',
              sublabel: 'Yüklenen kayıtlardaki açık parça bekleyişi',
              accent: waitingParts > 0 ? ('red' as const) : ('blue' as const),
              icon: <Wrench className="w-4 h-4" />,
            },
            {
              label: 'Toplam Saha Yol (Km)',
              value: startupsWithTravelKm.length > 0 ? `${totalKm} km` : 'Veri yok',
              sublabel: startupsWithTravelKm.length > 0
                ? `${startupsWithTravelKm.length} kayıtta ERP yol mesafesi mevcut`
                : 'ERP sorgusu yol mesafesi alanı sağlamıyor',
              accent: 'amber' as const,
              icon: <Gauge className="w-4 h-4" />,
            },
          ];
        })()}
      />

      <PorkodFilterBar
        title="Filtreleme — Teknik Servis & Startup İş Emirleri"
        fields={STP_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => void handleStartupSearch()}
        onReset={() => {
          setDraftFilters(STP_DEFAULT);
          setAppliedFilters(null);
          setTotalInDb(undefined);
          setLoadedCount(0);
          setQueryFilters(null);
          setLiveStartupResultIds(null);
          setSearchWarning(null);
        }}
        loading={searching}
        hasSearched={appliedFilters !== null}
        resultCount={filteredStartups.length}
        totalInDb={totalInDb}
        hasMore={loadedCount < (totalInDb ?? 0)}
        loadingMore={loadingMore}
        onLoadMore={() => void handleLoadMore()}
        porkodLive={mikroLiveConnected}
        sourceLabel="Canlı İş Emirleri"
        warningText={searchWarning}
        onExport={() =>
          exportToCsv(
            'tuncmatik_teknik_servis_is_emirleri',
            ['İş Emri No', 'Servis Tipi', 'Cari', 'Seri No', 'Sorumlu', 'Tarih', 'Durum'],
            filteredStartups.map((st) => {
              const c = state.customers.find((x) => x.id === st.customerId);
              return [
                st.startupNo,
                st.serviceType ?? 'Belirtilmemiş',
                c?.name ?? st.externalCustomerName ?? '',
                serialAccess === 'hidden' ? '•••' : st.serialNumbers.join(', '),
                st.engineerName,
                st.commissionDate,
                st.status,
              ];
            })
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="İş Emirleri & Startup Sorgu Bekliyor"
          description="Takip no, seri no, cari, servis tipi veya durum filtresini seçip Ara butonuna tıklayın."
          onSearch={() => void handleStartupSearch()}
          loading={searching}
        />
      ) : (
      <>
      {selectedStartupIds.size > 0 && perm.edit && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs">
          <strong>{selectedStartupIds.size} iş emri seçildi</strong>
          <select value={bulkEngineer} onChange={(event) => setBulkEngineer(event.target.value)} className="rounded border px-2 py-1">
            <option value="">Teknisyen ata...</option>
            {state.users.map((user) => <option key={user.id} value={user.name}>{user.name}</option>)}
          </select>
          <select value={bulkStartupStatus} onChange={(event) => setBulkStartupStatus(event.target.value as StartupStatus | '')} className="rounded border px-2 py-1">
            <option value="">Durum değiştir...</option>
            {ALL_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <button type="button" disabled={!perm.edit || (!bulkEngineer && !bulkStartupStatus)} onClick={applyBulkStartupChanges} className="rounded bg-[#0056A4] px-3 py-1 font-semibold text-white disabled:opacity-40">Uygula</button>
          <button type="button" onClick={() => exportToCsv('secili_teknik_is_emirleri', ['İş Emri No', 'Cari', 'Seri No', 'Sorumlu', 'Tarih', 'Durum'], filteredStartups.filter((item) => selectedStartupIds.has(item.id)).map((item) => [item.startupNo, state.customers.find((customer) => customer.id === item.customerId)?.name ?? item.externalCustomerName ?? '', item.serialNumbers.join(', '), item.engineerName, item.commissionDate, item.status]))} className="rounded border px-3 py-1 font-semibold">Seçilenleri Excel'e Aktar</button>
          <button type="button" onClick={() => setSelectedStartupIds(new Set())} className="px-2 py-1 text-slate-600">Seçimi temizle</button>
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-3 px-3"><input type="checkbox" aria-label="Görünen iş emirlerinin tümünü seç" checked={filteredStartups.length > 0 && filteredStartups.every((item) => selectedStartupIds.has(item.id))} onChange={(event) => setSelectedStartupIds(event.target.checked ? new Set(filteredStartups.map((item) => item.id)) : new Set())} /></th>
                <th className="py-3 px-4">Takip / İş Emri No</th>
                <th className="py-3 px-4">Servis Tipi</th>
                <th className="py-3 px-4">Cari & Lokasyon</th>
                <th className="py-3 px-4">Seri No</th>
                <th className="py-3 px-4">Sorumlu</th>
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredStartups.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Filtre kriterine uygun iş emri bulunamadı.
                  </td>
                </tr>
              ) : filteredStartups.map((st) => {
                const cust = state.customers.find((c) => c.id === st.customerId);
                const addr = cust?.addresses.find((a) => a.id === st.shippingAddressId);
                const displayCustName = cust?.name ?? st.externalCustomerName ?? 'Harici Müşteri';
                const displayAddr = addr?.label ?? st.externalAddressText ?? '—';
                return (
                  <tr
                    key={st.id}
                    onClick={() => {
                      setDetailTab('detay');
                      setSelected(st);
                    }}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-3 py-3.5" onClick={(event) => event.stopPropagation()}><input type="checkbox" aria-label={`${st.startupNo} seç`} checked={selectedStartupIds.has(st.id)} onChange={(event) => setSelectedStartupIds((current) => { const next = new Set(current); if (event.target.checked) next.add(st.id); else next.delete(st.id); return next; })} /></td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{st.startupNo}</div>
                      {st.requestSource === 'Dış Portal (Müşteri/Bayi)' && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.5 rounded mt-0.5">
                          <Globe className="w-2.5 h-2.5" /> Dış Portal
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-800 text-[10px] font-bold">
                        {st.serviceType ?? 'Belirtilmemiş'}
                      </span>
                      <div className="text-[10px] text-slate-400 mt-0.5">{st.serviceMovement}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{displayCustName}</div>
                      <div className="text-[11px] text-slate-500">{displayAddr}</div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-slate-600">
                      <RestrictedValue access={serialAccess} compact>
                        {st.serialNumbers.join(', ')}
                      </RestrictedValue>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                      {st.engineerName}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={st.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailTab('detay');
                          setSelected(st);
                        }}
                        className="text-xs font-semibold text-[#0056A4] hover:underline"
                      >
                        İş Emrini Aç
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* FULL 4-TAB PORKOD WORK ORDER DETAIL MODAL */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.startupNo} — Teknik Servis İş Emri` : ''}
        subtitle={
          selected
            ? (state.customers.find((c) => c.id === selected.customerId)?.name ??
              selected.externalCustomerName)
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {selected && (
          <div className="space-y-4 text-xs">
            {/* Top Status & Service Type Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Servis Tipi (12 Tip)
                </label>
                <select
                  disabled={!perm.edit}
                  value={selected.serviceType ?? ''}
                  onChange={(e) =>
                    patchSelected({
                      serviceType: e.target.value
                        ? (e.target.value as ServiceWorkOrderType)
                        : undefined,
                    })
                  }
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white font-semibold"
                >
                  <option value="">ERP'de servis tipi eşlenmedi</option>
                  {ALL_SERVICE_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  İş Emri Durumu
                </label>
                <select
                  disabled={!perm.edit}
                  value={selected.status}
                  onChange={(e) => patchSelected({ status: e.target.value as StartupStatus })}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white font-semibold"
                >
                  {ALL_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Sorumlu Teknisyen / Mühendis
                </label>
                <UserSelect
                  disabled={!perm.edit}
                  value={selected.engineerName}
                  onChange={(val) => patchSelected({ engineerName: val })}
                  preferredDeptIds={['dept-service', 'dept-ops']}
                />
              </div>
            </div>

            {/* 4 Porkod Sub-Tabs */}
            <div className="flex border-b border-slate-200 gap-1 overflow-x-auto">
              {(
                [
                  { id: 'detay', label: '1. DETAY & 3-FAZ KGK / AKÜ' },
                  {
                    id: 'islemler',
                    label: `2. İŞLEMLER (${selected.serviceActions?.length ?? 0})`,
                  },
                  {
                    id: 'parca',
                    label: `3. PARÇA & İŞÇİLİK (${selected.serviceParts?.length ?? 0})`,
                  },
                  { id: 'hakedis', label: '4. HAKEDİŞ (KM / YOL)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => setDetailTab(t.id)}
                  className={`px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap ${
                    detailTab === t.id
                      ? 'border-[#0056A4] text-[#0056A4]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* TAB 1: DETAY & 3-FAZ KGK & AKÜ */}
            {detailTab === 'detay' && (
              <div className="space-y-4">
                {selected.measurementsAvailable === false ? (
                  <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                    Porkod iş emri sorgusu elektriksel ölçüm değerlerini sağlamıyor. ERP'den gelmeyen değerler uydurulmuş ölçüm olarak gösterilmez.
                  </div>
                ) : (
                  <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { key: 'inputR', label: 'KGK Giriş R (VAC)', fallback: 'inputVoltageV' },
                    { key: 'inputS', label: 'KGK Giriş S (VAC)', fallback: 'inputVoltageV' },
                    { key: 'inputT', label: 'KGK Giriş T (VAC)', fallback: 'inputVoltageV' },
                    { key: 'inputNeutralGroundV', label: 'Nötr-Toprak (V)' },
                    { key: 'outputR', label: 'KGK Çıkış R (VAC)', fallback: 'outputVoltageV' },
                    { key: 'outputS', label: 'KGK Çıkış S (VAC)', fallback: 'outputVoltageV' },
                    { key: 'outputT', label: 'KGK Çıkış T (VAC)', fallback: 'outputVoltageV' },
                    { key: 'frequencyHz', label: 'Frekans (Hz)' },
                    { key: 'loadPercent', label: 'Yük Oranı (%)' },
                    { key: 'batteryVoltageV', label: 'Akü Şarj (VDC)' },
                    { key: 'batteryAh', label: 'Akü Kapasite (Ah)' },
                    { key: 'batteryCount', label: 'Akü Adet' },
                  ].map((m) => {
                    const currentVal =
                      (selected.measurements[
                        m.key as keyof StartupForm['measurements']
                      ] as number | undefined) ??
                      (m.fallback
                        ? (selected.measurements[
                            m.fallback as keyof StartupForm['measurements']
                          ] as number)
                        : m.key === 'inputNeutralGroundV'
                          ? 0.8
                          : 0);
                    return (
                      <div key={m.key} className="border border-slate-200 rounded p-2 bg-white">
                        <label className="block text-[10px] text-slate-500 mb-1">{m.label}</label>
                        <input
                          type="number"
                          step="0.1"
                          disabled={!perm.edit || serialAccess !== 'edit'}
                          value={currentVal}
                          onChange={(e) =>
                            handleMeasurementChange(
                              m.key as keyof StartupForm['measurements'],
                              Number(e.target.value)
                            )
                          }
                          className="w-full font-mono font-semibold text-slate-900 bg-slate-50 border border-slate-200 rounded px-2 py-1"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Akü Marka / Model
                    </label>
                    <input
                      type="text"
                      disabled={!perm.edit}
                      value={selected.measurements.batteryBrand ?? ''}
                      onChange={(e) => handleMeasurementChange('batteryBrand', e.target.value)}
                      placeholder="Örn: Rocket 12V 9Ah VRLA"
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Müşteri Yetkilisi (İmza)
                    </label>
                    <input
                      type="text"
                      disabled={!perm.edit}
                      value={selected.customerSignatory}
                      onChange={(e) => patchSelected({ customerSignatory: e.target.value })}
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between border border-slate-200 rounded p-2.5 bg-slate-50/70">
                  <span className="font-medium text-slate-700 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Topraklama & Koruyucu Bakım Kontrolü Uygun
                  </span>
                  <input
                    type="checkbox"
                    disabled={!perm.edit}
                    checked={selected.measurements.groundingOk}
                    onChange={(e) => handleMeasurementChange('groundingOk', e.target.checked)}
                  />
                </div>
                  </>
                )}

                <CustomFieldsSection
                  table="Teknik Servis İş Emri"
                  values={selected.customFieldValues}
                  onChange={(vals) => patchSelected({ customFieldValues: vals })}
                  readOnly={!perm.edit}
                />

                <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />
              </div>
            )}

            {/* TAB 2: İŞLEMLER */}
            {detailTab === 'islemler' && (
              <div className="space-y-3">
                {perm.edit && (
                  <form onSubmit={handleAddAction} className="flex gap-2">
                    <input
                      type="text"
                      value={newActionText}
                      onChange={(e) => setNewActionText(e.target.value)}
                      placeholder="Yapılan teknik işlem veya saha notu ekleyin..."
                      className="flex-1 border border-slate-300 rounded px-3 py-1.5"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-1.5 rounded bg-[#0B1F3A] text-white font-semibold"
                    >
                      + İşlem Ekle
                    </button>
                  </form>
                )}
                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Tarih</th>
                        <th className="py-2 px-3">Personel</th>
                        <th className="py-2 px-3">Durum</th>
                        <th className="py-2 px-3">Yapılan İşlem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selected.serviceActions ?? []).map((act) => (
                        <tr key={act.id}>
                          <td className="py-2 px-3 font-mono text-[11px] text-slate-500">
                            {act.date}
                          </td>
                          <td className="py-2 px-3 font-semibold">{act.staffName}</td>
                          <td className="py-2 px-3">{act.status}</td>
                          <td className="py-2 px-3 text-slate-700">{act.actionText}</td>
                        </tr>
                      ))}
                      {(selected.serviceActions ?? []).length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            Henüz işlem kaydı eklenmemiş.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 3: PARÇA & İŞÇİLİK (YEDEK PARÇA DEPOSU) */}
            {detailTab === 'parca' && (
              <div className="space-y-3">
                {perm.edit && (
                  <form onSubmit={handleAddPart} className="grid grid-cols-12 gap-2 items-center">
                    <div className="col-span-8">
                      <ProductLookup
                        products={state.products}
                        value={newPartProdId}
                        priceAccess={priceAccess}
                        formatAmount={formatAmount}
                        onChange={setNewPartProdId}
                      />
                    </div>
                    <div className="col-span-2">
                      <input
                        type="number"
                        min={1}
                        value={newPartQty}
                        onChange={(e) => setNewPartQty(Math.max(1, Number(e.target.value)))}
                        className="w-full border border-slate-300 rounded px-2 py-1.5"
                      />
                    </div>
                    <button
                      type="submit"
                      className="col-span-2 py-1.5 rounded bg-[#0056A4] text-white font-semibold"
                    >
                      + Parça Ekle
                    </button>
                  </form>
                )}
                <div className="border border-slate-200 rounded overflow-hidden">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2 px-3">Parça / Yedek Depo Kalemi</th>
                        <th className="py-2 px-3 text-right">Miktar</th>
                        {priceAccess !== 'hidden' && (
                          <th className="py-2 px-3 text-right">Birim Fiyat</th>
                        )}
                        <th className="py-2 px-3">Durum</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(selected.serviceParts ?? []).map((p) => (
                        <tr key={p.id}>
                          <td className="py-2 px-3 font-medium text-slate-900 flex items-center gap-1.5">
                            <Wrench className="w-3.5 h-3.5 text-slate-400" />
                            {p.description}
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">{p.quantity}</td>
                          {priceAccess !== 'hidden' && (
                            <td className="py-2 px-3 text-right tabular-nums">
                              {formatAmount(p.unitPrice)}
                            </td>
                          )}
                          <td className="py-2 px-3 text-emerald-700 font-semibold">{p.status}</td>
                        </tr>
                      ))}
                      {(selected.serviceParts ?? []).length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-400">
                            Henüz yedek parça / işçilik satırı eklenmemiş.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB 4: HAKEDİŞ (YETKİLİ SERVİS / YOL) */}
            {detailTab === 'hakedis' && (
              costAccess === 'hidden' ? (
                <div className="p-4 rounded-md border border-slate-200 bg-slate-50 text-slate-500 text-xs">
                  Hakediş ve maliyet verileri rolünüz için gizlenmiştir.
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-4">
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Çıkış Şubesi</label>
                  <input
                    type="text"
                    disabled={!perm.edit || costAccess !== 'edit'}
                    value={selected.travelBranch ?? 'Merkez Servis'}
                    onChange={(e) => patchSelected({ travelBranch: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    KM Bilgisi (Gidiş-Geliş)
                  </label>
                  <input
                    type="number"
                    min={0}
                    disabled={!perm.edit || costAccess !== 'edit'}
                    value={selected.travelKm ?? 0}
                    onChange={(e) =>
                      patchSelected({
                        travelKm: Math.max(0, Number(e.target.value) || 0),
                        travelFeeTRY: Math.max(0, Number(e.target.value) || 0) * 12.5,
                      })
                    }
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-600 mb-1">Yol Ücreti (TL)</label>
                  <input
                    type="number"
                    min={0}
                    disabled={!perm.edit || costAccess !== 'edit'}
                    value={selected.travelFeeTRY ?? 0}
                    onChange={(e) => patchSelected({ travelFeeTRY: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-semibold disabled:bg-slate-50"
                  />
                </div>
                <label className="sm:col-span-3 flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!perm.edit || costAccess !== 'edit'}
                    checked={selected.hakedisPaid ?? false}
                    onChange={(e) => patchSelected({ hakedisPaid: e.target.checked })}
                  />
                  <span className="font-semibold text-slate-800">
                    Yetkili Servis Hakediş Ödemesi Onaylandı / Verildi
                  </span>
                </label>
              </div>
              )
            )}

            <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-between gap-2">
              <button
                onClick={() => setPrintPayload({ kind: 'startup', data: selected })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
              >
                <Printer className="w-4 h-4 text-[#0056A4]" />
                Tutanağı Yazdır
              </button>

              {selected.status === 'Tamamlandı' && maintPerm.create && (
                <button
                  onClick={() => handleCreateMaintenanceQuote(selected)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                >
                  <ShieldCheck className="w-4 h-4" />
                  Planlı Bakım & Garanti Uzatma Teklifi Oluştur
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Create Work Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Teknik Servis / Startup İş Emri"
        subtitle="Servis tipini seçerek doğrudan teknik servis veya devreye alma iş emri açın"
      >
        <form onSubmit={handleManualCreate} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Servis Tipi *</label>
            <select
              required
              value={serviceType}
              onChange={(e) => setServiceType(e.target.value as ServiceWorkOrderType | '')}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white font-semibold"
            >
              <option value="">Servis Tipi Seçiniz...</option>
              {ALL_SERVICE_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Cari (En az 3 harf yazın veya tablo ikonundan seçin)
            </label>
            <CustomerLookup
              customers={state.customers.filter((c) => canViewDept(c.ownerDepartmentId))}
              value={custId}
              onChange={(cid) => {
                setCustId(cid);
                const c = state.customers.find((x) => x.id === cid);
                setAddrId(c?.addresses[0]?.id ?? '');
              }}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kurulum Lokasyonu</label>
              <select
                value={addrId}
                onChange={(e) => setAddrId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Kurulum Lokasyonu Seçiniz...</option>
                {selectedCust?.addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.city})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Planlanan Tarih</label>
              <input
                type="date"
                value={commDate}
                onChange={(e) => setCommDate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cihaz Seri No(lar) *</label>
              <input
                type="text"
                required
                placeholder="TSK1042-2612-0001"
                value={serialInput}
                onChange={(e) => setSerialInput(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono uppercase"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sorumlu Teknisyen / Mühendis</label>
              <UserSelect
                value={engineer}
                onChange={setEngineer}
                preferredDeptIds={['dept-service', 'dept-ops']}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white text-xs"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Not / Müşteri Şikayeti</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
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
              İş Emrini Aç
            </button>
          </div>
        </form>
      </Modal>

      <PrintTemplateModal
        payload={printPayload}
        onClose={() => setPrintPayload(null)}
        customers={state.customers.filter((c) => canViewDept(c.ownerDepartmentId))}
        products={state.products}
        companyFullName={activeCompany.fullName}
        hideFinancials={priceAccess === 'hidden'}
      />
    </div>
  );
};
