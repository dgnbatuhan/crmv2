import React, { useMemo, useState } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  Kanban,
  List,
  MessageSquare,
  Plus,
  Search,
  Send,
  Square,
  User,
  X,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { ModuleId } from '../../types/crm';
import { calcLineTotals } from '../../utils/permissions';
import {
  AccessDeniedBanner,
  Modal,
  PageHeader,
  StatusBadge,
} from '../ui/CorporateUI';
import { CustomerLookup } from '../ui/SmartLookup';
import { UserSelect } from '../ui/UserSelect';

interface PipelineCard {
  id: string;
  stage: string;
  targetModule: ModuleId;
  docNo: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  subtitle: string;
  status: string;
  amountTRY: number;
  date: string;
  ownerName: string;
  ownerCode?: string;
  assignedUserIds?: string[];
  ownerDepartmentId?: string;
  meta: { label: string; value: string }[];
}

const DEFAULT_STAGES: {
  id: string;
  label: string;
  color: string;
  borderTop: string;
  moduleId: ModuleId;
}[] = [
  { id: 'quote', label: '1. Teklif', color: 'bg-sky-600', borderTop: 'border-t-sky-600', moduleId: 'quotes' },
  { id: 'order', label: '2. Sipariş', color: 'bg-blue-700', borderTop: 'border-t-blue-700', moduleId: 'orders' },
  { id: 'preparation', label: '3. Ürün Hazırlık', color: 'bg-indigo-600', borderTop: 'border-t-indigo-600', moduleId: 'preparation' },
  { id: 'shipment', label: '4. Sevkiyat', color: 'bg-amber-600', borderTop: 'border-t-amber-600', moduleId: 'shipment' },
  { id: 'startup', label: '5. Startup', color: 'bg-teal-600', borderTop: 'border-t-teal-600', moduleId: 'startup' },
  { id: 'maintenance', label: '6. Bakım / Garanti', color: 'bg-emerald-600', borderTop: 'border-t-emerald-600', moduleId: 'maintenance' },
  { id: 'invoice', label: '7. Fatura', color: 'bg-[#0B1F3A]', borderTop: 'border-t-[#0B1F3A]', moduleId: 'invoices' },
];

type DateWindow = 'all' | 'today' | '7days' | '30days' | 'custom';

const toLocalDateInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const PipelineModule: React.FC<{
  onNavigateModule: (m: ModuleId) => void;
}> = ({ onNavigateModule }) => {
  const {
    state,
    activeUser,
    systemSettings,
    hasModulePerm,
    fieldAccess,
    formatAmount,
    addTimelineEntry,
    toggleTimelineTask,
    addCustomStage,
    addCustomProcess,
    updateCustomProcess,
    deleteCustomProcess,
  } = useCRM();

  const perm = hasModulePerm('pipeline');
  const priceAccess = fieldAccess('unitPrice');
  const isSystemAdmin =
    hasModulePerm('settings').edit &&
    hasModulePerm('org').edit &&
    hasModulePerm('audit').view &&
    perm.approve;

  const [viewMode, setViewMode] = useState<'kanban' | 'list'>('kanban');
  const [search, setSearch] = useState('');
  const [dateWindow, setDateWindow] = useState<DateWindow>('all');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [selectedCard, setSelectedCard] = useState<PipelineCard | null>(null);
  const [composerTab, setComposerTab] = useState<'comment' | 'task'>('comment');

  React.useEffect(() => {
    if (!selectedCard) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCard(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedCard]);
  const [composerText, setComposerText] = useState('');
  const [taskDue, setTaskDue] = useState(() => {
    const date = new Date();
    date.setDate(date.getDate() + 3);
    return toLocalDateInputValue(date);
  });

  // User-extensible Stage & Process modal state (starts empty by default)
  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [newStageName, setNewStageName] = useState('');
  const [procModalOpen, setProcModalOpen] = useState(false);
  const [newProcTitle, setNewProcTitle] = useState('');
  const [newProcStage, setNewProcStage] = useState('');
  const [newProcCustId, setNewProcCustId] = useState('');
  const [newProcOwner, setNewProcOwner] = useState('');
  const [newProcDate, setNewProcDate] = useState('');
  const [newProcNotes, setNewProcNotes] = useState('');

  // Zero-Leakage: only show stages the user is permitted to view + custom user stages
  const visibleStages = useMemo(() => {
    const allowedDefaults = DEFAULT_STAGES.filter((s) => hasModulePerm(s.moduleId).view);
    const customMapped = state.customStages.map((cs) => ({
      ...cs,
      moduleId: 'pipeline' as ModuleId,
    }));
    return [...allowedDefaults, ...customMapped];
  }, [hasModulePerm, state.customStages]);

  const cards = useMemo<PipelineCard[]>(() => {
    const getCust = (cid: string) => state.customers.find((c) => c.id === cid);
    const resolveUserName = (codeOrName?: string) => {
      if (!codeOrName) return 'Atanmadı';
      const found = state.users.find(
        (u) =>
          (u.salesRepCode && u.salesRepCode.toLowerCase() === codeOrName.toLowerCase()) ||
          u.name.toLocaleLowerCase('tr-TR') === codeOrName.toLocaleLowerCase('tr-TR')
      );
      return found ? found.name : codeOrName;
    };
    const normStr = (s?: string) =>
      String(s || '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLocaleLowerCase('tr-TR');

    const list: PipelineCard[] = [];

    for (const q of state.quotes) {
      const c = getCust(q.customerId);
      const resolvedOwner = resolveUserName(q.salesRepCode);
      list.push({
        id: q.id,
        stage: 'quote',
        targetModule: 'quotes',
        docNo: `${q.quoteNo} (Rev.${q.revisionNo})`,
        customerId: q.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `${q.items.length} Kalem • ${q.projectCode}`,
        status: q.status,
        amountTRY: calcLineTotals(q.items, systemSettings.exchangeRates).grandTotal,
        date: q.issueDate,
        ownerName: resolvedOwner,
        ownerCode: q.salesRepCode,
        meta: [
          { label: 'Sorumluluk Merkezi', value: q.responsibilityCenter },
          { label: 'Plasiyer', value: q.salesRepCode },
          { label: 'Geçerlilik', value: q.validUntil },
        ],
      });
    }

    for (const o of state.orders) {
      const c = getCust(o.customerId);
      const totalQty = o.items.reduce((s, i) => s + i.quantity, 0);
      const delivQty = o.items.reduce((s, i) => s + (i.deliveredQty ?? 0), 0);
      const resolvedOwner = resolveUserName(o.salesRepCode);
      list.push({
        id: o.id,
        stage: 'order',
        targetModule: 'orders',
        docNo: o.orderNo,
        customerId: o.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `${o.warehouse} • Sevk: ${delivQty}/${totalQty}`,
        status: o.status,
        amountTRY: calcLineTotals(o.items, systemSettings.exchangeRates).grandTotal,
        date: o.orderDate,
        ownerName: resolvedOwner,
        ownerCode: o.salesRepCode,
        meta: [
          { label: 'Sipariş Cinsi', value: o.orderType },
          { label: 'Depo', value: o.warehouse },
          { label: 'Teslim Tarihi', value: o.deliveryDate },
        ],
      });
    }

    for (const p of state.preparations) {
      const c = getCust(p.customerId);
      const qcDone = Object.values(p.qcChecklist).filter(Boolean).length;
      list.push({
        id: p.id,
        stage: 'preparation',
        targetModule: 'preparation',
        docNo: p.formNo,
        customerId: p.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `Kalite Kontrol: ${qcDone}/5 • ${p.targetWarehouse}`,
        status: p.status,
        amountTRY: calcLineTotals(p.items, systemSettings.exchangeRates).grandTotal,
        date: p.targetDate,
        ownerName: p.assignedTo
          ? p.assignedTo
          : p.teamLeadUserId
            ? resolveUserName(p.teamLeadUserId)
            : 'Ürün Hazırlık sorumlusu atanmadı',
        ownerCode: p.salesRepCode,
        assignedUserIds: p.assignedToUserId
          ? [p.assignedToUserId]
          : p.teamLeadUserId
            ? [p.teamLeadUserId]
            : undefined,
        ownerDepartmentId: p.ownerDepartmentId,
        meta: [
          { label: 'Proje', value: p.projectCode },
          { label: 'Depo Transfer', value: `${p.sourceWarehouse} → ${p.targetWarehouse}` },
          { label: 'Hedef Tarih', value: p.targetDate },
        ],
      });
    }

    for (const s of state.shipments) {
      const c = getCust(s.customerId);
      const logUser = state.users.find((u) => u.departmentId === s.ownerDepartmentId);
      list.push({
        id: s.id,
        stage: 'shipment',
        targetModule: 'shipment',
        docNo: s.shipmentNo,
        customerId: s.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `${s.waybillNo} • ${s.vehiclePlate}`,
        status: s.status,
        amountTRY: calcLineTotals(s.items, systemSettings.exchangeRates).grandTotal,
        date: s.dispatchDate,
        ownerName: logUser?.name ?? 'Depo & Lojistik',
        ownerDepartmentId: s.ownerDepartmentId,
        meta: [
          { label: 'İrsaliye No', value: s.waybillNo },
          { label: 'Nakliye', value: s.carrier },
          { label: 'Çıkış Deposu', value: s.sourceWarehouse },
        ],
      });
    }

    for (const st of state.startups) {
      const c = st.customerId ? getCust(st.customerId) : undefined;
      list.push({
        id: st.id,
        stage: 'startup',
        targetModule: 'startup',
        docNo: st.startupNo,
        customerId: st.customerId ?? '',
        customerName: c?.name ?? st.externalCustomerName ?? 'Harici Müşteri',
        customerCode: c?.code ?? 'DIŞ-PORTAL',
        subtitle: `${st.serviceMovement} • ${st.serialNumbers.length} Cihaz`,
        status: st.status,
        amountTRY: 0,
        date: st.commissionDate,
        ownerName: resolveUserName(st.engineerName),
        meta: [
          { label: 'Servis Hareketi', value: st.serviceMovement },
          { label: 'Garanti Bitiş', value: st.warrantyEndDate },
          { label: 'Müşteri Yetkili', value: st.customerSignatory || 'Bekliyor' },
        ],
      });
    }

    for (const mq of state.maintenanceQuotes) {
      const c = getCust(mq.customerId);
      const resolvedOwner = resolveUserName(c?.salesRepCode);
      list.push({
        id: mq.id,
        stage: 'maintenance',
        targetModule: 'maintenance',
        docNo: mq.quoteNo,
        customerId: mq.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `${mq.slaTier} SLA • +${mq.extensionYears} Yıl`,
        status: mq.status,
        amountTRY: calcLineTotals(mq.items, systemSettings.exchangeRates).grandTotal,
        date: mq.nextMaintenanceDate,
        ownerName: resolvedOwner,
        ownerCode: c?.salesRepCode,
        meta: [
          { label: 'SLA Paketi', value: mq.slaTier },
          { label: 'Kapsam', value: mq.type },
          { label: 'Sonraki Bakım', value: mq.nextMaintenanceDate },
        ],
      });
    }

    for (const inv of state.invoices) {
      const c = getCust(inv.customerId);
      const finUser = state.users.find((u) => u.departmentId === inv.ownerDepartmentId);
      list.push({
        id: inv.id,
        stage: 'invoice',
        targetModule: 'invoices',
        docNo: inv.invoiceNo,
        customerId: inv.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: `${inv.invoiceType} • ${inv.sourceRef}`,
        status: inv.status,
        amountTRY: inv.grandTotal,
        date: inv.issueDate,
        ownerName: finUser?.name ?? 'Finans & Muhasebe',
        ownerDepartmentId: inv.ownerDepartmentId,
        meta: [
          { label: 'e-Fatura Tipi', value: inv.eInvoiceType },
          { label: 'Vade Tarihi', value: inv.dueDate },
          { label: 'Sorumluluk Merkezi', value: inv.responsibilityCenter },
        ],
      });
    }

    for (const cp of state.customProcesses) {
      const c = getCust(cp.customerId);
      list.push({
        id: cp.id,
        stage: cp.stageId,
        targetModule: 'pipeline',
        docNo: cp.docNo,
        customerId: cp.customerId,
        customerName: c?.name ?? '',
        customerCode: c?.code ?? '',
        subtitle: cp.title,
        status: cp.status,
        amountTRY: cp.amountTRY,
        date: cp.dueDate,
        ownerName: resolveUserName(cp.ownerName),
        meta: [
          { label: 'Süreç Başlığı', value: cp.title },
          { label: 'Hedef Tarih', value: cp.dueDate },
          { label: 'Açıklama', value: cp.notes || '—' },
        ],
      });
    }

    const allowedIds = new Set(visibleStages.map((s) => s.id));
    const activeName = normStr(activeUser.name);
    const activeCode = normStr(activeUser.salesRepCode);
    const openTaskEntityIds = new Set(
      state.timeline
        .filter(
          (entry) =>
            entry.type === 'task' &&
            !entry.completed &&
            entry.assignedToUserId === activeUser.id
        )
        .map((entry) => entry.entityId)
    );
    const hasNextStageRecord = (item: PipelineCard) => {
      if (item.stage === 'quote') {
        const quote = state.quotes.find((entry) => entry.id === item.id);
        return Boolean(
          quote &&
            state.orders.some(
              (order) =>
                (order.quoteRef === quote.quoteNo ||
                  order.quoteRef?.startsWith(`${quote.quoteNo} (`)) &&
                order.status !== 'İptal Edildi'
            )
        );
      }
      if (item.stage === 'order') {
        const order = state.orders.find((entry) => entry.id === item.id);
        if (!order || order.items.length === 0) return false;
        const linkedPreparations = state.preparations.filter(
          (form) => form.orderRef === order.orderNo
        );
        if (linkedPreparations.length === 0) return false;
        const preparedQuantityByItem = new Map<string, number>();
        linkedPreparations.forEach((form) => {
          form.items.forEach((preparedItem) => {
            preparedQuantityByItem.set(
              preparedItem.id,
              (preparedQuantityByItem.get(preparedItem.id) ?? 0) + preparedItem.quantity
            );
          });
        });
        return order.items.every(
          (orderItem) =>
            orderItem.quantity <=
            (orderItem.deliveredQty ?? 0) +
              (preparedQuantityByItem.get(orderItem.id) ?? 0)
        );
      }
      if (item.stage === 'preparation') {
        return state.shipments.some((shipment) => shipment.preparationFormId === item.id);
      }
      if (item.stage === 'shipment') {
        return state.startups.some((startup) => startup.shipmentId === item.id);
      }
      if (item.stage === 'startup') {
        return state.maintenanceQuotes.some((quote) => quote.startupFormId === item.id);
      }
      if (item.stage === 'maintenance') {
        const quote = state.maintenanceQuotes.find((entry) => entry.id === item.id);
        return Boolean(
          quote &&
            state.invoices.some(
              (invoice) =>
                invoice.sourceType === 'Bakım / Garanti' &&
                invoice.sourceRef === quote.quoteNo
            )
        );
      }
      return false;
    };
    const isAwaitingAction = (item: PipelineCard) => {
      const status = normStr(item.status);
      if (hasNextStageRecord(item)) return false;

      switch (item.stage) {
        case 'quote':
          if (status === 'onay bekliyor') return hasModulePerm('quotes').approve;
          return status === 'hazırlanıyor' || status === 'onaylandı';
        case 'order':
          if (status === 'onay bekliyor') return hasModulePerm('orders').approve;
          return (
            status === 'hazırlanıyor' ||
            status === 'onaylandı' ||
            status === 'kısmi sevk edildi'
          );
        case 'preparation':
          return (
            status === 'planlandı' ||
            status === 'hazırlanıyor' ||
            status === 'kalite kontrolde' ||
            status === 'sevke hazır'
          );
        case 'shipment':
          return status === 'sevk bekliyor' || status === 'yolda';
        case 'startup':
          return ![
            'tamamlandı',
            'arıza tamamlandı',
            'bakım yapıldı',
            'akü değişimi tamamlandı',
          ].includes(status);
        case 'maintenance':
          return status === 'taslak' || status === 'onaylandı';
        case 'invoice':
          return status !== 'ödendi';
        default:
          return status === 'açık' || status === 'devam ediyor';
      }
    };
    const isRelatedToActiveUser = (item: PipelineCard) => {
      if (
        (item.stage === 'quote' || item.stage === 'order') &&
        normStr(item.status) === 'onay bekliyor'
      ) {
        return hasModulePerm(item.targetModule).approve;
      }
      if (openTaskEntityIds.has(item.id)) return true;
      if (item.assignedUserIds?.length) {
        return item.assignedUserIds.includes(activeUser.id);
      }

      const ownerName = normStr(item.ownerName);
      const ownerCode = normStr(item.ownerCode);
      return (
        (activeName && ownerName === activeName) ||
        (activeCode && ownerCode === activeCode) ||
        (item.ownerDepartmentId && item.ownerDepartmentId === activeUser.departmentId)
      );
    };

    return list.filter((item) => {
      if (!allowedIds.has(item.stage)) return false;
      return (
        isAwaitingAction(item) &&
        (isSystemAdmin || isRelatedToActiveUser(item))
      );
    });
  }, [state, visibleStages, activeUser, hasModulePerm, isSystemAdmin]);

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Süreç Hattı (Kanban)" />;
  }

  const dateRange = useMemo(() => {
    if (dateWindow === 'all') return { start: '', end: '', error: '' };
    if (dateWindow === 'custom') {
      if (!customDateStart || !customDateEnd) {
        return { start: '', end: '', error: 'Özel aralık için başlangıç ve bitiş tarihlerini seçin.' };
      }
      if (customDateStart > customDateEnd) {
        return { start: '', end: '', error: 'Başlangıç tarihi bitiş tarihinden sonra olamaz.' };
      }
      return { start: customDateStart, end: customDateEnd, error: '' };
    }

    const end = new Date();
    const start = new Date(end);
    const days = dateWindow === 'today' ? 1 : dateWindow === '7days' ? 7 : 30;
    start.setDate(start.getDate() - days + 1);
    return {
      start: toLocalDateInputValue(start),
      end: toLocalDateInputValue(end),
      error: '',
    };
  }, [dateWindow, customDateStart, customDateEnd]);

  const filteredCards = cards.filter((card) => {
    if (dateRange.error) return false;
    if (dateWindow !== 'all') {
      const cardDate = card.date.slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cardDate)) return false;
      if (cardDate < dateRange.start || cardDate > dateRange.end) return false;
    }
    if (!search.trim()) return true;
    const query = search.toLocaleLowerCase('tr-TR');
    return (
      card.docNo.toLocaleLowerCase('tr-TR').includes(query) ||
      card.customerName.toLocaleLowerCase('tr-TR').includes(query) ||
      card.subtitle.toLocaleLowerCase('tr-TR').includes(query)
    );
  });

  const handleAddTimeline = (e: React.FormEvent) => {
    e.preventDefault();
    if (!perm.edit || !selectedCard || !composerText.trim()) return;
    addTimelineEntry({
      entityId: selectedCard.id,
      type: composerTab,
      content: composerText.trim(),
      dueDate: composerTab === 'task' ? taskDue : undefined,
      completed: composerTab === 'task' ? false : undefined,
    });
    setComposerText('');
  };

  const selectedTimeline = selectedCard
    ? state.timeline.filter((t) => t.entityId === selectedCard.id)
    : [];
  const plannedTasks = selectedTimeline.filter((t) => t.type === 'task' && !t.completed);

  return (
    <div>
      <PageHeader
        title="İş Takip Panosu"
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-md border border-slate-200 bg-white p-0.5">
              <button
                onClick={() => setViewMode('kanban')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold ${
                  viewMode === 'kanban'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Kanban className="w-3.5 h-3.5" />
                Kanban
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold ${
                  viewMode === 'list'
                    ? 'bg-[#0B1F3A] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Liste
              </button>
            </div>

            {perm.create && (
              <>
                <button
                  onClick={() => {
                    setNewProcTitle('');
                    setNewProcCustId('');
                    setNewProcStage('');
                    setNewProcOwner('');
                    setNewProcDate('');
                    setNewProcNotes('');
                    setProcModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Yeni Süreç / İş Ata
                </button>
                <button
                  onClick={() => setStageModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  <Plus className="w-3.5 h-3.5 text-[#0056A4]" />
                  Aşama Ekle
                </button>
              </>
            )}

            {hasModulePerm('automation').view && (
              <button
                onClick={() => onNavigateModule('automation')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-blue-200 bg-blue-50 text-[#0056A4] text-xs font-semibold hover:bg-blue-100"
              >
                <Bot className="w-4 h-4" />
                Otomasyon Robotları
              </button>
            )}
          </div>
        }
      />

      {/* Search, date window, and current-user action filters */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Belge no, cari adı veya proje ara..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-md focus:outline-none focus:border-[#0056A4]"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label htmlFor="pipeline-date-window" className="font-semibold text-slate-600">
            Tarih
          </label>
          <select
            id="pipeline-date-window"
            value={dateWindow}
            onChange={(event) => {
              const value = event.target.value;
              if (value === 'all' || value === 'today' || value === '7days' || value === '30days' || value === 'custom') {
                setDateWindow(value);
              }
            }}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 focus:border-[#0056A4] focus:outline-none"
          >
            <option value="all">Tüm tarihler</option>
            <option value="today">Bugün</option>
            <option value="7days">Son 7 gün</option>
            <option value="30days">Son 30 gün</option>
            <option value="custom">Özel aralık</option>
          </select>
          {dateWindow === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <label htmlFor="pipeline-date-start" className="sr-only">Başlangıç tarihi</label>
              <input
                id="pipeline-date-start"
                type="date"
                value={customDateStart}
                onChange={(event) => setCustomDateStart(event.target.value)}
                className="rounded-md border border-slate-200 px-2 py-1.5 text-xs"
              />
              <span className="text-slate-400">–</span>
              <label htmlFor="pipeline-date-end" className="sr-only">Bitiş tarihi</label>
              <input
                id="pipeline-date-end"
                type="date"
                value={customDateEnd}
                onChange={(event) => setCustomDateEnd(event.target.value)}
                className="rounded-md border border-slate-200 px-2 py-1.5 text-xs"
              />
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
            <User className="w-3 h-3" />
            {isSystemAdmin
              ? 'Tüm Aksiyon Bekleyen Süreçler'
              : 'Size Atanmış, Aksiyon Bekleyen İşler'}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-[#0056A4] font-semibold">
            Açık İş: {filteredCards.length}
          </span>
        </div>
      </div>
      {dateRange.error && (
        <p role="status" className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          {dateRange.error}
        </p>
      )}

      {/* KANBAN VIEW */}
      {viewMode === 'kanban' ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {visibleStages.map((stage) => {
            const stageCards = filteredCards.filter((c) => c.stage === stage.id);
            const stageSum = stageCards.reduce((s, c) => s + c.amountTRY, 0);
            return (
              <div
                key={stage.id}
                className="w-64 shrink-0 bg-slate-100/80 border border-slate-200 rounded-lg flex flex-col max-h-[70vh]"
              >
                {/* Stage Header */}
                <div
                  className={`p-3 bg-white rounded-t-lg border-b border-slate-200 border-t-4 ${stage.borderTop}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {stage.label}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px] font-bold tabular-nums">
                      {stageCards.length}
                    </span>
                  </div>
                  {priceAccess !== 'hidden' && stageSum > 0 && (
                    <div className="text-xs font-semibold text-slate-500 mt-1 tabular-nums">
                      {formatAmount(stageSum)}
                    </div>
                  )}
                </div>

                {/* Cards */}
                <div className="p-2 space-y-2 overflow-y-auto flex-1">
                  {stageCards.map((card) => (
                    <button
                      key={card.id}
                      onClick={() => setSelectedCard(card)}
                      className="w-full text-left bg-white border border-slate-200 rounded-md p-3 shadow-2xs hover:border-[#0056A4] hover:shadow-xs transition-all"
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="font-mono text-[11px] font-bold text-[#0056A4] truncate">
                          {card.docNo}
                        </span>
                        <StatusBadge status={card.status} />
                      </div>
                      <div className="text-xs font-semibold text-slate-900 line-clamp-2">
                        {card.customerName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-1 truncate">
                        {card.subtitle}
                      </div>
                      <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-100 text-[11px]">
                        <span className="text-slate-500 flex items-center gap-1 truncate">
                          <User className="w-3 h-3" />
                          {card.ownerName}
                        </span>
                        {priceAccess !== 'hidden' && card.amountTRY > 0 && (
                          <span className="font-bold text-slate-800 tabular-nums">
                            {formatAmount(card.amountTRY)}
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                  {stageCards.length === 0 && (
                    <div className="text-center py-6 text-[11px] text-slate-400">
                      Kayıt bulunmuyor
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* LIST VIEW */
        <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500 font-semibold">
                  <th className="py-3 px-4">Aşama</th>
                  <th className="py-3 px-4">Belge No</th>
                  <th className="py-3 px-4">Cari</th>
                  <th className="py-3 px-4">Özet</th>
                  {priceAccess !== 'hidden' && <th className="py-3 px-4 text-right">Tutar</th>}
                  <th className="py-3 px-4">Durum</th>
                  <th className="py-3 px-4 text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCards.map((c) => {
                  const st = visibleStages.find((s) => s.id === c.stage);
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/80">
                      <td className="py-3 px-4 whitespace-nowrap font-semibold text-slate-700">
                        {st?.label}
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-[#0056A4] whitespace-nowrap">
                        {c.docNo}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{c.customerName}</td>
                      <td className="py-3 px-4 text-slate-600">{c.subtitle}</td>
                      {priceAccess !== 'hidden' && (
                        <td className="py-3 px-4 text-right font-semibold tabular-nums whitespace-nowrap">
                          {c.amountTRY > 0 ? formatAmount(c.amountTRY) : '—'}
                        </td>
                      )}
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={c.status} />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          onClick={() => setSelectedCard(c)}
                          className="text-[#0056A4] font-semibold hover:underline"
                        >
                          Kartı Aç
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

      {/* BITRIX24 SLIDE-OVER RECORD DRAWER (42% / 58% Split + Chevron Bar + Timeline) */}
      {selectedCard && (
        <div
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedCard(null);
          }}
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/45 backdrop-blur-[1px]"
        >
          <div className="bg-[#f4f6f9] w-full max-w-5xl h-full shadow-2xl flex flex-col border-l border-slate-300 animate-in slide-in-from-right duration-200">
            {/* Top Drawer Header + Chevron Stage Bar */}
            <div className="bg-white border-b border-slate-200 px-6 py-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-bold text-[#0056A4]">
                      {selectedCard.docNo}
                    </span>
                    <StatusBadge status={selectedCard.status} />
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-1">
                    {selectedCard.customerName}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const target = selectedCard.targetModule;
                      setSelectedCard(null);
                      onNavigateModule(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0056A4] text-white text-xs font-semibold hover:bg-[#004485]"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Modülde Aç & İşlem Yap
                  </button>
                  <button
                    onClick={() => setSelectedCard(null)}
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Chevron Stage Progression Bar (clickable for custom Kanban tasks) */}
              <div className="flex gap-1 mt-4 overflow-x-auto">
                {visibleStages.map((st, idx) => {
                  const activeIdx = visibleStages.findIndex((s) => s.id === selectedCard.stage);
                  const isPast = idx < activeIdx;
                  const isCurrent = idx === activeIdx;
                  const customItem = state.customProcesses.find((cp) => cp.id === selectedCard.id);
                  const canMove = Boolean(customItem && perm.edit);
                  return (
                    <button
                      key={st.id}
                      type="button"
                      disabled={!canMove}
                      onClick={() => {
                        if (!customItem) return;
                        const updated = { ...customItem, stageId: st.id };
                        updateCustomProcess(updated);
                        setSelectedCard({ ...selectedCard, stage: st.id });
                      }}
                      title={canMove ? `Aşamayı "${st.label}" olarak değiştir` : st.label}
                      className={`flex-1 min-w-[90px] px-2 py-1.5 rounded text-[10px] font-semibold text-center truncate border transition-colors ${
                        isCurrent
                          ? `${st.color} text-white border-transparent shadow-xs`
                          : isPast
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                      } ${canMove ? 'cursor-pointer hover:opacity-90' : 'cursor-default'}`}
                    >
                      {st.label}
                    </button>
                  );
                })}
              </div>

              {/* Inline Management Bar for Custom Kanban Processes */}
              {(() => {
                const customItem = state.customProcesses.find((cp) => cp.id === selectedCard.id);
                if (!customItem || !perm.edit) return null;
                return (
                  <div className="mt-3 pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold uppercase text-slate-500">Durum:</span>
                      {['Açık', 'Devam Ediyor', 'Tamamlandı', 'İptal'].map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            const updated = { ...customItem, status: st };
                            updateCustomProcess(updated);
                            setSelectedCard({ ...selectedCard, status: st });
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            customItem.status === st
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="w-52">
                        <UserSelect
                          value={customItem.ownerName}
                          onChange={(val) => {
                            if (!val) return;
                            const updated = { ...customItem, ownerName: val };
                            updateCustomProcess(updated);
                            setSelectedCard({ ...selectedCard, ownerName: val });
                          }}
                          placeholder="Sorumlu değiştir..."
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`"${customItem.title}" sürecini silmek istediğinize emin misiniz?`)) {
                            deleteCustomProcess(customItem.id);
                            setSelectedCard(null);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded border border-red-200 bg-red-50 text-red-700 text-[11px] font-semibold hover:bg-red-100"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* 42% / 58% Split Body */}
            <div className="flex-1 overflow-y-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* LEFT 42% (5 cols): Structured Info Cards */}
              <div className="lg:col-span-5 space-y-4 text-xs">
                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
                    Kayıt Hakkında
                  </div>
                  {priceAccess !== 'hidden' && selectedCard.amountTRY > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tutar ({state.displayCurrency}):</span>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatAmount(selectedCard.amountTRY)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">Mikro Cari Kodu:</span>
                    <span className="font-mono font-semibold text-slate-800">
                      {selectedCard.customerCode}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Tarih:</span>
                    <span className="tabular-nums text-slate-800">{selectedCard.date}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Sorumlu Kişi:</span>
                    <span className="font-semibold text-slate-900">{selectedCard.ownerName}</span>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 pb-2">
                    Mikro ERP & Operasyon Alanları
                  </div>
                  {selectedCard.meta.map((m) => (
                    <div key={m.label} className="flex justify-between gap-2">
                      <span className="text-slate-500">{m.label}:</span>
                      <span className="font-medium text-slate-800 text-right">{m.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* RIGHT 58% (7 cols): Activity Composer + Timeline */}
              <div className="lg:col-span-7 space-y-4 text-xs">
                {/* Composer */}
                {perm.edit && (
                <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
                  <div className="flex border-b border-slate-200 bg-slate-50 px-3 pt-2 gap-1">
                    <button
                      onClick={() => setComposerTab('comment')}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 ${
                        composerTab === 'comment'
                          ? 'border-[#0056A4] text-[#0056A4] bg-white rounded-t'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      Yorum Ekle
                    </button>
                    <button
                      onClick={() => setComposerTab('task')}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold border-b-2 ${
                        composerTab === 'task'
                          ? 'border-[#0056A4] text-[#0056A4] bg-white rounded-t'
                          : 'border-transparent text-slate-500'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      Görev / Etkinlik Planla
                    </button>
                  </div>
                  <form onSubmit={handleAddTimeline} className="p-3.5 space-y-2.5">
                    <textarea
                      rows={2}
                      value={composerText}
                      onChange={(e) => setComposerText(e.target.value)}
                      placeholder={
                        composerTab === 'comment'
                          ? 'Ekip içi not veya müşteri görüşme özeti yazın...'
                          : 'Bir sonraki adım veya takip görevini planlayın...'
                      }
                      className="w-full border border-slate-200 rounded-md p-2.5 text-xs focus:outline-none focus:border-[#0056A4]"
                    />
                    <div className="flex items-center justify-between gap-2">
                      {composerTab === 'task' ? (
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500">Son Tarih:</span>
                          <input
                            type="date"
                            value={taskDue}
                            onChange={(e) => setTaskDue(e.target.value)}
                            className="border border-slate-200 rounded px-2 py-1 text-xs"
                          />
                        </div>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          Zaman çizelgesine anında kaydedilir
                        </span>
                      )}
                      <button
                        type="submit"
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Kaydet
                      </button>
                    </div>
                  </form>
                </div>
                )}

                {/* Pinned Yapılacaklar */}
                {plannedTasks.length > 0 && (
                  <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3.5 space-y-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
                      Planlanan Yapılacaklar ({plannedTasks.length})
                    </div>
                    {plannedTasks.map((t) => (
                      <button
                        key={t.id}
                        disabled={!perm.edit}
                        onClick={() => perm.edit && toggleTimelineTask(t.id)}
                        className="w-full flex items-start gap-2.5 text-left bg-white border border-amber-200/80 rounded p-2.5 hover:bg-amber-50/40 disabled:opacity-60"
                      >
                        <Square className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <div className="font-medium text-slate-900">{t.content}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {t.authorName} • Son Tarih: <strong>{t.dueDate}</strong>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {/* Chronological Timeline */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Zaman Çizelgesi & Aktivite Akışı
                  </div>
                  {selectedTimeline.length === 0 ? (
                    <div className="bg-white border border-dashed border-slate-300 rounded-lg p-6 text-center text-slate-400">
                      Bu kayıt için henüz yorum veya etkinlik bulunmuyor. Yukarıdan ilk aktiviteyi
                      ekleyebilirsiniz.
                    </div>
                  ) : (
                    selectedTimeline.map((entry) => (
                      <div
                        key={entry.id}
                        className="bg-white border border-slate-200 rounded-lg p-3.5 shadow-2xs flex items-start gap-3"
                      >
                        <div
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                            entry.type === 'system'
                              ? 'bg-blue-100 text-[#0056A4]'
                              : entry.type === 'task'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#0B1F3A] text-white'
                          }`}
                        >
                          {entry.authorInitials}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-900">
                              {entry.authorName}
                            </span>
                            <span className="text-[10px] text-slate-400 tabular-nums">
                              {entry.createdAt}
                            </span>
                          </div>
                          <p
                            className={`text-slate-700 mt-1 ${
                              entry.completed ? 'line-through text-slate-400' : ''
                            }`}
                          >
                            {entry.content}
                          </p>
                          {entry.type === 'task' && perm.edit && (
                            <button
                              onClick={() => toggleTimelineTask(entry.id)}
                              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 hover:underline"
                            >
                              {entry.completed ? (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" /> Tamamlandı
                                </>
                              ) : (
                                <>
                                  <CheckSquare className="w-3.5 h-3.5" /> Tamamlandı Olarak İşaretle
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Add Custom Stage Modal */}
      <Modal
        open={stageModalOpen}
        onClose={() => setStageModalOpen(false)}
        title="Yeni Süreç Aşaması (Kanban Sütunu) Ekle"
        subtitle="Sisteminizi ihtiyacınıza göre genişletin (örn. Keşif / Etüt, İhracat Gümrük, Akü Değişimi)"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newStageName.trim()) return;
            addCustomStage({
              id: `custom-stage-${Date.now()}`,
              label: newStageName.trim(),
              color: 'bg-violet-600',
              borderTop: 'border-t-violet-600',
            });
            setNewStageName('');
            setStageModalOpen(false);
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Aşama / Sütun Adı</label>
            <input
              type="text"
              required
              placeholder="Örn: 8. Saha Keşif & Etüt"
              value={newStageName}
              onChange={(e) => setNewStageName(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStageModalOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Aşamayı Ekle
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Custom Process Record Modal */}
      <Modal
        open={procModalOpen}
        onClose={() => setProcModalOpen(false)}
        title="Yeni Süreç Kaydı Ekle"
        subtitle="Arama, Ziyaret, Keşif, Numune veya özel operasyon sürecini doğrudan hatta ekleyin"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newProcTitle.trim() || !newProcStage || !newProcOwner) {
              window.alert('Lütfen Süreç Başlığı, Aşama ve Atanan Sorumlu alanlarını doldurunuz.');
              return;
            }
            addCustomProcess({
              id: `cp-${Date.now()}`,
              stageId: newProcStage,
              docNo: `SRC-2026-0${10 + state.customProcesses.length}`,
              title: newProcTitle.trim(),
              customerId: newProcCustId,
              ownerName: newProcOwner,
              amountTRY: 0,
              status: 'Açık',
              dueDate: newProcDate || new Date().toISOString().slice(0, 10),
              notes: newProcNotes.trim(),
            });
            setNewProcTitle('');
            setNewProcCustId('');
            setNewProcStage('');
            setNewProcOwner('');
            setNewProcDate('');
            setNewProcNotes('');
            setProcModalOpen(false);
          }}
          className="space-y-4 text-xs"
        >
          <div>
            <label className="block font-medium text-slate-700 mb-1">Süreç Başlığı / İş Tanımı *</label>
            <input
              type="text"
              required
              placeholder="Örn: Veri Merkezi UPS Keşfi / Teklif Hazırlama"
              value={newProcTitle}
              onChange={(e) => setNewProcTitle(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Atanan Sorumlu Kullanıcı * (Yazdıkça öneri gelir)
            </label>
            <UserSelect
              value={newProcOwner}
              onChange={setNewProcOwner}
              placeholder="Sorumlu adı veya kodu yazın..."
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white text-xs"
            />
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">
              Cari (En az 3 harf yazın veya tablo ikonundan seçin)
            </label>
            <CustomerLookup
              customers={state.customers}
              value={newProcCustId}
              onChange={setNewProcCustId}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Hangi Aşamaya Eklensin? *</label>
              <select
                required
                value={newProcStage}
                onChange={(e) => setNewProcStage(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="">Aşama Seçiniz...</option>
                {visibleStages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Hedef Tarih</label>
              <input
                type="date"
                value={newProcDate}
                onChange={(e) => setNewProcDate(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-700 mb-1">Açıklama</label>
            <textarea
              rows={2}
              value={newProcNotes}
              onChange={(e) => setNewProcNotes(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setProcModalOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Süreci Ekle
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
