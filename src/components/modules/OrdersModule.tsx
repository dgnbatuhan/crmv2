import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ClipboardCheck,
  Plus,
  Printer,
  ShoppingCart,
  Trash2,
  Truck,
  Warehouse,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { OrderLineItem, SalesOrder, SalesOrderStatus } from '../../types/crm';
import { calcLineTotals } from '../../utils/permissions';
import { MIKRO_WAREHOUSES, MikroWarehouse } from '../../services/mikroErpAdapter';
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
import { getLastMonthDateRange, getLocalTodayISO, addLocalDaysISO } from '../../utils/dateRange';
import { generateDocumentNo } from '../../utils/documentNumbers';
import { getPreparationTeamLead } from '../../utils/preparationWorkflow';

const LOCAL_ORDER_DELIVERY_FALLBACKS = [
  'TEKNİK SERVİS İLE',
  'T02 - KURUMSAL FİLO',
  'YURTİÇİ KARGO',
  'AMBAR / NAKLİYE',
  'MÜŞTERİ TESLİM ALACAK',
];

export const OrdersModule: React.FC<{
  onNavigatePrep?: () => void;
  onNavigateShipment?: () => void;
}> = ({ onNavigatePrep, onNavigateShipment }) => {
  const {
    state,
    activeUser,
    activeCompany,
    systemSettings,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
    notify,
    addOrder,
    updateOrder,
    deleteOrder,
    addPreparation,
    addShipment,
    addTimelineEntry,
    callPorkodAction,
    searchPorkod,
    getPorkodDocumentOptions,
    mikroLiveConnected,
  } = useCRM();

  const perm = hasModulePerm('orders');
  const prepPerm = hasModulePerm('preparation');
  const shipPerm = hasModulePerm('shipment');
  const priceAccess = fieldAccess('unitPrice');
  const discountAccess = fieldAccess('discount');

  const [selected, setSelected] = useState<SalesOrder | null>(null);
  const [printPayload, setPrintPayload] = useState<PrintTemplatePayload | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [porkodOptionsLoading, setPorkodOptionsLoading] = useState(false);
  const [porkodOptionsError, setPorkodOptionsError] = useState('');
  const [porkodSalesRepCodes, setPorkodSalesRepCodes] = useState<string[]>([]);
  const [porkodDeliveryTypes, setPorkodDeliveryTypes] = useState<
    { value: string; label: string }[]
  >([]);
  const [dispatchOrder, setDispatchOrder] = useState<SalesOrder | null>(null);
  const [porkodWriteMsg, setPorkodWriteMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [prepRequestOrder, setPrepRequestOrder] = useState<SalesOrder | null>(null);
  const [selectedPrepItemIds, setSelectedPrepItemIds] = useState<string[]>([]);
  const [prepRequestNotes, setPrepRequestNotes] = useState('');
  const [prepRequestError, setPrepRequestError] = useState('');
  const [prepRequestResult, setPrepRequestResult] = useState('');
  const [porkodWriting, setPorkodWriting] = useState(false);
  const [selectedOrderIds, setSelectedOrderIds] = useState<Set<string>>(new Set());
  const [bulkSalesRep, setBulkSalesRep] = useState('');
  const [bulkOrderStatus, setBulkOrderStatus] = useState<SalesOrderStatus | ''>('');
  const mappedPorkodSalesRepUserIds = state.users
    .filter(
      (user) =>
        !!user.salesRepCode &&
        (porkodSalesRepCodes.length === 0 || porkodSalesRepCodes.includes(user.salesRepCode))
    )
    .map((user) => user.id);

  useEffect(() => {
    if (!createOpen) return;
    let active = true;
    setTimeout(() => {
      setPorkodOptionsLoading(true);
      setPorkodOptionsError('');
    }, 0);
    void getPorkodDocumentOptions('order').then((result) => {
      if (!active) return;
      if (result.ok) {
        setPorkodSalesRepCodes(result.salesReps.map((option) => option.value));
        setPorkodDeliveryTypes(result.deliveryTypes);
      } else {
        setPorkodSalesRepCodes([]);
        setPorkodDeliveryTypes([]);
        setPorkodOptionsError(result.message || 'Porkod seçim listeleri yüklenemedi.');
      }
      setPorkodOptionsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [createOpen, getPorkodDocumentOptions]);

  const ORDER_DEFAULT_FILTERS: Record<string, string> = {
    ...getLastMonthDateRange(),
    seri: '',
    sira: '',
    quoteSeri: '',
    quoteSira: '',
    belgeNo: '',
    customerCode: '',
    orderType: '',
    warehouse: '',
    salesRepCode: '',
    status: '',
  };
  const ORDER_FILTER_FIELDS: PorkodFilterField[] = [
    { key: 'startDate', label: 'Başlangıç Tarihi', type: 'date' },
    { key: 'endDate', label: 'Bitiş Tarihi', type: 'date' },
    { key: 'seri', label: 'Seri No', type: 'text', placeholder: 'Seri...' },
    { key: 'sira', label: 'Sıra No', type: 'text', placeholder: '15018...' },
    { key: 'quoteSeri', label: 'Teklif Seri', type: 'text', placeholder: 'TS...' },
    { key: 'quoteSira', label: 'Teklif Sıra', type: 'text', placeholder: '22...' },
    { key: 'belgeNo', label: 'Belge / Sipariş No', type: 'text', placeholder: 'SIP2026...' },
    { key: 'customerCode', label: 'Cari Kodu / Unvan', type: 'text', placeholder: 'M1... veya Firma' },
    {
      key: 'orderType',
      label: 'Sipariş Cinsi',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Normal', label: 'Normal' },
        { value: 'Konsinye', label: 'Konsinye' },
        { value: 'İhracat', label: 'İhracat' },
      ],
    },
    {
      key: 'warehouse',
      label: 'Depo',
      type: 'select',
      options: [
        { value: '', label: 'Tüm Depolar' },
        ...MIKRO_WAREHOUSES.map((w) => ({ value: w, label: w })),
      ],
    },
    { key: 'salesRepCode', label: 'Sorumlu Kodu', type: 'text', placeholder: 'CP.0166...' },
    {
      key: 'status',
      label: 'Durum',
      type: 'select',
      options: [
        { value: '', label: 'Tümü' },
        { value: 'Hazırlanıyor', label: 'Hazırlanıyor' },
        { value: 'Onay Bekliyor', label: 'Onay Bekliyor' },
        { value: 'Onaylandı', label: 'Onaylandı' },
        { value: 'Kısmi Sevk Edildi', label: 'Kısmi Sevk Edildi' },
        { value: 'Sevk Edildi', label: 'Sevk Edildi' },
        { value: 'İptal Edildi', label: 'İptal Edildi' },
      ],
    },
  ];
  const [draftFilters, setDraftFilters] = useState<Record<string, string>>(ORDER_DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string> | null>(null);
  const [searching, setSearching] = useState(false);
  const [totalInDb, setTotalInDb] = useState<number | undefined>(undefined);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);
  const [loadedCount, setLoadedCount] = useState(0);
  const [queryFilters, setQueryFilters] = useState<Record<string, string> | null>(null);
  const [liveOrderResultKeys, setLiveOrderResultKeys] = useState<Set<string> | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const orderResultKey = (order: SalesOrder) =>
    order.porkodSeri && order.porkodSira
      ? `${order.porkodSeri}-${order.porkodSira}`
      : order.id;

  const handleOrderSearch = async () => {
    setSearching(true);
    setSearchWarning(null);
    const filters = { ...draftFilters };
    const isCodeLike = /^[A-Za-z0-9.\-_]+$/.test(filters.customerCode.trim());
    const query = {
      ...filters,
      customerCode: isCodeLike ? filters.customerCode.trim() : '',
      search: !isCodeLike && filters.customerCode.trim() ? filters.customerCode.trim() : '',
    };
    const res = await searchPorkod<SalesOrder>('orders', query);
    if (res.fromLive) {
      setTotalInDb(res.totalInDb);
      setLoadedCount(res.nextOffset);
      setQueryFilters(query);
      setLiveOrderResultKeys(new Set(res.items.map(orderResultKey)));
    } else {
      setTotalInDb(undefined);
      setLoadedCount(0);
      setQueryFilters(null);
      setLiveOrderResultKeys(null);
      if (res.message) setSearchWarning(`Yerel veriden filtrelendi (${res.message})`);
    }
    setAppliedFilters(filters);
    setSearching(false);
  };

  const handleLoadMore = async () => {
    if (!queryFilters || loadingMore) return;
    setLoadingMore(true);
    const res = await searchPorkod<SalesOrder>('orders', queryFilters, 50, loadedCount);
    if (res.fromLive) {
      setLoadedCount(res.nextOffset);
      setTotalInDb(res.totalInDb);
      setLiveOrderResultKeys((current) =>
        new Set([...(current ?? []), ...res.items.map(orderResultKey)])
      );
    } else if (res.message) {
      setSearchWarning(`Daha fazla sipariş yüklenemedi: ${res.message}`);
    }
    setLoadingMore(false);
  };

  const handleOrderReset = () => {
    setDraftFilters(ORDER_DEFAULT_FILTERS);
    setAppliedFilters(null);
    setTotalInDb(undefined);
    setLoadedCount(0);
    setQueryFilters(null);
    setLiveOrderResultKeys(null);
    setSearchWarning(null);
  };

  const orderSource = (liveOrderResultKeys
    ? state.orders.filter(
        (order) =>
          liveOrderResultKeys.has(orderResultKey(order)) ||
          order.porkodDirty ||
          order.porkodWriteError
      )
    : state.orders
  ).filter((ord) => canViewDept(ord.ownerDepartmentId));
  const filteredOrders = appliedFilters
    ? orderSource.filter((ord) => {
        const cust = state.customers.find((c) => c.id === ord.customerId);
        const ordDate = (ord.orderDate || '').slice(0, 10);
        if (appliedFilters.startDate && ordDate < appliedFilters.startDate) return false;
        if (appliedFilters.endDate && ordDate > appliedFilters.endDate) return false;
        if (
          appliedFilters.seri &&
          !(ord.porkodSeri || '').toLowerCase().includes(appliedFilters.seri.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.sira &&
          !(ord.porkodSira || '').toLowerCase().includes(appliedFilters.sira.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.quoteSeri &&
          !(ord.quoteRef || '').toLowerCase().includes(appliedFilters.quoteSeri.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.quoteSira &&
          !(ord.quoteRef || '').toLowerCase().includes(appliedFilters.quoteSira.trim().toLowerCase())
        )
          return false;
        if (
          appliedFilters.belgeNo &&
          !ord.orderNo.toLowerCase().includes(appliedFilters.belgeNo.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.customerCode) {
          const needle = appliedFilters.customerCode.trim().toLowerCase();
          const hit =
            (cust?.code || '').toLowerCase().includes(needle) ||
            (cust?.name || '').toLowerCase().includes(needle);
          if (!hit) return false;
        }
        if (appliedFilters.orderType && ord.orderType !== appliedFilters.orderType) return false;
        if (appliedFilters.warehouse && ord.warehouse !== appliedFilters.warehouse) return false;
        if (
          appliedFilters.salesRepCode &&
          !(ord.salesRepCode || '')
            .toLowerCase()
            .includes(appliedFilters.salesRepCode.trim().toLowerCase())
        )
          return false;
        if (appliedFilters.status && ord.status !== appliedFilters.status) return false;
        return true;
      })
    : [];

  // Direct order create state (all selectboxes start empty by default to prevent accidental wrong selections)
  const [customerId, setCustomerId] = useState('');
  const selectedCust = state.customers.find((c) => c.id === customerId);
  const [addressId, setAddressId] = useState('');
  const [orderType, setOrderType] = useState<'Normal' | 'Konsinye' | 'İhracat' | ''>('');
  const [warehouse, setWarehouse] = useState<MikroWarehouse | ''>('');
  const [salesRepCode, setSalesRepCode] = useState('');
  const [deliveryType, setDeliveryType] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('');
  const [notes, setNotes] = useState('');
  const [draftItems, setDraftItems] = useState<
    { productId: string; quantity: number; discountPercent: number }[]
  >([{ productId: '', quantity: 1, discountPercent: 0 }]);

  // Warehouse dispatch modal state
  const [dispatchQtys, setDispatchQtys] = useState<Record<string, number>>({});
  const [dispatchCarrier, setDispatchCarrier] = useState('Tunçmatik Kurumsal Filo');
  const [dispatchPlate, setDispatchPlate] = useState('34 TMC 418');
  const [dispatchWarehouse, setDispatchWarehouse] = useState<MikroWarehouse>('Merkez Depo');

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Alınan Siparişler & Depo Sevk" />;
  }

  const openDispatchModal = (ord: SalesOrder) => {
    const initial: Record<string, number> = {};
    for (const it of ord.items) {
      const rem = Math.max(0, it.quantity - (it.deliveredQty ?? 0));
      initial[it.id] = rem;
    }
    setDispatchQtys(initial);
    setDispatchWarehouse(ord.warehouse);
    setDispatchOrder(ord);
  };

  const applyOrderUpdate = async (updated: SalesOrder, showSuccess = false) => {
    const saved = await updateOrder(updated);
    setSelected(saved);
    if (saved.porkodWriteError) {
      setPorkodWriteMsg({ ok: false, text: saved.porkodWriteError });
    } else if (showSuccess) {
      setPorkodWriteMsg({
        ok: true,
        text: `Sipariş ve ${saved.items.length} satırı Porkod TUNCMATIK ELEK_TEST eşitlendi.`,
      });
    }
    return saved;
  };

  const handleOrderStatusChange = async (ord: SalesOrder, status: SalesOrderStatus) => {
    if (!perm.edit) return;
    if (status === 'Onaylandı' && !ord.approvalApproved) {
      setPorkodWriteMsg({ ok: false, text: 'Onay kararları gerekçe ve denetim izi için Onay Merkezi üzerinden verilmelidir.' });
      return;
    }
    setPorkodWriting(true);
    const saved = await applyOrderUpdate({ ...ord, status });
    let text = saved.porkodWriteError
      ? `Porkod başlık uyarısı: ${saved.porkodWriteError}`
      : 'Sipariş başlığı Porkod TUNCMATIK ELEK_TEST eşitlendi.';
    if (saved.porkodSira) {
      let action: 'approve' | 'cancel' | 'rollback' | undefined;
      if (status === 'Onaylandı') action = 'approve';
      else if (status === 'İptal Edildi') action = 'cancel';
      else if (
        (ord.status === 'Onaylandı' ||
          ord.status === 'Kısmi Sevk Edildi' ||
          ord.status === 'Sevk Edildi') &&
        (status === 'Hazırlanıyor' || status === 'Onay Bekliyor')
      )
        action = 'rollback';

      if (action) {
        const orderTypeCode =
          ord.orderType === 'Konsinye' ? 1 : ord.orderType === 'İhracat' ? 3 : 0;
        const result = await callPorkodAction('order', action, {
          seri: saved.porkodSeri,
          sira: saved.porkodSira,
          orderTypeCode,
          reason: `CRM üzerinden durum "${status}" olarak değiştirildi.`,
        });
        text += ` ${
          action === 'approve'
            ? 'Onay'
            : action === 'cancel'
              ? 'İptal'
              : 'Onay geri alma'
        }: ${result.ok ? 'başarılı' : `uyarı — ${result.message}`}`;
      }
    }
    setPorkodWriteMsg({ ok: !saved.porkodWriteError, text });
    setPorkodWriting(false);
  };

  const applyBulkOrderChanges = async () => {
    if (!perm.edit || bulkOrderStatus === 'Onaylandı') return;
    for (const order of filteredOrders.filter((item) => selectedOrderIds.has(item.id))) {
      await updateOrder({
        ...order,
        ...(bulkSalesRep ? { salesRepCode: bulkSalesRep } : {}),
        ...(bulkOrderStatus ? { status: bulkOrderStatus } : {}),
      });
    }
    setSelectedOrderIds(new Set());
    setBulkSalesRep('');
    setBulkOrderStatus('');
  };

  const handleWarehouseDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchOrder || !shipPerm.create) return;
    if (dispatchOrder.status !== 'Onaylandı' && dispatchOrder.status !== 'Kısmi Sevk Edildi') {
      notify(
        'warning',
        'Onay Gerekli',
        `Yalnızca "Onaylandı" veya "Kısmi Sevk Edildi" durumundaki siparişler sevk edilebilir (Mevcut: ${dispatchOrder.status}).`
      );
      return;
    }

    const shippedLines: OrderLineItem[] = [];
    for (const it of dispatchOrder.items) {
      const rem = Math.max(0, it.quantity - (it.deliveredQty ?? 0));
      const qtyToShip = Math.min(rem, Math.max(0, dispatchQtys[it.id] ?? 0));
      if (qtyToShip > 0) {
        const prod = state.products.find((p) => p.id === it.productId);
        const whAvail = prod?.warehouseStock[dispatchWarehouse] ?? prod?.stockQty ?? 0;
        if (prod && whAvail < qtyToShip) {
          notify(
            'error',
            'Yetersiz Depo Stoğu',
            `${prod.sku} için ${dispatchWarehouse} stoğu yetersiz (Mevcut: ${whAvail}, Sevk: ${qtyToShip}). Önce Depolar Arası Sevk yapın.`
          );
          return;
        }
        shippedLines.push({
          ...it,
          quantity: qtyToShip,
          serialNumbers: Array.from(
            { length: qtyToShip },
            (_, idx) => `${prod?.sku ?? 'TSK'}-${new Date().getFullYear().toString().slice(-2)}-${String(100 + state.shipments.length * 10 + idx)}`
          ),
        });
      }
    }

    if (shippedLines.length === 0) return;

    const updatedOrderItems: OrderLineItem[] = dispatchOrder.items.map((it) => {
      const match = shippedLines.find((s) => s.id === it.id);
      return match
        ? {
            ...it,
            deliveredQty: (it.deliveredQty ?? 0) + match.quantity,
            serialNumbers: [...(it.serialNumbers || []), ...match.serialNumbers],
          }
        : it;
    });

    const allShipped = updatedOrderItems.every(
      (it) => (it.deliveredQty ?? 0) >= it.quantity
    );
    const nextStatus: SalesOrderStatus = allShipped ? 'Sevk Edildi' : 'Kısmi Sevk Edildi';
    const nextShipNo = generateDocumentNo(
      systemSettings.seriesPrefixes.shipment,
      'SVK',
      state.shipments.map((s) => s.shipmentNo),
      { pad: 3 }
    );
    const nextWaybill = generateDocumentNo(
      'IRS',
      'IRS',
      state.shipments.map((s) => s.waybillNo),
      { pad: 6, compact: true }
    );

    addShipment({
      id: `ship-${Date.now()}`,
      shipmentNo: nextShipNo,
      orderRef: dispatchOrder.orderNo,
      sourceWarehouse: dispatchWarehouse,
      shipmentType: dispatchOrder.orderType,
      customerId: dispatchOrder.customerId,
      shippingAddressId: dispatchOrder.shippingAddressId,
      ownerDepartmentId: 'dept-logistics',
      waybillNo: nextWaybill,
      carrier: dispatchCarrier,
      vehiclePlate: dispatchPlate,
      dispatchDate: getLocalTodayISO(),
      status: 'Yolda',
      items: shippedLines,
      notes: `${dispatchOrder.orderNo} siparişinden ${dispatchWarehouse} çıkışı ile sevk edildi.`,
    });

    const updatedOrder: SalesOrder = {
      ...dispatchOrder,
      items: updatedOrderItems,
      status: nextStatus,
    };
    const savedOrder = await applyOrderUpdate(updatedOrder);
    if (!savedOrder.porkodWriteError) {
      setPorkodWriteMsg({
        ok: true,
        text: `Sevkiyat ${nextShipNo} oluşturuldu; sipariş ve stok miktarları güncellendi.`,
      });
    }
    notify('success', 'Sevkiyat Oluşturuldu', `${nextShipNo} (${dispatchWarehouse}) yola çıktı.`);

    addTimelineEntry({
      entityId: dispatchOrder.id,
      type: 'system',
      content: `${dispatchWarehouse} üzerinden ${nextShipNo} numaralı sevkiyat oluşturuldu (${nextStatus}).`,
    });

    setDispatchOrder(null);
    setSelected(null);
    onNavigateShipment?.();
  };

  const getRemainingPreparationQuantity = (ord: SalesOrder, item: OrderLineItem) => {
    const shippedPreparationIds = new Set(
      state.shipments
        .map((shipment) => shipment.preparationFormId)
        .filter((id): id is string => Boolean(id))
    );
    const alreadyInPreparation = state.preparations
      .filter(
        (form) =>
          form.orderRef === ord.orderNo &&
          !shippedPreparationIds.has(form.id)
      )
      .flatMap((form) => form.items)
      .filter((preparedItem) => preparedItem.id === item.id)
      .reduce((total, preparedItem) => total + preparedItem.quantity, 0);

    return Math.max(0, item.quantity - (item.deliveredQty ?? 0) - alreadyInPreparation);
  };

  const handleOpenPrepRequest = (ord: SalesOrder) => {
    if (!prepPerm.create) return;
    const lead = getPreparationTeamLead(state.users, state.roles, state.departments);
    if (!lead) {
      setPorkodWriteMsg({
        ok: false,
        text: 'Ürün Hazırlık ekibinde görev ataması yapabilecek bir sorumlu tanımlı değil. Organizasyon ve yetki ayarlarını kontrol edin.',
      });
      return;
    }

    const availableItems = ord.items.filter(
      (item) => getRemainingPreparationQuantity(ord, item) > 0
    );
    if (availableItems.length === 0) {
      setPrepRequestResult('Bu siparişin hazırlığa aktarılabilecek açık ürün kalemi bulunmuyor.');
      return;
    }

    setPrepRequestResult('');
    setPorkodWriteMsg(null);
    setPrepRequestError('');
    setPrepRequestNotes('');
    setSelectedPrepItemIds([]);
    setPrepRequestOrder(ord);
    setSelected(null);
  };

  const handleSendToPrep = (e: React.FormEvent) => {
    e.preventDefault();
    const ord = prepRequestOrder;
    if (!ord || !prepPerm.create) return;

    const lead = getPreparationTeamLead(state.users, state.roles, state.departments);
    if (!lead) {
      setPrepRequestError('Ürün Hazırlık ekibinde görev ataması yapabilecek bir sorumlu bulunamadı.');
      return;
    }
    if (selectedPrepItemIds.length === 0) {
      setPrepRequestError('Hazırlık / özelleştirme gereken en az bir ürün kalemi seçin.');
      return;
    }
    if (!prepRequestNotes.trim()) {
      setPrepRequestError('Ürün üzerinde yapılacak özelleştirme veya hazırlık işlemini açıklayın.');
      return;
    }

    const formNo = generateDocumentNo(
      systemSettings.seriesPrefixes.preparation,
      'HZR',
      state.preparations.map((p) => p.formNo),
      { pad: 3 }
    );
    addPreparation({
      id: `prep-${Date.now()}`,
      formNo,
      orderRef: ord.orderNo,
      orderType: ord.orderType,
      projectCode: ord.projectCode,
      responsibilityCenter: ord.responsibilityCenter,
      salesRepCode: ord.salesRepCode,
      sourceWarehouse: ord.warehouse,
      targetWarehouse: 'ÜRÜN HAZIRLIK',
      customerId: ord.customerId,
      shippingAddressId: ord.shippingAddressId,
      ownerDepartmentId: 'dept-ops',
      assignedTo: '',
      teamLeadUserId: lead.id,
      customizationNotes: prepRequestNotes.trim(),
      createdAt: getLocalTodayISO(),
      targetDate: ord.deliveryDate,
      status: 'Planlandı',
      items: ord.items.filter((item) => selectedPrepItemIds.includes(item.id)).map((it) => {
        const rem = getRemainingPreparationQuantity(ord, it);
        return {
          ...it,
          quantity: rem,
          serialNumbers: [],
        };
      }),
      qcChecklist: {
        physicalCheck: false,
        batteryTest: false,
        firmwareUpdated: false,
        accessoriesComplete: false,
        packagingVerified: false,
      },
      notes: `${ord.orderNo} siparişinden özelleştirme / ürün hazırlık talebi.`,
    });
    setPrepRequestOrder(null);
    setPrepRequestResult(
      `${formNo} talebi ${lead.name} sorumlusuna iletildi. Personel ataması Ürün Hazırlık ekranından yapılacak.`
    );
    if (prepPerm.view) {
      setSelected(null);
      onNavigatePrep?.();
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCust) {
      window.alert('Lütfen bir Cari seçiniz.');
      return;
    }
    if (!orderType || !warehouse) {
      window.alert('Lütfen Sipariş Cinsi ve Çıkış Deposu seçiniz.');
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
          id: `oli-${Date.now()}-${idx}`,
          productId: prod.id,
          quantity: di.quantity,
          deliveredQty: 0,
          unitPrice: prod.listPrice,
          discountPercent: discountAccess === 'edit' ? di.discountPercent : 0,
          vatRate: prod.vatRate,
          serialNumbers: [],
        };
      })
      .filter((x): x is OrderLineItem => x !== null);

    if (items.length === 0) {
      window.alert('Lütfen en az bir geçerli ürün kalemi seçiniz.');
      return;
    }

    const orderId = `ord-${Date.now()}`;
    const orderNo = generateDocumentNo(
      systemSettings.seriesPrefixes.order,
      'SIP',
      state.orders.map((o) => o.orderNo),
      { pad: 3 }
    );
    const todayISO = getLocalTodayISO();
    const created = await addOrder({
      id: orderId,
      orderNo,
      orderType,
      warehouse: warehouse || systemSettings.defaultWarehouse || 'Merkez Depo',
      currency: 'TRY',
      exchangeRate: 1,
      deliveryType,
      paymentPlanDays: systemSettings.defaultPaymentDays,
      customerId: selectedCust.id,
      shippingAddressId: addressId || selectedCust.addresses[0]?.id || '',
      ownerDepartmentId: activeUser.departmentId,
      salesRepCode,
      responsibilityCenter: selectedCust.responsibilityCenter,
      projectCode: `PRJ-${new Date().getFullYear()}-${String(100 + state.orders.length)}`,
      orderDate: todayISO,
      deliveryDate: deliveryDate || addLocalDaysISO(7, todayISO),
      status: 'Onaylandı',
      items: items.map((it) => ({
        ...it,
        vatRate: orderType === 'İhracat' ? 0 : it.vatRate || systemSettings.defaultVatRate,
      })),
      notes,
    });

    setPorkodWriteMsg(
      created.porkodWriteError
        ? { ok: false, text: created.porkodWriteError }
        : {
            ok: true,
            text: created.status === 'Onay Bekliyor'
              ? `Sipariş ${created.orderNo} oluşturuldu ve Onay Merkezi'ne iletildi.`
              : `Sipariş ${created.orderNo} ve ${created.items.length} satırı Porkod TUNCMATIK ELEK_TEST’e yazıldı.`,
          }
    );

    addTimelineEntry({
      entityId: orderId,
      type: 'system',
      content: `${created.orderNo} doğrudan Alınan Sipariş olarak kaydedildi (${warehouse})${
        created.porkodSira ? ` • Porkod ${created.porkodSeri}-${created.porkodSira}` : ''
      }.`,
    });
    setCreateOpen(false);
    setSelected(created);
    setNotes('');
  };

  return (
    <div>
      <PageHeader
        title="Alınan Siparişler"
        actions={
          perm.create && (
            <button
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057] shadow-xs"
            >
              <Plus className="w-4 h-4" />
              Yeni Sipariş Gir
            </button>
          )
        }
      />

      {prepRequestResult && (
        <div
          role="status"
          className="mb-4 rounded-md border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs font-medium text-blue-900"
        >
          {prepRequestResult}
        </div>
      )}

      <ModuleKpiStrip
        items={(() => {
          const totalOrdQty = state.orders.reduce(
            (s, o) => s + o.items.reduce((is, it) => is + it.quantity, 0),
            0
          );
          const totalDelQty = state.orders.reduce(
            (s, o) => s + o.items.reduce((is, it) => is + (it.deliveredQty ?? 0), 0),
            0
          );
          const fillPct = totalOrdQty > 0 ? Math.round((totalDelQty / totalOrdQty) * 100) : 0;
          return [
            {
              label: 'Toplam Alınan Sipariş',
              value: state.orders.length,
              badge: `${state.orders.filter((o) => o.status === 'Onaylandı').length} Onaylı`,
              sublabel: `${state.orders.filter((o) => o.status === 'Onay Bekliyor').length} Onay Bekliyor`,
              accent: 'navy' as const,
              icon: <ShoppingCart className="w-4 h-4" />,
            },
            {
              label: 'Depo Sevk Karşılama',
              value: `%${fillPct}`,
              badge: `${totalDelQty} / ${totalOrdQty} Adet`,
              sublabel: `${state.orders.filter((o) => o.status === 'Sevk Edildi').length} Tamamlandı • ${state.orders.filter((o) => o.status === 'Kısmi Sevk Edildi').length} Kısmi`,
              accent: 'emerald' as const,
              icon: <Truck className="w-4 h-4" />,
            },
            ...(priceAccess !== 'hidden'
              ? [
                  {
                    label: `Toplam Sipariş Hacmi (${state.displayCurrency})`,
                    value: formatAmount(
                      state.orders.reduce((s, o) => s + calcLineTotals(o.items).grandTotal, 0)
                    ),
                    sublabel: 'KDV Dahil Aktif Siparişler',
                    accent: 'blue' as const,
                    icon: <ClipboardCheck className="w-4 h-4" />,
                  },
                ]
              : []),
            {
              label: 'Bekleyen Sevk Adedi',
              value: `${Math.max(0, totalOrdQty - totalDelQty)} Adet`,
              sublabel: 'Depo çıkışı bekleyen toplam kalem',
              accent: 'amber' as const,
              icon: <Warehouse className="w-4 h-4" />,
            },
          ];
        })()}
      />

      <PorkodFilterBar
        title="Filtreleme — Alınan Siparişler & Depo"
        fields={ORDER_FILTER_FIELDS}
        values={draftFilters}
        onChange={(k, v) => setDraftFilters((prev) => ({ ...prev, [k]: v }))}
        onSearch={() => void handleOrderSearch()}
        onReset={handleOrderReset}
        loading={searching}
        hasSearched={appliedFilters !== null}
        resultCount={filteredOrders.length}
        totalInDb={totalInDb}
        hasMore={loadedCount < (totalInDb ?? 0)}
        loadingMore={loadingMore}
        onLoadMore={() => void handleLoadMore()}
        porkodLive={mikroLiveConnected}
        sourceLabel="Canlı Veritabanı"
        warningText={searchWarning}
        onExport={() =>
          exportToCsv(
            'tuncmatik_alinan_siparisler',
            ['Sipariş No', 'Tarih', 'Teslim', 'Cari', 'Depo', 'Sorumlu', 'Genel Toplam (TL)', 'Durum'],
            filteredOrders.map((o) => {
              const c = state.customers.find((x) => x.id === o.customerId);
              const t = calcLineTotals(o.items);
              return [
                o.orderNo,
                o.orderDate,
                o.deliveryDate,
                c?.name ?? '',
                o.warehouse,
                o.salesRepCode,
                priceAccess !== 'hidden' ? Math.round(t.grandTotal) : '',
                o.status,
              ];
            })
          )
        }
      />

      {appliedFilters === null ? (
        <FilterIdleState
          title="Alınan Siparişler Sorgu Bekliyor"
          description="Sayfanın kasmaması için siparişler otomatik yüklenmez. Tarih, seri/sıra, teklif referansı, cari veya depo filtresini seçip Ara butonuna tıklayın."
          onSearch={() => void handleOrderSearch()}
          loading={searching}
        />
      ) : (
      <>
      {selectedOrderIds.size > 0 && perm.edit && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 p-2 text-xs">
          <strong>{selectedOrderIds.size} sipariş seçildi</strong>
          <select value={bulkSalesRep} onChange={(event) => setBulkSalesRep(event.target.value)} className="rounded border px-2 py-1">
            <option value="">Sorumlu değiştir...</option>
            {state.users.filter((user) => user.salesRepCode).map((user) => <option key={user.id} value={user.salesRepCode}>{user.name} · {user.salesRepCode}</option>)}
          </select>
          <select value={bulkOrderStatus} onChange={(event) => setBulkOrderStatus(event.target.value as SalesOrderStatus | '')} className="rounded border px-2 py-1">
            <option value="">Durum değiştir...</option>
            {(['Hazırlanıyor', 'Onay Bekliyor', 'İptal Edildi'] as SalesOrderStatus[]).map((status) => <option key={status} value={status}>{status}</option>)}
          </select>
          <button type="button" disabled={!perm.edit || (!bulkSalesRep && !bulkOrderStatus)} onClick={() => void applyBulkOrderChanges()} className="rounded bg-[#0056A4] px-3 py-1 font-semibold text-white disabled:opacity-40">Uygula</button>
          <button type="button" onClick={() => exportToCsv('secili_siparisler', ['Sipariş No', 'Tarih', 'Cari', 'Sorumlu', 'Durum'], filteredOrders.filter((order) => selectedOrderIds.has(order.id)).map((order) => [order.orderNo, order.orderDate, state.customers.find((customer) => customer.id === order.customerId)?.name ?? '', order.salesRepCode, order.status]))} className="rounded border px-3 py-1 font-semibold">Seçilenleri Excel&apos;e Aktar</button>
          <button type="button" onClick={() => setSelectedOrderIds(new Set())} className="px-2 py-1 text-slate-600">Seçimi temizle</button>
        </div>
      )}
      <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-3"><input type="checkbox" aria-label="Görünen siparişlerin tümünü seç" checked={filteredOrders.length > 0 && filteredOrders.every((order) => selectedOrderIds.has(order.id))} onChange={(event) => setSelectedOrderIds(event.target.checked ? new Set(filteredOrders.map((order) => order.id)) : new Set())} /></th>
                <th className="py-3 px-4">Sipariş No / Ref</th>
                <th className="py-3 px-4">Cari & Depo</th>
                <th className="py-3 px-4">Miktar / Sevk / Kalan</th>
                <th className="py-3 px-4">Teslim Tarihi</th>
                {priceAccess !== 'hidden' && (
                  <th className="py-3 px-4 text-right">Tutar ({state.displayCurrency})</th>
                )}
                <th className="py-3 px-4">Durum</th>
                <th className="py-3 px-4 text-right">Depo / İşlem</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={priceAccess !== 'hidden' ? 8 : 7} className="py-8 text-center text-slate-400">
                    Seçili filtre kriterlerine uygun sipariş bulunamadı.
                  </td>
                </tr>
              ) : filteredOrders.map((ord) => {
                const cust = state.customers.find((c) => c.id === ord.customerId);
                const totals = calcLineTotals(ord.items, systemSettings.exchangeRates);
                const totalQty = ord.items.reduce((s, i) => s + i.quantity, 0);
                const delivQty = ord.items.reduce((s, i) => s + (i.deliveredQty ?? 0), 0);
                const remQty = Math.max(0, totalQty - delivQty);
                return (
                  <tr key={ord.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-3.5"><input type="checkbox" aria-label={`${ord.orderNo} seç`} checked={selectedOrderIds.has(ord.id)} onChange={(event) => setSelectedOrderIds((current) => { const next = new Set(current); if (event.target.checked) next.add(ord.id); else next.delete(ord.id); return next; })} /></td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-mono font-semibold text-[#0056A4]">{ord.orderNo}</div>
                      <div className="text-[11px] text-slate-400">
                        {ord.quoteRef ? `Ref: ${ord.quoteRef}` : 'Doğrudan Sipariş'} • {ord.orderType}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{cust?.name}</div>
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <Warehouse className="w-3 h-3 text-slate-400" />
                        {ord.warehouse} • {ord.projectCode}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap tabular-nums">
                      <span className="font-semibold text-slate-800">{totalQty}</span>
                      <span className="text-slate-400"> / </span>
                      <span className="text-emerald-700 font-semibold">{delivQty}</span>
                      <span className="text-slate-400"> / </span>
                      <span
                        className={`font-bold ${remQty > 0 ? 'text-amber-600' : 'text-slate-400'}`}
                      >
                        {remQty} Kalan
                      </span>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap tabular-nums text-slate-600">
                      {ord.deliveryDate}
                    </td>
                    {priceAccess !== 'hidden' && (
                      <td className="py-3.5 px-4 text-right font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                        {formatAmount(totals.grandTotal)}
                      </td>
                    )}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <StatusBadge status={ord.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                      {remQty > 0 &&
                        shipPerm.create &&
                        (ord.status === 'Onaylandı' || ord.status === 'Kısmi Sevk Edildi') && (
                          <button
                            onClick={() => openDispatchModal(ord)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0056A4] text-white text-[11px] font-semibold hover:bg-[#004485]"
                          >
                            <Truck className="w-3 h-3" />
                            Sevk Et
                          </button>
                        )}
                      <button
                        onClick={() => setSelected(ord)}
                        className="text-xs font-semibold text-slate-600 hover:text-[#0056A4] hover:underline"
                      >
                        Detay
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

      {/* Order Detail & Full Inline Editor Modal */}
      <Modal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.orderNo} — Alınan Sipariş Detayı & Düzenleme` : ''}
        subtitle={
          selected ? state.customers.find((c) => c.id === selected.customerId)?.name : undefined
        }
        maxWidth="max-w-4xl"
      >
        {selected && (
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
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Sipariş Durumu
                </label>
                <select
                  disabled={!perm.edit || porkodWriting}
                  value={selected.status}
                  onChange={(e) => {
                    void handleOrderStatusChange(selected, e.target.value as SalesOrderStatus);
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white font-semibold disabled:bg-slate-100"
                >
                  {(
                    [
                      'Hazırlanıyor',
                      'Onay Bekliyor',
                      'Onaylandı',
                      'Kısmi Sevk Edildi',
                      'Sevk Edildi',
                      'İptal Edildi',
                    ] as SalesOrderStatus[]
                  ).map((st) => (
                    <option key={st} value={st} disabled={st === 'Onaylandı' && !selected.approvalApproved}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Çıkış Deposu
                </label>
                <select
                  disabled={!perm.edit}
                  value={selected.warehouse}
                  onChange={(e) => {
                    void applyOrderUpdate({ ...selected, warehouse: e.target.value as MikroWarehouse });
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                >
                  {MIKRO_WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Teslim Tarihi
                </label>
                <input
                  type="date"
                  disabled={!perm.edit}
                  value={selected.deliveryDate}
                  onChange={(e) => {
                    void applyOrderUpdate({ ...selected, deliveryDate: e.target.value });
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Sorumlu Plasiyer
                </label>
                <UserSelect
                  disabled={!perm.edit}
                  value={selected.salesRepCode}
                  onChange={(val) => {
                    void applyOrderUpdate({ ...selected, salesRepCode: val });
                  }}
                  valueMode="salesRepCode"
                  preferredDeptIds={['dept-sales', 'dept-exec']}
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                  Ödeme Planı (Gün)
                </label>
                <input
                  type="number"
                  disabled={!perm.edit}
                  value={selected.paymentPlanDays ?? 30}
                  onChange={(e) => {
                    void applyOrderUpdate({ ...selected, paymentPlanDays: Number(e.target.value) });
                  }}
                  className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                />
              </div>
            </div>

            {/* Porkod / ERP Ek Sipariş Alanları */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
              <div className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider mb-2">
                Porkod / ERP Sipariş Detay Alanları
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Belge No</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.documentNo ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, documentNo: e.target.value })}
                    placeholder="Belge no"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Belge Tarihi</label>
                  <input
                    type="date"
                    disabled={!perm.edit}
                    value={(selected.documentDate || selected.orderDate || '').slice(0, 10)}
                    onChange={(e) => void applyOrderUpdate({ ...selected, documentDate: e.target.value })}
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cari Hesap Yetkilisi</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.contactName || selected.contactCode || ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, contactName: e.target.value })}
                    placeholder="Yetkili adı / kodu"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Cari Hesap Fatura Adresi</label>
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
                    onChange={(e) => void applyOrderUpdate({ ...selected, billingAddressText: e.target.value })}
                    placeholder="Fatura adresi"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Sipariş Kaynağı</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.orderSource ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, orderSource: e.target.value })}
                    placeholder="Kaynak"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Kaynak Belge No</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.orderSourceDocNo ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, orderSourceDocNo: e.target.value })}
                    placeholder="Kaynak belge no"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Sipariş Grubu</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.orderGroupNo ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, orderGroupNo: e.target.value })}
                    placeholder="Grup no"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">İHT.İHRC Kodu</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.exportCode ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, exportCode: e.target.value })}
                    placeholder="Exim kodu"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">İhracat Teslim Türü</label>
                  <input
                    type="text"
                    disabled={!perm.edit}
                    value={selected.exportDeliveryType ?? ''}
                    onChange={(e) => void applyOrderUpdate({ ...selected, exportDeliveryType: e.target.value })}
                    placeholder="İhracat teslim türü"
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white disabled:bg-slate-100"
                  />
                </div>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Mikro Stok</th>
                    <th className="py-2 px-3 text-right">Sipariş</th>
                    <th className="py-2 px-3 text-right">Sevk / Kalan</th>
                    {priceAccess !== 'hidden' && (
                      <th className="py-2 px-3 text-right">Birim Fiyat ({selected.currency || 'TRY'})</th>
                    )}
                    {discountAccess !== 'hidden' && (
                      <th className="py-2 px-3 text-right">İskonto %</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selected.items.map((it) => {
                    const prod = state.products.find((p) => p.id === it.productId);
                    const rem = Math.max(0, it.quantity - (it.deliveredQty ?? 0));
                    return (
                      <tr key={it.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{prod?.name}</div>
                          <div className="text-[11px] font-mono text-slate-400">{prod?.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <input
                            type="number"
                            min={1}
                            disabled={!perm.edit}
                            value={it.quantity}
                            onChange={(e) => {
                              const nextQty = Math.max(1, Number(e.target.value));
                              void applyOrderUpdate({
                                ...selected,
                                items: selected.items.map((x) =>
                                  x.id === it.id ? { ...x, quantity: nextQty } : x
                                ),
                              });
                            }}
                            className="w-16 border border-slate-300 rounded px-1.5 py-1 text-right bg-white disabled:bg-slate-50"
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <span className="text-emerald-700 font-semibold">
                            {it.deliveredQty ?? 0}
                          </span>
                          {' / '}
                          <span className="font-bold text-amber-600">{rem}</span>
                        </td>
                        {priceAccess !== 'hidden' && (
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            <div className="inline-flex items-center gap-1">
                              <span className="text-[10px] text-slate-400 font-mono">
                                {it.currency || selected.currency || 'TRY'}
                              </span>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                disabled={!perm.edit || priceAccess !== 'edit'}
                                value={it.unitPrice}
                                onChange={(e) => {
                                  void applyOrderUpdate({
                                    ...selected,
                                    items: selected.items.map((x) =>
                                      x.id === it.id
                                        ? { ...x, unitPrice: Math.max(0, Number(e.target.value) || 0) }
                                        : x
                                    ),
                                  });
                                }}
                                className="w-28 border border-slate-300 rounded px-2 py-1 text-right bg-white disabled:bg-slate-50 font-semibold"
                              />
                            </div>
                          </td>
                        )}
                        {discountAccess !== 'hidden' && (
                          <td className="py-2.5 px-3 text-right tabular-nums">
                            <input
                              type="number"
                              min={0}
                              max={50}
                              disabled={!perm.edit || discountAccess !== 'edit'}
                              value={it.discountPercent}
                              onChange={(e) => {
                                void applyOrderUpdate({
                                  ...selected,
                                  items: selected.items.map((x) =>
                                    x.id === it.id
                                      ? {
                                          ...x,
                                          discountPercent: Math.min(
                                            50,
                                            Math.max(0, Number(e.target.value) || 0)
                                          ),
                                        }
                                      : x
                                  ),
                                });
                              }}
                              className="w-16 border border-slate-300 rounded px-1.5 py-1 text-right bg-white disabled:bg-slate-50"
                            />
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <CustomFieldsSection
              table="Alınan Siparişler"
              values={selected.customFieldValues}
              onChange={(vals) => {
                void applyOrderUpdate({ ...selected, customFieldValues: vals });
              }}
              readOnly={!perm.edit}
            />

            <div>
              <label className="block font-medium text-slate-600 mb-1">Sipariş Notu</label>
              <textarea
                rows={2}
                disabled={!perm.edit}
                value={selected.notes}
                onChange={(e) => {
                  void applyOrderUpdate({ ...selected, notes: e.target.value });
                }}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
              />
            </div>

            <EntityTimelineBox entityId={selected.id} readOnly={!perm.edit} />

            {porkodWriteMsg && (
              <div
                className={`p-2.5 rounded-md border text-xs font-semibold ${
                  porkodWriteMsg.ok
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                {porkodWriteMsg.text}
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 flex flex-wrap justify-between gap-2">
              <button
                onClick={() => setPrintPayload({ kind: 'order', data: selected })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
              >
                <Printer className="w-4 h-4 text-[#0056A4]" />
                Sipariş / Kargo Formu Yazdır
              </button>
              <div className="flex flex-wrap gap-2">
                {prepPerm.create &&
                  ['Onaylandı', 'Kısmi Sevk Edildi'].includes(selected.status) &&
                  selected.items.some(
                    (item) => getRemainingPreparationQuantity(selected, item) > 0
                  ) && (
                    <button
                      onClick={() => handleOpenPrepRequest(selected)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50"
                    >
                      <ClipboardCheck className="w-4 h-4 text-[#0056A4]" />
                      Özelleştirme / Hazırlık Talebi
                    </button>
                )}
                {shipPerm.create &&
                  (selected.status === 'Onaylandı' || selected.status === 'Kısmi Sevk Edildi') && (
                  <button
                    onClick={() => openDispatchModal(selected)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#0056A4] text-white font-semibold hover:bg-[#004485]"
                  >
                    <Truck className="w-4 h-4" />
                    Depodan Sevk Et
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
                {perm.edit && (
                  <button
                    disabled={porkodWriting}
                    onClick={() => {
                      if (window.confirm(`${selected.orderNo} siparişini silmek istediğinizden emin misiniz?`)) {
                        setPorkodWriting(true);
                        void deleteOrder(selected.id).then((res) => {
                          setPorkodWriting(false);
                          if (res.ok) setSelected(null);
                          setPorkodWriteMsg({ ok: res.ok, text: res.message });
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-red-200 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-60"
                  >
                    <Trash2 className="w-4 h-4" />
                    Sil
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={!!prepRequestOrder}
        onClose={() => {
          if (prepRequestOrder) setSelected(prepRequestOrder);
          setPrepRequestOrder(null);
          setPrepRequestError('');
        }}
        title="Ürün Hazırlık / Özelleştirme Talebi"
        subtitle={prepRequestOrder?.orderNo}
        maxWidth="max-w-2xl"
      >
        {prepRequestOrder && (
          <form onSubmit={handleSendToPrep} className="space-y-4 text-xs">
            <div className="rounded-md border border-blue-200 bg-blue-50 p-3 text-blue-900">
              Talep, Üretim & Ürün Hazırlık ekibinin yetkilisine yönlendirilir. Yetkili, işi ekip
              içindeki personele atar.
            </div>
            <div className="space-y-2">
              <div className="font-semibold text-slate-700">
                Özelleştirme / hazırlık gereken ürün kalemleri
              </div>
              {prepRequestOrder.items.map((item) => {
                const remaining = getRemainingPreparationQuantity(prepRequestOrder, item);
                if (remaining <= 0) return null;
                const product = state.products.find((candidate) => candidate.id === item.productId);
                const checked = selectedPrepItemIds.includes(item.id);
                return (
                  <label
                    key={item.id}
                    className="flex items-start gap-3 rounded-md border border-slate-200 bg-white p-3 hover:border-blue-300"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(event) =>
                        setSelectedPrepItemIds((current) =>
                          event.target.checked
                            ? [...current, item.id]
                            : current.filter((id) => id !== item.id)
                        )
                      }
                      className="mt-0.5"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-800">
                        {product?.sku ?? 'Stok kodu yok'} — {product?.name ?? 'Ürün bilgisi bulunamadı'}
                      </span>
                      <span className="mt-0.5 block text-slate-500">
                        Hazırlığa aktarılabilir miktar: {remaining} / {item.quantity}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div>
              <label className="mb-1 block font-medium text-slate-700">
                Özelleştirme / hazırlık talimatı
              </label>
              <textarea
                required
                rows={4}
                value={prepRequestNotes}
                onChange={(event) => setPrepRequestNotes(event.target.value)}
                placeholder="Örn. akü kabini, özel bağlantı, yazılım/konfigürasyon veya paketleme ihtiyacı..."
                className="w-full rounded-md border border-slate-300 px-3 py-2"
              />
            </div>
            {prepRequestError && (
              <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-2.5 text-red-800">
                {prepRequestError}
              </div>
            )}
            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  setSelected(prepRequestOrder);
                  setPrepRequestOrder(null);
                }}
                className="rounded-md border border-slate-200 px-3.5 py-2 font-medium text-slate-600 hover:bg-slate-50"
              >
                İptal
              </button>
              <button
                type="submit"
                disabled={selectedPrepItemIds.length === 0 || !prepRequestNotes.trim()}
                className="rounded-md bg-[#0B1F3A] px-4 py-2 font-semibold text-white hover:bg-[#143057] disabled:cursor-not-allowed disabled:opacity-50"
              >
                Talebi Ürün Hazırlığa Gönder
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Warehouse Dispatch Modal (Kısmi / Tam Sevk) */}
      <Modal
        open={!!dispatchOrder}
        onClose={() => setDispatchOrder(null)}
        title={dispatchOrder ? `Depo Sevk Operasyonu — ${dispatchOrder.orderNo}` : ''}
        subtitle="Gelen siparişin kalan kalemlerini kısmi veya tam olarak irsaliye ile sevk edin"
        maxWidth="max-w-2xl"
      >
        {dispatchOrder && (
          <form onSubmit={handleWarehouseDispatch} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Çıkış Deposu</label>
                <select
                  value={dispatchWarehouse}
                  onChange={(e) => setDispatchWarehouse(e.target.value as MikroWarehouse)}
                  className="w-full border border-slate-300 rounded-md px-2.5 py-2 bg-white"
                >
                  {MIKRO_WAREHOUSES.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nakliye / Filo</label>
                <input
                  type="text"
                  required
                  value={dispatchCarrier}
                  onChange={(e) => setDispatchCarrier(e.target.value)}
                  className="w-full border border-slate-300 rounded-md px-2.5 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Araç Plakası</label>
                <input
                  type="text"
                  required
                  value={dispatchPlate}
                  onChange={(e) => setDispatchPlate(e.target.value)}
                  className="w-full border border-slate-300 rounded-md px-2.5 py-2 font-mono"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-md overflow-hidden">
              <table className="w-full text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Ürün</th>
                    <th className="py-2 px-3 text-right">Kalan Miktar</th>
                    <th className="py-2 px-3 text-right w-32">Sevk Edilecek</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {dispatchOrder.items.map((it) => {
                    const prod = state.products.find((p) => p.id === it.productId);
                    const rem = Math.max(0, it.quantity - (it.deliveredQty ?? 0));
                    return (
                      <tr key={it.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{prod?.name}</div>
                          <div className="text-[11px] font-mono text-slate-400">{prod?.sku}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-amber-600">
                          {rem} Adet
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <input
                            type="number"
                            min={0}
                            max={rem}
                            value={dispatchQtys[it.id] ?? 0}
                            onChange={(e) =>
                              setDispatchQtys((prev) => ({
                                ...prev,
                                [it.id]: Math.min(rem, Math.max(0, Number(e.target.value))),
                              }))
                            }
                            className="w-20 border border-slate-300 rounded px-2 py-1 text-right font-semibold"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDispatchOrder(null)}
                className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
              >
                İptal
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
              >
                <Truck className="w-4 h-4" />
                İrsaliye Kes & Sevkiyatı Başlat
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Direct Create Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Yeni Alınan Sipariş Girişi"
        subtitle="Tekliften bağımsız doğrudan müşteri siparişi oluşturun"
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4 text-xs">
          {porkodOptionsLoading && (
            <div role="status" className="rounded border border-blue-200 bg-blue-50 p-2 text-blue-800">
              Porkod sipariş seçenekleri yükleniyor...
            </div>
          )}
          {porkodOptionsError && (
            <div role="alert" className="rounded border border-rose-200 bg-rose-50 p-2 text-rose-800">
              Porkod seçim listeleri alınamadı: {porkodOptionsError} CRM kullanıcı listesinden seçim yapabilirsiniz; ERP eşlemesi başarısız olursa kayıt yeniden gönderim kuyruğunda kalır.
            </div>
          )}
          {!porkodOptionsLoading && !porkodOptionsError && porkodSalesRepCodes.length > 0 && mappedPorkodSalesRepUserIds.length === 0 && (
            <div role="alert" className="rounded border border-amber-200 bg-amber-50 p-2 text-amber-800">
              Porkod plasiyer kodları CRM kullanıcılarıyla eşleşmiyor. Sipariş oluşturmadan önce kullanıcı kod eşlemesini tamamlayın.
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Cari (En az 3 harf yazın veya tablo ikonundan arayın)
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Sipariş Cinsi *</label>
              <select
                required
                value={orderType}
                onChange={(e) =>
                  setOrderType(e.target.value as 'Normal' | 'Konsinye' | 'İhracat' | '')
                }
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                <option value="Normal">Normal</option>
                <option value="Konsinye">Konsinye</option>
                <option value="İhracat">İhracat</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Çıkış Deposu *</label>
              <select
                required
                value={warehouse}
                onChange={(e) => setWarehouse(e.target.value as MikroWarehouse | '')}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Seçiniz...</option>
                {MIKRO_WAREHOUSES.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Teslim Türü</label>
              <select
                disabled={porkodOptionsLoading}
                value={deliveryType}
                onChange={(event) => setDeliveryType(event.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Teslim türü seçiniz...</option>
                {(porkodDeliveryTypes.length > 0
                  ? porkodDeliveryTypes
                  : LOCAL_ORDER_DELIVERY_FALLBACKS.map((v) => ({ value: v, label: v }))
                ).map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Teslim Tarihi</label>
              <input
                type="date"
                value={deliveryDate}
                onChange={(e) => setDeliveryDate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <div className="border border-slate-200 rounded-md p-3 bg-slate-50/70 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-700">Sipariş Kalemleri</span>
              <button
                type="button"
                onClick={() =>
                  setDraftItems((prev) => [
                    ...prev,
                    { productId: state.products[0]?.id ?? '', quantity: 1, discountPercent: 5 },
                  ])
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0056A4] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Satır Ekle
              </button>
            </div>
            {draftItems.map((row, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6">
                  <ProductLookup
                    products={state.products}
                    value={row.productId}
                    priceAccess={priceAccess}
                    formatAmount={formatAmount}
                    onChange={(pid) =>
                      setDraftItems((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, productId: pid } : r))
                      )
                    }
                  />
                </div>
                <div className="col-span-2">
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
                    className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                  />
                </div>
                <div className="col-span-3">
                  {discountAccess === 'edit' ? (
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={row.discountPercent}
                      onChange={(e) =>
                        setDraftItems((prev) =>
                          prev.map((r, i) =>
                            i === idx ? { ...r, discountPercent: Number(e.target.value) } : r
                          )
                        )
                      }
                      className="w-full border border-slate-300 rounded px-2 py-1.5 bg-white"
                    />
                  ) : (
                    <RestrictedValue access={discountAccess} compact>
                      %0
                    </RestrictedValue>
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
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Sipariş Notu</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
              Siparişi Kaydet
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
