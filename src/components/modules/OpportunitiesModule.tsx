import React, { useMemo, useState } from 'react';
import { ArrowRight, FileCheck2, Plus, Target, Trash2 } from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { Opportunity, OrderLineItem } from '../../types/crm';
import { AccessDeniedBanner, Modal, PageHeader, StatusBadge } from '../ui/CorporateUI';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { UserSelect } from '../ui/UserSelect';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { exportToCsv } from '../../utils/exportCsv';
import { CurrencyCode, resolveCurrencyRate } from '../../services/mikroErpAdapter';
import { addLocalDaysISO, getLastMonthDateRange, getLocalTodayISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';
import { calcLineTotals } from '../../utils/permissions';

const SECTORS = [
  'Hastane',
  'Sağlık & Hastane',
  'Eğitim',
  'İnşaat',
  'Otomotiv',
  'Makina',
  'Gıda',
  'Sigorta',
  'Bankacılık',
  'Market Zincirleri',
  'İlaç',
  'Bilişim',
  'Veri Merkezi & IT',
  'Yenilenebilir Enerji (GES)',
  'Elektrik-Elektronik',
  'Tarım',
];

const VALUE_RANGES: Opportunity['valueRange'][] = [
  '5.000 - 10.000 USD',
  '10.000 - 25.000 USD',
  '25.000 - 50.000 USD',
  '50.000 - 100.000 USD',
  '100.000 USD +',
];

interface ConvertLineDraft {
  id: string;
  productId: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  vatRate: number;
}

export const OpportunitiesModule: React.FC<{ onNavigateQuotes?: () => void }> = ({
  onNavigateQuotes,
}) => {
  const {
    state,
    activeUser,
    systemSettings,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
    notify,
    addOpportunity,
    updateOpportunity,
    addCustomer,
    addQuote,
  } = useCRM();

  const [quickCustTarget, setQuickCustTarget] = useState<Opportunity | null>(null);
  const [quickCustCode, setQuickCustCode] = useState('');
  const [quickCustName, setQuickCustName] = useState('');
  const [quickCustPhone, setQuickCustPhone] = useState('');
  const [quickCustEmail, setQuickCustEmail] = useState('');
  const [quickCustCity, setQuickCustCity] = useState('İstanbul');
  const [quickCustAddress, setQuickCustAddress] = useState('');
  const [quickCustTaxOffice, setQuickCustTaxOffice] = useState('');
  const [quickCustTaxNumber, setQuickCustTaxNumber] = useState('');

  const perm = hasModulePerm('opportunities');
  const quotePerm = hasModulePerm('quotes');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');
  const addrAccess = fieldAccess('shippingAddress');

  const scopedCustomers = useMemo(
    () => state.customers.filter((c) => canViewDept(c.ownerDepartmentId)),
    [state.customers, canViewDept]
  );

  const scopedOpportunities = useMemo(
    () =>
      state.opportunities.filter((opp) => {
        if (opp.ownerDepartmentId) return canViewDept(opp.ownerDepartmentId);
        const cust = state.customers.find((c) => c.id === opp.customerId);
        return cust ? canViewDept(cust.ownerDepartmentId) : true;
      }),
    [state.opportunities, state.customers, canViewDept]
  );

  const [selected, setSelected] = useState<Opportunity | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [source, setSource] = useState<Opportunity['source'] | ''>('');
  const [sectorGroup, setSectorGroup] = useState('');
  const [valueRange, setValueRange] = useState<Opportunity['valueRange'] | ''>('');
  const [estimatedAmountTRY, setEstimatedAmountTRY] = useState<number>(0);
  const [ownerName, setOwnerName] = useState('');
  const [notes, setNotes] = useState('');

  // Opportunity -> Quote Interactive Conversion Modal state
  const [convertTarget, setConvertTarget] = useState<Opportunity | null>(null);
  const [convCurrency, setConvCurrency] = useState<CurrencyCode>('TRY');
  const [convShippingAddressId, setConvShippingAddressId] = useState('');
  const [convDeliveryType, setConvDeliveryType] = useState('Adrese Teslim + Kurulum');
  const [convPaymentDays, setConvPaymentDays] = useState<number>(systemSettings.defaultPaymentDays || 30);
  const [convNotes, setConvNotes] = useState('');
  const [convLines, setConvLines] = useState<ConvertLineDraft[]>([]);
  const [converting, setConverting] = useState(false);

  const OPP_DEFAULT: Record<string, string> = {
    ...getLastMonthDateRange(),
    code: '',
    customer: '',
    sectorGroup: '',
    source: '',
    ownerName: '',
    status: '',
  };
  const OPP_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'code', label: 'Fırsat Kodu / Başlık', type: 'text', placeholder: 'FRS-2026...' },
    { key: 'customer', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'Firma adı...' },
    {
      key: 'sectorGroup',
      label: 'Sektör',
      type: 'select',
      options: [{ value: '', label: 'Tümü' }, ...SECTORS.map((s) => ({ value: s, label: s }))],
    },
    { key: 'source', label: 'Kaynak', type: 'text', placeholder: 'Saha Ziyareti...' },
    { key: 'ownerName', label: 'Sorumlu', type: 'text', placeholder: 'Personel...' },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Açık', label: 'Açık' },
        { value: 'Teklife Çevrildi', label: 'Teklife Çevrildi' },
        { value: 'Kazanıldı', label: 'Kazanıldı' },
        { value: 'Kaybedildi', label: 'Kaybedildi' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(OPP_DEFAULT);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(OPP_DEFAULT);

  const filteredOpps = appliedFilters
    ? scopedOpportunities.filter((opp) => {
        const cust = state.customers.find((c) => c.id === opp.customerId);
        const oppDate = (opp.createdAt || '').slice(0, 10);
        if (appliedFilters.startDate && oppDate < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && oppDate > appliedFilters.endDate) return false;
        if (appliedFilters.code) {
          const n = appliedFilters.code.trim().toLowerCase();
          if (!(opp.code || '').toLowerCase().includes(n) && !(opp.title || '').toLowerCase().includes(n))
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
        if (appliedFilters.sectorGroup && opp.sectorGroup !== appliedFilters.sectorGroup)
          return false;
        if (
          appliedFilters.source &&
          !(opp.source || '').toLowerCase().includes(appliedFilters.source.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.ownerName &&
          !(opp.ownerName || '').toLowerCase().includes(appliedFilters.ownerName.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.status && opp.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Fırsatlar" />;
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    if (!title.trim() || !customerId || !sectorGroup || !source) {
      notify('warning', 'Eksik Bilgi', 'Lütfen Fırsat Başlığı, Cari, Sektör Grubu ve Fırsat Kaynağı alanlarını doldurunuz.');
      return;
    }
    if (priceAccess !== 'hidden' && !valueRange) {
      notify('warning', 'Değer Aralığı Gerekli', 'Lütfen tahmini USD değer aralığını seçiniz.');
      return;
    }
    const normalizedTitle = title.trim().toLocaleLowerCase('tr-TR');
    const duplicateOpp = state.opportunities.find(
      (o) =>
        o.customerId === customerId &&
        o.title.trim().toLocaleLowerCase('tr-TR') === normalizedTitle &&
        o.status !== 'Kaybedildi' &&
        o.status !== 'Kazanıldı'
    );
    if (duplicateOpp) {
      notify(
        'warning',
        'Mükerrer Fırsat Engellendi',
        `Bu cari için "${duplicateOpp.title}" başlıklı açık fırsat (${duplicateOpp.code}) zaten mevcut.`
      );
      return;
    }
    setCreating(true);
    try {
      const newCode = generateDocumentNo(
        'FRS',
        'FRS',
        state.opportunities.map((o) => o.code),
        { pad: 3 }
      );
      const seqTail = newCode.split('-').pop() || String(101 + state.opportunities.length);
      await addOpportunity({
        id: `opp-${Date.now()}`,
        code: newCode,
        title: title.trim(),
        customerId,
        ownerDepartmentId: activeUser.departmentId,
        source,
        sectorGroup,
        valueRange: valueRange || '10.000 - 25.000 USD',
        estimatedAmountTRY: priceAccess !== 'hidden' ? Math.max(0, Number(estimatedAmountTRY) || 0) : 0,
        ownerName: ownerName || activeUser.name,
        projectCode: `PRJ-${new Date().getFullYear()}-${seqTail}`,
        status: 'Açık',
        createdAt: getLocalTodayISO(),
        notes: notes.trim(),
      });
      notify('success', 'Fırsat Oluşturuldu', `${newCode} kaydı eklendi.`);
      setTitle('');
      setCustomerId('');
      setSectorGroup('');
      setSource('');
      setValueRange('');
      setOwnerName('');
      setEstimatedAmountTRY(0);
      setNotes('');
      setAppliedFilters((prev) => prev || OPP_DEFAULT);
      setCreateOpen(false);
    } finally {
      setCreating(false);
    }
  };

  const proceedToConvert = (opp: Opportunity, cust: NonNullable<ReturnType<typeof state.customers.find>>) => {
    const isExport =
      (cust.responsibilityCenter || '').includes('İHRACAT') ||
      opp.ownerDepartmentId === 'dept-export' ||
      (cust.code || '').startsWith('M2.');
    const initialCurrency: CurrencyCode = isExport ? 'EUR' : 'TRY';
    const defaultVat = isExport ? 0 : systemSettings.defaultVatRate ?? 20;

    setConvertTarget(opp);
    setConvCurrency(initialCurrency);
    setConvShippingAddressId(cust.addresses?.[0]?.id ?? '');
    setConvDeliveryType(isExport ? 'FCA İstanbul' : 'Adrese Teslim + Kurulum');
    setConvPaymentDays(systemSettings.defaultPaymentDays || 30);
    setConvNotes(`${opp.code} fırsatından dönüştürüldü: ${opp.title}${opp.notes ? `\n${opp.notes}` : ''}`);
    setConvLines([
      {
        id: `conv-ln-${Date.now()}`,
        productId: '',
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
        vatRate: defaultVat,
      },
    ]);
  };

  const openConvertModal = (opp: Opportunity) => {
    if (!quotePerm.create) return;
    const existingActiveQuote = state.quotes.find(
      (q) => q.opportunityId === opp.id && q.status !== 'İptal Edildi'
    );
    if (existingActiveQuote) {
      notify(
        'warning',
        'Zaten Teklif Oluşturulmuş',
        `${opp.code} fırsatı için ${existingActiveQuote.quoteNo} numaralı aktif teklif mevcut.`
      );
      return;
    }
    const cust = state.customers.find((c) => c.id === opp.customerId);
    if (!cust) {
      const seq = String(state.customers.length + 1).padStart(4, '0');
      setQuickCustCode(`120.01.${seq}`);
      setQuickCustName(opp.title || '');
      setQuickCustPhone('');
      setQuickCustEmail('');
      setQuickCustCity('İstanbul');
      setQuickCustAddress('');
      setQuickCustTaxOffice('');
      setQuickCustTaxNumber('');
      setQuickCustTarget(opp);
      notify(
        'warning',
        'Önce Cari Kartı Gerekli',
        'Fırsata bağlı müşteri kartı bulunamadı. Hızlı cari kartı açarak teklife devam edebilirsiniz.'
      );
      return;
    }
    proceedToConvert(opp, cust);
  };

  const handleQuickCustomerCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCustTarget || !quickCustCode.trim() || !quickCustName.trim()) {
      notify('error', 'Eksik Bilgi', 'Cari kodu ve firma unvanı zorunludur.');
      return;
    }
    const custId = `cust-${Date.now()}`;
    const addrId = `addr-${Date.now()}`;
    const newCust = {
      id: custId,
      code: quickCustCode.trim(),
      accountingCode: quickCustCode.trim(),
      name: quickCustName.trim(),
      connectionType: 'Müşteri' as const,
      customerGroup: 'KURUMSAL' as const,
      salesRepCode: activeUser.salesRepCode || '',
      responsibilityCenter: 'NORMAL SATIŞ',
      eInvoiceType: 'Ticari Fatura' as const,
      billingAddress: quickCustAddress.trim() || quickCustCity.trim(),
      taxOffice: quickCustTaxOffice.trim() || '—',
      taxNumber: quickCustTaxNumber.trim() || '—',
      sector: quickCustTarget.sectorGroup || 'Kurumsal',
      phone: quickCustPhone.trim() || '—',
      email: quickCustEmail.trim() || '—',
      creditLimit: 0,
      balance: 0,
      ownerDepartmentId: quickCustTarget.ownerDepartmentId || activeUser.departmentId,
      addresses: [
        {
          id: addrId,
          label: 'Merkez Adres',
          city: quickCustCity.trim() || 'İstanbul',
          district: '',
          fullAddress: quickCustAddress.trim() || quickCustCity.trim() || 'Merkez',
          contactName: '',
          contactPhone: quickCustPhone.trim() || '',
        },
      ],
    };
    await addCustomer(newCust);
    const updatedOpp = { ...quickCustTarget, customerId: custId };
    updateOpportunity(updatedOpp);
    setQuickCustTarget(null);
    notify('success', 'Cari Oluşturuldu', `${newCust.name} eklendi; teklif dönüştürme ekranı açılıyor.`);
    proceedToConvert(updatedOpp, newCust);
  };

  const handleConvCurrencyChange = (nextCur: CurrencyCode) => {
    const oldRate = resolveCurrencyRate(convCurrency, systemSettings.exchangeRates);
    const newRate = resolveCurrencyRate(nextCur, systemSettings.exchangeRates);
    setConvCurrency(nextCur);
    setConvLines((prev) =>
      prev.map((ln) => {
        if (!ln.productId) return ln;
        const prod = state.products.find((p) => p.id === ln.productId);
        if (prod && ln.unitPrice > 0) {
          const priceTRY = ln.unitPrice * oldRate;
          return {
            ...ln,
            unitPrice: Number((priceTRY / newRate).toFixed(nextCur === 'TRY' ? 0 : 2)),
          };
        }
        return ln;
      })
    );
  };

  const handleConvProductSelect = (lineId: string, prodId: string) => {
    const prod = state.products.find((p) => p.id === prodId);
    const rate = resolveCurrencyRate(convCurrency, systemSettings.exchangeRates);
    const isExport = convertTarget?.ownerDepartmentId === 'dept-export';
    setConvLines((prev) =>
      prev.map((ln) => {
        if (ln.id !== lineId) return ln;
        if (!prod) return { ...ln, productId: '' };
        const convertedPrice = Number(
          (prod.listPrice / rate).toFixed(convCurrency === 'TRY' ? 0 : 2)
        );
        return {
          ...ln,
          productId: prod.id,
          unitPrice: convertedPrice,
          vatRate: isExport ? 0 : prod.vatRate || systemSettings.defaultVatRate || 20,
        };
      })
    );
  };

  const submitConvertToQuote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertTarget || converting) return;
    const cust = state.customers.find((c) => c.id === convertTarget.customerId);
    if (!cust) return;

    const validLines = convLines.filter((l) => Boolean(l.productId) && l.quantity > 0);
    if (validLines.length === 0) {
      notify(
        'warning',
        'Ürün Seçimi Gerekli',
        'Teklife dönüştürmek için en az bir gerçek ürün ve miktar seçmelisiniz.'
      );
      return;
    }

    setConverting(true);
    try {
      const rate = resolveCurrencyRate(convCurrency, systemSettings.exchangeRates);
      const quoteItems: OrderLineItem[] = validLines.map((ln, idx) => ({
        id: `qli-${Date.now()}-${idx}`,
        lineType: 'Stok',
        productId: ln.productId,
        quantity: Math.max(1, ln.quantity),
        currency: convCurrency,
        exchangeRate: rate,
        unitPrice: Math.max(0, ln.unitPrice),
        discountPercent: Math.min(100, Math.max(0, ln.discountPercent)),
        discount2Percent: 0,
        vatRate: Math.max(0, ln.vatRate),
        serialNumbers: [],
      }));

      const matchedOwnerUser = state.users.find(
        (u) => (u.name || '').toLowerCase() === (convertTarget.ownerName || '').toLowerCase()
      );
      const quoteNo = generateDocumentNo(
        systemSettings.seriesPrefixes.quote,
        'ST',
        state.quotes.map((q) => q.quoteNo),
        { pad: 3 }
      );
      const issueDate = getLocalTodayISO();
      const validUntil = addLocalDaysISO(15, issueDate);

      const created = await addQuote({
        id: `qt-${Date.now()}`,
        quoteNo,
        opportunityId: convertTarget.id,
        revisionNo: 1,
        customerId: cust.id,
        shippingAddressId: convShippingAddressId || cust.addresses[0]?.id || '',
        ownerDepartmentId:
          convertTarget.ownerDepartmentId ||
          matchedOwnerUser?.departmentId ||
          activeUser.departmentId,
        salesRepCode:
          matchedOwnerUser?.salesRepCode ||
          activeUser.salesRepCode ||
          cust.salesRepCode ||
          'CP.0106',
        responsibilityCenter: cust.responsibilityCenter,
        projectCode: convertTarget.projectCode,
        currency: convCurrency,
        exchangeRate: rate,
        deliveryType: convDeliveryType,
        paymentPlanDays: convPaymentDays,
        issueDate,
        validUntil,
        status: 'Hazırlanıyor',
        items: quoteItems,
        notes: convNotes.trim(),
      });

      updateOpportunity({ ...convertTarget, status: 'Teklife Çevrildi' });
      if (created.porkodWriteError) {
        notify('warning', `${created.quoteNo} Yerel Oluşturuldu`, created.porkodWriteError);
      } else {
        notify(
          'success',
          'Fırsat Teklife Dönüştürüldü',
          `${convertTarget.code} → ${created.quoteNo} (${created.status})`
        );
      }
      setConvertTarget(null);
      onNavigateQuotes?.();
    } finally {
      setConverting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Fırsatlar Yönetimi"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
            >
              <Plus className="w-4 h-4" />
              Yeni Fırsat Ekle
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Toplam B2B Fırsat',
            value: scopedOpportunities.length,
            sublabel: `${scopedOpportunities.filter((o) => o.status === 'Açık').length} Açık • ${scopedOpportunities.filter((o) => o.status === 'Teklife Çevrildi').length} Teklife Çevrildi`,
            accent: 'navy',
          },
          {
            label: 'Fırsat Havuzu Tutarı',
            value:
              priceAccess === 'hidden'
                ? '•••'
                : formatAmount(
                    scopedOpportunities.reduce((s, o) => s + o.estimatedAmountTRY, 0)
                  ),
            accent: 'blue',
            sublabel: `${scopedOpportunities.filter((o) => o.status === 'Kazanıldı').length} Kazanılan Proje`,
          },
          {
            label: 'Kazanım / Dönüşüm Oranı',
            value: `%${scopedOpportunities.length ? Math.round((scopedOpportunities.filter((o) => o.status === 'Teklife Çevrildi' || o.status === 'Kazanıldı').length / scopedOpportunities.length) * 100) : 0}`,
            accent: 'emerald',
            sublabel: 'Teklife veya satışa dönen fırsatlar',
          },
          {
            label: 'Aktif Sektör Sayısı',
            value: new Set(scopedOpportunities.map((o) => o.sectorGroup)).size,
            accent: 'amber',
            sublabel: 'Farklı sektör grubundan B2B talep',
          },
        ]}
      />

      <PorkodFilterBar
        title="Filtreleme — Fırsatlar (Yetkili Departman Kapsamı)"
        fields={OPP_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => setAppliedFilters({ ...draftFilters })}
        onReset={() => {
          setDraftFilters(OPP_DEFAULT);
          setAppliedFilters(null);
        }}
        hasSearched={appliedFilters !== null}
        onExport={
          appliedFilters
            ? () =>
                exportToCsv(
                  'firsatlar',
                  [
                    'Kod',
                    'Tarih',
                    'Başlık',
                    'Cari',
                    'Sektör',
                    'Kaynak',
                    'Değer Aralığı',
                    'Tahmini Tutar',
                    'Sorumlu',
                    'Durum',
                  ],
                  filteredOpps.map((o) => [
                    o.code,
                    o.createdAt,
                    o.title,
                    state.customers.find((c) => c.id === o.customerId)?.name ?? '',
                    o.sectorGroup,
                    o.source,
                    priceAccess === 'hidden' ? '•••' : o.valueRange,
                    priceAccess === 'hidden' ? '•••' : o.estimatedAmountTRY,
                    o.ownerName,
                    o.status,
                  ])
                )
            : undefined
        }
        resultCount={appliedFilters ? filteredOpps.length : undefined}
      />

      {!appliedFilters ? (
        <FilterIdleState
          title="Fırsatlar Sorgu Bekliyor"
          onSearch={() => setAppliedFilters({ ...draftFilters })}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Fırsat Kodu</th>
                  <th className="py-3 px-4">Fırsat Başlığı & Cari</th>
                  <th className="py-3 px-4">Sektör & Kaynak</th>
                  <th className="py-3 px-4">Değer Aralığı / Tutar</th>
                  <th className="py-3 px-4">Sorumlu</th>
                  <th className="py-3 px-4">Durum</th>
                  <th className="py-3 px-4 text-right">İşlemler</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredOpps.map((opp) => {
                  const cust = state.customers.find((c) => c.id === opp.customerId);
                  return (
                    <tr
                      key={opp.id}
                      onClick={() => setSelected(opp)}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-[#0056A4] whitespace-nowrap">
                        {opp.code}
                        <div className="text-[10px] text-slate-400 font-normal">
                          {opp.createdAt}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs">
                        <div className="font-semibold text-slate-900">{opp.title}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {cust?.name ?? '—'} • {opp.projectCode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-medium">
                          {opp.sectorGroup}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">{opp.source}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-800">
                          {priceAccess === 'hidden' ? '•••' : opp.valueRange}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {priceAccess === 'hidden'
                            ? '•••'
                            : formatAmount(opp.estimatedAmountTRY)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 whitespace-nowrap">
                        {opp.ownerName}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={opp.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(opp);
                          }}
                          className="text-xs font-semibold text-[#0056A4] hover:underline"
                        >
                          Detay
                        </button>
                        {opp.status === 'Açık' && quotePerm.create && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openConvertModal(opp);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700"
                          >
                            <FileCheck2 className="w-3 h-3" />
                            Teklife Çevir
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {filteredOpps.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      Filtre kriterine uygun fırsat kaydı bulunamadı.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Opportunity Detail & Edit Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.code} — Fırsat Kartı & Düzenleme` : ''}
        subtitle={
          selected ? state.customers.find((c) => c.id === selected.customerId)?.name : undefined
        }
        maxWidth="max-w-2xl"
      >
        {selected && (() => {
          const cust = state.customers.find((c) => c.id === selected.customerId);
          const patchOpp = (patch: Partial<Opportunity>) => {
            if (!perm.edit) return;
            const updated = { ...selected, ...patch };
            updateOpportunity(updated);
            setSelected(updated);
          };
          return (
            <div className="space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center gap-2">
                  <Target className="w-4 h-4 text-[#D9232E]" />
                  <StatusBadge status={selected.status} />
                </div>
                {perm.edit && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(
                      ['Açık', 'Teklife Çevrildi', 'Kazanıldı', 'Kaybedildi'] as Opportunity['status'][]
                    ).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => patchOpp({ status: st })}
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

              {cust && (
                <div className="p-3 rounded-md border border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="font-bold text-slate-900">{cust.name}</div>
                    <div className="text-[11px] text-slate-500">
                      Kod: <span className="font-mono">{cust.code}</span> • VKN:{' '}
                      <span className="font-mono">{cust.taxNumber}</span> • {cust.phone}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056A4] font-semibold text-[10px]">
                    {cust.customerGroup}
                  </span>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Fırsat Başlığı
                </label>
                <input
                  type="text"
                  disabled={!perm.edit}
                  value={selected.title}
                  onChange={(e) => patchOpp({ title: e.target.value })}
                  className="w-full border border-slate-300 rounded px-3 py-1.5 bg-white disabled:bg-slate-50 font-semibold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Sektör Grubu
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.sectorGroup}
                    onChange={(e) => patchOpp({ sectorGroup: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  >
                    {SECTORS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Fırsat Kaynağı
                  </label>
                  <select
                    disabled={!perm.edit}
                    value={selected.source}
                    onChange={(e) => patchOpp({ source: e.target.value as Opportunity['source'] })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                  >
                    {(
                      [
                        'Web / Portal',
                        'Saha Ziyareti',
                        'Bayi Yönlendirme',
                        'Mevcut Müşteri',
                        'İhale / Kurumsal',
                      ] as Opportunity['source'][]
                    ).map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Sorumlu Personel
                  </label>
                  <UserSelect
                    disabled={!perm.edit}
                    value={selected.ownerName}
                    onChange={(val) => patchOpp({ ownerName: val })}
                    preferredDeptIds={['dept-sales', 'dept-export', 'dept-exec']}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {priceAccess !== 'hidden' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      USD Değer Aralığı
                    </label>
                    <select
                      disabled={!perm.edit || priceAccess !== 'edit'}
                      value={selected.valueRange}
                      onChange={(e) =>
                        patchOpp({ valueRange: e.target.value as Opportunity['valueRange'] })
                      }
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50"
                    >
                      {VALUE_RANGES.map((vr) => (
                        <option key={vr} value={vr}>
                          {vr}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {priceAccess !== 'hidden' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Tahmini Tutar (TL)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!perm.edit || priceAccess !== 'edit'}
                      value={selected.estimatedAmountTRY}
                      onChange={(e) =>
                        patchOpp({ estimatedAmountTRY: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50 font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Proje Kodu
                  </label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.projectCode}
                    onChange={(e) => patchOpp({ projectCode: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white disabled:bg-slate-50 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Fırsat & Görüşme Notları
                </label>
                <textarea
                  rows={3}
                  disabled={!perm.edit}
                  value={selected.notes}
                  onChange={(e) => patchOpp({ notes: e.target.value })}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
                />
              </div>

              <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />

              {selected.status === 'Açık' && quotePerm.create && (
                <div className="pt-3 border-t border-slate-200 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      const target = selected;
                      setSelected(null);
                      openConvertModal(target);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    Ürün Seçerek Teklife Dönüştür
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>

      {/* Opportunity -> Quote Interactive Product Selection Modal */}
      <Modal
        open={!!convertTarget}
        onClose={() => setConvertTarget(null)}
        title={
          convertTarget
            ? `${convertTarget.code} → Verilen Teklife Dönüştür`
            : 'Fırsattan Teklif Oluştur'
        }
        subtitle={
          convertTarget
            ? `${state.customers.find((c) => c.id === convertTarget.customerId)?.name ?? ''} • Teklif kalemlerini ve ticari şartları belirleyin`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {convertTarget && (() => {
          const cust = state.customers.find((c) => c.id === convertTarget.customerId);
          const rate = resolveCurrencyRate(convCurrency, systemSettings.exchangeRates);
          const previewTotals = calcLineTotals(
            convLines
              .filter((l) => l.productId)
              .map((l) => ({
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                currency: convCurrency,
                exchangeRate: rate,
                discountPercent: l.discountPercent,
                vatRate: l.vatRate,
              })),
            systemSettings.exchangeRates
          );
          return (
            <form onSubmit={submitConvertToQuote} className="space-y-4 text-xs">
              <div className="p-3 rounded-md bg-blue-50/70 border border-blue-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-[#0B1F3A]">{convertTarget.title}</div>
                  <div className="text-[11px] text-slate-600">
                    Müşteri: <span className="font-semibold">{cust?.name}</span> • Proje:{' '}
                    <span className="font-mono">{convertTarget.projectCode}</span>
                  </div>
                </div>
                {priceAccess !== 'hidden' && convertTarget.estimatedAmountTRY > 0 && (
                  <div className="text-right">
                    <div className="text-[10px] text-slate-500 uppercase font-bold">
                      Fırsat Bütçesi
                    </div>
                    <div className="font-mono font-bold text-[#0056A4]">
                      {formatAmount(convertTarget.estimatedAmountTRY)}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Teklif Dövizi
                  </label>
                  <select
                    value={convCurrency}
                    onChange={(e) => handleConvCurrencyChange(e.target.value as CurrencyCode)}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-semibold"
                  >
                    <option value="TRY">TRY (₺)</option>
                    <option value="USD">
                      USD ($ • {systemSettings.exchangeRates.USD.toFixed(2)})
                    </option>
                    <option value="EUR">
                      EUR (€ • {systemSettings.exchangeRates.EUR.toFixed(2)})
                    </option>
                    <option value="GBP">
                      GBP (£ • {(systemSettings.exchangeRates.GBP || 44.8).toFixed(2)})
                    </option>
                  </select>
                </div>

                {addrAccess !== 'hidden' && (
                  <div>
                    <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                      Sevk Adresi
                    </label>
                    <select
                      value={convShippingAddressId}
                      onChange={(e) => setConvShippingAddressId(e.target.value)}
                      className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                    >
                      {(cust?.addresses ?? []).map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label} ({a.city})
                        </option>
                      ))}
                      {(cust?.addresses.length ?? 0) === 0 && (
                        <option value="">Merkez Fatura Adresi</option>
                      )}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Teslim Şekli
                  </label>
                  <input
                    type="text"
                    value={convDeliveryType}
                    onChange={(e) => setConvDeliveryType(e.target.value)}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                    Ödeme Vadesi (Gün)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={360}
                    value={convPaymentDays}
                    onChange={(e) => setConvPaymentDays(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono"
                  />
                </div>
              </div>

              <div className="border border-slate-200 rounded-lg overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                  <span className="font-bold text-slate-700 uppercase text-[11px]">
                    Teklif Ürün / Hizmet Kalemleri *
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setConvLines((prev) => [
                        ...prev,
                        {
                          id: `conv-ln-${Date.now()}-${prev.length}`,
                          productId: '',
                          quantity: 1,
                          unitPrice: 0,
                          discountPercent: 0,
                          vatRate:
                            convertTarget.ownerDepartmentId === 'dept-export'
                              ? 0
                              : systemSettings.defaultVatRate ?? 20,
                        },
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0056A4] text-white text-[11px] font-semibold hover:bg-[#004485]"
                  >
                    <Plus className="w-3 h-3" /> Satır Ekle
                  </button>
                </div>

                <div className="divide-y divide-slate-100 p-3 space-y-3">
                  {convLines.map((ln, idx) => (
                    <div
                      key={ln.id}
                      className="grid grid-cols-1 md:grid-cols-12 gap-2 items-end pt-2 first:pt-0"
                    >
                      <div className="md:col-span-5">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Ürün #{idx + 1} *
                        </label>
                        <ProductLookup
                          products={state.products}
                          value={ln.productId}
                          onChange={(pid) => handleConvProductSelect(ln.id, pid)}
                          priceAccess={priceAccess}
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          Miktar
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={ln.quantity}
                          onChange={(e) =>
                            setConvLines((prev) =>
                              prev.map((x) =>
                                x.id === ln.id
                                  ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) }
                                  : x
                              )
                            )
                          }
                          className="w-full border border-slate-300 rounded px-2 py-1.5 font-mono"
                        />
                      </div>
                      {priceAccess !== 'hidden' && (
                        <div className="md:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            Birim Fiyat ({convCurrency})
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            disabled={priceAccess !== 'edit'}
                            value={ln.unitPrice}
                            onChange={(e) =>
                              setConvLines((prev) =>
                                prev.map((x) =>
                                  x.id === ln.id
                                    ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) }
                                    : x
                                )
                              )
                            }
                            className="w-full border border-slate-300 rounded px-2 py-1.5 font-mono disabled:bg-slate-50"
                          />
                        </div>
                      )}
                      {discountAccess !== 'hidden' && (
                        <div className="md:col-span-1">
                          <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                            İsk %
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            disabled={discountAccess !== 'edit'}
                            value={ln.discountPercent}
                            onChange={(e) =>
                              setConvLines((prev) =>
                                prev.map((x) =>
                                  x.id === ln.id
                                    ? {
                                        ...x,
                                        discountPercent: Math.min(
                                          100,
                                          Math.max(0, Number(e.target.value) || 0)
                                        ),
                                      }
                                    : x
                                )
                              )
                            }
                            className="w-full border border-slate-300 rounded px-2 py-1.5 font-mono disabled:bg-slate-50"
                          />
                        </div>
                      )}
                      <div className="md:col-span-1">
                        <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                          KDV %
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={40}
                          value={ln.vatRate}
                          onChange={(e) =>
                            setConvLines((prev) =>
                              prev.map((x) =>
                                x.id === ln.id
                                  ? { ...x, vatRate: Math.max(0, Number(e.target.value) || 0) }
                                  : x
                              )
                            )
                          }
                          className="w-full border border-slate-300 rounded px-2 py-1.5 font-mono"
                        />
                      </div>
                      <div className="md:col-span-1 flex justify-end">
                        {convLines.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setConvLines((prev) => prev.filter((x) => x.id !== ln.id))
                            }
                            title="Satırı kaldır"
                            className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                  Teklif Notu
                </label>
                <textarea
                  rows={2}
                  value={convNotes}
                  onChange={(e) => setConvNotes(e.target.value)}
                  className="w-full border border-slate-300 rounded px-3 py-1.5"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="text-slate-600">
                  {priceAccess !== 'hidden' && (
                    <span>
                      Tahmini Genel Toplam:{' '}
                      <strong className="font-mono text-[#0B1F3A] text-sm">
                        {formatAmount(previewTotals.grandTotal)}
                      </strong>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConvertTarget(null)}
                    className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
                  >
                    Vazgeç
                  </button>
                  <button
                    type="submit"
                    disabled={converting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <FileCheck2 className="w-4 h-4" />
                    {converting ? 'Oluşturuluyor...' : 'Seçilen Ürünlerle Teklif Oluştur'}
                  </button>
                </div>
              </div>
            </form>
          );
        })()}
      </Modal>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni B2B Fırsat Oluştur"
        subtitle="Sektör grubu ve USD değer aralığı ile yeni kurumsal fırsat kaydı açın"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 mb-1">Fırsat Başlığı *</label>
            <input
              type="text"
              required
              placeholder="Örn: Yeni Veri Merkezi 60 kVA Modüler UPS Projesi"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Cari (En az 3 harf yazın veya tablo ikonundan seçin)
            </label>
            <CustomerLookup
              customers={scopedCustomers}
              value={customerId}
              onChange={setCustomerId}
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sorumlu Personel</label>
            <UserSelect
              value={ownerName}
              onChange={setOwnerName}
              preferredDeptIds={['dept-sales', 'dept-export', 'dept-exec']}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white text-xs"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sektör Grubu *</label>
              <select
                required
                value={sectorGroup}
                onChange={(e) => setSectorGroup(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                {SECTORS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Fırsat Kaynağı *</label>
              <select
                required
                value={source}
                onChange={(e) => setSource(e.target.value as Opportunity['source'] | '')}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="Saha Ziyareti">Saha Ziyareti</option>
                <option value="Web / Portal">Web / Portal</option>
                <option value="Bayi Yönlendirme">Bayi Yönlendirme</option>
                <option value="Mevcut Müşteri">Mevcut Müşteri</option>
                <option value="İhale / Kurumsal">İhale / Kurumsal</option>
              </select>
            </div>
          </div>
          {priceAccess !== 'hidden' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Değer Aralığı (USD) *</label>
                <select
                  required
                  value={valueRange}
                  onChange={(e) => setValueRange(e.target.value as Opportunity['valueRange'] | '')}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
                >
                  <option value="">Seçiniz...</option>
                  {VALUE_RANGES.map((vr) => (
                    <option key={vr} value={vr}>
                      {vr}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Tahmini Bütçe (TL)</label>
                <input
                  type="number"
                  min={0}
                  value={estimatedAmountTRY}
                  onChange={(e) => setEstimatedAmountTRY(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full border border-slate-300 rounded-md px-3 py-2"
                />
              </div>
            </div>
          )}
          <div>
            <label className="block font-medium text-slate-700 mb-1">Notlar</label>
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
              disabled={creating}
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057] disabled:opacity-60"
            >
              {creating ? 'Kaydediliyor...' : 'Fırsatı Kaydet'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(quickCustTarget)}
        onClose={() => setQuickCustTarget(null)}
        title="Önce Cari Kartı Oluştur & Teklife Devam Et"
      >
        <form onSubmit={handleQuickCustomerCreate} className="space-y-3 text-xs">
          <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-amber-900">
            <strong>{quickCustTarget?.code}</strong> fırsatına bağlı cari kartı bulunamadı. Cari kartını buradan açtığınızda otomatik olarak teklife dönüştürme adımına geçilecektir.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Cari Kodu *</label>
              <input
                required
                value={quickCustCode}
                onChange={(e) => setQuickCustCode(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Firma Unvanı *</label>
              <input
                required
                value={quickCustName}
                onChange={(e) => setQuickCustName(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vergi Dairesi</label>
              <input
                value={quickCustTaxOffice}
                onChange={(e) => setQuickCustTaxOffice(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Vergi / TCKN</label>
              <input
                value={quickCustTaxNumber}
                onChange={(e) => setQuickCustTaxNumber(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Telefon</label>
              <input
                value={quickCustPhone}
                onChange={(e) => setQuickCustPhone(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Şehir</label>
              <input
                value={quickCustCity}
                onChange={(e) => setQuickCustCity(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Sevk / Fatura Adresi</label>
            <input
              value={quickCustAddress}
              onChange={(e) => setQuickCustAddress(e.target.value)}
              placeholder="Cadde, sokak, ilçe, il..."
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setQuickCustTarget(null)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
            >
              Cariyi Aç ve Teklife Devam Et
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
