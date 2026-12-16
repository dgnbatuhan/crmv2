import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  ActorAttribution,
  AuditLogEntry,
  AutomationRule,
  CRMState,
  CustomProcessItem,
  CustomStage,
  Department,
  DeviceRecord,
  FieldAccess,
  FieldKey,
  Invoice,
  MaintenanceQuote,
  ModuleId,
  ModulePermission,
  Opportunity,
  OrderLineItem,
  PipelineStageId,
  PorkodSelectOption,
  PreparationForm,
  Product,
  Role,
  SalesOrder,
  SalesQuote,
  ShipmentRecord,
  StartupForm,
  SystemSettings,
  TimelineEntry,
  ToastMessage,
  User,
  WarehouseTransfer,
} from '../types/crm';
import { INITIAL_STATE } from '../data/seedData';
import {
  applyModulePermissionChange,
  calcLineTotals,
  canViewDepartmentRecord,
  getFieldAccess,
  getModulePermission,
  getVisibleDepartmentIds,
  wouldCreateDepartmentCycle,
} from '../utils/permissions';
import {
  CurrencyCode,
  DEFAULT_EXCHANGE_RATES,
  formatMoney,
  MIKRO_COMPANIES,
  MikroCompany,
  MikroWarehouse,
  WAREHOUSE_TO_PORKOD_CODE,
} from '../services/mikroErpAdapter';
import {
  canManagePreparationAssignment,
  getPreparationTeamMembers,
} from '../utils/preparationWorkflow';
import { addLocalDaysISO, addLocalMonthsISO, addLocalYearsISO, getLocalTodayISO } from '../utils/dateRange';
import {
  setAccessToken,
  bootstrapApi,
  customersApi,
  opportunitiesApi,
  quotesApi,
  ordersApi,
  devicesApi,
  invoicesApi,
  settingsApi,
  syncApi,
  getMe,
} from '../services/api';

const STORAGE_KEY = 'tuncmatik_crm_enterprise_v11';
const API_SYNC_KEY = 'tuncmatik_crm_api_synced';

interface CRMContextValue {
  state: CRMState;
  activeUser: User;
  baseUser: User;
  activeRole: Role | undefined;
  activeDepartment: Department | undefined;
  activeCompany: MikroCompany;
  visibleDepartmentIds: Set<string>;
  toasts: ToastMessage[];
  notify: (kind: ToastMessage['kind'], title: string, message?: string) => void;
  dismissToast: (id: string) => void;
  setActiveUser: (userId: string) => void;
  setActiveRole: (roleId?: string) => void;
  setActiveCompany: (companyId: string) => void;
  setDisplayCurrency: (currency: CurrencyCode) => void;
  syncWithMikro: () => Promise<{ ok: boolean; message: string }>;
  searchPorkod: <T = unknown>(
    entity: 'quotes' | 'orders' | 'customers' | 'addresses' | 'products' | 'startups',
    filters: Record<string, string | undefined>,
    limit?: number,
    offset?: number
  ) => Promise<{
    ok: boolean;
    items: T[];
    totalInDb: number;
    nextOffset: number;
    fromLive: boolean;
    message?: string;
  }>;
  getPorkodDocumentOptions: (document: 'quote' | 'order') => Promise<{
    ok: boolean;
    deliveryTypes: PorkodSelectOption[];
    salesReps: PorkodSelectOption[];
    message?: string;
  }>;
  mikroLiveConnected: boolean;
  mikroStatusText: string;
  updatePorkodCookie: (cookie: string) => Promise<{ ok: boolean; message: string }>;
  formatAmount: (amountTRY: number) => string;
  getCustomerOpenOrdersTRY: (customerId: string, excludeOrderId?: string) => number;
  resetDemoData: (emptySlate?: boolean) => void;
  hasModulePerm: (moduleId: ModuleId) => ModulePermission;
  fieldAccess: (field: FieldKey) => FieldAccess;
  canViewDept: (departmentId: string | undefined) => boolean;

  // Master Data & Porkod Parity Modules
  addCustomer: (customer: CRMState['customers'][number]) => Promise<void>;
  updateCustomer: (customer: CRMState['customers'][number]) => Promise<void>;
  addOpportunity: (opp: Opportunity) => Promise<void>;
  updateOpportunity: (opp: Opportunity) => Promise<void>;
  addDevice: (device: DeviceRecord) => Promise<void>;
  updateDevice: (device: DeviceRecord) => Promise<void>;
  addWarehouseTransfer: (transfer: WarehouseTransfer) => { ok: boolean; message: string };

  // Commercial (Porkod / Mikro ERP): Quotes & Orders
  addQuote: (quote: SalesQuote, skipPersist?: boolean) => Promise<SalesQuote>;
  updateQuote: (quote: SalesQuote) => Promise<SalesQuote>;
  addOrder: (order: SalesOrder, skipPersist?: boolean) => Promise<SalesOrder>;
  updateOrder: (order: SalesOrder) => Promise<SalesOrder>;
  decideApproval: (
    kind: 'quote' | 'order',
    id: string,
    decision: 'approve' | 'reject',
    reason: string
  ) => Promise<{ ok: boolean; message: string }>;
  deleteQuote: (id: string) => Promise<{ ok: boolean; message: string }>;
  deleteOrder: (id: string) => Promise<{ ok: boolean; message: string }>;
  callPorkodAction: (
    kind: 'quote' | 'order',
    action: 'approve' | 'cancel' | 'delete' | 'revise' | 'rollback' | 'delete-line' | 'convert-to-order',
    payload: Record<string, unknown>
  ) => Promise<{
    ok: boolean;
    message: string;
    newSeri?: string;
    newSira?: string;
  }>;

  // Operations & Billing
  addPreparation: (form: PreparationForm) => void;
  updatePreparation: (form: PreparationForm) => void;
  assignPreparationStaff: (
    preparationId: string,
    staffUserId: string
  ) => { ok: boolean; message: string };
  addShipment: (shipment: ShipmentRecord) => void;
  updateShipment: (shipment: ShipmentRecord) => void;
  addStartup: (startup: StartupForm, actorOverride?: ActorAttribution) => void;
  updateStartup: (startup: StartupForm) => void;
  addMaintenanceQuote: (quote: MaintenanceQuote) => void;
  updateMaintenanceQuote: (quote: MaintenanceQuote) => void;
  addInvoice: (invoice: Invoice) => Promise<{ ok: boolean; message: string }>;
  updateInvoice: (invoice: Invoice) => Promise<void>;

  // User-Extensible Processes & Stages
  addCustomStage: (stage: CustomStage) => void;
  addCustomProcess: (item: CustomProcessItem) => void;
  updateCustomProcess: (item: CustomProcessItem) => void;
  deleteCustomProcess: (id: string) => void;

  // Bitrix24 Timeline & Automation Robots
  addTimelineEntry: (
    entry: Omit<TimelineEntry, 'id' | 'createdAt' | 'authorName' | 'authorInitials'>,
    actorOverride?: ActorAttribution
  ) => void;
  toggleTimelineTask: (entryId: string) => void;
  markNotificationsRead: (notificationIds: string[]) => void;
  toggleAutomationRule: (ruleId: string) => void;
  addAutomationRule: (rule: Omit<AutomationRule, 'id'>) => void;

  // Organization & Permission actions
  updateDepartment: (dept: Department) => { ok: boolean; message: string };
  addDepartment: (dept: Department) => void;
  deleteDepartment: (departmentId: string) => { ok: boolean; message: string };
  addRole: (role: Role) => void;
  deleteRole: (roleId: string) => { ok: boolean; message: string };
  updateRoleModulePerm: (
    roleId: string,
    moduleId: ModuleId,
    key: keyof ModulePermission,
    value: boolean
  ) => void;
  updateRoleFieldPerm: (roleId: string, field: FieldKey, access: FieldAccess) => void;
  updateUserAssignment: (userId: string, departmentId: string, roleId: string) => void;
  addUser: (user: User) => void;
  updateUser: (user: User) => void;
  deleteUser: (userId: string) => void;

  // System Settings, Custom Fields & Document Templates
  systemSettings: SystemSettings;
  updateSystemSettings: (settings: SystemSettings) => void;
}

const CRMContext = createContext<CRMContextValue | null>(null);

function makeTimestamp(): string {
  const now = new Date();
  return `${now.toLocaleDateString('tr-TR')} ${now.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })}`;
}

function normalizePorkodErrorMessage(message: string): string {
  const htmlStart = message.search(/<(?:!doctype|html|body|div|span|table)\b/i);
  if (htmlStart >= 0) {
    const prefix = message.slice(0, htmlStart).replace(/\s+/g, ' ').trim();
    return prefix || 'Porkod HTML hata yanıtı verdi; ERP işlem durumu doğrulanamadı.';
  }
  return message.replace(/\s+/g, ' ').trim();
}

function normalizeProductWarehouseStock(product: Product): Product {
  const entries = Object.entries(product.warehouseStock || {});
  const totalInWarehouses = entries.reduce((acc, [, v]) => acc + (Number(v) || 0), 0);
  if (entries.length === 0 && product.stockQty > 0) {
    return {
      ...product,
      warehouseStock: { 'Merkez Depo': product.stockQty },
    };
  }
  if (entries.length > 0 && totalInWarehouses !== product.stockQty && product.porkodWarehouseDataAvailable !== false) {
    return {
      ...product,
      stockQty: totalInWarehouses,
    };
  }
  return product;
}

function adjustProductStock(
  products: Product[],
  productId: string,
  warehouse: MikroWarehouse,
  delta: number
): Product[] {
  if (!delta) return products;
  return products.map((rawProd) => {
    if (rawProd.id !== productId) return rawProd;
    const p = normalizeProductWarehouseStock(rawProd);
    const nextWh = { ...p.warehouseStock };
    if (delta < 0) {
      let remainingToDeduct = Math.abs(delta);
      const primaryAvail = nextWh[warehouse] ?? 0;
      const takePrimary = Math.min(primaryAvail, remainingToDeduct);
      nextWh[warehouse] = Math.max(0, primaryAvail - takePrimary);
      remainingToDeduct -= takePrimary;
      if (remainingToDeduct > 0 && warehouse !== 'Merkez Depo') {
        const centralAvail = nextWh['Merkez Depo'] ?? 0;
        const takeCentral = Math.min(centralAvail, remainingToDeduct);
        nextWh['Merkez Depo'] = Math.max(0, centralAvail - takeCentral);
        remainingToDeduct -= takeCentral;
      }
    } else {
      nextWh[warehouse] = (nextWh[warehouse] ?? 0) + delta;
    }
    const newTotal = Object.values(nextWh).reduce((acc, v) => acc + (Number(v) || 0), 0);
    return {
      ...p,
      warehouseStock: nextWh,
      stockQty: Math.max(0, newTotal),
    };
  });
}

function computeInvoiceReceivable(invoice: Invoice): number {
  if (invoice.status === 'Taslak') return 0;
  return Math.max(0, (Number(invoice.grandTotal) || 0) - (Number(invoice.paidAmount) || 0));
}

function mergeById<Item extends { id: string }>(existing: Item[], incoming: Item[]): Item[] {
  const records = new Map(existing.map((item) => [item.id, item]));
  for (const item of incoming) records.set(item.id, item);
  return Array.from(records.values());
}

function mergeSyncedRecords<
  Item extends { id: string; porkodSeri?: string; porkodSira?: string },
>(
  existing: Item[],
  pushed: Item[],
  failed: Item[],
  incoming: Item[],
  liveIdPrefix: string
): Item[] {
  const keyOf = (record: Item) =>
    record.porkodSeri && record.porkodSira
      ? `${record.porkodSeri}-${record.porkodSira}`
      : record.id;
  const protectedKeys = new Set([...pushed, ...failed].map(keyOf));
  const incomingKeys = new Set(incoming.map(keyOf));
  const retained = existing.filter((record) => {
    const key = keyOf(record);
    return (
      !protectedKeys.has(key) &&
      (!record.id.startsWith(liveIdPrefix) || !incomingKeys.has(key))
    );
  });
  const retainedKeys = new Set(retained.map(keyOf));
  return [
    ...pushed,
    ...failed,
    ...retained,
    ...incoming.filter(
      (record) => !protectedKeys.has(keyOf(record)) && !retainedKeys.has(keyOf(record))
    ),
  ];
}

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<CRMState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as CRMState;
        return {
          ...parsed,
          readNotificationsByUser: parsed.readNotificationsByUser ?? {},
          systemSettings: parsed.systemSettings ?? INITIAL_STATE.systemSettings,
        };
      }
    } catch {
      // ignore storage errors
    }
    return INITIAL_STATE;
  });
  const [mikroLiveConnected, setMikroLiveConnected] = useState(false);
  const [mikroStatusText, setMikroStatusText] = useState('Yerel Kurumsal Veri Modu');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (kind: ToastMessage['kind'], title: string, message?: string) => {
      const id = `tst-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      setToasts((prev) => [...prev.slice(-3), { id, kind, title, message }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4800);
    },
    []
  );

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  // Initialize from backend SQLite API if authenticated
  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('crm_access_token');
    if (!token) return;
    setAccessToken(token);
    const syncFromAPI = async () => {
      try {
        const [res, me] = await Promise.all([
          bootstrapApi.get(),
          getMe().catch(() => null),
        ]);
        if (!active || !res.ok || !res.data) return;
        const d = res.data;
        setState((prev) => {
          const nextUsers = d.users?.length ? d.users : prev.users;
          const matchedUser = me
            ? nextUsers.find((u: any) => u.id === me.id || u.email === me.email)
            : nextUsers.find((u: any) => u.id === prev.activeUserId) || nextUsers.find((u: any) => u.roleId === 'role-admin');
          return {
            ...prev,
            activeUserId: matchedUser ? matchedUser.id : prev.activeUserId,
            departments: d.departments?.length ? d.departments : prev.departments,
            roles: d.roles?.length ? d.roles : prev.roles,
            users: nextUsers,
          customers: Array.isArray(d.customers)
            ? d.customers.map((c: any) => ({ ...c, addresses: c.addresses || c.shippingAddresses || [] }))
            : prev.customers,
          products: Array.isArray(d.products) ? d.products : prev.products,
          opportunities: Array.isArray(d.opportunities) ? d.opportunities : prev.opportunities,
          quotes: Array.isArray(d.quotes) ? d.quotes : prev.quotes,
          orders: Array.isArray(d.orders) ? d.orders : prev.orders,
          devices: Array.isArray(d.devices) ? d.devices : prev.devices,
          invoices: Array.isArray(d.invoices) ? d.invoices : prev.invoices,
          warehouseTransfers: Array.isArray(d.warehouseTransfers) ? d.warehouseTransfers : prev.warehouseTransfers,
          preparations: Array.isArray(d.preparations) ? d.preparations : prev.preparations,
          shipments: Array.isArray(d.shipments) ? d.shipments : prev.shipments,
          startups: Array.isArray(d.startups) ? d.startups : prev.startups,
          maintenanceQuotes: Array.isArray(d.maintenanceQuotes) ? d.maintenanceQuotes : prev.maintenanceQuotes,
          timeline: Array.isArray(d.timeline) ? d.timeline : prev.timeline,
          automationRules: d.automationRules?.length ? d.automationRules : prev.automationRules,
          customStages: d.customStages?.length ? d.customStages : prev.customStages,
          customProcesses: Array.isArray(d.customProcesses) ? d.customProcesses : prev.customProcesses,
          auditLogs: Array.isArray(d.auditLogs) ? d.auditLogs : prev.auditLogs,
          systemSettings: d.systemSettings ? { ...prev.systemSettings, ...d.systemSettings } : prev.systemSettings,
          };
        });
        localStorage.setItem(API_SYNC_KEY, 'true');
      } catch {
        // API not available, keep local data
      }
    };
    syncFromAPI();
    return () => { active = false; };
  }, []);

  const baseUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) ?? state.users[0],
    [state.users, state.activeUserId]
  );

  // Authentic Role Tier Simulation:
  // When activeRoleOverrideId is set, align identity context with a representative user of that role
  // (or derive authentic supervisor/grade attributes from the simulated role) so team-lead assignments,
  // ownOnly report/calendar filters, and notifications work accurately for every tier.
  const activeUser = useMemo<User>(() => {
    const roleOverride = state.roles.find((role) => role.id === state.activeRoleOverrideId);
    if (!roleOverride) return baseUser;

    const dept = state.departments.find((d) => d.id === roleOverride.departmentId);
    const matchingUsers = state.users.filter((u) => u.roleId === roleOverride.id);
    const deptLeadMatch = matchingUsers.find((u) => u.id === dept?.supervisorUserId);
    const representative = deptLeadMatch ?? matchingUsers[0];

    const isRoleSupervisory =
      Boolean(
        roleOverride.modulePermissions.approvals?.approve ||
          roleOverride.modulePermissions.quotes?.approve ||
          roleOverride.modulePermissions.orders?.approve ||
          roleOverride.modulePermissions.preparation?.approve ||
          roleOverride.modulePermissions.shipment?.approve ||
          roleOverride.modulePermissions.startup?.approve ||
          roleOverride.modulePermissions.invoices?.approve
      ) || /yönetim|müdür|direktör|sorumlu|admin/i.test(roleOverride.name);

    if (representative) {
      return {
        ...representative,
        roleId: roleOverride.id,
        departmentId: roleOverride.departmentId,
        isSupervisor: representative.isSupervisor ?? isRoleSupervisory,
      };
    }

    return {
      ...baseUser,
      id: dept?.supervisorUserId && isRoleSupervisory ? dept.supervisorUserId : baseUser.id,
      roleId: roleOverride.id,
      departmentId: roleOverride.departmentId,
      title: `${roleOverride.name} (Simülasyon)`,
      gradeLevel: roleOverride.departmentId === 'dept-exec' ? 'L1' : isRoleSupervisory ? 'L2' : 'L3',
      isSupervisor: isRoleSupervisory,
    };
  }, [baseUser, state.activeRoleOverrideId, state.roles, state.users, state.departments]);

  const activeRole = useMemo(
    () => state.roles.find((r) => r.id === activeUser.roleId),
    [state.roles, activeUser]
  );

  const activeDepartment = useMemo(
    () => state.departments.find((d) => d.id === activeUser.departmentId),
    [state.departments, activeUser]
  );

  const activeCompany = useMemo(
    () => MIKRO_COMPANIES.find((c) => c.id === state.activeCompanyId) ?? MIKRO_COMPANIES[0],
    [state.activeCompanyId]
  );

  const visibleDepartmentIds = useMemo(
    () => getVisibleDepartmentIds(activeUser, state.departments),
    [activeUser, state.departments]
  );

  const systemSettings: SystemSettings = state.systemSettings ?? INITIAL_STATE.systemSettings!;

  const buildLog = (
    module: string,
    action: string,
    entityRef: string,
    details: string,
    actor?: ActorAttribution
  ): AuditLogEntry => ({
    id: `log-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    timestamp: makeTimestamp(),
    userId: actor?.id ?? activeUser.id,
    userName: actor?.name ?? activeUser.name,
    departmentCode: actor?.departmentCode ?? activeDepartment?.code ?? 'SYS',
    module,
    action,
    entityRef,
    details,
  });

  const getCustomerOpenOrdersTRY = useCallback(
    (customerId: string, excludeOrderId?: string): number => {
      return state.orders
        .filter(
          (o) =>
            o.customerId === customerId &&
            o.id !== excludeOrderId &&
            o.status !== 'İptal Edildi' &&
            o.status !== 'Sevk Edildi'
        )
        .reduce((sum, ord) => {
          const undeliveredItems = ord.items
            .map((it) => ({
              ...it,
              quantity: Math.max(0, it.quantity - (it.deliveredQty ?? 0)),
            }))
            .filter((it) => it.quantity > 0);
          return sum + calcLineTotals(undeliveredItems, systemSettings.exchangeRates).grandTotal;
        }, 0);
    },
    [state.orders, systemSettings.exchangeRates]
  );

  /**
   * Executes active AutomationRules ("Robotlar") for a pipeline stage,
   * creating deduplicated Timeline tasks and AuditLog entries.
   */
  const collectAutomationEffects = (
    prev: CRMState,
    stage: PipelineStageId,
    entityId: string,
    entityRef: string,
    eventSummary: string,
    ownerDeptId?: string
  ): { tasks: TimelineEntry[]; logs: AuditLogEntry[] } => {
    const activeRobots = prev.automationRules.filter(
      (r) => r.enabled && r.stage === stage && r.kind === 'robot'
    );
    if (activeRobots.length === 0) return { tasks: [], logs: [] };

    const resolveTargetUser = (targetRole: string): User | undefined => {
      const lower = targetRole.toLowerCase();
      let targetDeptId = ownerDeptId || 'dept-sales';
      if (lower.includes('satış')) targetDeptId = 'dept-sales';
      else if (lower.includes('depo') || lower.includes('üretim') || lower.includes('lojistik'))
        targetDeptId = stage === 'preparation' ? 'dept-ops' : 'dept-logistics';
      else if (lower.includes('servis')) targetDeptId = 'dept-service';
      else if (lower.includes('finans') || lower.includes('muhasebe')) targetDeptId = 'dept-finance';

      const supId = prev.departments.find((d) => d.id === targetDeptId)?.supervisorUserId;
      return (
        prev.users.find((u) => u.id === supId) ??
        prev.users.find((u) => u.departmentId === targetDeptId) ??
        prev.users[0]
      );
    };

    const parseTimingDays = (timing: string): number => {
      const m = timing.match(/(\d+)\s*gün/i);
      return m ? Number(m[1]) : 1;
    };

    const tasks: TimelineEntry[] = [];
    const logs: AuditLogEntry[] = [];

    for (const rule of activeRobots) {
      // Conditional discount robot check on quotes
      if (rule.id === 'ar-2' && !eventSummary.toLowerCase().includes('onay')) {
        continue;
      }
      const automationKey = `${rule.id}:${entityId}`;
      if (prev.timeline.some((t) => t.automationKey === automationKey)) {
        continue;
      }
      const assignee = resolveTargetUser(rule.targetRole);
      const dueDays = rule.timing.toLowerCase().includes('hemen') ? 0 : parseTimingDays(rule.timing);
      tasks.push({
        id: `tl-auto-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        entityId,
        automationKey,
        type: 'task',
        authorName: 'Otomasyon Robotu',
        authorInitials: 'OT',
        content: `[Robot] ${rule.title} (${entityRef})`,
        dueDate: addLocalDaysISO(dueDays),
        assignedToUserId: assignee?.id,
        completed: false,
        createdAt: makeTimestamp().slice(0, 16),
      });
      logs.push({
        id: `log-auto-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        timestamp: makeTimestamp(),
        userId: 'system-robot',
        userName: 'Otomasyon Robotu',
        departmentCode: 'OTO',
        module: 'Otomasyon',
        action: 'Robot Tetiklendi',
        entityRef,
        details: `"${rule.title}" kuralı çalıştı → Görev atandı: ${assignee?.name ?? rule.targetRole}.`,
      });
    }

    return { tasks, logs };
  };

  const commercialTermsChanged = (
    previous: { customerId: string; items: OrderLineItem[] },
    next: { customerId: string; items: OrderLineItem[] }
  ) => {
    const terms = (record: { items: OrderLineItem[] }) =>
      JSON.stringify(
        record.items.map((item) => ({
          lineType: item.lineType,
          productId: item.productId,
          quantity: item.quantity,
          currency: item.currency,
          exchangeRate: item.exchangeRate,
          unitPrice: item.unitPrice,
          discountPercent: item.discountPercent,
          discount2Percent: item.discount2Percent,
          vatRate: item.vatRate,
        }))
      );
    return previous.customerId !== next.customerId || terms(previous) !== terms(next);
  };

  const collectCommercialPolicyReasons = (
    customerId: string,
    items: OrderLineItem[],
    excludeOrderId?: string
  ): string[] => {
    const reasons: string[] = [];
    for (const item of items) {
      const product = state.products.find((candidate) => candidate.id === item.productId);
      const combinedDiscount =
        100 * (1 - (1 - item.discountPercent / 100) * (1 - (item.discount2Percent ?? 0) / 100));
      const maxAllowed =
        product && product.maxDiscountPercent > 0 ? product.maxDiscountPercent : 15;
      if (combinedDiscount > maxAllowed) {
        reasons.push(
          `${product?.name ?? item.productId}: toplam iskonto %${combinedDiscount.toFixed(2)} (limit %${maxAllowed})`
        );
      }
    }

    const customer = state.customers.find((candidate) => candidate.id === customerId);
    const docTotal = calcLineTotals(items, systemSettings.exchangeRates).grandTotal;
    if (customer && customer.creditLimit > 0) {
      const openOrders = getCustomerOpenOrdersTRY(customerId, excludeOrderId);
      const availableLimit = customer.creditLimit - customer.balance - openOrders;
      if (docTotal > availableLimit) {
        reasons.push('Cari kullanılabilir kredi/risk limiti aşıldı');
      }
    }
    return reasons;
  };

  const evaluateQuoteApproval = (quote: SalesQuote, previous?: SalesQuote): SalesQuote => {
    const changedCommercialTerms = !previous || commercialTermsChanged(previous, quote);
    const canApprove = getModulePermission(activeRole, 'approvals').approve;
    if (
      quote.approvalApproved &&
      quote.status === 'Onaylandı' &&
      !changedCommercialTerms &&
      canApprove
    ) {
      return quote;
    }

    const reasons = collectCommercialPolicyReasons(quote.customerId, quote.items);
    if (
      previous?.approvalApproved &&
      changedCommercialTerms &&
      quote.status !== 'İptal Edildi' &&
      quote.status !== 'Siparişe Çevrildi'
    ) {
      reasons.push('Onay sonrası ticari koşullar değiştirildi');
    }

    if (reasons.length && quote.status !== 'İptal Edildi' && quote.status !== 'Siparişe Çevrildi') {
      return {
        ...quote,
        status: 'Onay Bekliyor',
        approvalReason: reasons.join('; '),
        approvalApproved: false,
      };
    }

    if (
      reasons.length === 0 &&
      (quote.status === 'Hazırlanıyor' || quote.status === 'Onay Bekliyor')
    ) {
      return {
        ...quote,
        status: 'Onaylandı',
        approvalReason: undefined,
        approvalApproved: true,
      };
    }

    return {
      ...quote,
      approvalReason: quote.status === 'Onay Bekliyor' ? quote.approvalReason : undefined,
      approvalApproved:
        quote.status === 'Onaylandı' || quote.status === 'Siparişe Çevrildi'
          ? true
          : false,
    };
  };

  const evaluateOrderApproval = (order: SalesOrder, previous?: SalesOrder): SalesOrder => {
    if (order.status === 'İptal Edildi' || order.status === 'Sevk Edildi' || order.status === 'Kısmi Sevk Edildi') {
      return order;
    }
    const changedCommercialTerms = !previous || commercialTermsChanged(previous, order);

    // Orders converted directly from an already-approved quote inherit approval unless terms exceed policy
    if (
      order.approvalApproved &&
      order.status === 'Onaylandı' &&
      (!previous || !changedCommercialTerms)
    ) {
      const policyViolations = collectCommercialPolicyReasons(order.customerId, order.items, order.id);
      if (policyViolations.length === 0 || (previous && !changedCommercialTerms)) {
        return order;
      }
    }

    const reasons = collectCommercialPolicyReasons(order.customerId, order.items, order.id);
    if (previous?.approvalApproved && changedCommercialTerms) {
      reasons.push('Onay sonrası sipariş ticari koşulları değiştirildi');
    }

    if (reasons.length > 0) {
      return {
        ...order,
        status: 'Onay Bekliyor',
        approvalReason: reasons.join('; '),
        approvalApproved: false,
      };
    }

    if (reasons.length === 0 && order.status === 'Onay Bekliyor') {
      return {
        ...order,
        status: 'Onaylandı',
        approvalReason: undefined,
        approvalApproved: true,
      };
    }

    return {
      ...order,
      approvalReason: order.status === 'Onay Bekliyor' ? order.approvalReason : undefined,
      approvalApproved:
        order.status === 'Onaylandı' ? true : Boolean(order.approvalApproved),
    };
  };

  const performLiveSync = async (): Promise<{ ok: boolean; message: string }> => {
    try {
      const localQuotes = state.quotes.filter((quote) => quote.porkodDirty || quote.porkodWriteError);
      const localOrders = state.orders.filter((order) => order.porkodDirty || order.porkodWriteError);
      const syncedQuotes = await Promise.all(localQuotes.map((q) => persistQuoteRecord(q, q.items, true)));
      const pushedQuotes = syncedQuotes.filter((q) => !!q.porkodSira && !q.porkodDirty);
      const failedQuotes = syncedQuotes.filter((q) => q.porkodDirty);
      const syncedOrders = await Promise.all(localOrders.map((o) => persistOrderRecord(o, o.items, true)));
      const pushedOrders = syncedOrders.filter((o) => !!o.porkodSira && !o.porkodDirty);
      const failedOrders = syncedOrders.filter((o) => o.porkodDirty);

      const res = await fetch('/api/porkod/sync', { method: 'POST' });
      const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
      if (!res.ok || !json.ok) {
        const errMsg = json.error || `HTTP ${res.status}`;
        setMikroLiveConnected(false);
        setMikroStatusText(
          errMsg.includes('SESSION_EXPIRED') || errMsg.includes('NO_COOKIE')
            ? 'Yerel Mod (ERP Oturumu Yok)'
            : 'ERP Bağlantı Hatası'
        );
        return { ok: false, message: errMsg };
      }

      const now = new Date();
      const stamp = `${now.toLocaleDateString('tr-TR')} ${now.toLocaleTimeString('tr-TR', {
        hour: '2-digit',
        minute: '2-digit',
      })}`;
      const { customers, products, opportunities = [], quotes, orders, startups } = json.data;
      const counts = json.counts;

      setMikroLiveConnected(true);
      setMikroStatusText(
        `ELEK_TEST Canlı (${counts.customers} Cari • ${counts.products} Stok)`
      );

      setState((prev) => ({
        ...prev,
        lastMikroSyncAt: stamp,
        customers: mergeById(prev.customers, customers),
        products: mergeById(prev.products, (products as Product[]).map(normalizeProductWarehouseStock)),
        opportunities: mergeById(prev.opportunities, opportunities),
        quotes: mergeSyncedRecords(
          prev.quotes,
          pushedQuotes,
          failedQuotes,
          quotes as SalesQuote[],
          'pk-qt-'
        ),
        orders: mergeSyncedRecords(
          prev.orders,
          pushedOrders,
          failedOrders,
          orders as SalesOrder[],
          'pk-ord-'
        ),
        startups: mergeById(prev.startups, startups),
        auditLogs: [
          buildLog(
            'Mikro / Test DB',
            'Canlı Senkronizasyon',
            'TUNCMATIK_ELEK_TEST',
            `${counts.customers} Cari, ${counts.products} Stok, ${counts.quotes} Teklif, ${counts.orders} Sipariş, ${counts.startups} Teknik Servis kaydı canlı çekildi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      syncApi.syncPorkod({ payload: { customers, products, opportunities, quotes, orders, startups } }).catch(() => {});
      return {
        ok: true,
        message: `${counts.customers} Cari, ${counts.products} Stok, ${counts.quotes} Teklif, ${counts.orders} Sipariş, ${counts.startups} Servis çekildi.`,
      };
    } catch (e) {
      setMikroLiveConnected(false);
      setMikroStatusText('Yerel Mod (Köprü Çevrimdışı)');
      return {
        ok: false,
        message: e instanceof Error ? e.message : 'Bağlantı kurulamadı',
      };
    }
  };

  useEffect(() => {
    let active = true;
    fetch('/api/porkod/status')
      .then((r) => r.json())
      .then((json) => {
        if (!active) return;
        if (json.connected) {
          setMikroLiveConnected(true);
          setMikroStatusText('ELEK_TEST Canlı Bağlı');
        } else {
          setMikroLiveConnected(false);
          setMikroStatusText('Yerel Kurumsal Veri Modu');
        }
      })
      .catch(() => {
        if (!active) return;
        setMikroLiveConnected(false);
        setMikroStatusText('Yerel Kurumsal Veri Modu');
      });
    return () => {
      active = false;
    };
  }, []);

  const searchPorkod: CRMContextValue['searchPorkod'] = async (
    entity,
    filters,
    limit = 50,
    offset = 0
  ) => {
    try {
      const res = await fetch('/api/porkod/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ entity, filters, limit, offset }),
      });
      const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
      if (!res.ok || !json.ok) {
        return {
          ok: false,
          items: [],
          totalInDb: 0,
          nextOffset: 0,
          fromLive: false,
          message: json.error || `HTTP ${res.status}`,
        };
      }
      setMikroLiveConnected(true);
      setMikroStatusText('ELEK_TEST Canlı Bağlı');
      const returnedItems = Array.isArray(json.items) ? json.items : [];
      const extraCustomers = Array.isArray(json.customers) ? json.customers : [];
      const extraProducts = Array.isArray(json.products) ? json.products : [];

      setState((prev) => {
        const mergeLocal = <Item extends { id: string }>(
          existing: Item[],
          incoming: Item[],
          protectDirty = false
        ): Item[] => {
          if (incoming.length === 0) return existing;
          const byId = new Map<string, Item>();
          for (const it of existing) byId.set(it.id, it);
          for (const it of incoming) {
            const cur = byId.get(it.id) as (Item & { porkodDirty?: boolean }) | undefined;
            if (protectDirty && cur?.porkodDirty) continue;
            byId.set(it.id, it);
          }
          return Array.from(byId.values());
        };
        const mergeQuotes = (existing: SalesQuote[], incoming: SalesQuote[]): SalesQuote[] => {
          const byId = new Map<string, SalesQuote>();
          const keyOf = (quote: SalesQuote) =>
            quote.porkodSeri && quote.porkodSira
              ? `${quote.porkodSeri}-${quote.porkodSira}`
              : undefined;

          for (const quote of existing) {
            const key = keyOf(quote);
            const duplicate = key
              ? Array.from(byId.values()).find((current) => keyOf(current) === key)
              : undefined;
            if (!duplicate) {
              byId.set(quote.id, quote);
              continue;
            }
            const preferred =
              duplicate.porkodDirty || !duplicate.id.startsWith('pk-qt-') ? duplicate : quote;
            const secondary = preferred === duplicate ? quote : duplicate;
            byId.delete(duplicate.id);
            byId.set(preferred.id, {
              ...secondary,
              ...preferred,
              id: preferred.id,
            });
          }

          for (const quote of incoming) {
            const key = keyOf(quote);
            const current = key
              ? Array.from(byId.values()).find((item) => keyOf(item) === key)
              : byId.get(quote.id);
            if (current?.porkodDirty) continue;

            if (!current) {
              byId.set(quote.id, quote);
              continue;
            }

            const lastDecision = current.approvalHistory?.[current.approvalHistory.length - 1];
            const hasConvertedOrder =
              current.status === 'Siparişe Çevrildi' ||
              prev.orders.some(
                (o) =>
                  (o.quoteRef === current.quoteNo ||
                    o.quoteRef?.startsWith(`${current.quoteNo} (`)) &&
                  o.status !== 'İptal Edildi'
              );
            const preserveStatus =
              hasConvertedOrder ||
              (lastDecision?.decision === 'approved' && current.status === 'Onaylandı') ||
              (lastDecision?.decision === 'rejected' && current.status === 'Hazırlanıyor');
            byId.set(current.id, {
              ...current,
              ...quote,
              id: current.id,
              status: hasConvertedOrder
                ? 'Siparişe Çevrildi'
                : preserveStatus
                  ? current.status
                  : quote.status,
              opportunityId: current.opportunityId,
              createdByUserId: current.createdByUserId,
              approvalReason: current.approvalReason,
              approvalNote: current.approvalNote,
              approvalApproved: current.approvalApproved,
              approvalHistory: current.approvalHistory,
              customFieldValues: current.customFieldValues,
            });
          }

          return Array.from(byId.values());
        };

        const incomingProducts = (
          entity === 'products' ? (returnedItems as Product[]) : (extraProducts as Product[])
        ).map(normalizeProductWarehouseStock);

        return {
          ...prev,
          customers: mergeLocal(
            prev.customers,
            entity === 'customers' ? returnedItems : extraCustomers
          ),
          products: mergeLocal(prev.products, incomingProducts),
          quotes: entity === 'quotes' ? mergeQuotes(prev.quotes, returnedItems) : prev.quotes,
          orders:
            entity === 'orders' ? mergeLocal(prev.orders, returnedItems, true) : prev.orders,
          startups:
            entity === 'startups' ? mergeLocal(prev.startups, returnedItems) : prev.startups,
        };
      });

      return {
        ok: true,
        items: returnedItems,
        totalInDb: Number(json.totalInDb ?? returnedItems.length),
        nextOffset: Number(json.nextOffset ?? offset + returnedItems.length),
        fromLive: true,
      };
    } catch (e) {
      return {
        ok: false,
        items: [],
        totalInDb: 0,
        nextOffset: 0,
        fromLive: false,
        message: e instanceof Error ? e.message : 'Köprü sunucuya ulaşılamadı.',
      };
    }
  };

  const resolveCustomerContext = (customerId: string, addressId: string) => {
    const customer = state.customers.find((c) => c.id === customerId);
    const address =
      customer?.addresses.find((a) => a.id === addressId) ?? customer?.addresses[0] ?? undefined;
    return { customer, address };
  };

  const validatePorkodLineData = (items: OrderLineItem[]) => {
    for (const item of items) {
      const product = state.products.find((candidate) => candidate.id === item.productId);
      if (!product) return 'Ürün kartı bulunamadı; Porkod satır yazımı yapılamadı.';
      if (item.vatRate < 0) {
        return `${product.name}: geçersiz negatif KDV oranı.`;
      }
      if (
        item.currency &&
        item.currency !== 'TRY' &&
        !(item.exchangeRate && item.exchangeRate > 0)
      ) {
        return `${product.name}: döviz kuru geçersiz; satır yazımı durduruldu.`;
      }
    }
    return '';
  };

  const persistCommercialLines = async (
    kind: 'quote' | 'order',
    record: SalesQuote | SalesOrder,
    previousItems: OrderLineItem[] = []
  ): Promise<{ items: OrderLineItem[]; ok: boolean; message: string }> => {
    if (!record.porkodSira || record.items.length === 0) {
      return { items: record.items, ok: true, message: '' };
    }
    const quote = kind === 'quote' ? (record as SalesQuote) : undefined;
    const order = kind === 'order' ? (record as SalesOrder) : undefined;
    const orderTypeCode =
      order?.orderType === 'Konsinye' ? 1 : order?.orderType === 'İhracat' ? 3 : 0;
    const warehouseCode = order?.warehouse ? WAREHOUSE_TO_PORKOD_CODE[order.warehouse] || '1' : '1';
    const messages: string[] = [];
    let ok = true;

    const items = record.items.map((item) => ({ ...item }));
    if (items.some((item) => !item.porkodSatirId)) {
      try {
        const res = await fetch(
          `/api/porkod/${kind}/lines?seri=${encodeURIComponent(record.porkodSeri || '')}&sira=${encodeURIComponent(record.porkodSira)}`
        );
        const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
        if (!res.ok || !json.ok || !Array.isArray(json.satirLines)) {
          return {
            items,
            ok: false,
            message: json.error || `Porkod satırları eşleştirilemedi (HTTP ${res.status}).`,
          };
        }
        const rows: Array<{ satirId: string; sku: string; lineNo: string }> = json.satirLines;
        const used = new Set<string>(
          items.map((i) => i.porkodSatirId).filter((id): id is string => Boolean(id))
        );
        for (const item of items) {
          if (item.porkodSatirId) continue;
          const product = state.products.find((p) => p.id === item.productId);
          // Match strictly by SKU so new SKUs never overwrite unrelated existing Porkod line IDs
          const match = rows.find(
            (row) => !used.has(row.satirId) && !!product && row.sku === product.sku
          );
          if (match) {
            used.add(match.satirId);
            item.porkodSatirId = match.satirId;
          }
        }
      } catch (error) {
        return {
          items,
          ok: false,
          message: `Porkod satırları eşleştirilemedi: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }

    const removedIds = previousItems
      .filter(
        (old) =>
          !!old.porkodSatirId &&
          !record.items.some(
            (item) => item.id === old.id || item.porkodSatirId === old.porkodSatirId
          )
      )
      .map((old) => String(old.porkodSatirId));
    if (removedIds.length > 0) {
      try {
        const res = await fetch(`/api/porkod/${kind}/delete-line`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            seri: record.porkodSeri || '',
            sira: record.porkodSira,
            satirIds: removedIds,
            ...(kind === 'order' ? { orderTypeCode } : {}),
          }),
        });
        const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
        if (!res.ok || !json.ok) {
          return {
            items,
            ok: false,
            message:
              json.porkodResponse?.message ||
              json.error ||
              'Porkod satırı silinemedi; yeni satır yazımı durduruldu.',
          };
        }
      } catch (error) {
        return {
          items,
          ok: false,
          message: `Porkod satırı silme köprüsüne ulaşılamadı: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
    }

    const trackedLineIds = new Set<string>(
      items.map((i) => i.porkodSatirId).filter((id): id is string => Boolean(id))
    );

    for (const item of items) {
      const product = state.products.find((p) => p.id === item.productId);
      if (!product) continue;
      const customerCode =
        state.customers.find((c) => c.id === record.customerId)?.code || '';
      const resolvedVat =
        item.vatRate ??
        (order?.orderType === 'İhracat' ? 0 : product.vatRate || systemSettings.defaultVatRate);
      const payload =
        kind === 'quote'
          ? {
              seri: record.porkodSeri || '',
              sira: record.porkodSira,
              satirId: item.porkodSatirId || '0',
              customerCode,
              sku: product.sku,
              lineType: item.lineType || 'Stok',
              quantity: item.quantity,
              currency: item.currency || quote?.currency || 'TRY',
              exchangeRate: item.exchangeRate || quote?.exchangeRate || 1,
              unitPrice: item.unitPrice,
              discount1: item.discountPercent,
              discount2: item.discount2Percent || 0,
              vatRate: resolvedVat,
            }
          : {
              seri: record.porkodSeri || '',
              sira: record.porkodSira,
              satirId: item.porkodSatirId || '0',
              customerCode,
              orderType: order?.orderType || 'Normal',
              lineType: item.lineType || 'Stok',
              sku: product.sku,
              quantity: item.quantity,
              currency: item.currency || order?.currency || 'TRY',
              exchangeRate: item.exchangeRate || order?.exchangeRate || 1,
              unitPrice: item.unitPrice,
              discount1: item.discountPercent,
              discount2: item.discount2Percent || 0,
              vatRate: resolvedVat,
              warehouseCode,
              deliveryDate: order?.deliveryDate || getLocalTodayISO(),
            };
      try {
        const res = await fetch(`/api/porkod/${kind}/save-line`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
        if (!res.ok || !json.ok) {
          ok = false;
          messages.push(json.porkodResponse?.message || json.error || 'Satır kaydedilemedi.');
        } else if (!item.porkodSatirId && Array.isArray(json.satirLines)) {
          const newlyCreated = (json.satirLines as Array<{ satirId: string; sku: string }>).find(
            (r) => !trackedLineIds.has(r.satirId) && r.sku === product.sku
          );
          if (newlyCreated) {
            trackedLineIds.add(newlyCreated.satirId);
            item.porkodSatirId = newlyCreated.satirId;
          }
        }
      } catch {
        ok = false;
        messages.push('Satır kayıt köprüsüne ulaşılamadı.');
      }
    }

    return { items, ok, message: [...new Set(messages)].join(' | ') };
  };

  const persistQuoteRecord = async (
    quote: SalesQuote,
    previousItems: OrderLineItem[] = [],
    forceAttempt = false
  ): Promise<SalesQuote> => {
    if (!systemSettings.porkodWriteEnabled && !forceAttempt) {
      return {
        ...quote,
        porkodDirty: false,
        porkodWriteError: undefined,
      };
    }
    if (!mikroLiveConnected && !forceAttempt) {
      return {
        ...quote,
        porkodDirty: true,
        porkodWriteError: undefined,
      };
    }
    const fail = (message: string): SalesQuote => ({
      ...quote,
      porkodDirty: true,
      porkodWriteError: message,
    });
    const lineDataError = validatePorkodLineData(quote.items);
    if (lineDataError) return fail(lineDataError);
    const { customer, address } = resolveCustomerContext(quote.customerId, quote.shippingAddressId);
    if (!customer) return fail('Cari bulunamadı; Porkod yazımı yapılamadı.');
    try {
      const res = await fetch('/api/porkod/quote/save-header', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seri: quote.porkodSeri || '',
          sira: quote.porkodSira || '',
          quoteNo: quote.quoteNo,
          customerCode: customer.code,
          addressNo: '',
          addressText: address?.fullAddress || '',
          billingAddressText:
            quote.billingAddressText ||
            customer.addresses?.find((a) => a.id === quote.billingAddressId)?.fullAddress ||
            '',
          contactCode: quote.contactCode || '',
          salesRepCode: quote.salesRepCode,
          currency: quote.currency || 'TRY',
          exchangeRate: quote.exchangeRate || 1,
          documentNo: quote.documentNo || '',
          documentDate: quote.documentDate || quote.issueDate,
          startDate: quote.startDate || quote.issueDate,
          issueDate: quote.issueDate,
          validUntil: quote.validUntil,
          deliveryType: quote.deliveryType || '',
          paymentPlanDays: quote.paymentPlanDays ?? systemSettings.defaultPaymentDays,
          projectCode: quote.projectCode,
          responsibilityCenter: quote.responsibilityCenter,
          opportunityRef: quote.opportunityRef || '',
          closingReason: quote.closingReason || '',
          status: quote.status,
          notes: quote.notes,
          deviceSerialNo: quote.deviceSerialNo,
          deviceModel: quote.deviceModel,
          customerTrackingNo: quote.customerTrackingNo,
        }),
      });
      const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
      if (!res.ok || !json.ok) {
        if (String(json.error || '').includes('NO_COOKIE') || String(json.error || '').includes('SESSION_EXPIRED')) {
          setMikroLiveConnected(false);
          setMikroStatusText('Yerel Mod (ERP Oturumu Yok)');
          return { ...quote, porkodDirty: true, porkodWriteError: undefined };
        }
        return fail(json.error || json.porkodResponse?.message || `HTTP ${res.status}`);
      }
      const seri = String(json.seri || quote.porkodSeri || systemSettings.seriesPrefixes.quote || 'ST');
      const sira = String(json.sira || quote.porkodSira || '');
      const headerSaved: SalesQuote = {
        ...quote,
        quoteNo: quote.porkodSira ? quote.quoteNo : `${seri}-${sira}`,
        porkodSeri: seri,
        porkodSira: sira,
        porkodId: json.porkodId || quote.porkodId,
      };
      const lines = await persistCommercialLines('quote', headerSaved, previousItems);
      const notesError =
        json.notesResponse && json.notesResponse.ok === false
          ? `Porkod evrak açıklamaları uyarısı: ${json.notesResponse.message}`
          : undefined;
      const lineError = lines.ok ? undefined : lines.message;
      const error = [notesError, lineError].filter(Boolean).join(' | ') || undefined;
      return {
        ...headerSaved,
        items: lines.items,
        porkodDirty: !!error,
        porkodWriteError: error,
      };
    } catch {
      return { ...quote, porkodDirty: true, porkodWriteError: undefined };
    }
  };

  const persistOrderRecord = async (
    order: SalesOrder,
    previousItems: OrderLineItem[] = [],
    forceAttempt = false
  ): Promise<SalesOrder> => {
    if (!systemSettings.porkodWriteEnabled && !forceAttempt) {
      return {
        ...order,
        porkodDirty: false,
        porkodWriteError: undefined,
      };
    }
    if (!mikroLiveConnected && !forceAttempt) {
      return {
        ...order,
        porkodDirty: true,
        porkodWriteError: undefined,
      };
    }
    const fail = (message: string): SalesOrder => ({
      ...order,
      porkodDirty: true,
      porkodWriteError: message,
    });
    const lineDataError = validatePorkodLineData(order.items);
    if (lineDataError) return fail(lineDataError);
    const { customer, address } = resolveCustomerContext(order.customerId, order.shippingAddressId);
    if (!customer) return fail('Cari bulunamadı; Porkod yazımı yapılamadı.');
    try {
      const warehouseCode = WAREHOUSE_TO_PORKOD_CODE[order.warehouse] || '1';
      const firstForeignLine = order.items.find((i) => i.currency && i.currency !== 'TRY');
      const headerCurrency = order.currency || firstForeignLine?.currency || 'TRY';
      const headerRate =
        headerCurrency === 'TRY'
          ? 1
          : order.exchangeRate ||
            firstForeignLine?.exchangeRate ||
            systemSettings.exchangeRates[headerCurrency] ||
            1;
      const res = await fetch('/api/porkod/order/save-header', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seri: order.porkodSeri || '',
          sira: order.porkodSira || '',
          orderNo: order.orderNo,
          orderType: order.orderType,
          customerCode: customer.code,
          addressNo: '',
          addressText: address?.fullAddress || '',
          billingAddressText:
            order.billingAddressText ||
            customer.addresses?.find((a) => a.id === order.billingAddressId)?.fullAddress ||
            '',
          contactCode: order.contactCode || '',
          salesRepCode: order.salesRepCode,
          warehouseCode,
          currency: headerCurrency,
          exchangeRate: headerRate,
          deliveryType: order.deliveryType || '',
          paymentPlanDays: order.paymentPlanDays ?? systemSettings.defaultPaymentDays,
          projectCode: order.projectCode,
          responsibilityCenter: order.responsibilityCenter,
          documentNo: order.documentNo || '',
          documentDate: order.documentDate || order.orderDate,
          exportCode: order.exportCode || '',
          exportDeliveryType: order.exportDeliveryType || '',
          orderSource: order.orderSource || '',
          orderSourceDocNo: order.orderSourceDocNo || '',
          orderGroupNo: order.orderGroupNo || '',
          orderDate: order.orderDate,
          deliveryDate: order.deliveryDate,
          status: order.status,
          notes: order.notes,
        }),
      });
      const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
      if (!res.ok || !json.ok) {
        if (String(json.error || '').includes('NO_COOKIE') || String(json.error || '').includes('SESSION_EXPIRED')) {
          setMikroLiveConnected(false);
          setMikroStatusText('Yerel Mod (ERP Oturumu Yok)');
          return { ...order, porkodDirty: true, porkodWriteError: undefined };
        }
        return fail(json.error || json.porkodResponse?.message || `HTTP ${res.status}`);
      }
      const seri = String(json.seri || order.porkodSeri || systemSettings.seriesPrefixes.order || 'SIP');
      const sira = String(json.sira || order.porkodSira || '');
      const headerSaved: SalesOrder = {
        ...order,
        orderNo: order.porkodSira ? order.orderNo : `${seri}-${sira}`,
        porkodSeri: seri,
        porkodSira: sira,
        porkodId: json.porkodId || order.porkodId,
      };
      const lines = await persistCommercialLines('order', headerSaved, previousItems);
      const notesError =
        json.notesResponse && json.notesResponse.ok === false
          ? `Porkod evrak açıklamaları uyarısı: ${json.notesResponse.message}`
          : undefined;
      const lineError = lines.ok ? undefined : lines.message;
      const error = [notesError, lineError].filter(Boolean).join(' | ') || undefined;
      return {
        ...headerSaved,
        items: lines.items,
        porkodDirty: !!error,
        porkodWriteError: error,
      };
    } catch {
      return { ...order, porkodDirty: true, porkodWriteError: undefined };
    }
  };

  const callPorkodAction: CRMContextValue['callPorkodAction'] = async (kind, action, payload) => {
    try {
      const res = await fetch(`/api/porkod/${kind}/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
      const ok = res.ok && json.ok !== false;
      const message =
        (typeof json.message === 'string' && json.message) ||
        json.error ||
        json.porkodResponse?.message ||
        (ok ? 'İşlem tamamlandı.' : 'Porkod aksiyonu başarısız.');
      const result = {
        ok,
        message: ok ? message : normalizePorkodErrorMessage(message),
        newSeri: json.newSeri ? String(json.newSeri) : undefined,
        newSira: json.newSira ? String(json.newSira) : undefined,
      };
      setState((prev) => ({
        ...prev,
        auditLogs: [
          buildLog(
            kind === 'quote' ? 'Verilen Teklifler' : 'Alınan Siparişler',
            `Porkod Aksiyonu: ${action}`,
            `${payload.seri || ''}-${payload.sira || ''}`,
            `${ok ? 'Başarılı' : 'Uyarı'}: ${result.message}`
          ),
          ...prev.auditLogs,
        ],
      }));
      return result;
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Köprü sunucuya ulaşılamadı.';
      return { ok: false, message };
    }
  };

  const upsertDevicesFromSerialItems = (
    existingDevices: DeviceRecord[],
    products: Product[],
    params: {
      customerId?: string;
      shippingAddressId?: string;
      ownerDepartmentId: string;
      warehouse: MikroWarehouse;
      warrantyStartDate: string;
      explicitWarrantyEndDate?: string;
      waybillNo?: string;
      invoiceNo?: string;
      projectCode?: string;
      responsibilityCenter?: string;
      items?: OrderLineItem[];
      serialNumbers?: string[];
      fallbackProductId?: string;
      notePrefix: string;
    }
  ): DeviceRecord[] => {
    if (!params.customerId) return existingDevices;
    const nextDevices = [...existingDevices];

    const registerOne = (serial: string, prodId: string) => {
      const cleanSn = serial.trim();
      if (!cleanSn) return;
      const product = products.find((p) => p.id === prodId) ?? products[0];
      if (!product) return;
      const warrantyMonths = product.defaultWarrantyMonths || 24;
      const computedEnd =
        params.explicitWarrantyEndDate ||
        addLocalMonthsISO(warrantyMonths, params.warrantyStartDate);

      const idx = nextDevices.findIndex(
        (d) => d.serialNo.toLowerCase() === cleanSn.toLowerCase()
      );
      if (idx >= 0) {
        const cur = nextDevices[idx];
        nextDevices[idx] = {
          ...cur,
          customerId: params.customerId!,
          shippingAddressId: params.shippingAddressId || cur.shippingAddressId,
          warrantyStartDate: params.warrantyStartDate || cur.warrantyStartDate,
          warrantyEndDate:
            params.explicitWarrantyEndDate ||
            (computedEnd > cur.warrantyEndDate ? computedEnd : cur.warrantyEndDate),
          linkedWaybillNo: params.waybillNo || cur.linkedWaybillNo,
          linkedInvoiceNo: params.invoiceNo || cur.linkedInvoiceNo,
        };
      } else {
        nextDevices.unshift({
          id: `dev-auto-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          serialNo: cleanSn,
          productId: product.id,
          customerId: params.customerId!,
          ownerDepartmentId: params.ownerDepartmentId || 'dept-service',
          shippingAddressId: params.shippingAddressId || '',
          warehouse: params.warehouse,
          warrantyStartDate: params.warrantyStartDate,
          warrantyEndDate: computedEnd,
          linkedWaybillNo: params.waybillNo,
          linkedInvoiceNo: params.invoiceNo,
          projectCode: params.projectCode || '',
          responsibilityCenter: params.responsibilityCenter || 'SRV - TEKNİK SERVİS & BAKIM',
          notes: `${params.notePrefix} üzerinden otomatik tescil edildi.`,
        });
      }
    };

    if (params.items && params.items.length > 0) {
      for (const item of params.items) {
        for (const sn of item.serialNumbers || []) {
          registerOne(sn, item.productId);
        }
      }
    } else if (params.serialNumbers && params.serialNumbers.length > 0) {
      const prodId = params.fallbackProductId || products[0]?.id || '';
      for (const sn of params.serialNumbers) {
        registerOne(sn, prodId);
      }
    }

    return nextDevices;
  };

  const applyShipmentEffects = (
    prev: CRMState,
    shipment: ShipmentRecord,
    previousShipment?: ShipmentRecord
  ): {
    shipment: ShipmentRecord;
    products: Product[];
    orders: SalesOrder[];
    devices: DeviceRecord[];
    timeline: TimelineEntry[];
    extraLogs: AuditLogEntry[];
  } => {
    let nextProducts = prev.products;
    let nextOrders = prev.orders;
    let nextDevices = prev.devices;
    const shouldDeduct =
      shipment.status === 'Yolda' || shipment.status === 'Teslim Edildi';
    const wasDeducted = Boolean(previousShipment?.stockDeducted || (previousShipment && shipment.stockDeducted));
    let stockDeducted = wasDeducted;

    if (shouldDeduct && !wasDeducted) {
      for (const item of shipment.items) {
        nextProducts = adjustProductStock(
          nextProducts,
          item.productId,
          shipment.sourceWarehouse,
          -Math.max(0, item.quantity)
        );
      }
      stockDeducted = true;

      if (shipment.orderRef) {
        nextOrders = prev.orders.map((ord) => {
          if (ord.orderNo !== shipment.orderRef) return ord;
          const updatedItems = ord.items.map((ordItem) => {
            const shippedForProduct = shipment.items
              .filter((si) => si.productId === ordItem.productId)
              .reduce((s, si) => s + si.quantity, 0);
            if (shippedForProduct <= 0) return ordItem;
            const newDelivered = Math.min(
              ordItem.quantity,
              (ordItem.deliveredQty ?? 0) + shippedForProduct
            );
            const mergedSerials = Array.from(
              new Set([
                ...(ordItem.serialNumbers || []),
                ...shipment.items
                  .filter((si) => si.productId === ordItem.productId)
                  .flatMap((si) => si.serialNumbers || []),
              ])
            );
            return {
              ...ordItem,
              deliveredQty: newDelivered,
              serialNumbers: mergedSerials,
            };
          });
          const allDelivered = updatedItems.every(
            (i) => (i.deliveredQty ?? 0) >= i.quantity
          );
          const anyDelivered = updatedItems.some((i) => (i.deliveredQty ?? 0) > 0);
          return {
            ...ord,
            items: updatedItems,
            status: allDelivered
              ? 'Sevk Edildi'
              : anyDelivered
                ? 'Kısmi Sevk Edildi'
                : ord.status,
          };
        });
      }
    }

    if (shipment.status === 'Teslim Edildi') {
      const startDate = shipment.deliveredDate || shipment.dispatchDate || getLocalTodayISO();
      nextDevices = upsertDevicesFromSerialItems(nextDevices, nextProducts, {
        customerId: shipment.customerId,
        shippingAddressId: shipment.shippingAddressId,
        ownerDepartmentId: 'dept-service',
        warehouse: shipment.sourceWarehouse,
        warrantyStartDate: startDate,
        waybillNo: shipment.waybillNo,
        items: shipment.items,
        notePrefix: `Sevkiyat ${shipment.shipmentNo}`,
      });
    }

    const auto =
      shipment.status === 'Teslim Edildi' && previousShipment?.status !== 'Teslim Edildi'
        ? collectAutomationEffects(
            prev,
            'shipment',
            shipment.id,
            shipment.shipmentNo,
            'Teslim Edildi',
            shipment.ownerDepartmentId
          )
        : { tasks: [], logs: [] };

    return {
      shipment: {
        ...shipment,
        stockDeducted,
        deliveredDate:
          shipment.status === 'Teslim Edildi'
            ? shipment.deliveredDate || getLocalTodayISO()
            : shipment.deliveredDate,
      },
      products: nextProducts,
      orders: nextOrders,
      devices: nextDevices,
      timeline: [...auto.tasks, ...prev.timeline],
      extraLogs: auto.logs,
    };
  };

  const applyStartupEffects = (
    prev: CRMState,
    startup: StartupForm,
    previousStartup?: StartupForm
  ): {
    startup: StartupForm;
    products: Product[];
    devices: DeviceRecord[];
    timeline: TimelineEntry[];
    extraLogs: AuditLogEntry[];
  } => {
    let nextProducts = prev.products;
    const nextParts = (startup.serviceParts || []).map((part) => {
      if (part.lineType === 'Stok' && part.status === 'Kullanıldı' && !part.stockDeducted) {
        const matchedProduct =
          nextProducts.find((p) => p.id === part.productId) ??
          nextProducts.find((p) =>
            part.description.toUpperCase().includes(p.sku.toUpperCase())
          );
        if (matchedProduct) {
          nextProducts = adjustProductStock(
            nextProducts,
            matchedProduct.id,
            'YEDEK PARÇA DEPO',
            -Math.max(0, part.quantity)
          );
          return { ...part, productId: matchedProduct.id, stockDeducted: true };
        }
      }
      return part;
    });

    const completedStatuses: StartupForm['status'][] = [
      'Tamamlandı',
      'ARIZA TAMAMLANDI',
      'BAKIM YAPILDI',
      'AKÜ DEĞİŞİMİ TAMAMLANDI',
    ];
    let nextDevices = prev.devices;
    let devicesRegistered = Boolean(startup.devicesRegistered || previousStartup?.devicesRegistered);

    if (completedStatuses.includes(startup.status) && startup.serialNumbers.length > 0) {
      const linkedShipment = startup.shipmentId
        ? prev.shipments.find((s) => s.id === startup.shipmentId)
        : undefined;
      const fallbackProd =
        linkedShipment?.items[0]?.productId ||
        nextProducts.find(
          (p) => startup.deviceModel && p.name.toLowerCase().includes(startup.deviceModel.toLowerCase())
        )?.id ||
        nextProducts[0]?.id;
      nextDevices = upsertDevicesFromSerialItems(nextDevices, nextProducts, {
        customerId: startup.customerId,
        shippingAddressId: startup.shippingAddressId,
        ownerDepartmentId: startup.ownerDepartmentId || 'dept-service',
        warehouse: 'Merkez Depo',
        warrantyStartDate: startup.commissionDate || getLocalTodayISO(),
        explicitWarrantyEndDate: startup.warrantyEndDate || undefined,
        waybillNo: linkedShipment?.waybillNo,
        serialNumbers: startup.serialNumbers,
        fallbackProductId: fallbackProd,
        notePrefix: `Startup ${startup.startupNo}`,
      });
      devicesRegistered = true;
    }

    const auto =
      startup.status === 'Tamamlandı' && previousStartup?.status !== 'Tamamlandı'
        ? collectAutomationEffects(
            prev,
            'startup',
            startup.id,
            startup.startupNo,
            'Startup Tamamlandı',
            startup.ownerDepartmentId
          )
        : { tasks: [], logs: [] };

    return {
      startup: {
        ...startup,
        serviceParts: startup.serviceParts ? nextParts : undefined,
        devicesRegistered,
      },
      products: nextProducts,
      devices: nextDevices,
      timeline: [...auto.tasks, ...prev.timeline],
      extraLogs: auto.logs,
    };
  };

  const applyMaintenanceWarrantyEffects = (
    prev: CRMState,
    quote: MaintenanceQuote
  ): { quote: MaintenanceQuote; devices: DeviceRecord[] } => {
    const isExtension =
      (quote.type === 'Garanti Uzatma' || quote.type === 'Bakım + Garanti Uzatma') &&
      quote.extensionYears > 0;
    const isActiveContract = quote.status === 'Onaylandı' || quote.status === 'Faturalandı';
    if (!isExtension || !isActiveContract || quote.warrantyExtended) {
      return { quote, devices: prev.devices };
    }

    const linkedStartup = quote.startupFormId
      ? prev.startups.find((s) => s.id === quote.startupFormId)
      : undefined;
    const targetSerials = new Set(
      (linkedStartup?.serialNumbers || []).map((s) => s.toLowerCase())
    );

    let extendedAny = false;
    const nextDevices = prev.devices.map((dev) => {
      const matchesSerial =
        targetSerials.size > 0 && targetSerials.has(dev.serialNo.toLowerCase());
      const matchesCustomer = targetSerials.size === 0 && dev.customerId === quote.customerId;
      if (!matchesSerial && !matchesCustomer) return dev;
      extendedAny = true;
      const baseEnd = dev.warrantyEndDate || getLocalTodayISO();
      return {
        ...dev,
        warrantyEndDate: addLocalYearsISO(quote.extensionYears, baseEnd),
        notes: `${dev.notes ? `${dev.notes} • ` : ''}${quote.quoteNo} ile +${quote.extensionYears} yıl garanti uzatıldı.`,
      };
    });

    return {
      quote: extendedAny ? { ...quote, warrantyExtended: true } : quote,
      devices: nextDevices,
    };
  };

  const value: CRMContextValue = {
    state,
    activeUser,
    baseUser,
    activeRole,
    activeDepartment,
    activeCompany,
    visibleDepartmentIds,
    toasts,
    notify,
    dismissToast,
    mikroLiveConnected,
    mikroStatusText,
    systemSettings,
    setActiveUser: (userId) =>
      setState((prev) => {
        const target = prev.users.find((u) => u.id === userId);
        if (!target) return prev;
        const userCurrency = prev.displayCurrencyByUser?.[userId] ?? 'TRY';
        return {
          ...prev,
          activeUserId: userId,
          activeRoleOverrideId: undefined,
          displayCurrency: userCurrency,
          auditLogs: [
            buildLog(
              'Oturum',
              'Kullanıcı Geçişi',
              target.name,
              `Aktif oturum ${target.name} (${target.title}) kullanıcısına geçirildi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    setActiveRole: (roleId) =>
      setState((prev) => {
        const role = roleId ? prev.roles.find((entry) => entry.id === roleId) : undefined;
        if (roleId && !role) return prev;
        return {
          ...prev,
          activeRoleOverrideId: role?.id,
          auditLogs: [
            buildLog(
              'Oturum',
              'Rol Simülasyonu',
              role?.name ?? 'Varsayılan Rol',
              role
                ? `Yetki kademesi "${role.name}" profiliyle simüle ediliyor.`
                : 'Rol simülasyonu kapatıldı; kullanıcının kendi rolü aktif.'
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    setActiveCompany: (companyId) =>
      setState((prev) => {
        const comp = MIKRO_COMPANIES.find((c) => c.id === companyId);
        return {
          ...prev,
          activeCompanyId: companyId,
          auditLogs: [
            buildLog(
              'Mikro ERP',
              'Şirket Değişimi',
              comp?.dbName ?? companyId,
              `Aktif Mikro veritabanı ${comp?.shortName ?? companyId} olarak seçildi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    setDisplayCurrency: (currency) =>
      setState((prev) => ({
        ...prev,
        displayCurrency: currency,
        displayCurrencyByUser: {
          ...(prev.displayCurrencyByUser ?? {}),
          [activeUser.id]: currency,
        },
      })),
    syncWithMikro: performLiveSync,
    searchPorkod,
    getPorkodDocumentOptions: async (document) => {
      try {
        const res = await fetch(`/api/porkod/options?document=${document}`);
        const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
        if (!res.ok || !json.ok) {
          return {
            ok: false,
            deliveryTypes: [],
            salesReps: [],
            message: json.error || `HTTP ${res.status}`,
          };
        }
        const parseOptions = (val: unknown): PorkodSelectOption[] | null => {
          if (!Array.isArray(val)) return null;
          const options = val.filter(
            (item): item is PorkodSelectOption =>
              !!item &&
              typeof item === 'object' &&
              'value' in item &&
              typeof item.value === 'string' &&
              'label' in item &&
              typeof item.label === 'string'
          );
          return options.length === val.length ? options : null;
        };
        const deliveryTypes = parseOptions(json.deliveryTypes);
        const salesReps = parseOptions(json.salesReps);
        if (!deliveryTypes || !salesReps || (!deliveryTypes.length && !salesReps.length)) {
          return {
            ok: false,
            deliveryTypes: [],
            salesReps: [],
            message: 'Porkod seçim listeleri eksik veya beklenen biçimde değil.',
          };
        }
        return {
          ok: true,
          deliveryTypes,
          salesReps,
        };
      } catch (error) {
        return {
          ok: false,
          deliveryTypes: [],
          salesReps: [],
          message: error instanceof Error ? error.message : 'Porkod seçenekleri alınamadı.',
        };
      }
    },
    updatePorkodCookie: async (cookie: string) => {
      try {
        const res = await fetch('/api/porkod/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ cookie }),
        });
        const rawText = await res.text();
      let json: Record<string, any> = {};
      try {
        json = rawText ? JSON.parse(rawText) : {};
      } catch {
        json = { ok: false, error: rawText || `HTTP ${res.status} boş/geçersiz yanıt` };
      }
        if (!res.ok || !json.ok) {
          return { ok: false, message: json.error || 'Cookie güncellenemedi' };
        }
        return await performLiveSync();
      } catch (e) {
        return {
          ok: false,
          message: e instanceof Error ? e.message : 'Bağlantı hatası',
        };
      }
    },
    formatAmount: (amountTRY) =>
      formatMoney(
        amountTRY,
        state.displayCurrencyByUser?.[activeUser.id] ?? state.displayCurrency,
        {
          TRY: 1,
          USD: systemSettings.exchangeRates.USD || DEFAULT_EXCHANGE_RATES.USD,
          EUR: systemSettings.exchangeRates.EUR || DEFAULT_EXCHANGE_RATES.EUR,
          GBP: systemSettings.exchangeRates.GBP || DEFAULT_EXCHANGE_RATES.GBP || 44.8,
          updatedAt: DEFAULT_EXCHANGE_RATES.updatedAt,
        }
      ),
    getCustomerOpenOrdersTRY,
    resetDemoData: (emptySlate = false) => {
      localStorage.removeItem(STORAGE_KEY);
      if (emptySlate) {
        setState({
          ...INITIAL_STATE,
          customers: INITIAL_STATE.customers.map((c) => ({ ...c, balance: 0 })),
          opportunities: [],
          quotes: [],
          orders: [],
          preparations: [],
          warehouseTransfers: [],
          shipments: [],
          devices: [],
          startups: [],
          maintenanceQuotes: [],
          invoices: [],
          timeline: [],
        });
        notify('info', 'Temiz Ortam Başlatıldı', 'Tüm ticari ve operasyonel kayıtlar sıfırlandı.');
      } else {
        setState(INITIAL_STATE);
        notify('success', 'Kurumsal Veri Seti Yüklendi', 'Demo verileri ve yetki kademeleri başlangıç durumuna döndürüldü.');
      }
    },
    hasModulePerm: (moduleId) => getModulePermission(activeRole, moduleId),
    fieldAccess: (field) => getFieldAccess(activeRole, field),
    canViewDept: (departmentId) =>
      activeRole?.id === 'role-admin' ||
      canViewDepartmentRecord(activeUser, departmentId, state.departments),

    addCustomer: async (customer) => {
      setState((prev) => ({
        ...prev,
        customers: [customer, ...prev.customers],
        auditLogs: [
          buildLog(
            'Cariler',
            'Yeni Cari Eklendi',
            customer.code,
            `${customer.name} (${customer.customerGroup}) cari kartı oluşturuldu.`
          ),
          ...prev.auditLogs,
        ],
      }));
      try {
        await customersApi.create(customer);
      } catch {
        // API sync failed, local data preserved
      }
      if (systemSettings.porkodWriteEnabled && mikroLiveConnected) {
        fetch('/api/porkod/customer/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(customer),
        })
          .then((r) => r.json())
          .then((res) => {
            if (!res.ok) notify('warning', 'Porkod Cari Uyarısı', res.error || res.porkodResponse?.message || 'Porkod cari kaydı yazılamadı.');
          })
          .catch(() => {});
      }
    },
    updateCustomer: async (customer) => {
      setState((prev) => ({
        ...prev,
        customers: prev.customers.map((c) => (c.id === customer.id ? customer : c)),
        auditLogs: [
          buildLog(
            'Cariler',
            'Cari Güncellendi',
            customer.code,
            `${customer.name} cari bilgileri / sevk adresleri güncellendi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      try {
        await customersApi.update(customer.id, customer);
      } catch {
        // API sync failed, local data preserved
      }
      if (systemSettings.porkodWriteEnabled && mikroLiveConnected) {
        fetch('/api/porkod/customer/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(customer),
        }).catch(() => {});
      }
    },

    addOpportunity: async (opp) => {
      let added = false;
      setState((prev) => {
        if (prev.opportunities.some((o) => o.id === opp.id || o.code === opp.code)) {
          return prev;
        }
        added = true;
        return {
          ...prev,
          opportunities: [
            { ...opp, ownerDepartmentId: opp.ownerDepartmentId || activeUser.departmentId },
            ...prev.opportunities,
          ],
          auditLogs: [
            buildLog(
              'Fırsatlar',
              'Yeni Fırsat',
              opp.code,
              `"${opp.title}" (${opp.sectorGroup} • ${opp.valueRange}) oluşturuldu.`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      if (!added) return;
      try {
        await opportunitiesApi.create(opp);
      } catch {
        // API sync failed, local data preserved
      }
      if (systemSettings.porkodWriteEnabled && mikroLiveConnected) {
        const cust = state.customers.find((c) => c.id === opp.customerId);
        if (cust?.code) {
          try {
            const r = await fetch('/api/porkod/opportunity/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...opp,
                customerCode: cust.code,
                salesRepCode: cust.salesRepCode || activeUser.salesRepCode || '',
                responsibilityCenter: cust.responsibilityCenter || '',
              }),
            });
            const rawText = await r.text();
            let res: Record<string, any> = {};
            try {
              res = rawText ? JSON.parse(rawText) : {};
            } catch {
              res = { ok: false, error: rawText };
            }
            if (!res.ok) {
              notify('warning', 'Porkod Fırsat Uyarısı', res.error || res.message || 'Porkod fırsatı yazılamadı.');
            } else {
              notify(
                'success',
                'Porkod Fırsat Aktarıldı',
                `${opp.code} Porkod (${res.porkodResponse?.data?.rf_kod || res.porkodId || 'ELEK_TEST'}) kaydı oluşturuldu.`
              );
            }
          } catch {
            // ignore network failure
          }
        }
      }
    },
    updateOpportunity: async (opp) => {
      setState((prev) => ({
        ...prev,
        opportunities: prev.opportunities.map((o) => (o.id === opp.id ? opp : o)),
        auditLogs: [
          buildLog(
            'Fırsatlar',
            'Fırsat Güncelleme',
            opp.code,
            `Fırsat durumu "${opp.status}" olarak güncellendi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      try {
        await opportunitiesApi.update(opp.id, opp);
      } catch {
        // API sync failed, local data preserved
      }
      if (systemSettings.porkodWriteEnabled && mikroLiveConnected) {
        const cust = state.customers.find((c) => c.id === opp.customerId);
        if (cust?.code) {
          fetch('/api/porkod/opportunity/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...opp,
              customerCode: cust.code,
              salesRepCode: cust.salesRepCode || activeUser.salesRepCode || '',
              responsibilityCenter: cust.responsibilityCenter || '',
            }),
          }).catch(() => {});
        }
      }
    },

    addDevice: async (device) => {
      setState((prev) => ({
        ...prev,
        devices: [
          {
            ...device,
            ownerDepartmentId: device.ownerDepartmentId || activeUser.departmentId || 'dept-service',
          },
          ...prev.devices,
        ],
        auditLogs: [
          buildLog(
            'Cihaz Sicil',
            'Yeni Cihaz Kaydı',
            device.serialNo,
            `Seri No ${device.serialNo} cihaz sicil ve garanti kartı oluşturuldu.`
          ),
          ...prev.auditLogs,
        ],
      }));
      try {
        await devicesApi.create(device);
      } catch {
        // API sync failed, local data preserved
      }
    },
    updateDevice: async (device) => {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.map((d) => (d.id === device.id ? device : d)),
        auditLogs: [
          buildLog(
            'Cihaz Sicil',
            'Cihaz Güncellendi',
            device.serialNo,
            `Seri No ${device.serialNo} garanti / sicil bilgileri güncellendi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      try {
        await devicesApi.update(device.id, device);
      } catch {
        // API sync failed, local data preserved
      }
    },

    addWarehouseTransfer: (transfer) => {
      if (transfer.sourceWarehouse === transfer.targetWarehouse) {
        return { ok: false, message: 'Kaynak depo ile hedef depo aynı olamaz.' };
      }
      if (!transfer.quantity || transfer.quantity <= 0) {
        return { ok: false, message: 'Transfer miktarı en az 1 adet olmalıdır.' };
      }
      const rawProduct = state.products.find((p) => p.id === transfer.productId);
      if (!rawProduct) {
        return { ok: false, message: 'Transfer edilecek stok kartı bulunamadı.' };
      }
      const product = normalizeProductWarehouseStock(rawProduct);
      const srcQty = product.warehouseStock[transfer.sourceWarehouse] ?? 0;
      if (srcQty < transfer.quantity) {
        return {
          ok: false,
          message: `${transfer.sourceWarehouse} deposunda yeterli stok yok (Mevcut: ${srcQty} Adet, İstenen: ${transfer.quantity} Adet).`,
        };
      }

      const normalizedTransfer: WarehouseTransfer = {
        ...transfer,
        ownerDepartmentId: transfer.ownerDepartmentId || activeUser.departmentId || 'dept-logistics',
      };

      setState((prev) => ({
        ...prev,
        warehouseTransfers: [normalizedTransfer, ...prev.warehouseTransfers],
        products: prev.products.map((rawP) => {
          if (rawP.id !== transfer.productId) return rawP;
          const p = normalizeProductWarehouseStock(rawP);
          const curSrc = p.warehouseStock[transfer.sourceWarehouse] ?? 0;
          const curDst = p.warehouseStock[transfer.targetWarehouse] ?? 0;
          const nextWh = {
            ...p.warehouseStock,
            [transfer.sourceWarehouse]: Math.max(0, curSrc - transfer.quantity),
            [transfer.targetWarehouse]: curDst + transfer.quantity,
          };
          const total = Object.values(nextWh).reduce((acc, v) => acc + (Number(v) || 0), 0);
          return {
            ...p,
            warehouseStock: nextWh,
            stockQty: total,
          };
        }),
        auditLogs: [
          buildLog(
            'Depolar Arası Sevk',
            'Depo Transferi',
            transfer.transferNo,
            `${transfer.sourceWarehouse} → ${transfer.targetWarehouse} (${transfer.quantity} adet ${product.sku}) transfer edildi.`
          ),
          ...prev.auditLogs,
        ],
      }));

      return {
        ok: true,
        message: `${transfer.transferNo}: ${transfer.quantity} adet ${product.sku} transfer edildi.`,
      };
    },

    addQuote: async (quote, skipPersist = false) => {
      const enriched: SalesQuote = {
        ...quote,
        createdByUserId: quote.createdByUserId || activeUser.id,
        ownerDepartmentId: quote.ownerDepartmentId || activeUser.departmentId,
      };
      const gatedQuote = evaluateQuoteApproval(enriched);
      const saved = skipPersist
        ? gatedQuote
        : await persistQuoteRecord(gatedQuote, gatedQuote.items);
      const synced = Boolean(!skipPersist && mikroLiveConnected && saved.porkodSira && !saved.porkodDirty);
      setState((prev) => {
        const auto = collectAutomationEffects(
          prev,
          'quote',
          saved.id,
          saved.quoteNo,
          saved.status,
          saved.ownerDepartmentId
        );
        return {
          ...prev,
          quotes: [saved, ...prev.quotes],
          timeline: [...auto.tasks, ...prev.timeline],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Verilen Teklifler',
              'Yeni Teklif',
              `${saved.quoteNo} (Rev.${saved.revisionNo})`,
              `${saved.items.length} kalemli teklif oluşturuldu (${saved.status}). ${
                saved.porkodWriteError
                  ? `Porkod uyarısı: ${saved.porkodWriteError}`
                  : synced
                    ? `Porkod: ${saved.porkodSeri}-${saved.porkodSira}`
                    : 'Yerel CRM kaydı olarak işlendi.'
              }`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      quotesApi.create(saved).catch(() => {});
      return saved;
    },
    updateQuote: async (quote) => {
      const previous = state.quotes.find((q) => q.id === quote.id);
      const gatedQuote = evaluateQuoteApproval(quote, previous);
      const saved = await persistQuoteRecord(gatedQuote, previous?.items || quote.items);
      quotesApi.update(saved.id, saved).catch(() => {});
      setState((prev) => {
        let nextOpportunities = prev.opportunities;
        if (saved.opportunityId) {
          if (saved.status === 'Siparişe Çevrildi') {
            nextOpportunities = prev.opportunities.map((o) =>
              o.id === saved.opportunityId ? { ...o, status: 'Kazanıldı' } : o
            );
          } else if (saved.status === 'İptal Edildi') {
            const otherActive = prev.quotes.some(
              (q) =>
                q.id !== saved.id &&
                q.opportunityId === saved.opportunityId &&
                q.status !== 'İptal Edildi'
            );
            if (!otherActive) {
              nextOpportunities = prev.opportunities.map((o) =>
                o.id === saved.opportunityId ? { ...o, status: 'Kaybedildi' } : o
              );
            }
          }
        }
        const auto = collectAutomationEffects(
          prev,
          'quote',
          saved.id,
          saved.quoteNo,
          saved.status,
          saved.ownerDepartmentId
        );
        return {
          ...prev,
          quotes: prev.quotes.map((q) => (q.id === saved.id ? saved : q)),
          opportunities: nextOpportunities,
          timeline: [...auto.tasks, ...prev.timeline],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Verilen Teklifler',
              'Durum / Güncelleme',
              `${saved.quoteNo} (Rev.${saved.revisionNo})`,
              `Teklif durumu "${saved.status}" olarak güncellendi.${
                saved.porkodWriteError ? ` Porkod uyarısı: ${saved.porkodWriteError}` : ''
              }${saved.approvalNote ? ` Onay kararı: ${saved.approvalNote}` : ''}`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return saved;
    },
    addOrder: async (order, skipPersist = false) => {
      const enriched: SalesOrder = {
        ...order,
        createdByUserId: order.createdByUserId || activeUser.id,
        ownerDepartmentId: order.ownerDepartmentId || activeUser.departmentId,
      };
      const gatedOrder = evaluateOrderApproval(enriched);
      const saved = skipPersist
        ? gatedOrder
        : await persistOrderRecord(gatedOrder, gatedOrder.items);
      const synced = Boolean(!skipPersist && mikroLiveConnected && saved.porkodSira && !saved.porkodDirty);
      setState((prev) => {
        const auto = collectAutomationEffects(
          prev,
          'order',
          saved.id,
          saved.orderNo,
          saved.status,
          saved.ownerDepartmentId
        );
        return {
          ...prev,
          orders: [saved, ...prev.orders],
          timeline: [...auto.tasks, ...prev.timeline],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Alınan Siparişler',
              'Yeni Sipariş',
              saved.orderNo,
              `${saved.warehouse} çıkışı için ${saved.items.length} kalemli sipariş oluşturuldu${
                saved.quoteRef ? ` (Ref: ${saved.quoteRef})` : ''
              }. Durum: ${saved.status}. ${
                saved.porkodWriteError
                  ? `Porkod uyarısı: ${saved.porkodWriteError}`
                  : synced
                    ? `Porkod: ${saved.porkodSeri}-${saved.porkodSira}`
                    : 'Yerel CRM kaydı olarak işlendi.'
              }`
            ),
            ...prev.auditLogs,
          ],
        };
      });
      return saved;
    },
    deleteQuote: async (id) => {
      const quote = state.quotes.find((q) => q.id === id);
      if (quote?.porkodSira && mikroLiveConnected) {
        const result = await callPorkodAction('quote', 'delete', {
          seri: quote.porkodSeri,
          sira: quote.porkodSira,
        });
        if (!result.ok) {
          return { ok: false, message: `Porkod silme uyarısı: ${result.message}` };
        }
      }
      setState((prev) => ({
        ...prev,
        quotes: prev.quotes.filter((q) => q.id !== id),
        auditLogs: [
          buildLog(
            'Verilen Teklifler',
            'Teklif Silindi',
            quote?.quoteNo || id,
            quote?.porkodSira && mikroLiveConnected
              ? `Porkod TUNCMATIK ELEK_TEST kaydı ${quote.porkodSeri}-${quote.porkodSira} silindi.`
              : 'Yerel teklif kaydı silindi.'
          ),
          ...prev.auditLogs,
        ],
      }));
      quotesApi.delete(id).catch(() => {});
      return {
        ok: true,
        message:
          quote?.porkodSira && mikroLiveConnected
            ? `Teklif ${quote.porkodSeri}-${quote.porkodSira} Porkod üzerinden silindi.`
            : 'Teklif kaydı silindi.',
      };
    },
    deleteOrder: async (id) => {
      const order = state.orders.find((o) => o.id === id);
      if (order?.porkodSira && mikroLiveConnected) {
        const result = await callPorkodAction('order', 'delete', {
          seri: order.porkodSeri,
          sira: order.porkodSira,
          orderTypeCode:
            order.orderType === 'Konsinye' ? 1 : order.orderType === 'İhracat' ? 3 : 0,
        });
        if (!result.ok) {
          return { ok: false, message: `Porkod silme uyarısı: ${result.message}` };
        }
      }
      setState((prev) => ({
        ...prev,
        orders: prev.orders.filter((o) => o.id !== id),
        auditLogs: [
          buildLog(
            'Alınan Siparişler',
            'Sipariş Silindi',
            order?.orderNo || id,
            order?.porkodSira && mikroLiveConnected
              ? `Porkod TUNCMATIK ELEK_TEST kaydı ${order.porkodSeri}-${order.porkodSira} silindi.`
              : 'Yerel sipariş kaydı silindi.'
          ),
          ...prev.auditLogs,
        ],
      }));
      ordersApi.delete(id).catch(() => {});
      return {
        ok: true,
        message:
          order?.porkodSira && mikroLiveConnected
            ? `Sipariş ${order.porkodSeri}-${order.porkodSira} Porkod üzerinden silindi.`
            : 'Sipariş kaydı silindi.',
      };
    },
    callPorkodAction,
    updateOrder: async (order) => {
      const previous = state.orders.find((o) => o.id === order.id);
      const gatedOrder = evaluateOrderApproval(order, previous);
      const saved = await persistOrderRecord(gatedOrder, previous?.items || order.items);
      setState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === saved.id ? saved : o)),
        auditLogs: [
          buildLog(
            'Alınan Siparişler',
            'Sipariş Güncelleme',
            saved.orderNo,
            `Sipariş durumu "${saved.status}" olarak güncellendi.${
              saved.porkodWriteError ? ` Porkod uyarısı: ${saved.porkodWriteError}` : ''
            }${saved.approvalNote ? ` Onay kararı: ${saved.approvalNote}` : ''}`
          ),
          ...prev.auditLogs,
        ],
      }));
      ordersApi.update(saved.id, saved).catch(() => {});
      return saved;
    },
    decideApproval: async (kind, id, decision, reason) => {
      if (!getModulePermission(activeRole, 'approvals').approve) {
        return { ok: false, message: 'Bu işlem için onay yetkiniz bulunmuyor.' };
      }
      if (!reason.trim()) {
        return { ok: false, message: 'Onay veya red gerekçesi zorunludur.' };
      }

      const approved = decision === 'approve';
      const expectedStatus = approved ? 'Onaylandı' : 'Hazırlanıyor';
      const target =
        kind === 'quote'
          ? state.quotes.find((quote) => quote.id === id)
          : state.orders.find((order) => order.id === id);
      if (!target || target.status !== 'Onay Bekliyor') {
        return { ok: false, message: 'Kayıt artık onay beklemiyor veya bulunamadı.' };
      }

      // Prevent non-executive users from self-approving their own commercial requests
      if (
        approved &&
        target.createdByUserId &&
        target.createdByUserId === activeUser.id &&
        activeUser.departmentId !== 'dept-exec'
      ) {
        return {
          ok: false,
          message: 'Kendi oluşturduğunuz limit aşan kaydı kendiniz onaylayamazsınız; üst yönetici onayı gerekir.',
        };
      }

      let syncWarning = '';
      const historyEntry = {
        decision: (approved ? 'approved' : 'rejected') as 'approved' | 'rejected',
        reason: reason.trim(),
        reviewerId: activeUser.id,
        reviewerName: activeUser.name,
        decidedAt: makeTimestamp(),
      };

      if (kind === 'quote') {
        const quote = target as SalesQuote;
        const approvedPayload: SalesQuote = {
          ...quote,
          status: expectedStatus,
          approvalNote: reason.trim(),
          approvalReason: approved ? undefined : quote.approvalReason,
          approvalApproved: approved,
          approvalHistory: [...(quote.approvalHistory ?? []), historyEntry],
        };
        const saved = await persistQuoteRecord(approvedPayload, quote.items);
        if (mikroLiveConnected && saved.porkodSira) {
          const pkRes = await callPorkodAction('quote', approved ? 'approve' : 'rollback', {
            seri: saved.porkodSeri,
            sira: saved.porkodSira,
          });
          if (!pkRes.ok) syncWarning = ` Porkod onay uyarısı: ${pkRes.message}`;
        }
        if (saved.porkodWriteError) {
          syncWarning += ` Porkod senkron uyarısı: ${saved.porkodWriteError}`;
        }
        setState((prev) => ({
          ...prev,
          quotes: prev.quotes.map((q) => (q.id === saved.id ? saved : q)),
          auditLogs: [
            buildLog(
              'Onay Merkezi',
              approved ? 'Teklif Onaylandı' : 'Teklif Reddedildi',
              saved.quoteNo,
              `Gerekçe: ${reason.trim()}`
            ),
            ...prev.auditLogs,
          ],
        }));
      } else {
        const order = target as SalesOrder;
        const approvedPayload: SalesOrder = {
          ...order,
          status: expectedStatus,
          approvalNote: reason.trim(),
          approvalReason: approved ? undefined : order.approvalReason,
          approvalApproved: approved,
          approvalHistory: [...(order.approvalHistory ?? []), historyEntry],
        };
        const saved = await persistOrderRecord(approvedPayload, order.items);
        if (mikroLiveConnected && saved.porkodSira) {
          const pkRes = await callPorkodAction('order', approved ? 'approve' : 'rollback', {
            seri: saved.porkodSeri,
            sira: saved.porkodSira,
            orderTypeCode:
              saved.orderType === 'Konsinye' ? 1 : saved.orderType === 'İhracat' ? 3 : 0,
          });
          if (!pkRes.ok) syncWarning = ` Porkod onay uyarısı: ${pkRes.message}`;
        }
        if (saved.porkodWriteError) {
          syncWarning += ` Porkod senkron uyarısı: ${saved.porkodWriteError}`;
        }
        setState((prev) => ({
          ...prev,
          orders: prev.orders.map((o) => (o.id === saved.id ? saved : o)),
          auditLogs: [
            buildLog(
              'Onay Merkezi',
              approved ? 'Sipariş Onaylandı' : 'Sipariş Reddedildi',
              saved.orderNo,
              `Gerekçe: ${reason.trim()}`
            ),
            ...prev.auditLogs,
          ],
        }));
      }

      const entityNo =
        kind === 'quote' ? (target as SalesQuote).quoteNo : (target as SalesOrder).orderNo;
      const decisionText = approved
        ? 'onaylandı'
        : 'revizyon için geri gönderildi';
      value.addTimelineEntry({
        entityId: id,
        type: 'system',
        content: `${entityNo} ${activeUser.name} tarafından ${decisionText}. Gerekçe: ${reason.trim()}`,
      });
      return { ok: true, message: `${entityNo} ${decisionText}.${syncWarning}` };
    },

    addPreparation: (form) => {
      const lead = state.users.find((user) => user.id === form.teamLeadUserId);
      const leadTask: TimelineEntry | undefined = lead
        ? {
            id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            entityId: form.id,
            type: 'task',
            authorName: activeUser.name,
            authorInitials: activeUser.avatarInitials,
            content: `${form.formNo} ürün hazırlık talebi için personele atama yapın.`,
            dueDate: form.targetDate,
            assignedToUserId: lead.id,
            completed: false,
            createdAt: makeTimestamp().slice(0, 16),
          }
        : undefined;

      setState((prev) => ({
        ...prev,
        preparations: [form, ...prev.preparations],
        timeline: leadTask ? [leadTask, ...prev.timeline] : prev.timeline,
        auditLogs: [
          buildLog(
            'Ürün Hazırlık',
            form.customizationNotes ? 'Yeni Özelleştirme Talebi' : 'Yeni Form',
            form.formNo,
            `${form.orderRef ? `${form.orderRef} siparişi için ` : ''}${form.items.length} ürün kalemi Ürün Hazırlık ekibine yönlendirildi.${lead ? ` Sorumlu: ${lead.name}.` : ''}`
          ),
          ...prev.auditLogs,
        ],
      }));
    },
    updatePreparation: (form) =>
      setState((prev) => {
        const previous = prev.preparations.find((item) => item.id === form.id);
        const completingWork = previous?.status !== 'Sevke Hazır' && form.status === 'Sevke Hazır';
        const auto = completingWork
          ? collectAutomationEffects(
              prev,
              'preparation',
              form.id,
              form.formNo,
              'Sevke Hazır',
              form.ownerDepartmentId
            )
          : { tasks: [], logs: [] };
        return {
          ...prev,
          preparations: prev.preparations.map((item) => (item.id === form.id ? form : item)),
          timeline: [
            ...auto.tasks,
            ...(completingWork
              ? prev.timeline.map((entry) =>
                  entry.entityId === form.id && entry.type === 'task' && !entry.completed
                    ? { ...entry, completed: true }
                    : entry
                )
              : prev.timeline),
          ],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Ürün Hazırlık',
              'QC / Durum Güncelleme',
              form.formNo,
              `Hazırlık formu "${form.status}" olarak güncellendi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    assignPreparationStaff: (preparationId, staffUserId) => {
      const form = state.preparations.find((item) => item.id === preparationId);
      if (!form) {
        return { ok: false, message: 'Ürün hazırlık kaydı bulunamadı.' };
      }
      if (!canManagePreparationAssignment(activeUser, activeRole, form.teamLeadUserId)) {
        return {
          ok: false,
          message: 'Bu talebin personel atamasını yalnızca Ürün Hazırlık / Operasyon sorumlusu yapabilir.',
        };
      }

      const staff = getPreparationTeamMembers(state.users, state.roles).find(
        (user) => user.id === staffUserId
      );
      if (!staff) {
        return { ok: false, message: 'Atanacak personel Ürün Hazırlık ekibinde bulunamadı.' };
      }
      if (form.assignedToUserId === staff.id) {
        return { ok: true, message: `${form.formNo} zaten ${staff.name} kullanıcısına atanmış.` };
      }

      const assignedAt = makeTimestamp();
      const updated: PreparationForm = {
        ...form,
        assignedTo: staff.name,
        assignedToUserId: staff.id,
        assignedByUserId: activeUser.id,
        assignedAt,
      };
      const staffTask: TimelineEntry = {
        id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        entityId: form.id,
        type: 'task',
        authorName: activeUser.name,
        authorInitials: activeUser.avatarInitials,
        content: `${form.formNo} ürün hazırlık görevi size atandı.`,
        dueDate: form.targetDate,
        assignedToUserId: staff.id,
        completed: false,
        createdAt: assignedAt.slice(0, 16),
      };

      setState((prev) => ({
        ...prev,
        preparations: prev.preparations.map((item) =>
          item.id === form.id ? updated : item
        ),
        timeline: [
          staffTask,
          ...prev.timeline.map((entry) =>
            entry.entityId === form.id &&
            entry.type === 'task' &&
            (entry.assignedToUserId === form.teamLeadUserId ||
              entry.content.includes('ürün hazırlık')) &&
            !entry.completed
              ? { ...entry, completed: true }
              : entry
          ),
        ],
        auditLogs: [
          buildLog(
            'Ürün Hazırlık',
            'Personele Atama',
            form.formNo,
            `${activeUser.name}, görevi ${staff.name} kullanıcısına atadı.`
          ),
          ...prev.auditLogs,
        ],
      }));

      return { ok: true, message: `${form.formNo} ${staff.name} kullanıcısına atandı.` };
    },

    addShipment: (shipment) =>
      setState((prev) => {
        const effects = applyShipmentEffects(prev, {
          ...shipment,
          ownerDepartmentId: shipment.ownerDepartmentId || activeUser.departmentId || 'dept-logistics',
        });
        return {
          ...prev,
          shipments: [effects.shipment, ...prev.shipments],
          products: effects.products,
          orders: effects.orders,
          devices: effects.devices,
          timeline: effects.timeline,
          auditLogs: [
            ...effects.extraLogs,
            buildLog(
              'Ürün Sevkiyat',
              'Sevkiyat Oluşturuldu',
              effects.shipment.shipmentNo,
              `${effects.shipment.sourceWarehouse} çıkışı • İrsaliye: ${effects.shipment.waybillNo} (${effects.shipment.status}).`
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    updateShipment: (shipment) =>
      setState((prev) => {
        const previous = prev.shipments.find((s) => s.id === shipment.id);
        const effects = applyShipmentEffects(prev, shipment, previous);
        return {
          ...prev,
          shipments: prev.shipments.map((s) => (s.id === effects.shipment.id ? effects.shipment : s)),
          products: effects.products,
          orders: effects.orders,
          devices: effects.devices,
          timeline: effects.timeline,
          auditLogs: [
            ...effects.extraLogs,
            buildLog(
              'Ürün Sevkiyat',
              'Durum Güncelleme',
              effects.shipment.shipmentNo,
              `Sevkiyat durumu "${effects.shipment.status}" olarak güncellendi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    addStartup: (startup, actorOverride) =>
      setState((prev) => {
        const effects = applyStartupEffects(prev, {
          ...startup,
          ownerDepartmentId: startup.ownerDepartmentId || 'dept-service',
        });
        return {
          ...prev,
          startups: [effects.startup, ...prev.startups],
          products: effects.products,
          devices: effects.devices,
          timeline: effects.timeline,
          auditLogs: [
            ...effects.extraLogs,
            buildLog(
              'Teknik Servis & Startup',
              'Yeni İş Emri',
              effects.startup.startupNo,
              `${effects.startup.serviceType || 'DEVREYE ALMA'} • ${effects.startup.serviceMovement} (${effects.startup.serialNumbers.length} cihaz) kaydı açıldı.`,
              actorOverride
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    updateStartup: (startup) =>
      setState((prev) => {
        const previous = prev.startups.find((s) => s.id === startup.id);
        const effects = applyStartupEffects(prev, startup, previous);
        return {
          ...prev,
          startups: prev.startups.map((s) => (s.id === effects.startup.id ? effects.startup : s)),
          products: effects.products,
          devices: effects.devices,
          timeline: effects.timeline,
          auditLogs: [
            ...effects.extraLogs,
            buildLog(
              'Teknik Servis & Startup',
              'Ölçüm / Durum',
              effects.startup.startupNo,
              `İş emri "${effects.startup.status}" olarak güncellendi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    addMaintenanceQuote: (quote) =>
      setState((prev) => {
        const effects = applyMaintenanceWarrantyEffects(prev, {
          ...quote,
          ownerDepartmentId: quote.ownerDepartmentId || activeUser.departmentId || 'dept-service',
        });
        const auto = collectAutomationEffects(
          prev,
          'maintenance',
          effects.quote.id,
          effects.quote.quoteNo,
          effects.quote.status,
          effects.quote.ownerDepartmentId
        );
        return {
          ...prev,
          maintenanceQuotes: [effects.quote, ...prev.maintenanceQuotes],
          devices: effects.devices,
          timeline: [...auto.tasks, ...prev.timeline],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Bakım & Garanti',
              'Yeni Sözleşme Teklifi',
              effects.quote.quoteNo,
              `${effects.quote.slaTier} SLA • ${effects.quote.type} (+${effects.quote.extensionYears} yıl) oluşturuldu.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    updateMaintenanceQuote: (quote) =>
      setState((prev) => {
        const effects = applyMaintenanceWarrantyEffects(prev, quote);
        return {
          ...prev,
          maintenanceQuotes: prev.maintenanceQuotes.map((q) =>
            q.id === effects.quote.id ? effects.quote : q
          ),
          devices: effects.devices,
          auditLogs: [
            buildLog(
              'Bakım & Garanti',
              'Durum Güncelleme',
              effects.quote.quoteNo,
              `Bakım/Garanti sözleşmesi "${effects.quote.status}" olarak güncellendi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    addInvoice: async (invoice) => {
      const normalizedRef = invoice.sourceRef.trim();
      if (
        normalizedRef &&
        state.invoices.some(
          (existing) =>
            existing.sourceType === invoice.sourceType &&
            existing.sourceRef.trim().toLowerCase() === normalizedRef.toLowerCase()
        )
      ) {
        return {
          ok: false,
          message: `${normalizedRef} referansı için zaten kesilmiş bir fatura mevcut.`,
        };
      }

      const receivable = computeInvoiceReceivable(invoice);
      const normalizedInvoice: Invoice = {
        ...invoice,
        ownerDepartmentId: invoice.ownerDepartmentId || 'dept-finance',
        postedReceivableTRY: receivable,
      };

      setState((prev) => {
        const nextCustomers =
          receivable !== 0
            ? prev.customers.map((c) =>
                c.id === normalizedInvoice.customerId
                  ? { ...c, balance: Math.max(0, c.balance + receivable) }
                  : c
              )
            : prev.customers;

        let nextDevices = prev.devices;
        if (normalizedInvoice.sourceType === 'Sevkiyat') {
          const linkedShipment = prev.shipments.find(
            (s) => s.shipmentNo === normalizedInvoice.sourceRef
          );
          if (linkedShipment?.waybillNo) {
            nextDevices = nextDevices.map((d) =>
              d.linkedWaybillNo === linkedShipment.waybillNo && !d.linkedInvoiceNo
                ? { ...d, linkedInvoiceNo: normalizedInvoice.invoiceNo }
                : d
            );
          }
        }

        let nextMaintenanceQuotes = prev.maintenanceQuotes;
        if (normalizedInvoice.sourceType === 'Bakım / Garanti') {
          nextMaintenanceQuotes = prev.maintenanceQuotes.map((mq) => {
            if (mq.quoteNo !== normalizedInvoice.sourceRef) return mq;
            const updatedMq: MaintenanceQuote = { ...mq, status: 'Faturalandı' };
            const ext = applyMaintenanceWarrantyEffects(
              { ...prev, devices: nextDevices },
              updatedMq
            );
            nextDevices = ext.devices;
            return ext.quote;
          });
        }

        const auto = collectAutomationEffects(
          prev,
          'invoice',
          normalizedInvoice.id,
          normalizedInvoice.invoiceNo,
          normalizedInvoice.status,
          normalizedInvoice.ownerDepartmentId
        );

        return {
          ...prev,
          invoices: [normalizedInvoice, ...prev.invoices],
          customers: nextCustomers,
          maintenanceQuotes: nextMaintenanceQuotes,
          devices: nextDevices,
          timeline: [...auto.tasks, ...prev.timeline],
          auditLogs: [
            ...auto.logs,
            buildLog(
              'Fatura & Tahsilat',
              'Yeni e-Fatura',
              normalizedInvoice.invoiceNo,
              `${normalizedInvoice.invoiceType} (${normalizedInvoice.sourceRef || 'Manuel'}) oluşturuldu (${normalizedInvoice.status}).`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      try {
        await invoicesApi.create(normalizedInvoice);
      } catch {
        // API sync failed, local data preserved
      }

      return { ok: true, message: `${normalizedInvoice.invoiceNo} faturası oluşturuldu.` };
    },
    updateInvoice: async (invoice) => {
      setState((prev) => {
        const previous = prev.invoices.find((inv) => inv.id === invoice.id);
        const prevReceivable = previous
          ? previous.postedReceivableTRY ?? computeInvoiceReceivable(previous)
          : 0;
        const nextReceivable = computeInvoiceReceivable(invoice);
        const delta = nextReceivable - prevReceivable;
        const updatedInvoice: Invoice = {
          ...invoice,
          postedReceivableTRY: nextReceivable,
        };

        const nextCustomers =
          delta !== 0
            ? prev.customers.map((c) =>
                c.id === updatedInvoice.customerId
                  ? { ...c, balance: Math.max(0, c.balance + delta) }
                  : c
              )
            : prev.customers;

        return {
          ...prev,
          invoices: prev.invoices.map((inv) =>
            inv.id === updatedInvoice.id ? updatedInvoice : inv
          ),
          customers: nextCustomers,
          auditLogs: [
            buildLog(
              'Fatura & Tahsilat',
              'Onay / Tahsilat',
              updatedInvoice.invoiceNo,
              `Fatura durumu "${updatedInvoice.status}" olarak güncellendi (Tahsilat: ${updatedInvoice.paidAmount.toLocaleString('tr-TR')} TL).`
            ),
            ...prev.auditLogs,
          ],
        };
      });

      try {
        await invoicesApi.update(invoice.id, invoice);
      } catch {
        // API sync failed, local data preserved
      }
    },

    addCustomStage: (stage) =>
      setState((prev) => ({
        ...prev,
        customStages: [...prev.customStages, stage],
        auditLogs: [
          buildLog(
            'Süreç Hattı',
            'Yeni Aşama Eklendi',
            stage.label,
            `Kullanıcı tanımlı yeni Kanban aşaması "${stage.label}" eklendi.`
          ),
          ...prev.auditLogs,
        ],
      })),
    addCustomProcess: (item) =>
      setState((prev) => ({
        ...prev,
        customProcesses: [item, ...prev.customProcesses],
        auditLogs: [
          buildLog(
            'Süreç Hattı',
            'Yeni Süreç Kaydı',
            item.docNo,
            `"${item.title}" süreci oluşturuldu (Sorumlu: ${item.ownerName}).`
          ),
          ...prev.auditLogs,
        ],
      })),
    updateCustomProcess: (item) =>
      setState((prev) => ({
        ...prev,
        customProcesses: prev.customProcesses.map((cp) => (cp.id === item.id ? item : cp)),
        auditLogs: [
          buildLog(
            'Süreç Hattı',
            'Süreç Güncellendi',
            item.docNo,
            `"${item.title}" → Durum: ${item.status}, Aşama: ${item.stageId}, Sorumlu: ${item.ownerName}`
          ),
          ...prev.auditLogs,
        ],
      })),
    deleteCustomProcess: (id) =>
      setState((prev) => {
        const target = prev.customProcesses.find((cp) => cp.id === id);
        return {
          ...prev,
          customProcesses: prev.customProcesses.filter((cp) => cp.id !== id),
          auditLogs: [
            buildLog(
              'Süreç Hattı',
              'Süreç Silindi',
              target?.docNo ?? id,
              `"${target?.title ?? id}" özel süreci silindi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    addTimelineEntry: (entry, actorOverride) => {
      const full: TimelineEntry = {
        ...entry,
        id: `tl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        authorName: actorOverride?.name ?? activeUser.name,
        authorInitials: actorOverride?.initials ?? activeUser.avatarInitials,
        createdAt: makeTimestamp().slice(0, 16),
      };
      setState((prev) => ({
        ...prev,
        timeline: [full, ...prev.timeline],
        auditLogs: [
          buildLog(
            'Zaman Çizelgesi',
            entry.type === 'task' ? 'Görev Planlandı' : 'Not / Kayıt Eklendi',
            entry.entityId,
            entry.content,
            actorOverride
          ),
          ...prev.auditLogs,
        ],
      }));
    },
    toggleTimelineTask: (entryId) =>
      setState((prev) => ({
        ...prev,
        timeline: prev.timeline.map((t) =>
          t.id === entryId ? { ...t, completed: !t.completed } : t
        ),
      })),
    markNotificationsRead: (notificationIds) => {
      if (notificationIds.length === 0) return;
      const readAt = makeTimestamp();
      setState((prev) => {
        const userReadNotifications = {
          ...(prev.readNotificationsByUser?.[activeUser.id] ?? {}),
        };
        for (const notificationId of notificationIds) {
          userReadNotifications[notificationId] = readAt;
        }
        return {
          ...prev,
          readNotificationsByUser: {
            ...(prev.readNotificationsByUser ?? {}),
            [activeUser.id]: userReadNotifications,
          },
        };
      });
    },
    toggleAutomationRule: (ruleId) =>
      setState((prev) => {
        const rule = prev.automationRules.find((r) => r.id === ruleId);
        return {
          ...prev,
          automationRules: prev.automationRules.map((r) =>
            r.id === ruleId ? { ...r, enabled: !r.enabled } : r
          ),
          auditLogs: [
            buildLog(
              'Otomasyon',
              rule?.enabled ? 'Robot Pasife Alındı' : 'Robot Aktif Edildi',
              rule?.title ?? ruleId,
              'Otomasyon kuralı çalışma durumu değiştirildi.'
            ),
            ...prev.auditLogs,
          ],
        };
      }),
    addAutomationRule: (rule) =>
      setState((prev) => ({
        ...prev,
        automationRules: [...prev.automationRules, { ...rule, id: `ar-${Date.now()}` }],
        auditLogs: [
          buildLog(
            'Otomasyon',
            'Yeni Robot Eklendi',
            rule.title,
            `${rule.stage} aşamasına yeni ${rule.kind} eklendi.`
          ),
          ...prev.auditLogs,
        ],
      })),

    updateDepartment: (dept) => {
      if (wouldCreateDepartmentCycle(dept.id, dept.parentId, state.departments)) {
        return {
          ok: false,
          message: 'Döngüsel hiyerarşi hatası: Bir departman kendi alt departmanına bağlanamaz.',
        };
      }
      setState((prev) => ({
        ...prev,
        departments: prev.departments.map((d) => (d.id === dept.id ? dept : d)),
        auditLogs: [
          buildLog(
            'Organizasyon',
            'Bölüm Kuralı Güncellendi',
            `${dept.code} - ${dept.name}`,
            'Görünürlük algoritması ve hiyerarşi ayarları güncellendi.'
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `${dept.name} bölümü güncellendi.` };
    },
    addDepartment: (dept) =>
      setState((prev) => ({
        ...prev,
        departments: [...prev.departments, dept],
        auditLogs: [
          buildLog(
            'Organizasyon',
            'Yeni Bölüm',
            `${dept.code} - ${dept.name}`,
            'Organizasyon şemasına yeni kurumsal bölüm eklendi.'
          ),
          ...prev.auditLogs,
        ],
      })),
    deleteDepartment: (departmentId) => {
      if (departmentId === 'dept-exec') {
        return { ok: false, message: 'Genel Yönetim kök bölümü silinemez.' };
      }
      if (state.departments.some((d) => d.parentId === departmentId)) {
        return { ok: false, message: 'Alt bölümleri bulunan bir departman silinemez; önce alt bölümleri taşıyın.' };
      }
      if (state.users.some((u) => u.departmentId === departmentId)) {
        return { ok: false, message: 'İçinde aktif personel bulunan bir departman silinemez.' };
      }
      const target = state.departments.find((d) => d.id === departmentId);
      setState((prev) => ({
        ...prev,
        departments: prev.departments
          .filter((d) => d.id !== departmentId)
          .map((d) => ({
            ...d,
            visibleDepartmentIds: d.visibleDepartmentIds.filter((id) => id !== departmentId),
          })),
        auditLogs: [
          buildLog(
            'Organizasyon',
            'Bölüm Silindi',
            target?.name ?? departmentId,
            'Departman organizasyon şemasından kaldırıldı.'
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `${target?.name ?? departmentId} silindi.` };
    },

    addRole: (role) =>
      setState((prev) => ({
        ...prev,
        roles: [...prev.roles, role],
        auditLogs: [
          buildLog(
            'Yetkilendirme',
            'Yeni Rol Oluşturuldu',
            role.name,
            `${role.description || role.name} yetki profili tanımlandı.`
          ),
          ...prev.auditLogs,
        ],
      })),
    deleteRole: (roleId) => {
      if (state.users.some((u) => u.roleId === roleId)) {
        return {
          ok: false,
          message: 'Bu role atanmış aktif kullanıcılar var; önce kullanıcıların rolünü değiştirin.',
        };
      }
      const target = state.roles.find((r) => r.id === roleId);
      setState((prev) => ({
        ...prev,
        activeRoleOverrideId:
          prev.activeRoleOverrideId === roleId ? undefined : prev.activeRoleOverrideId,
        roles: prev.roles.filter((r) => r.id !== roleId),
        auditLogs: [
          buildLog(
            'Yetkilendirme',
            'Rol Silindi',
            target?.name ?? roleId,
            'Rol profili sistemden kaldırıldı.'
          ),
          ...prev.auditLogs,
        ],
      }));
      return { ok: true, message: `${target?.name ?? roleId} rolü silindi.` };
    },

    updateRoleModulePerm: (roleId, moduleId, key, val) =>
      setState((prev) => {
        const role = prev.roles.find((r) => r.id === roleId);
        return {
          ...prev,
          roles: prev.roles.map((r) => {
            if (r.id !== roleId) return r;
            const currentPerm = getModulePermission(r, moduleId);
            const updatedPerm = applyModulePermissionChange(currentPerm, key, val);
            return {
              ...r,
              modulePermissions: {
                ...r.modulePermissions,
                [moduleId]: updatedPerm,
              },
            };
          }),
          auditLogs: [
            buildLog(
              'Yetkilendirme',
              'Modül Yetkisi',
              role?.name ?? roleId,
              `${moduleId}.${key} = ${val ? 'Açık' : 'Kapalı'}`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    updateRoleFieldPerm: (roleId, field, access) =>
      setState((prev) => {
        const role = prev.roles.find((r) => r.id === roleId);
        return {
          ...prev,
          roles: prev.roles.map((r) =>
            r.id === roleId
              ? {
                  ...r,
                  fieldPermissions: {
                    ...r.fieldPermissions,
                    [field]: access,
                  },
                }
              : r
          ),
          auditLogs: [
            buildLog(
              'Yetkilendirme',
              'Alan Yetkisi',
              role?.name ?? roleId,
              `${field} alanı "${access}" seviyesine getirildi.`
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    updateUserAssignment: (userId, departmentId, roleId) =>
      setState((prev) => {
        const u = prev.users.find((x) => x.id === userId);
        return {
          ...prev,
          users: prev.users.map((usr) =>
            usr.id === userId ? { ...usr, departmentId, roleId } : usr
          ),
          auditLogs: [
            buildLog(
              'Organizasyon',
              'Kullanıcı Ataması',
              u?.name ?? userId,
              'Bölüm ve rol ataması güncellendi.'
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    addUser: (user) =>
      setState((prev) => ({
        ...prev,
        users: [...prev.users, user],
        auditLogs: [
          buildLog(
            'Organizasyon',
            'Yeni Kullanıcı Eklendi',
            user.name,
            `${user.title} (${user.salesRepCode || 'Kod Yok'}) sisteme eklendi.`
          ),
          ...prev.auditLogs,
        ],
      })),

    updateUser: (user) =>
      setState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === user.id
            ? {
                ...u,
                ...user,
                isSupervisor: user.isSupervisor ?? u.isSupervisor,
              }
            : u
        ),
        auditLogs: [
          buildLog(
            'Organizasyon',
            'Kullanıcı Güncellendi',
            user.name,
            `${user.title} (${user.salesRepCode || '—'}) profil bilgileri güncellendi.`
          ),
          ...prev.auditLogs,
        ],
      })),

    deleteUser: (userId) =>
      setState((prev) => {
        if (prev.users.length <= 1 || prev.activeUserId === userId) return prev;
        const target = prev.users.find((u) => u.id === userId);
        const opsFallbackLead = prev.departments.find((d) => d.id === 'dept-ops')?.supervisorUserId;
        return {
          ...prev,
          users: prev.users.filter((u) => u.id !== userId),
          departments: prev.departments.map((d) =>
            d.supervisorUserId === userId ? { ...d, supervisorUserId: undefined } : d
          ),
          preparations: prev.preparations.map((p) => ({
            ...p,
            teamLeadUserId:
              p.teamLeadUserId === userId
                ? opsFallbackLead !== userId
                  ? opsFallbackLead
                  : undefined
                : p.teamLeadUserId,
            assignedToUserId: p.assignedToUserId === userId ? undefined : p.assignedToUserId,
            assignedTo: p.assignedToUserId === userId ? 'Atama Bekliyor' : p.assignedTo,
          })),
          timeline: prev.timeline.map((t) =>
            t.assignedToUserId === userId ? { ...t, assignedToUserId: undefined } : t
          ),
          auditLogs: [
            buildLog(
              'Organizasyon',
              'Kullanıcı Silindi',
              target?.name ?? userId,
              'Kullanıcı organizasyondan kaldırıldı ve bağlı görev referansları temizlendi.'
            ),
            ...prev.auditLogs,
          ],
        };
      }),

    updateSystemSettings: (settings) => {
      setState((prev) => ({
        ...prev,
        systemSettings: settings,
        auditLogs: [
          buildLog(
            'Sistem Ayarları',
            'Konfigürasyon Güncellendi',
            'Sistem & Şablonlar',
            `Kurlar (USD=${settings.exchangeRates.USD}, EUR=${settings.exchangeRates.EUR}, GBP=${settings.exchangeRates.GBP}), ${settings.customFields.length} özel alan, ${settings.templates.length} belge şablonu ve Porkod yazma=${settings.porkodWriteEnabled ? 'Aktif' : 'Pasif'} kaydedildi.`
          ),
          ...prev.auditLogs,
        ],
      }));
      settingsApi.update(settings).catch(() => {});
    },
  };

  return <CRMContext.Provider value={value}>{children}</CRMContext.Provider>;
};

export function useCRM() {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRM must be used within CRMProvider');
  return ctx;
}
