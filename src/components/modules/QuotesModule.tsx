import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  FileCheck2,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { OrderLineItem, QuoteStatus, SalesQuote } from '../../types/crm';
import { calcLineTotals } from '../../utils/permissions';
import {
  DEFAULT_EXCHANGE_RATES,
  formatMoney,
  RESPONSIBILITY_CENTERS,
} from '../../services/mikroErpAdapter';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  StatusBadge,
} from '../ui/CorporateUI';
import { PrintTemplateModal, PrintTemplatePayload } from '../ui/PrintTemplateModal';
import { CustomerLookup, ProductLookup } from '../ui/SmartLookup';
import { CariRiskModal } from '../ui/CariRiskModal';
import { CustomFieldsSection } from '../ui/CustomFieldsSection';
import { EntityTimelineBox } from '../ui/EntityTimelineBox';
import { UserSelect } from '../ui/UserSelect';
import { ModuleKpiStrip } from '../ui/ModuleKpiStrip';
import { FilterIdleState, PorkodFilterBar, PorkodFilterField } from '../ui/PorkodFilterBar';
import { exportToCsv } from '../../utils/exportCsv';
import { getLastMonthDateRange, getLocalTodayISO, addLocalDaysISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';

type QuoteCurrency = 'TRY' | 'USD' | 'EUR' | 'GBP';

const CURRENCY_RATES: Record<QuoteCurrency, number> = {
  TRY: 1,
  USD: DEFAULT_EXCHANGE_RATES.USD,
  EUR: DEFAULT_EXCHANGE_RATES.EUR,
  GBP: 44.8,
};

const LOCAL_DELIVERY_TYPE_FALLBACKS = [
  'TEKNİK SERVİS İLE',
  'T02 - KURUMSAL FİLO',
  'YURTİÇİ KARGO',
  'AMBAR / NAKLİYE',
  'MÜŞTERİ TESLİM ALACAK',
];

function fmtCurr(amount: number, cur: QuoteCurrency): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: cur,
    maximumFractionDigits: cur === 'TRY' ? 0 : 2,
  }).format(amount);
}

interface DraftRow {
  lineType: 'Stok' | 'Hizmet' | 'Masraf';
  productId: string;
  quantity: number;
  currency: QuoteCurrency;
  exchangeRate: number;
  unitPrice: number;
  discountPercent: number;
  discount2Percent: number;
}

export const QuotesModule: React.FC<{ onNavigateOrders?: () => void }> = ({
  onNavigateOrders,
}) => {
  const {
    state,
    activeUser,
    activeCompany,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
    getCustomerOpenOrdersTRY,
    notify,
    addQuote,
    updateQuote,
    deleteQuote,
    addOrder,
    addTimelineEntry,
    callPorkodAction,
    searchPorkod,
    getPorkodDocumentOptions,
    mikroLiveConnected,
    systemSettings,
  } = useCRM();

  const liveRates = {
    TRY: 1,
    USD: systemSettings.exchangeRates.USD || CURRENCY_RATES.USD,
    EUR: systemSettings.exchangeRates.EUR || CURRENCY_RATES.EUR,
    GBP: systemSettings.exchangeRates.GBP || CURRENCY_RATES.GBP,
  };

  const perm = hasModulePerm('quotes');
  const orderPerm = hasModulePerm('orders');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');
  const finAccess = fieldAccess('customerFinancials');

  const [selected, setSelected] = useState<SalesQuote | null>(null);
  const [detailTab, setDetailTab] = useState<'satirlar' | 'detay' | 'onay'>('satirlar');
  const [printPayload, setPrintPayload] = useState<PrintTemplatePayload | null>(null);
  const [riskCustomerId, setRiskCustomerId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [porkodOptionsLoading, setPorkodOptionsLoading] = useState(false);
  const [porkodOptionsError, setPorkodOptionsError] = useState('');
  const [porkodDeliveryTypes, setPorkodDeliveryTypes] = useState<
    { value: string; label: string }[]
  >([]);
  const [porkodSalesRepCodes, setPorkodSalesRepCodes] = useState<string[]>([]);
  const [porkodWriteMsg, setPorkodWriteMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [porkodWriting, setPorkodWriting] = useState(false);
  const [selectedQuoteIds, setSelectedQuoteIds] = useState<Set<string>>(new Set());
  const [bulkSalesRep, setBulkSalesRep] = useState('');
  const [bulkQuoteStatus, setBulkQuoteStatus] = useState<QuoteStatus | ''>('');

  const QUOTE_DEFAULT_FILTERS: Record<string, string> = {
    ...getLastMonthDateRange(),
    seri: '',
    sira: '',
    belgeNo: '',
    customerCode: '',
    salesRepCode: '',
    projectCode: '',
    currency: '',
    status: '',
  };
  const QUOTE_FILTER_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'seri', label: 'Seri No', type: 'text', placeholder: 'TS...' },
    { key: 'sira', label: 'Sıra No', type: 'text', placeholder: '22...' },
    { key: 'belgeNo', label: 'Belge / Teklif No', type: 'text', placeholder: 'TKL / TS-...' },
    { key: 'customerCode', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'M1... veya Firma' },
    { key: 'salesRepCode', label: 'Sorumlu Kodu', type: 'text', placeholder: 'CP.0166...' },
    { key: 'projectCode', label: 'Proje Kodu', type: 'text', placeholder: 'PRJ-...' },
    {
      key: 'currency',
      label: 'Döviz',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'TRY', label: 'TRY (₺)' },
        { value: 'USD', label: 'USD ($)' },
        { value: 'EUR', label: 'EUR (€)' },
        { value: 'GBP', label: 'GBP (£)' },
      ],
    },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Hazırlanıyor', label: 'Hazırlanıyor' },
        { value: 'Onay Bekliyor', label: 'Onay Bekliyor' },
        { value: 'Onaylandı', label: 'Onaylandı' },
        { value: 'Siparişe Çevrildi', label: 'Siparişe Çevrildi' },
        { value: 'İptal Edildi', label: 'İptal Edildi' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(QUOTE_DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);
  const [searching, setSearching] = useState(false);
  const [totalInDb, setTotalInDb] = useState<number | undefined>(undefined);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [queryFilters, setQueryFilters] = useState<Record<string, string> | null>(null);
  const [liveQuoteResultKeys, setLiveQuoteResultKeys] = useState<Set<string> | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const quoteResultKey = (quote: SalesQuote) =>
    quote.porkodSeri && quote.porkodSira
      ? `${quote.porkodSeri}-${quote.porkodSira}`
      : quote.id;

  const handleQuoteSearch = async () => {
    setSearching(true);
    setSearchWarning(null);
    const filters = { ...draftFilters };
    const isCodeLike = /^[A-Za-z0-9.\-_]+$/.test(filters.customerCode.trim());
    const query = {
      ...filters,
      customerCode: isCodeLike ? filters.customerCode.trim() : '',
      search: !isCodeLike && filters.customerCode.trim() ? filters.customerCode.trim() : '',
    };
    const res = await searchPorkod<SalesQuote>('quotes', query);
    if (res.fromLive) {
      setTotalInDb(res.totalInDb);
      setLoadedCount(res.nextOffset);
      setQueryFilters(query);
      setLiveQuoteResultKeys(new Set(res.items.map(quoteResultKey)));
    } else {
      setTotalInDb(undefined);
      setLoadedCount(0);
      setQueryFilters(null);
      setLiveQuoteResultKeys(null);
      if (res.message) setSearchWarning(`Yerel veriden filtrelendi (${res.message})`);
    }
    setAppliedFilters(filters);
    setSearching(false);
  };

  const handleLoadMore = async () => {
    if (!queryFilters || loadingMore) return;
    setLoadingMore(true);
    const res = await searchPorkod<SalesQuote>('quotes', queryFilters, 50, loadedCount);
    if (res.fromLive) {
      setLoadedCount(res.nextOffset);
      setTotalInDb(res.totalInDb);
      setLiveQuoteResultKeys((current) =>
        new Set([...(current ?? []), ...res.items.map(quoteResultKey)])
      );
    } else if (res.message) {
      setSearchWarning(`Daha fazla teklif yüklenemedi: ${res.message}`);
    }
    setLoadingMore(false);
  };

  const handleQuoteReset = () => {
    setDraftFilters(QUOTE_DEFAULT_FILTERS);
    setAppliedFilters(null);
    setTotalInDb(undefined);
    setLoadedCount(0);
    setQueryFilters(null);
    setLiveQuoteResultKeys(null);
    setSearchWarning(null);
  };

  const quoteSource = (liveQuoteResultKeys
    ? state.quotes.filter(
        (quote) =>
          liveQuoteResultKeys.has(quoteResultKey(quote)) ||
          quote.porkodDirty ||
          quote.porkodWriteError
      )
    : state.quotes
  ).filter((q) => canViewDept(q.ownerDepartmentId));
  const filteredQuotes = appliedFilters
    ? quoteSource.filter((q) => {
      const cust = state.customers.find((c) => c.id === q.customerId);
      const qDate = (q.issueDate || '').slice(0, 10);
      if (appliedFilters.startDate && qDate < appliedFilters.startDate) return false;
      if (appliedFilters.endDate && qDate > appliedFilters.endDate) return false;
      if (
        appliedFilters.seri &&
        !(q.porkodSeri || '').toLowerCase().includes(appliedFilters.seri.trim().toLowerCase())
      )
        return false;
      if (
        appliedFilters.sira &&
        !(q.porkodSira || '').toLowerCase().includes(appliedFilters.sira.trim().toLowerCase())
      )
        return false;
      if (
        appliedFilters.belgeNo &&
        !q.quoteNo.toLowerCase().includes(appliedFilters.belgeNo.trim().toLowerCase())
      )
        return false;
      if (appliedFilters.customerCode) {
        const needle = appliedFilters.customerCode.trim().toLowerCase();
        const hit =
          (cust?.code || '').toLowerCase().includes(needle) ||
          (cust?.name || '').toLowerCase().includes(needle);
        if (!hit) return false;
      }
      if (
        appliedFilters.salesRepCode &&
        !(q.salesRepCode || '')
          .toLowerCase()
          .includes(appliedFilters.salesRepCode.trim().toLowerCase())
      )
        return false;
      if (
        appliedFilters.projectCode &&
        !(q.projectCode || '')
          .toLowerCase()
          .includes(appliedFilters.projectCode.trim().toLowerCase())
      )
        return false;
      if (appliedFilters.currency && (q.currency || 'TRY') !== appliedFilters.currency)
        return false;
      if (appliedFilters.status && q.status !== appliedFilters.status) return false;
      return true;
    })
    : [];

  // Quick-add line bar inside existing Quote Detail
  const [addRowProdId, setAddRowProdId] = useState(state.products[0]?.id ?? '');
  const [addRowType, setAddRowType] = useState<'Stok' | 'Hizmet' | 'Masraf'>('Stok');
  const [addRowQty, setAddRowQty] = useState(1);
  const [addRowCur, setAddRowCur] = useState<QuoteCurrency>('USD');
  const [addRowRate, setAddRowRate] = useState<number>(liveRates.USD);
  const [addRowPrice, setAddRowPrice] = useState<number>(() => {
    const p = state.products[0];
    return p ? Math.round((p.listPrice / liveRates.USD) * 100) / 100 : 1000;
  });
  const [addRowDisc1, setAddRowDisc1] = useState(0);
  const [addRowDisc2, setAddRowDisc2] = useState(0);

  // Create quote modal state (all selectboxes start empty by default to prevent accidental wrong selections)
  const [customerId, setCustomerId] = useState('');
  const selectedCust = state.customers.find((c) => c.id === customerId);
  const mappedPorkodSalesRepUserIds = state.users
    .filter(
      (user) =>
        !!user.salesRepCode &&
        (porkodSalesRepCodes.length === 0 || porkodSalesRepCodes.includes(user.salesRepCode))
    )
    .map((user) => user.id);
  const deliveryTypesForForm =
    porkodDeliveryTypes.length > 0
      ? porkodDeliveryTypes
      : LOCAL_DELIVERY_TYPE_FALLBACKS.map((value) => ({ value, label: value }));
  const [addressId, setAddressId] = useState('');
  const [respCenter, setRespCenter] = useState('');
  const [quoteCurrency, setQuoteCurrency] = useState<QuoteCurrency | ''>('');
  const [quoteRate, setQuoteRate] = useState<number>(1);
  const [deliveryType, setDeliveryType] = useState('');
  const [paymentPlanDays, setPaymentPlanDays] = useState<string>('');
  const [validUntil, setValidUntil] = useState('');
  const [salesRepCode, setSalesRepCode] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!createOpen && !selected) return;
    let active = true;
    setTimeout(() => {
      setPorkodOptionsLoading(true);
      setPorkodOptionsError('');
    }, 0);
    void getPorkodDocumentOptions('quote').then((result) => {
      if (!active) return;
      if (result.ok) {
        setPorkodDeliveryTypes(result.deliveryTypes);
        setPorkodSalesRepCodes(result.salesReps.map((option) => option.value));
      } else {
        setPorkodDeliveryTypes([]);
        setPorkodSalesRepCodes([]);
        setPorkodOptionsError(
          result.message || 'Porkod seçim listeleri yüklenemedi.'
        );
      }
      setPorkodOptionsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [createOpen, getPorkodDocumentOptions]);

  const makeInitialDraftRow = (cur: QuoteCurrency = 'TRY'): DraftRow => {
    const rate = liveRates[cur];
    return {
      lineType: 'Stok',
      productId: '',
      quantity: 1,
      currency: cur,
      exchangeRate: rate,
      unitPrice: 0,
      discountPercent: 0,
      discount2Percent: 0,
    };
  };

  const [draftItems, setDraftItems] = useState<DraftRow[]>(() => [makeInitialDraftRow('TRY')]);

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Verilen Teklifler" />;
  }

  const patchSelected = async (patch: Partial<SalesQuote>): Promise<SalesQuote | null> => {
    if (!selected || !perm.edit) return null;
    const updated = { ...selected, ...patch };
    const saved = await updateQuote(updated);
    setSelected(saved);
    if (saved.porkodWriteError) {
      setPorkodWriteMsg({ ok: false, text: saved.porkodWriteError });
    }
    return saved;
  };

  const handleUpdateLine = async (lineId: string, patch: Partial<OrderLineItem>) => {
    if (!selected || !perm.edit) return;
    const nextItems = selected.items.map((it) => (it.id === lineId ? { ...it, ...patch } : it));
    const saved = await patchSelected({ items: nextItems });
    if (saved && !saved.porkodWriteError) {
      setPorkodWriteMsg({
        ok: true,
        text: `Satır Porkod TUNCMATIK ELEK_TEST üzerinde eşitlendi.`,
      });
    }
  };

  const handleRemoveLine = async (lineId: string) => {
    if (!selected || !perm.edit) return;
    const nextItems = selected.items.filter((it) => it.id !== lineId);
    const saved = await patchSelected({ items: nextItems });
    if (saved && !saved.porkodWriteError) {
      setPorkodWriteMsg({
        ok: true,
        text: `Satır Porkod TUNCMATIK ELEK_TEST üzerinden de silindi.`,
      });
    }
  };

  const handleAddLineToSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !perm.edit || !addRowProdId) return;
    setPorkodWriting(true);
    const newItem: OrderLineItem = {
      id: `qli-${Date.now()}`,
      lineType: addRowType,
      productId: addRowProdId,
      quantity: Math.max(1, addRowQty),
      currency: addRowCur,
      exchangeRate: addRowRate,
      unitPrice: addRowPrice,
      discountPercent: discountAccess === 'edit' ? addRowDisc1 : 0,
      discount2Percent: discountAccess === 'edit' ? addRowDisc2 : 0,
      vatRate: state.products.find((p) => p.id === addRowProdId)?.vatRate ?? 20,
      serialNumbers: [],
    };
    const saved = await patchSelected({ items: [...selected.items, newItem] });
    setAddRowQty(1);
    setAddRowDisc1(0);
    setAddRowDisc2(0);
    setPorkodWriting(false);
    if (saved && !saved.porkodWriteError) {
      setPorkodWriteMsg({
        ok: true,
        text: `Yeni satır Porkod TUNCMATIK ELEK_TEST veritabanına da yazıldı.`,
      });
    }
  };

  const handlePushAllLinesToPorkod = async () => {
    if (!selected?.porkodSira) return;
    setPorkodWriting(true);
    const saved = await updateQuote(selected);
    setSelected(saved);
    setPorkodWriting(false);
    setPorkodWriteMsg(
      saved.porkodWriteError
        ? { ok: false, text: saved.porkodWriteError }
        : {
          ok: true,
          text: `${saved.items.length} satır Porkod TUNCMATIK ELEK_TEST veritabanına başarıyla yazıldı.`,
        }
    );
  };

  const handleStatusChange = async (q: SalesQuote, status: QuoteStatus) => {
    if (!perm.edit && !perm.approve) return;
    if (status === 'Onaylandı' && !q.approvalApproved) {
      setPorkodWriteMsg({ ok: false, text: 'Onay kararları gerekçe ve denetim izi için Onay Merkezi üzerinden verilmelidir.' });
      return;
    }
    setPorkodWriting(true);
    const saved = await updateQuote({ ...q, status });
    setSelected(saved);

    let actionResultText = saved.porkodWriteError
      ? `Porkod başlık uyarısı: ${saved.porkodWriteError}`
      : 'Teklif başlığı Porkod TUNCMATIK ELEK_TEST eşitlendi.';
    if (saved.porkodSira) {
      let action: 'cancel' | 'approve' | 'rollback' | undefined;
      if (status === 'İptal Edildi') action = 'cancel';
      else if (status === 'Onaylandı') action = 'approve';
      else if (
        (q.status === 'Onaylandı' || q.status === 'Siparişe Çevrildi') &&
        (status === 'Hazırlanıyor' || status === 'Onay Bekliyor')
      )
        action = 'rollback';

      if (action) {
        const dovizCinsi =
          q.currency === 'USD' ? 1 : q.currency === 'EUR' ? 2 : q.currency === 'GBP' ? 12 : 0;
        const result = await callPorkodAction('quote', action, {
          seri: saved.porkodSeri,
          sira: saved.porkodSira,
          dovizCinsi,
          reason: `CRM üzerinden durum "${status}" olarak değiştirildi.`,
        });
        actionResultText += ` ${action === 'cancel' ? 'İptal' : action === 'approve' ? 'Onay' : 'Onay geri alma'}: ${result.ok ? 'başarılı' : `uyarı — ${result.message}`
          }`;
      }
    }
    setPorkodWriteMsg({ ok: !saved.porkodWriteError, text: actionResultText });
    setPorkodWriting(false);
  };

  const applyBulkQuoteChanges = async () => {
    if (!perm.edit || bulkQuoteStatus === 'Onaylandı') return;
    for (const quote of filteredQuotes.filter((item) => selectedQuoteIds.has(item.id))) {
      await updateQuote({
        ...quote,
        ...(bulkSalesRep ? { salesRepCode: bulkSalesRep } : {}),
        ...(bulkQuoteStatus ? { status: bulkQuoteStatus } : {}),
      });
    }
    setSelectedQuoteIds(new Set());
    setBulkSalesRep('');
    setBulkQuoteStatus('');
  };

  const handleRevise = async (q: SalesQuote) => {
    if (!perm.create) return;
    setPorkodWriting(true);
    const revised: SalesQuote = {
      ...q,
      id: `qt-${Date.now()}`,
      porkodSeri: '',
      porkodSira: '',
      porkodId: undefined,
      revisionNo: q.revisionNo + 1,
      status: 'Hazırlanıyor',
      issueDate: new Date().toISOString().slice(0, 10),
      notes: `${q.quoteNo} Rev.${q.revisionNo} kaydından revize edildi. ${q.notes}`,
    };

    if (q.porkodSira) {
      const result = await callPorkodAction('quote', 'revise', {
        seri: q.porkodSeri,
        sira: q.porkodSira,
        anaSeri: q.porkodSeri,
        anaSira: q.porkodSira,
        kapatmaNedeni: 'K05',
      });
      if (result.ok && result.newSira) {
        const seri = result.newSeri || q.porkodSeri || 'TS';
        let items: OrderLineItem[] = q.items.map((it) => ({
          ...it,
          porkodSatirId: undefined,
        }));
        try {
          const lineRes = await fetch(
            `/api/porkod/quote/lines?seri=${encodeURIComponent(seri)}&sira=${encodeURIComponent(result.newSira)}`
          );
          const lineJson = await lineRes.json();
          const rows: Array<{ satirId: string; sku: string }> = Array.isArray(lineJson.satirLines)
            ? lineJson.satirLines
            : [];
          const used = new Set<string>();
          items = items.map((it) => {
            const sku = state.products.find((p) => p.id === it.productId)?.sku;
            const match = rows.find((row) => !used.has(row.satirId) && row.sku === sku);
            if (match) {
              used.add(match.satirId);
              return { ...it, porkodSatirId: match.satirId };
            }
            return it;
          });
        } catch {
          // Line IDs will be reconciled on the next live sync.
        }
        const created = await addQuote(
          {
            ...revised,
            quoteNo: `${seri}-${result.newSira}`,
            porkodSeri: seri,
            porkodSira: result.newSira,
            items,
            porkodDirty: false,
          },
          true
        );
        setSelected(created);
        setPorkodWriteMsg({
          ok: true,
          text: `Porkod TUNCMATIK ELEK_TEST üzerinde revize teklif ${seri}-${result.newSira} oluşturuldu.`,
        });
        setPorkodWriting(false);
        return;
      }
      setPorkodWriteMsg({ ok: false, text: `Porkod revize uyarısı: ${result.message}` });
    }

    const created = await addQuote(revised);
    setSelected(created);
    setPorkodWriteMsg(
      created.porkodWriteError
        ? { ok: false, text: created.porkodWriteError }
        : { ok: true, text: `Revize teklif ${created.quoteNo} oluşturuldu.` }
    );
    setPorkodWriting(false);
  };

  const handleConvertToOrder = async (q: SalesQuote) => {
    if (!orderPerm.create || porkodWriting) return;
    const existingOrder = state.orders.find(
      (o) =>
        (o.quoteRef === q.quoteNo || o.quoteRef?.startsWith(`${q.quoteNo} (`)) &&
        o.status !== 'İptal Edildi'
    );
    if (existingOrder) {
      notify(
        'warning',
        'Zaten Siparişe Çevrilmiş',
        `${q.quoteNo} teklifi için ${existingOrder.orderNo} numaralı aktif sipariş mevcut.`
      );
      return;
    }
    setPorkodWriting(true);
    const issueDate = getLocalTodayISO();
    const deliveryDate = addLocalDaysISO(7, issueDate);
    const orderNo = generateDocumentNo(
      systemSettings.seriesPrefixes.order,
      'SIP',
      state.orders.map((o) => o.orderNo),
      { pad: 3 }
    );
    const isExport =
      q.ownerDepartmentId === 'dept-export' ||
      q.responsibilityCenter.toUpperCase().includes('İHRACAT');

    let approvalOk = false;
    let approvalNote = '';
    let orderSeri = '';
    let orderSira = '';
    if (q.porkodSira) {
      const dovizCinsi =
        q.currency === 'USD' ? 1 : q.currency === 'EUR' ? 2 : q.currency === 'GBP' ? 12 : 0;
      const result = await callPorkodAction('quote', 'convert-to-order', {
        seri: q.porkodSeri,
        sira: q.porkodSira,
        dovizCinsi,
      });
      approvalOk = result.ok;
      orderSeri = result.newSeri || '';
      orderSira = result.newSira || '';
      approvalNote = result.ok
        ? 'Porkod teklif onayı başarılı.'
        : `Porkod onay uyarısı: ${result.message}; sipariş doğrudan köprü üzerinden oluşturuluyor.`;

      if (!approvalOk || !orderSeri || !orderSira) {
        setPorkodWriteMsg({
          ok: false,
          text: !approvalOk
            ? `ERP tekliften siparişe dönüşümü reddetti: ${result.message}. Yerel sipariş oluşturulmadı.`
            : 'ERP dönüşüm isteğini kabul etti ancak sipariş seri/sıra numarasını döndürmedi. Yerel kayıt oluşturulmadı; önce ERP’de sonucu doğrulayın.',
        });
        setPorkodWriting(false);
        return;
      }
    }

    const createdOrder = await addOrder(
      {
        id: approvalOk ? `pk-ord-${orderSeri}-${orderSira}` : `ord-${Date.now()}`,
        orderNo: approvalOk ? `${orderSeri}-${orderSira}` : orderNo,
        porkodSeri: approvalOk ? orderSeri : undefined,
        porkodSira: approvalOk ? orderSira : undefined,
        quoteRef: q.quoteNo,
        orderType: isExport ? 'İhracat' : 'Normal',
        warehouse: systemSettings.defaultWarehouse || 'Merkez Depo',
        currency: q.currency || 'TRY',
        exchangeRate: q.exchangeRate || liveRates[q.currency || 'TRY'] || 1,
        deviceSerialNo: q.deviceSerialNo,
        deviceModel: q.deviceModel,
        customerTrackingNo: q.customerTrackingNo,
        deliveryType: q.deliveryType,
        paymentPlanDays: q.paymentPlanDays ?? systemSettings.defaultPaymentDays,
        customerId: q.customerId,
        shippingAddressId: q.shippingAddressId,
        ownerDepartmentId: q.ownerDepartmentId || activeUser.departmentId,
        salesRepCode: q.salesRepCode,
        responsibilityCenter: q.responsibilityCenter,
        projectCode: q.projectCode,
        orderDate: issueDate,
        deliveryDate,
        status: 'Onaylandı',
        approvalApproved: approvalOk || (!q.porkodSira && q.status === 'Onaylandı'),
        items: q.items.map((it) => ({ ...it, deliveredQty: 0 })),
        notes: `${q.quoteNo} onaylı teklifinden siparişe çevrildi.${q.notes ? `\n${q.notes}` : ''}`,
        customFieldValues: q.customFieldValues,
        porkodDirty: false,
      },
      approvalOk
    );

    const savedQuote = await updateQuote({ ...q, status: 'Siparişe Çevrildi' });
    addTimelineEntry({
      entityId: createdOrder.id,
      type: 'system',
      content: `${q.quoteNo} teklifi ${createdOrder.orderNo} numaralı Alınan Siparişe dönüştürüldü.`,
    });
    const summaryText = [
      approvalNote,
      createdOrder.porkodWriteError || `Sipariş ${createdOrder.orderNo} Porkod TEST DB’ye yazıldı.`,
      savedQuote.porkodWriteError || 'Teklif durumu “Siparişe Çevrildi” olarak eşitlendi.',
    ]
      .filter(Boolean)
      .join(' ');
    const allOk = !createdOrder.porkodWriteError && !savedQuote.porkodWriteError;
    setPorkodWriteMsg({ ok: allOk, text: summaryText });
    setPorkodWriting(false);
    if (!allOk) {
      window.alert(summaryText);
    }
    setSelected(null);
    onNavigateOrders?.();
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCust) {
      window.alert('Lütfen bir Cari seçiniz.');
      return;
    }
    if (!quoteCurrency || !deliveryType || paymentPlanDays === '') {
      window.alert('Lütfen Döviz Cinsi, Teslim Türü ve Ödeme Planı alanlarını seçiniz.');
      return;
    }
    if (
      !salesRepCode ||
      (porkodSalesRepCodes.length > 0 && !porkodSalesRepCodes.includes(salesRepCode))
    ) {
      window.alert('Lütfen Porkod kodu tanımlı bir CRM sorumlusu seçiniz.');
      return;
    }
    const items: OrderLineItem[] = draftItems
      .map((di, idx): OrderLineItem | null => {
        const prod = state.products.find((p) => p.id === di.productId);
        if (!prod) return null;
        return {
          id: `qli-${Date.now()}-${idx}`,
          lineType: di.lineType,
          productId: prod.id,
          quantity: di.quantity,
          currency: di.currency,
          exchangeRate: di.exchangeRate,
          unitPrice: di.unitPrice,
          discountPercent: discountAccess === 'edit' ? di.discountPercent : 0,
          discount2Percent: discountAccess === 'edit' ? di.discount2Percent : 0,
          vatRate: prod.vatRate,
          serialNumbers: [],
        };
      })
      .filter((x): x is OrderLineItem => x !== null);

    if (items.length === 0) {
      window.alert('Lütfen en az bir geçerli ürün kalemi seçiniz.');
      return;
    }

    const quoteId = `qt-${Date.now()}`;
    const quoteNo = generateDocumentNo(
      systemSettings.seriesPrefixes.quote,
      'ST',
      state.quotes.map((q) => q.quoteNo),
      { pad: 3 }
    );
    const issueDate = getLocalTodayISO();
    const isExport =
      activeUser.departmentId === 'dept-export' ||
      (respCenter || selectedCust.responsibilityCenter || '').toUpperCase().includes('İHRACAT');

    const created = await addQuote({
      id: quoteId,
      quoteNo,
      revisionNo: 1,
      customerId: selectedCust.id,
      shippingAddressId: addressId || selectedCust.addresses[0]?.id || '',
      ownerDepartmentId: activeUser.departmentId,
      salesRepCode,
      responsibilityCenter: respCenter || RESPONSIBILITY_CENTERS[0].name,
      projectCode: `PRJ-${new Date().getFullYear()}-${String(100 + state.quotes.length)}`,
      currency: quoteCurrency,
      exchangeRate: quoteRate,
      deliveryType,
      paymentPlanDays: Number(paymentPlanDays) || systemSettings.defaultPaymentDays,
      issueDate,
      validUntil: validUntil || addLocalDaysISO(15, issueDate),
      status: 'Hazırlanıyor',
      items: items.map((it) => ({
        ...it,
        vatRate: isExport ? 0 : it.vatRate || systemSettings.defaultVatRate,
      })),
      notes,
    });

    setPorkodWriteMsg(
      created.porkodWriteError
        ? { ok: false, text: created.porkodWriteError }
        : {
          ok: true,
          text: `Teklif ${created.quoteNo} ve ${created.items.length} satırı Porkod TUNCMATIK ELEK_TEST’e yazıldı.`,
        }
    );

    addTimelineEntry({
      entityId: quoteId,
      type: 'system',
      content: `${created.quoteNo} yeni teklifi oluşturuldu (${items.length} kalem • ${quoteCurrency})${created.porkodSira ? ` • Porkod ${created.porkodSeri}-${created.porkodSira}` : ''
        }.`,
    });

    setCreateOpen(false);
    setSelected(created);
    setNotes('');
    setDraftItems([makeInitialDraftRow(quoteCurrency)]);
  };

  const draftCalculated = calcLineTotals(
    draftItems.map((di) => ({
      quantity: di.quantity,
      unitPrice: di.unitPrice,
      currency: di.currency,
      exchangeRate: di.exchangeRate,
      discountPercent: discountAccess === 'edit' ? di.discountPercent : 0,
      discount2Percent: discountAccess === 'edit' ? di.discount2Percent : 0,
      vatRate: systemSettings.defaultVatRate ?? 20,
    })),
    systemSettings.exchangeRates
  );

  return (
    <div>
      <PageHeader
        title="Verilen Teklifler"
        actions={
          perm.create && (
            <button
              onClick={() => {
                setCustomerId('');
                setAddressId('');
                setRespCenter('');
                setQuoteCurrency('');
                setQuoteRate(1);
                setDeliveryType('');
                setPaymentPlanDays('');
                setValidUntil('');
                setSalesRepCode('');
                setNotes('');
                setDraftItems([makeInitialDraftRow('TRY')]);
                setCreateOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Teklif Oluştur
            </button>
          )
        }
      />

      <ModuleKpiStrip
        items={[
          {
            label: 'Toplam Verilen Teklif',
            value: state.quotes.length,
            badge: `${state.quotes.filter((q) => q.status === 'Onay Bekliyor').length} Onay Bekliyor`,
            sublabel: `${state.quotes.filter((q) => q.currency && q.currency !== 'TRY').length} Dövizli Teklif`,
            accent: 'navy',
            icon: <FileCheck2 className="w-4 h-4" />,
          },
          {
            label: 'Onay / Sipariş Dönüşümü',
            value: `%${state.quotes.length > 0
              ? Math.round(
                (state.quotes.filter(
                  (q) => q.status === 'Onaylandı' || q.status === 'Siparişe Çevrildi'
                ).length /
                  state.quotes.length) *
                100
              )
              : 0
              }`,
            badge: `${state.quotes.filter((q) => q.status === 'Siparişe Çevrildi').length} Siparişe Çevrildi`,
            sublabel: 'Tekliften siparişe başarı oranı',
            accent: 'emerald',
            icon: <ShoppingCart className="w-4 h-4" />,
          },
          ...(priceAccess !== 'hidden'
            ? [
              {
                label: `Toplam Teklif Hacmi (${state.displayCurrency})`,
                value: formatAmount(
                  quoteSource.reduce((s, q) => s + calcLineTotals(q.items, systemSettings.exchangeRates).grandTotal, 0)
                ),
                sublabel: `Ortalama: ${formatAmount(
                  quoteSource.length > 0
                    ? quoteSource.reduce((s, q) => s + calcLineTotals(q.items, systemSettings.exchangeRates).grandTotal, 0) /
                    quoteSource.length
                    : 0
                )}`,
                accent: 'blue' as const,
                icon: <Copy className="w-4 h-4" />,
              },
            ]
            : []),
          {
            label: 'ERP Senkron Durumu',
            value: `${state.quotes.filter((q) => !!q.porkodSira && !q.porkodDirty).length} Eşitli`,
            badge:
              state.quotes.filter((q) => q.porkodDirty).length > 0
                ? `${state.quotes.filter((q) => q.porkodDirty).length} Bekleyen`
                : 'Güncel',
            sublabel: 'Çift yönlü veritabanı eşitlemesi',
            accent: 'amber',
            icon: <AlertTriangle className="w-4 h-4" />,
          },
        ]}
      />

      <PorkodFilterBar
        title="Filtreleme — Verilen Teklifler"
        fields={QUOTE_FILTER_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => void handleQuoteSearch()}
        onReset={handleQuoteReset}
        loading={searching}
        hasSearched={appliedFilters !== null}
        resultCount={filteredQuotes.length}
        totalInDb={totalInDb}
        hasMore={loadedCount < (totalInDb ?? 0)}
        loadingMore={loadingMore}
        onLoadMore={() => void handleLoadMore()}
        porkodLive={mikroLiveConnected}
        sourceLabel="Canlı Veritabanı"
        warningText={searchWarning}
        onExport={() =>
          exportToCsv(
            'tuncmatik_verilen_teklifler',
            ['Teklif No', 'Tarih', 'Geçerlilik', 'Cari', 'Sorumlu', 'Döviz', 'Genel Toplam (TL)', 'Durum'],
            filteredQuotes.map((q) => {
              const c = state.customers.find((x) => x.id === q.customerId);
              const t = calcLineTotals(q.items, systemSettings.exchangeRates);
              return [
                q.quoteNo,
                q.issueDate,
                q.validUntil,
                c?.name ?? '',
                q.salesRepCode,
                q.currency ?? 'TRY',
                priceAccess !== 'hidden' ? Math.round(t.grandTotal) : '',
                q.status,
              ];
            })
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Verilen Teklifler Sorgu Bekliyor"
          description="Sayfanın kasmaması için teklifler otomatik çekilmez. Yukarıdan tarih, seri/sıra, cari veya durum filtresini seçip Ara butonuna tıklayın."
          onSearch={() => void handleQuoteSearch()}
          loading={searching}
        />
      ) : (
        <>
        {selectedQuoteIds.size > 0 && perm.edit && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs">
            <strong>{selectedQuoteIds.size} teklif seçildi</strong>
            <select value={bulkSalesRep} onChange={(event) => setBulkSalesRep(event.target.value)} className="rounded border px-2 py-1">
              <option value="">Sorumlu değiştir...</option>
              {state.users.filter((user) => user.salesRepCode).map((user) => <option key={user.id} value={user.salesRepCode}>{user.name} · {user.salesRepCode}</option>)}
            </select>
            <select value={bulkQuoteStatus} onChange={(event) => setBulkQuoteStatus(event.target.value as QuoteStatus | '')} className="rounded border px-2 py-1">
              <option value="">Durum değiştir...</option>
              {(['Hazırlanıyor', 'Onay Bekliyor', 'İptal Edildi'] as QuoteStatus[]).map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
            <button type="button" disabled={!bulkSalesRep && !bulkQuoteStatus} onClick={() => void applyBulkQuoteChanges()} className="rounded bg-[#0056A4] px-3 py-1 font-semibold text-white disabled:opacity-40">Uygula</button>
            <button type="button" onClick={() => exportToCsv('secili_teklifler', ['Teklif No', 'Tarih', 'Cari', 'Sorumlu', 'Durum'], filteredQuotes.filter((quote) => selectedQuoteIds.has(quote.id)).map((quote) => [quote.quoteNo, quote.issueDate, state.customers.find((customer) => customer.id === quote.customerId)?.name ?? '', quote.salesRepCode, quote.status]))} className="rounded border px-3 py-1 font-semibold">Seçilenleri Excel&apos;e Aktar</button>
            <button type="button" onClick={() => setSelectedQuoteIds(new Set())} className="px-2 py-1 text-slate-600">Seçimi temizle</button>
          </div>
        )}
        <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-3"><input type="checkbox" aria-label="Görünen tekliflerin tümünü seç" checked={filteredQuotes.length > 0 && filteredQuotes.every((quote) => selectedQuoteIds.has(quote.id))} onChange={(event) => setSelectedQuoteIds(event.target.checked ? new Set(filteredQuotes.map((quote) => quote.id)) : new Set())} /></th>
                  <th className="py-3 px-4">Teklif No / Rev</th>
                  <th className="py-3 px-4">Cari & Proje</th>
                  <th className="py-3 px-4">Döviz / Sorumlu</th>
                  <th className="py-3 px-4">Tarih / Geçerlilik</th>
                  {priceAccess !== 'hidden' && (
                    <th className="py-3 px-4 text-right">Genel Toplam ({state.displayCurrency})</th>
                  )}
                  <th className="py-3 px-4">Durum</th>
                  <th className="py-3 px-4 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredQuotes.length === 0 ? (
                  <tr>
                    <td colSpan={priceAccess !== 'hidden' ? 8 : 7} className="py-8 text-center text-slate-400">
                      Seçili filtre kriterlerine uygun teklif bulunamadı.
                    </td>
                  </tr>
                ) : filteredQuotes.map((q) => {
                  const cust = state.customers.find((c) => c.id === q.customerId);
                  const totals = calcLineTotals(q.items, systemSettings.exchangeRates);
                  return (
                    <tr
                      key={q.id}
                      onClick={() => {
                        setDetailTab('satirlar');
                        setSelected(q);
                      }}
                      className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                    >
                      <td className="px-3 py-3.5" onClick={(event) => event.stopPropagation()}>
                        <input type="checkbox" aria-label={`${q.quoteNo} seç`} checked={selectedQuoteIds.has(q.id)} onChange={(event) => setSelectedQuoteIds((current) => { const next = new Set(current); if (event.target.checked) next.add(q.id); else next.delete(q.id); return next; })} />
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-mono font-semibold text-[#0056A4]">
                          {q.quoteNo}{' '}
                          <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                            Rev.{q.revisionNo}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400">{q.items.length} Kalem</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-slate-900">{cust?.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {cust?.code} • {q.projectCode}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#0056A4] font-mono text-[10px] font-bold">
                          {q.currency ?? 'TRY'}
                        </span>{' '}
                        <span className="text-[11px] text-slate-500">{q.salesRepCode}</span>
                        <div className="text-[10px] text-slate-400 mt-0.5">{q.responsibilityCenter}</div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums text-slate-600 whitespace-nowrap">
                        <div>{q.issueDate}</div>
                        <div className="text-[11px] text-slate-400">Son: {q.validUntil}</div>
                      </td>
                      {priceAccess !== 'hidden' && (
                        <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                          {formatAmount(totals.grandTotal)}
                        </td>
                      )}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <StatusBadge status={q.status} />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDetailTab('satirlar');
                            setSelected(q);
                          }}
                          className="text-xs font-semibold text-[#0056A4] hover:underline"
                        >
                          Düzenle / İncele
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

      {/* FULL PORKOD 3-TAB QUOTE DETAIL & INLINE EDITOR MODAL */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={
          selected ? `${selected.quoteNo} (Rev.${selected.revisionNo}) — Verilen Teklif Çalışma Ekranı` : ''
        }
        subtitle={
          selected ? state.customers.find((c) => c.id === selected.customerId)?.name : undefined
        }
        maxWidth="max-w-5xl"
      >
        {selected && (() => {
          const totals = calcLineTotals(selected.items, systemSettings.exchangeRates);
          return (
            <div className="space-y-4 text-xs">
              {!!selected.porkodDataWarnings?.length && (
                <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <strong>Porkod veri uyarıları</strong>
                  <ul className="mt-1 list-disc pl-5">
                    {selected.porkodDataWarnings.map((warning, index) => (
                      <li key={`${index}-${warning}`}>{warning}</li>
                    ))}
                  </ul>
                </div>
              )}
              {/* Top Status Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#0056A4]" />
                  <StatusBadge status={selected.status} />
                  <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056A4] font-mono font-bold text-[11px]">
                    Döviz: {selected.currency ?? 'TRY'} (Kur: {selected.exchangeRate ?? 1})
                  </span>
                </div>
                {(perm.edit || perm.approve) && selected.status !== 'Siparişe Çevrildi' && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['Hazırlanıyor', 'Onay Bekliyor', 'İptal Edildi'] as QuoteStatus[]).map(
                      (st) => (
                        <button
                          key={st}
                          disabled={porkodWriting}
                          onClick={() => void handleStatusChange(selected, st)}
                          className={`px-2.5 py-1 rounded text-[11px] font-medium border disabled:opacity-60 ${selected.status === st
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                        >
                          {st}
                        </button>
                      )
                    )}
                  </div>
                )}
              </div>

              {/* 3 Porkod Sub-Tabs */}
              <div className="flex border-b border-slate-200 gap-1">
                {(
                  [
                    { id: 'satirlar', label: `1. SATIRLAR (${selected.items.length}) & TOPLAMLAR` },
                    { id: 'detay', label: '2. DETAY, DÖVİZ & TESLİMAT' },
                    { id: 'onay', label: '3. EVRAK ONAYLARI & RİSK' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setDetailTab(t.id)}
                    className={`px-3.5 py-2 text-xs font-semibold border-b-2 ${detailTab === t.id
                      ? 'border-[#0056A4] text-[#0056A4]'
                      : 'border-transparent text-slate-500 hover:text-slate-800'
                      }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: SATIRLAR (Inline Edit + Quick Add Row + Remove Row + 3-Currency Totals) */}
              {detailTab === 'satirlar' && (
                <div className="space-y-4">
                  {/* Porkod-style Inline Quick-Add Line Bar */}
                  {perm.edit && (
                    <form
                      onSubmit={handleAddLineToSelected}
                      className="bg-blue-50/60 border border-blue-200 rounded-md p-3 space-y-2"
                    >
                      <div className="text-[11px] font-bold text-[#0056A4] uppercase">
                        + Teklife Yeni Ürün / Hizmet Satırı Ekle
                      </div>
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-2">
                          <select
                            value={addRowType}
                            onChange={(e) =>
                              setAddRowType(e.target.value as 'Stok' | 'Hizmet' | 'Masraf')
                            }
                            className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                          >
                            <option value="Stok">Stok</option>
                            <option value="Hizmet">Hizmet</option>
                            <option value="Masraf">Masraf</option>
                          </select>
                        </div>
                        <div className="col-span-4">
                          <ProductLookup
                            products={state.products}
                            value={addRowProdId}
                            priceAccess={priceAccess}
                            formatAmount={formatAmount}
                            onChange={(pid) => {
                              setAddRowProdId(pid);
                              const p = state.products.find((x) => x.id === pid);
                              if (p) {
                                setAddRowPrice(
                                  Math.round((p.listPrice / addRowRate) * 100) / 100
                                );
                              }
                            }}
                          />
                        </div>
                        <div className="col-span-1">
                          <input
                            type="number"
                            min={1}
                            value={addRowQty}
                            onChange={(e) => setAddRowQty(Math.max(1, Number(e.target.value)))}
                            title="Miktar"
                            className="w-full border border-slate-300 rounded px-1.5 py-1.5 bg-white text-right"
                          />
                        </div>
                        <div className="col-span-1">
                          <select
                            value={addRowCur}
                            onChange={(e) => {
                              const nextCur = e.target.value as QuoteCurrency;
                              const nextRate = liveRates[nextCur];
                              setAddRowCur(nextCur);
                              setAddRowRate(nextRate);
                              const p = state.products.find((x) => x.id === addRowProdId);
                              if (p) {
                                setAddRowPrice(Math.round((p.listPrice / nextRate) * 100) / 100);
                              }
                            }}
                            title="Döviz Cinsi"
                            className="w-full border border-slate-300 rounded px-1 py-1.5 bg-white font-semibold"
                          >
                            <option value="TRY">TL</option>
                            <option value="USD">USD</option>
                            <option value="EUR">EUR</option>
                            <option value="GBP">GBP</option>
                          </select>
                        </div>
                        {priceAccess === 'edit' && (
                          <div className="col-span-2">
                            <input
                              type="number"
                              step="0.01"
                              value={addRowPrice}
                              onChange={(e) => setAddRowPrice(Number(e.target.value))}
                              title="Birim Fiyat (Seçili Döviz)"
                              placeholder="Birim Fiyat"
                              className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-right font-semibold"
                            />
                          </div>
                        )}
                        <div className="col-span-2 flex justify-end">
                          <button
                            type="submit"
                            className="w-full py-1.5 px-2 rounded bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                          >
                            + Satır Ekle
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {/* Editable Lines Table */}
                  <div className="border border-slate-200 rounded-md overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                        <tr>
                          <th className="py-2 px-2.5">Cinsi / Mikro Stok</th>
                          <th className="py-2 px-2 text-right">Miktar</th>
                          <th className="py-2 px-2">Döviz & Kur</th>
                          {priceAccess !== 'hidden' && (
                            <th className="py-2 px-2 text-right">Birim Fiyat</th>
                          )}
                          {discountAccess !== 'hidden' && (
                            <>
                              <th className="py-2 px-2 text-right">İsk 1 %</th>
                              <th className="py-2 px-2 text-right">İsk 2 %</th>
                            </>
                          )}
                          {priceAccess !== 'hidden' && (
                            <th className="py-2 px-2.5 text-right">Net Tutar</th>
                          )}
                          {perm.edit && <th className="py-2 px-2 text-center">Sil</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selected.items.map((it) => {
                          const prod = state.products.find((p) => p.id === it.productId);
                          const cur: QuoteCurrency = it.currency ?? 'TRY';
                          const rate = it.exchangeRate && it.exchangeRate > 0 ? it.exchangeRate : liveRates[cur];
                          const netInCur =
                            it.quantity *
                            it.unitPrice *
                            (1 - it.discountPercent / 100) *
                            (1 - (it.discount2Percent ?? 0) / 100);
                          return (
                            <tr key={it.id} className="hover:bg-slate-50/60">
                              <td className="py-2 px-2.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                    {it.lineType ?? 'Stok'}
                                  </span>
                                  <span className="font-mono text-[11px] font-semibold text-[#0056A4]">
                                    {prod?.sku}
                                  </span>
                                </div>
                                <div className="font-medium text-slate-900 mt-0.5">
                                  {prod?.name}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <input
                                  type="number"
                                  min={1}
                                  disabled={!perm.edit}
                                  value={it.quantity}
                                  onChange={(e) =>
                                    handleUpdateLine(it.id, {
                                      quantity: Math.max(1, Number(e.target.value)),
                                    })
                                  }
                                  className="w-14 border border-slate-300 rounded px-1.5 py-1 text-right bg-white disabled:bg-slate-50"
                                />
                              </td>
                              <td className="py-2 px-2 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  <select
                                    disabled={!perm.edit || priceAccess !== 'edit'}
                                    value={cur}
                                    onChange={(e) => {
                                      const nextCur = e.target.value as QuoteCurrency;
                                      const nextRate = liveRates[nextCur];
                                      const tlPrice = it.unitPrice * rate;
                                      handleUpdateLine(it.id, {
                                        currency: nextCur,
                                        exchangeRate: nextRate,
                                        unitPrice: Math.round((tlPrice / nextRate) * 100) / 100,
                                      });
                                    }}
                                    className="border border-slate-300 rounded px-1 py-1 bg-white font-semibold text-[11px]"
                                  >
                                    <option value="TRY">TL</option>
                                    <option value="USD">USD</option>
                                    <option value="EUR">EUR</option>
                                    <option value="GBP">GBP</option>
                                  </select>
                                  {cur !== 'TRY' && (
                                    <input
                                      type="number"
                                      step="0.01"
                                      disabled={!perm.edit || priceAccess !== 'edit'}
                                      value={rate}
                                      onChange={(e) =>
                                        handleUpdateLine(it.id, {
                                          exchangeRate: Number(e.target.value) || 1,
                                        })
                                      }
                                      title="Döviz Kuru (TL)"
                                      className="w-14 border border-slate-200 rounded px-1 py-1 text-right text-[10px] font-mono bg-slate-50"
                                    />
                                  )}
                                </div>
                              </td>
                              {priceAccess !== 'hidden' && (
                                <td className="py-2 px-2 text-right">
                                  <input
                                    type="number"
                                    step="0.01"
                                    disabled={!perm.edit || priceAccess !== 'edit'}
                                    value={it.unitPrice}
                                    onChange={(e) =>
                                      handleUpdateLine(it.id, {
                                        unitPrice: Number(e.target.value),
                                      })
                                    }
                                    className="w-24 border border-slate-300 rounded px-1.5 py-1 text-right font-semibold bg-white disabled:bg-slate-50"
                                  />
                                </td>
                              )}
                              {discountAccess !== 'hidden' && (
                                <>
                                  <td className="py-2 px-2 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={60}
                                      disabled={!perm.edit || discountAccess !== 'edit'}
                                      value={it.discountPercent}
                                      onChange={(e) =>
                                        handleUpdateLine(it.id, {
                                          discountPercent: Number(e.target.value),
                                        })
                                      }
                                      className="w-12 border border-slate-300 rounded px-1 py-1 text-right bg-white disabled:bg-slate-50"
                                    />
                                  </td>
                                  <td className="py-2 px-2 text-right">
                                    <input
                                      type="number"
                                      min={0}
                                      max={60}
                                      disabled={!perm.edit || discountAccess !== 'edit'}
                                      value={it.discount2Percent ?? 0}
                                      onChange={(e) =>
                                        handleUpdateLine(it.id, {
                                          discount2Percent: Number(e.target.value),
                                        })
                                      }
                                      className="w-12 border border-slate-300 rounded px-1 py-1 text-right bg-white disabled:bg-slate-50"
                                    />
                                  </td>
                                </>
                              )}
                              {priceAccess !== 'hidden' && (
                                <td className="py-2 px-2.5 text-right font-semibold tabular-nums whitespace-nowrap">
                                  <div>{fmtCurr(netInCur, cur)}</div>
                                  {cur !== 'TRY' && (
                                    <div className="text-[10px] text-slate-400">
                                      {formatMoney(netInCur * rate, 'TRY')}
                                    </div>
                                  )}
                                </td>
                              )}
                              {perm.edit && (
                                <td className="py-2 px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveLine(it.id)}
                                    title="Satırı Çıkart"
                                    className="text-slate-400 hover:text-red-600 p-1"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                        {selected.items.length === 0 && (
                          <tr>
                            <td colSpan={8} className="py-6 text-center text-slate-400">
                              Teklifte satır kalmadı. Yukarıdan yeni ürün veya hizmet satırı
                              ekleyebilirsiniz.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Simultaneous TL / USD / EUR Totals Matrix */}
                  {priceAccess !== 'hidden' && (
                    <div className="border border-slate-200 rounded-md overflow-hidden">
                      <table className="w-full text-[11px] tabular-nums border-collapse">
                        <thead>
                          <tr className="bg-slate-100 text-slate-600 border-b border-slate-200">
                            <th className="py-2 px-3 text-left">Eşzamanlı Toplamlar (Mikro ERP)</th>
                            <th className="py-2 px-3 text-right">TL (₺)</th>
                            <th className="py-2 px-3 text-right">USD ($)</th>
                            <th className="py-2 px-3 text-right">EUR (€)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="py-1.5 px-3 text-slate-600">Brüt Tutar</td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.subTotal, 'TRY', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.subTotal, 'USD', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.subTotal, 'EUR', { ...liveRates, updatedAt: '' })}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 text-slate-600">Toplam İskonto (İsk1 + İsk2)</td>
                            <td className="py-1.5 px-3 text-right text-red-600">
                              -{formatMoney(totals.discountTotal, 'TRY', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right text-red-600">
                              -{formatMoney(totals.discountTotal, 'USD', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right text-red-600">
                              -{formatMoney(totals.discountTotal, 'EUR', { ...liveRates, updatedAt: '' })}
                            </td>
                          </tr>
                          <tr>
                            <td className="py-1.5 px-3 text-slate-600">KDV</td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.vatTotal, 'TRY', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.vatTotal, 'USD', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-1.5 px-3 text-right">
                              {formatMoney(totals.vatTotal, 'EUR', { ...liveRates, updatedAt: '' })}
                            </td>
                          </tr>
                          <tr className="bg-slate-50 font-bold text-slate-900">
                            <td className="py-2 px-3">Genel Toplam</td>
                            <td className="py-2 px-3 text-right">
                              {formatMoney(totals.grandTotal, 'TRY', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {formatMoney(totals.grandTotal, 'USD', { ...liveRates, updatedAt: '' })}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {formatMoney(totals.grandTotal, 'EUR', { ...liveRates, updatedAt: '' })}
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: DETAY, DÖVİZ & PORKOD ÖZEL ALANLARI */}
              {detailTab === 'detay' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Teklif Döviz Cinsi</label>
                      <select
                        disabled={!perm.edit || priceAccess !== 'edit'}
                        value={selected.currency ?? 'TRY'}
                        onChange={(e) => {
                          const c = e.target.value as QuoteCurrency;
                          const nextRate = liveRates[c];
                          patchSelected({
                            currency: c,
                            exchangeRate: nextRate,
                          });
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-semibold disabled:bg-slate-50"
                      >
                        <option value="TRY">TL (₺)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Döviz Kuru (TL)</label>
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        disabled={!perm.edit || priceAccess !== 'edit'}
                        value={selected.exchangeRate ?? 1}
                        onChange={(e) => {
                          const nextRate = Math.max(0.01, Number(e.target.value) || 1);
                          const headerCur = selected.currency ?? 'TRY';
                          patchSelected({
                            exchangeRate: nextRate,
                            items: selected.items.map((it) =>
                              (it.currency ?? headerCur) === headerCur
                                ? { ...it, exchangeRate: nextRate }
                                : it
                            ),
                          });
                        }}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Teslim Türü</label>
                      <select
                        disabled={!perm.edit}
                        value={selected.deliveryType ?? ''}
                        onChange={(e) => patchSelected({ deliveryType: e.target.value })}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                      >
                        {selected.deliveryType && !deliveryTypesForForm.some((option) => option.value === selected.deliveryType) && (
                          <option value={selected.deliveryType}>{selected.deliveryType} · mevcut kayıt</option>
                        )}
                        {deliveryTypesForForm.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Ödeme Planı (Gün)</label>
                      <input
                        type="number"
                        disabled={!perm.edit}
                        value={selected.paymentPlanDays ?? 30}
                        onChange={(e) =>
                          patchSelected({ paymentPlanDays: Number(e.target.value) })
                        }
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                      />
                    </div>
                  </div>

                  {/* Porkod / ERP Ek Teklif Alanları */}
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                    <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-2">
                      Porkod / ERP Teklif Detay Alanları
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Belge No</label>
                        <input
                          type="text"
                          disabled={!perm.edit}
                          value={selected.documentNo ?? ''}
                          onChange={(e) => patchSelected({ documentNo: e.target.value })}
                          placeholder="Örn: TS-54"
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Belge Tarihi</label>
                        <input
                          type="date"
                          disabled={!perm.edit}
                          value={(selected.documentDate || selected.issueDate || '').slice(0, 10)}
                          onChange={(e) => patchSelected({ documentDate: e.target.value })}
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Başlangıç Tarihi</label>
                        <input
                          type="date"
                          disabled={!perm.edit}
                          value={(selected.startDate || selected.issueDate || '').slice(0, 10)}
                          onChange={(e) => patchSelected({ startDate: e.target.value })}
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Fırsat Kodu</label>
                        <input
                          type="text"
                          disabled={!perm.edit}
                          value={selected.opportunityRef ?? ''}
                          onChange={(e) => patchSelected({ opportunityRef: e.target.value })}
                          placeholder="Bağlı fırsat kodu"
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Cari Hesap Yetkilisi</label>
                        <input
                          type="text"
                          disabled={!perm.edit}
                          value={selected.contactName || selected.contactCode || ''}
                          onChange={(e) => patchSelected({ contactName: e.target.value })}
                          placeholder="Yetkili adı / kodu"
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-medium text-slate-600 mb-1">Cari Hesap Fatura Adresi</label>
                        <input
                          type="text"
                          disabled={!perm.edit}
                          value={
                            selected.billingAddressText ||
                            state.customers
                              .find((c) => c.id === selected.customerId)
                              ?.addresses.find((a) => a.id === (selected.billingAddressId || selected.shippingAddressId))
                              ?.fullAddress ||
                            ''
                          }
                          onChange={(e) => patchSelected({ billingAddressText: e.target.value })}
                          placeholder="Fatura adresi"
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-slate-600 mb-1">Kapatma Nedeni</label>
                        <input
                          type="text"
                          disabled={!perm.edit}
                          value={selected.closingReason ?? ''}
                          onChange={(e) => patchSelected({ closingReason: e.target.value })}
                          placeholder="İptal / kapatma kodu"
                          className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Sorumlu Plasiyer / Temsilci
                      </label>
                      <UserSelect
                        disabled={!perm.edit}
                        value={selected.salesRepCode}
                        onChange={(val) => patchSelected({ salesRepCode: val })}
                        valueMode="salesRepCode"
                        preferredDeptIds={['dept-sales', 'dept-exec']}
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Cihaz Seri Numarası
                      </label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.deviceSerialNo ?? ''}
                        onChange={(e) => patchSelected({ deviceSerialNo: e.target.value })}
                        placeholder="Örn: 10579150049"
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">Cihaz Modeli</label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.deviceModel ?? ''}
                        onChange={(e) => patchSelected({ deviceModel: e.target.value })}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-slate-600 mb-1">
                        Müşteri Takip No
                      </label>
                      <input
                        type="text"
                        disabled={!perm.edit}
                        value={selected.customerTrackingNo ?? ''}
                        onChange={(e) => patchSelected({ customerTrackingNo: e.target.value })}
                        className="w-full border border-slate-300 rounded px-2.5 py-1.5 bg-white font-mono"
                      />
                    </div>
                  </div>

                  <CustomFieldsSection
                    table="Verilen Teklifler"
                    values={selected.customFieldValues}
                    onChange={(vals) => patchSelected({ customFieldValues: vals })}
                    readOnly={!perm.edit}
                  />

                  <div>
                    <label className="block font-medium text-slate-600 mb-1">
                      Teklif Notu / Ticari Koşullar
                    </label>
                    <textarea
                      rows={3}
                      disabled={!perm.edit}
                      value={selected.notes}
                      onChange={(e) => patchSelected({ notes: e.target.value })}
                      className="w-full border border-slate-300 rounded px-3 py-2 bg-white"
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: EVRAK ONAYLARI & RİSK */}
              {detailTab === 'onay' && (
                <div className="space-y-3">
                  {selected.approvalReason && selected.status === 'Onay Bekliyor' && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                      <strong>Onay bekleme nedeni:</strong> {selected.approvalReason}
                    </div>
                  )}
                  {selected.approvalHistory && selected.approvalHistory.length > 0 && (
                    <div className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                      <strong className="text-slate-700">Karar geçmişi</strong>
                      {selected.approvalHistory.map((entry, index) => (
                        <div key={`${entry.decidedAt}-${index}`} className="flex flex-wrap justify-between gap-1 border-t border-slate-100 pt-2 text-slate-600">
                          <span>{entry.decision === 'approved' ? 'Onaylandı' : 'Revizyon için reddedildi'} — {entry.reviewerName}: {entry.reason}</span>
                          <time dateTime={entry.decidedAt}>{new Date(entry.decidedAt).toLocaleString('tr-TR')}</time>
                        </div>
                      ))}
                    </div>
                  )}
                  {finAccess !== 'hidden' && (() => {
                    const c = state.customers.find((x) => x.id === selected.customerId);
                    if (!c) return null;
                    const hasCreditData = c.porkodCreditDataAvailable !== false;
                    const avail = c.creditLimit - c.balance;
                    const exceeds = totals.grandTotal > avail;
                    return (
                      <div
                        className={`flex items-center justify-between gap-2 p-3 rounded-md border ${!hasCreditData
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : exceeds
                          ? 'bg-red-50 border-red-200 text-red-800'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          }`}
                      >
                        <span className="flex items-center gap-2 font-semibold">
                          <AlertTriangle className="w-4 h-4" />
                          Kullanılabilir Kredi Limiti: {hasCreditData ? formatAmount(avail) : 'ERP verisi yok — onay gerekli'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRiskCustomerId(selected.customerId)}
                          className="underline font-bold"
                        >
                          12 Kolon Mikro Risk Kartını Aç
                        </button>
                      </div>
                    );
                  })()}
                  <div className="border border-slate-200 rounded p-4 text-slate-600">
                    Evrak Durumu: <strong>{selected.status}</strong> • Sorumlu Plasiyer:{' '}
                    <strong className="font-mono">{selected.salesRepCode}</strong> • Proje:{' '}
                    <strong className="font-mono">{selected.projectCode}</strong>
                  </div>
                  <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />
                </div>
              )}

              {/* Porkod Two-Way Writeback Feedback */}
              {porkodWriteMsg && (
                <div
                  className={`p-2.5 rounded-md border text-xs font-semibold ${porkodWriteMsg.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                    }`}
                >
                  {porkodWriteMsg.text}
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {selected.porkodSira && perm.edit && (
                    <button
                      onClick={handlePushAllLinesToPorkod}
                      disabled={porkodWriting}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057] disabled:opacity-60"
                    >
                      {porkodWriting ? 'Porkod’a Yazılıyor...' : 'Değişiklikleri Porkod TEST DB’ye Yaz'}
                    </button>
                  )}
                  <button
                    onClick={() => setPrintPayload({ kind: 'quote', data: selected, lang: 'tr' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#0056A4]" />
                    Satış Teklif Formu (TR)
                  </button>
                  <button
                    onClick={() => setPrintPayload({ kind: 'quote', data: selected, lang: 'en' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                  >
                    <Printer className="w-3.5 h-3.5 text-indigo-600" />
                    İngilizce Proforma
                  </button>
                  {finAccess !== 'hidden' && (
                    <button
                      onClick={() => setRiskCustomerId(selected.customerId)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Cari Riskler
                    </button>
                  )}
                  {perm.create && (
                    <button
                      onClick={() => void handleRevise(selected)}
                      disabled={porkodWriting}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-60"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Rev.{selected.revisionNo + 1}
                    </button>
                  )}
                  {perm.edit && (
                    <button
                      disabled={porkodWriting}
                      onClick={() => {
                        if (window.confirm(`${selected.quoteNo} teklifini silmek istediğinizden emin misiniz?`)) {
                          setPorkodWriting(true);
                          void deleteQuote(selected.id).then((res) => {
                            setPorkodWriting(false);
                            if (res.ok) setSelected(null);
                            setPorkodWriteMsg({ ok: res.ok, text: res.message });
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-red-200 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-60"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Sil
                    </button>
                  )}
                </div>

                {selected.status === 'Onaylandı' && orderPerm.create && (
                  <button
                    disabled={porkodWriting}
                    onClick={() => void handleConvertToOrder(selected)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    Alınan Siparişe Çevir
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* CREATE MULTI-LINE & MULTI-CURRENCY QUOTE MODAL */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Verilen Teklif Oluştur (Çoklu Döviz & Serbest Fiyat)"
        subtitle="Teklif döviz cinsini (TL/USD/EUR/GBP), kurunu, serbest birim fiyatını ve kademeli iskontoyu belirleyin"
        maxWidth="max-w-5xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          {porkodOptionsLoading && (
            <div role="status" className="rounded border border-blue-200 bg-blue-50 p-2 text-blue-800">
              Porkod teklif seçenekleri yükleniyor...
            </div>
          )}
          {porkodOptionsError && (
            <div role="alert" className="rounded border border-rose-200 bg-rose-50 p-2 text-rose-800">
              Porkod seçim listeleri alınamadı: {porkodOptionsError} Yerel seçeneklerle devam edebilirsiniz; ERP eşlemesi başarısız olursa kayıt yeniden gönderim kuyruğunda kalır.
            </div>
          )}
          {!porkodOptionsLoading && !porkodOptionsError && porkodSalesRepCodes.length > 0 && mappedPorkodSalesRepUserIds.length === 0 && (
            <div role="alert" className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">
              Porkod plasiyer kodları CRM kullanıcılarıyla eşleşmiyor. Teklif oluşturmadan önce kullanıcı kod eşlemesini tamamlayın.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Cari (En az 3 harf yazın veya tablo ikonundan arayın)
              </label>
              <CustomerLookup
                customers={state.customers.filter((c) => canViewDept(c.ownerDepartmentId))}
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
                <option value="">Sevk Adresi Seçiniz...</option>
                {selectedCust?.addresses.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label} ({a.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Sorumlu Plasiyer / Satış Temsilcisi
            </label>
            <UserSelect
              disabled={porkodOptionsLoading || (porkodSalesRepCodes.length > 0 && mappedPorkodSalesRepUserIds.length === 0)}
              value={salesRepCode}
              onChange={setSalesRepCode}
              valueMode="salesRepCode"
              preferredDeptIds={['dept-sales', 'dept-exec']}
              allowedUserIds={mappedPorkodSalesRepUserIds}
              allowUnlistedValue={false}
              clearable={false}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white text-xs"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Döviz Cinsi *</label>
              <select
                required
                value={quoteCurrency}
                onChange={(e) => {
                  const val = e.target.value as QuoteCurrency | '';
                  if (!val) {
                    setQuoteCurrency('');
                    return;
                  }
                  const nextRate = liveRates[val];
                  setQuoteCurrency(val);
                  setQuoteRate(nextRate);
                  setDraftItems((prev) =>
                    prev.map((r) => {
                      const tlVal = r.unitPrice * r.exchangeRate;
                      return {
                        ...r,
                        currency: val,
                        exchangeRate: nextRate,
                        unitPrice: tlVal > 0 ? Math.round((tlVal / nextRate) * 100) / 100 : 0,
                      };
                    })
                  );
                }}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white font-semibold"
              >
                <option value="">Seçiniz...</option>
                <option value="TRY">₺ TL</option>
                <option value="USD">$ USD</option>
                <option value="EUR">€ EUR</option>
                <option value="GBP">£ GBP</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Döviz Kuru (TL)</label>
              <input
                type="number"
                step="0.01"
                value={quoteRate}
                onChange={(e) => {
                  const nr = Number(e.target.value) || 1;
                  setQuoteRate(nr);
                  setDraftItems((prev) => prev.map((r) => ({ ...r, exchangeRate: nr })));
                }}
                className="w-full border border-slate-300 rounded-md px-2.5 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Teslim Türü *</label>
              <select
                required
                disabled={porkodOptionsLoading}
                value={deliveryType}
                onChange={(e) => setDeliveryType(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                {deliveryTypesForForm.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ödeme Planı *</label>
              <select
                required
                value={paymentPlanDays}
                onChange={(e) => setPaymentPlanDays(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="0">Peşin</option>
                <option value="30">30 Gün</option>
                <option value="45">45 Gün</option>
                <option value="60">60 Gün</option>
                <option value="90">90 Gün</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Geçerlilik</label>
              <input
                type="date"
                value={validUntil}
                onChange={(e) => setValidUntil(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-2 py-2"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Sorumluluk Merkezi</label>
            <select
              value={respCenter}
              onChange={(e) => setRespCenter(e.target.value)}
              className="w-full sm:w-80 border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              {RESPONSIBILITY_CENTERS.map((rc) => (
                <option key={rc.code} value={rc.name}>
                  {rc.name}
                </option>
              ))}
            </select>
          </div>

          {/* Multi-line items builder with currency, editable unit price, and İsk1/İsk2 */}
          <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">
                Teklif Satırları (Döviz, Serbest Birim Fiyat & Kademeli İskonto)
              </span>
              <button
                type="button"
                onClick={() =>
                  setDraftItems((prev) => [...prev, makeInitialDraftRow(quoteCurrency || 'TRY')])
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0056A4] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Yeni Satır Ekle
              </button>
            </div>

            {draftItems.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-4">
                  <ProductLookup
                    products={state.products}
                    value={row.productId}
                    priceAccess={priceAccess}
                    formatAmount={formatAmount}
                    onChange={(pid) => {
                      const prod = state.products.find((p) => p.id === pid);
                      setDraftItems((prev) =>
                        prev.map((r, i) =>
                          i === idx
                            ? {
                              ...r,
                              productId: pid,
                              unitPrice: prod
                                ? Math.round((prod.listPrice / r.exchangeRate) * 100) / 100
                                : r.unitPrice,
                            }
                            : r
                        )
                      );
                    }}
                  />
                </div>
                <div className="col-span-1">
                  <input
                    type="number"
                    min={1}
                    value={row.quantity}
                    onChange={(e) =>
                      setDraftItems((prev) =>
                        prev.map((r, i) =>
                          i === idx ? { ...r, quantity: Math.max(1, Number(e.target.value)) } : r
                        )
                      )
                    }
                    title="Adet"
                    className="w-full border border-slate-300 rounded px-1.5 py-1.5 bg-white text-right"
                  />
                </div>
                <div className="col-span-1">
                  <select
                    value={row.currency}
                    onChange={(e) => {
                      const nc = e.target.value as QuoteCurrency;
                      const nr = liveRates[nc];
                      setDraftItems((prev) =>
                        prev.map((r, i) => {
                          if (i !== idx) return r;
                          const tlVal = r.unitPrice * r.exchangeRate;
                          return {
                            ...r,
                            currency: nc,
                            exchangeRate: nr,
                            unitPrice: Math.round((tlVal / nr) * 100) / 100,
                          };
                        })
                      );
                    }}
                    className="w-full border border-slate-300 rounded px-1 py-1.5 bg-white font-semibold"
                  >
                    <option value="TRY">TL</option>
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </div>
                <div className="col-span-2">
                  {priceAccess === 'edit' && (
                    <input
                      type="number"
                      step="0.01"
                      value={row.unitPrice}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, unitPrice: Number(e.target.value) } : r
                          )
                        )
                      }
                      title="Birim Fiyat"
                      placeholder="Birim Fiyat"
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white text-right font-semibold"
                    />
                  )}
                </div>
                <div className="col-span-3 flex items-center gap-1">
                  {discountAccess === 'edit' && (
                    <>
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={row.discountPercent}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, discountPercent: Number(e.target.value) } : r
                            )
                          )
                        }
                        title="İskonto 1 %"
                        placeholder="İsk1%"
                        className="w-1/2 border border-slate-300 rounded px-1.5 py-1.5 bg-white text-right"
                      />
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={row.discount2Percent}
                        onChange={(e) =>
                          setDraftItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, discount2Percent: Number(e.target.value) } : r
                            )
                          )
                        }
                        title="İskonto 2 %"
                        placeholder="İsk2%"
                        className="w-1/2 border border-slate-300 rounded px-1.5 py-1.5 bg-white text-right"
                      />
                    </>
                  )}
                </div>
                <div className="col-span-1 text-right">
                  {draftItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}

            {priceAccess !== 'hidden' && (
              <div className="pt-2 border-t border-slate-200 flex flex-wrap justify-end gap-5 text-xs font-semibold tabular-nums">
                <span className="text-slate-600">
                  TL Toplam: <strong className="text-slate-900">{formatMoney(draftCalculated.grandTotal, 'TRY')}</strong>
                </span>
                <span className="text-slate-600">
                  USD Karşılığı: <strong className="text-[#0056A4]">{formatMoney(draftCalculated.grandTotal, 'USD')}</strong>
                </span>
                <span className="text-slate-600">
                  EUR Karşılığı: <strong className="text-emerald-700">{formatMoney(draftCalculated.grandTotal, 'EUR')}</strong>
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Teklif Notu / Koşullar</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ödeme vadesi, teslimat ve devreye alma koşulları..."
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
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
              Teklifi Kaydet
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

      <CariRiskModal
        customer={state.customers.find((c) => c.id === riskCustomerId) ?? null}
        orderBalanceTRY={riskCustomerId ? getCustomerOpenOrdersTRY(riskCustomerId) : 0}
        onClose={() => setRiskCustomerId(null)}
        formatAmount={formatAmount}
      />
    </div>
  );
};
