import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  Activity,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  FileCheck2,
  Package,
  RefreshCw,
  ShieldCheck,
  ShoppingCart,
  Target,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  Zap,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { calcLineTotals, formatCurrencyTRY } from '../../utils/permissions';
import { MIKRO_WAREHOUSES } from '../../services/mikroErpAdapter';
import {
  agentHub,
} from '../../services/agent-hub';
import {
  AccessDeniedBanner,
  PageHeader,
  StatusBadge,
} from '../ui/CorporateUI';
import { KpiCardItem, ModuleKpiStrip } from '../ui/ModuleKpiStrip';

type KpiCategoryTab = 'overview' | 'sales' | 'warehouse' | 'service' | 'finance' | 'agents';

const CHART_COLORS = ['#0B1F3A', '#0056A4', '#0EA5E9', '#10B981', '#F59E0B', '#D9232E', '#6366F1'];

export const KpiDashboard: React.FC = () => {
  const {
    state: rawState,
    hasModulePerm,
    fieldAccess,
    canViewDept,
    formatAmount,
  } = useCRM();

  const [activeTab, setActiveTab] = useState<KpiCategoryTab>('overview');

  const priceAccess = fieldAccess('unitPrice');
  const finAccess = fieldAccess('customerFinancials');
  const invoiceAccess = fieldAccess('invoiceApproval');
  const costAccess = fieldAccess('costMargin');
  const visibleState = useMemo(() => {
    const visibleCustomers = rawState.customers.filter((customer) =>
      canViewDept(customer.ownerDepartmentId)
    );
    const customerIds = new Set(visibleCustomers.map((customer) => customer.id));
    const visibleUsers = rawState.users.filter((user) => canViewDept(user.departmentId));
    const userNames = new Set(visibleUsers.map((user) => user.name));
    return {
      ...rawState,
      customers: visibleCustomers,
      users: visibleUsers,
      opportunities: hasModulePerm('opportunities').view
        ? rawState.opportunities.filter((item) => customerIds.has(item.customerId))
        : [],
      quotes: hasModulePerm('quotes').view
        ? rawState.quotes.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      orders: hasModulePerm('orders').view
        ? rawState.orders.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      products: hasModulePerm('products').view ? rawState.products : [],
      preparations: hasModulePerm('preparation').view
        ? rawState.preparations.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      shipments: hasModulePerm('shipment').view
        ? rawState.shipments.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      startups: hasModulePerm('startup').view
        ? rawState.startups.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      devices: hasModulePerm('devices').view
        ? rawState.devices.filter((item) => customerIds.has(item.customerId))
        : [],
      maintenanceQuotes: hasModulePerm('maintenance').view
        ? rawState.maintenanceQuotes.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      invoices: hasModulePerm('invoices').view
        ? rawState.invoices.filter((item) => canViewDept(item.ownerDepartmentId))
        : [],
      warehouseTransfers: hasModulePerm('warehouseTransfer').view
        ? rawState.warehouseTransfers.filter((item) => userNames.has(item.responsibleName))
        : [],
    };
  }, [rawState, canViewDept, hasModulePerm]);
  const state = visibleState;
  const canSeeInvoiceSummary = priceAccess !== 'hidden' && hasModulePerm('invoices').view;
  const canSeeCustomerRisk = finAccess !== 'hidden' && hasModulePerm('customers').view;
  const monthlyTrend = useMemo(() => {
    const now = new Date();
    const buckets = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      return {
        key: `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`,
        ay: new Intl.DateTimeFormat('tr-TR', { month: 'short' }).format(month),
        cihazCiro: 0,
        bakimGaranti: 0,
      };
    });
    const byMonth = new Map(buckets.map((bucket) => [bucket.key, bucket]));
    for (const invoice of state.invoices) {
      const bucket = byMonth.get(invoice.issueDate.slice(0, 7));
      if (!bucket) continue;
      if (invoice.sourceType === 'Bakım / Garanti') bucket.bakimGaranti += invoice.grandTotal;
      else bucket.cihazCiro += invoice.grandTotal;
    }
    return buckets;
  }, [state.invoices]);

  // --- SALES METRICS ---
  const salesMetrics = useMemo(() => {
    const quoteTotalTRY = state.quotes.reduce((s, q) => s + calcLineTotals(q.items).grandTotal, 0);
    const orderTotalTRY = state.orders.reduce((s, o) => s + calcLineTotals(o.items).grandTotal, 0);
    const convertedQuotes = state.quotes.filter(
      (q) => q.status === 'Siparişe Çevrildi' || q.status === 'Onaylandı'
    ).length;
    const quoteConvRate =
      state.quotes.length > 0 ? Math.round((convertedQuotes / state.quotes.length) * 100) : 0;
    const pendingQuotes = state.quotes.filter((q) => q.status === 'Onay Bekliyor').length;
    const openOpps = state.opportunities.filter((o) => o.status === 'Açık').length;
    const oppPipelineTRY = state.opportunities
      .filter((o) => o.status === 'Açık' || o.status === 'Teklife Çevrildi')
      .reduce((s, o) => s + o.estimatedAmountTRY, 0);
    const avgQuoteTRY = state.quotes.length > 0 ? quoteTotalTRY / state.quotes.length : 0;

    // Currency breakdown
    const currMap = new Map<string, number>();
    for (const q of state.quotes) {
      const c = q.currency ?? 'TRY';
      currMap.set(c, (currMap.get(c) ?? 0) + 1);
    }
    const currencyPie = Array.from(currMap.entries()).map(([name, value], i) => ({
      name,
      value,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));

    // Sales Rep Leaderboard
    const repMap = new Map<
      string,
      { rep: string; quotes: number; orders: number; volumeTRY: number }
    >();
    for (const q of state.quotes) {
      const key = q.salesRepCode || 'Belirsiz';
      const cur = repMap.get(key) ?? { rep: key, quotes: 0, orders: 0, volumeTRY: 0 };
      cur.quotes += 1;
      cur.volumeTRY += calcLineTotals(q.items).grandTotal;
      repMap.set(key, cur);
    }
    for (const o of state.orders) {
      const key = o.salesRepCode || 'Belirsiz';
      const cur = repMap.get(key) ?? { rep: key, quotes: 0, orders: 0, volumeTRY: 0 };
      cur.orders += 1;
      repMap.set(key, cur);
    }
    const repBoard = Array.from(repMap.values())
      .sort((a, b) => b.volumeTRY - a.volumeTRY)
      .slice(0, 8);

    return {
      quoteTotalTRY,
      orderTotalTRY,
      quoteConvRate,
      pendingQuotes,
      openOpps,
      oppPipelineTRY,
      avgQuoteTRY,
      currencyPie,
      repBoard,
    };
  }, [state.quotes, state.orders, state.opportunities]);

  // --- WAREHOUSE & LOGISTICS METRICS ---
  const warehouseMetrics = useMemo(() => {
    const totalStockQty = state.products.reduce((s, p) => s + p.stockQty, 0);
    const criticalProducts = state.products.filter((p) => p.stockQty > 0 && p.stockQty <= 6).length;
    const outOfStock = state.products.filter((p) => p.stockQty <= 0).length;

    const totalOrderedUnits = state.orders.reduce(
      (s, o) => s + o.items.reduce((is, it) => is + it.quantity, 0),
      0
    );
    const totalDeliveredUnits = state.orders.reduce(
      (s, o) => s + o.items.reduce((is, it) => is + (it.deliveredQty ?? 0), 0),
      0
    );
    const dispatchFillRate =
      totalOrderedUnits > 0 ? Math.round((totalDeliveredUnits / totalOrderedUnits) * 100) : 0;

    const totalQcChecks = state.preparations.length * 5;
    const doneQcChecks = state.preparations.reduce(
      (s, p) => s + Object.values(p.qcChecklist).filter(Boolean).length,
      0
    );
    const qcRate = totalQcChecks > 0 ? Math.round((doneQcChecks / totalQcChecks) * 100) : 0;

    const deliveredShips = state.shipments.filter((s) => s.status === 'Teslim Edildi').length;
    const inTransitShips = state.shipments.filter((s) => s.status === 'Yolda').length;

    const whDistribution = MIKRO_WAREHOUSES.map((wh) => ({
      name: wh.length > 14 ? `${wh.slice(0, 14)}…` : wh,
      fullName: wh,
      adet: state.products.reduce((s, p) => s + (p.warehouseStock[wh] ?? 0), 0),
    })).filter((w) => w.adet > 0);

    return {
      totalStockQty,
      criticalProducts,
      outOfStock,
      dispatchFillRate,
      qcRate,
      deliveredShips,
      inTransitShips,
      whDistribution,
    };
  }, [state.products, state.orders, state.preparations, state.shipments]);

  // --- TECHNICAL SERVICE, STARTUP & WARRANTY METRICS ---
  const serviceMetrics = useMemo(() => {
    const completed = state.startups.filter(
      (s) =>
        s.status === 'Tamamlandı' ||
        s.status === 'ARIZA TAMAMLANDI' ||
        s.status === 'BAKIM YAPILDI'
    ).length;
    const completionRate =
      state.startups.length > 0 ? Math.round((completed / state.startups.length) * 100) : 0;
    const waitingParts = state.startups.filter((s) => s.status === 'YEDEK PARÇA BEKLİYOR').length;
    const totalKm = state.startups.reduce((s, st) => s + (st.travelKm ?? 0), 0);
    const totalHakedis = state.startups.reduce(
      (s, st) => s + (st.travelFeeTRY ?? 0) + (st.extraFeeTRY ?? 0),
      0
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    const activeWarranty = state.devices.filter(
      (d) => !d.noWarranty && d.warrantyEndDate >= todayStr
    ).length;
    const expiredWarranty = state.devices.length - activeWarranty;

    const typeMap = new Map<string, number>();
    for (const st of state.startups) {
      const t = st.serviceType ?? 'DEVREYE ALMA';
      typeMap.set(t, (typeMap.get(t) ?? 0) + 1);
    }
    const byServiceType = Array.from(typeMap.entries())
      .map(([name, adet]) => ({ name, adet }))
      .sort((a, b) => b.adet - a.adet)
      .slice(0, 8);

    const engMap = new Map<string, { name: string; total: number; done: number; km: number }>();
    for (const st of state.startups) {
      const k = st.engineerName || 'Atanmadı';
      const cur = engMap.get(k) ?? { name: k, total: 0, done: 0, km: 0 };
      cur.total += 1;
      if (
        st.status === 'Tamamlandı' ||
        st.status === 'ARIZA TAMAMLANDI' ||
        st.status === 'BAKIM YAPILDI'
      ) {
        cur.done += 1;
      }
      cur.km += st.travelKm ?? 0;
      engMap.set(k, cur);
    }
    const engineerLoad = Array.from(engMap.values()).sort((a, b) => b.total - a.total);

    const slaMap = new Map<string, number>();
    for (const mq of state.maintenanceQuotes) {
      slaMap.set(mq.slaTier, (slaMap.get(mq.slaTier) ?? 0) + 1);
    }
    const slaPie = Array.from(slaMap.entries()).map(([name, value], i) => ({
      name,
      value,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));

    return {
      completed,
      completionRate,
      waitingParts,
      totalKm,
      totalHakedis,
      activeWarranty,
      expiredWarranty,
      byServiceType,
      engineerLoad,
      slaPie,
    };
  }, [state.startups, state.devices, state.maintenanceQuotes]);

  // --- FINANCE & RISK METRICS ---
  const financeMetrics = useMemo(() => {
    const totalInvoiced = state.invoices.reduce((sum, i) => sum + i.grandTotal, 0);
    const totalCollected = state.invoices.reduce((sum, i) => sum + i.paidAmount, 0);
    const totalOpenReceivable = Math.max(0, totalInvoiced - totalCollected);
    const collectionRate = totalInvoiced > 0 ? Math.round((totalCollected / totalInvoiced) * 100) : 0;

    const customersWithRiskData = state.customers.filter(
      (customer) => customer.porkodCreditDataAvailable !== false
    );
    const totalCreditLimit = customersWithRiskData.reduce((s, c) => s + c.creditLimit, 0);
    const totalCustomerBalance = customersWithRiskData.reduce((s, c) => s + Math.max(0, c.balance), 0);
    const riskUtilRate =
      totalCreditLimit > 0 ? Math.round((totalCustomerBalance / totalCreditLimit) * 100) : 0;

    const topRiskCustomers = customersWithRiskData
      .filter((c) => c.creditLimit > 0)
      .map((c) => ({
        ...c,
        utilPct: Math.round((Math.max(0, c.balance) / c.creditLimit) * 100),
      }))
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 6);

    const invStatusMap = new Map<string, number>();
    for (const inv of state.invoices) {
      invStatusMap.set(inv.status, (invStatusMap.get(inv.status) ?? 0) + 1);
    }
    const invStatusPie = Array.from(invStatusMap.entries()).map(([name, value], i) => ({
      name,
      value,
      color: CHART_COLORS[i % CHART_COLORS.length],
    }));

    return {
      totalInvoiced,
      totalCollected,
      totalOpenReceivable,
      collectionRate,
      riskUtilRate,
      topRiskCustomers,
      invStatusPie,
    };
  }, [state.invoices, state.customers]);

  // --- AGENT / SELF-HEALING METRICS ---
  const agentMetrics = useMemo(() => {
    const configs = agentHub.getAllConfigs();
    const results = agentHub.getResults();
    const findings = agentHub.getFindings();

    const runningAgents = configs.filter((c) => agentHub.isAgentRunning(c.id)).length;
    const criticalFindings = findings.filter((f) => f.severity === 'critical' && !f.fixed).length;
    const warningFindings = findings.filter((f) => f.severity === 'warning' && !f.fixed).length;
    const infoFindings = findings.filter((f) => f.severity === 'info' && !f.fixed).length;
    const fixedFindings = findings.filter((f) => f.fixed).length;
    const totalFixable = findings.filter((f) => f.autoFixable).length;

    const autoHealedAgents = Array.from(results.values()).filter(
      (r) => Boolean(r.autoHealed) || Boolean(r.consecutiveFailures)
    ).length;

    const systemHealth = agentHub.getSystemHealth();

    return {
      runningAgents,
      totalAgents: configs.length,
      criticalFindings,
      warningFindings,
      infoFindings,
      fixedFindings,
      totalFindings: findings.length,
      totalFixable,
      autoHealedAgents,
      systemHealth,
    };
  }, []);

  if (!hasModulePerm('kpi').view) {
    return <AccessDeniedBanner moduleName="KPI & Yönetici Paneli" />;
  }

  const maintenancePipeline = state.maintenanceQuotes.reduce(
    (sum, q) => sum + calcLineTotals(q.items).grandTotal,
    0
  );

  const funnelData = [
    { name: 'Fırsatlar', adet: state.opportunities.length, color: '#6366F1' },
    { name: 'Teklifler', adet: state.quotes.length, color: '#0B1F3A' },
    { name: 'Siparişler', adet: state.orders.length, color: '#0056A4' },
    { name: 'Sevkiyat', adet: state.shipments.length, color: '#0EA5E9' },
    { name: 'İş Emri / Startup', adet: state.startups.length, color: '#10B981' },
    { name: 'Faturalar', adet: state.invoices.length, color: '#D9232E' },
  ];

  const visibleDepts = state.departments.filter((d) => canViewDept(d.id));

  const tabs: { id: KpiCategoryTab; label: string; icon: React.ReactNode }[] = [
    { id: 'overview', label: 'Özet', icon: <BarChart3 className="w-3.5 h-3.5" /> },
    { id: 'sales', label: 'Satış', icon: <TrendingUp className="w-3.5 h-3.5" /> },
    { id: 'warehouse', label: 'Depo ve Stok', icon: <Warehouse className="w-3.5 h-3.5" /> },
    { id: 'service', label: 'Teknik Servis', icon: <Wrench className="w-3.5 h-3.5" /> },
    ...(canSeeInvoiceSummary && canSeeCustomerRisk
      ? [{ id: 'finance' as const, label: 'Finans ve Tahsilat', icon: <Wallet className="w-3.5 h-3.5" /> }]
      : []),
    { id: 'agents' as const, label: 'Sistem Ajanları', icon: <Activity className="w-3.5 h-3.5" /> },
  ];

  const overviewCards: KpiCardItem[] = [
    ...(canSeeInvoiceSummary
      ? [
          {
            label: 'Toplam Faturalanan Ciro',
            value: formatAmount(financeMetrics.totalInvoiced),
            badge: canSeeCustomerRisk && invoiceAccess !== 'hidden' ? `%${financeMetrics.collectionRate} Tahsilat` : undefined,
            sublabel: canSeeCustomerRisk ? `Açık Alacak: ${formatAmount(financeMetrics.totalOpenReceivable)}` : undefined,
            accent: 'blue' as const,
            icon: <TrendingUp className="w-4 h-4" />,
          },
        ]
      : []),
    ...(priceAccess !== 'hidden' && hasModulePerm('quotes').view && hasModulePerm('orders').view
      ? [
          {
            label: 'Teklif & Sipariş Hacmi',
            value: formatAmount(salesMetrics.quoteTotalTRY + salesMetrics.orderTotalTRY),
            badge: `%${salesMetrics.quoteConvRate} Dönüşüm`,
            sublabel: `${state.quotes.length} Teklif • ${state.orders.length} Sipariş`,
            accent: 'navy' as const,
            icon: <FileCheck2 className="w-4 h-4" />,
          },
        ]
      : []),
    {
      label: 'Depo & Sevkiyat Karşılama',
      value: `%${warehouseMetrics.dispatchFillRate}`,
      badge: `${warehouseMetrics.deliveredShips}/${state.shipments.length} Teslim`,
      sublabel: `${warehouseMetrics.totalStockQty} Adet Toplam Stok • Kalite Kontrol %${warehouseMetrics.qcRate}`,
      accent: 'amber',
      icon: <Truck className="w-4 h-4" />,
    },
    {
      label: 'Teknik Servis & Startup',
      value: `${serviceMetrics.completed} / ${state.startups.length}`,
      badge: `%${serviceMetrics.completionRate} Tamam`,
      sublabel: `${serviceMetrics.activeWarranty} Garantili Cihaz • ${serviceMetrics.waitingParts} Parça Bekleyen`,
      accent: 'emerald',
      icon: <Cpu className="w-4 h-4" />,
    },
    {
      label: 'Sistem Ajanları Durumu',
      value: `${agentMetrics.runningAgents}/${agentMetrics.totalAgents} Aktif`,
      badge: agentMetrics.systemHealth.overall === 'healthy' ? 'Sağlıklı' : agentMetrics.systemHealth.overall === 'degraded' ? 'Degradet' : 'Kritik',
      sublabel: `${agentMetrics.autoHealedAgents} Otomatik İyileştirme • ${agentMetrics.fixedFindings} Düzeltme`,
      accent: agentMetrics.systemHealth.overall === 'healthy' ? 'emerald' : agentMetrics.systemHealth.overall === 'degraded' ? 'amber' : 'red',
      icon: <Activity className="w-4 h-4" />,
    },
  ];

  return (
    <div>
      <PageHeader
        title="Genel Bakış"
      />

      {/* Category Switcher Tabs */}
      <div className="flex flex-wrap gap-1.5 mb-5 border-b border-slate-200 pb-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-[#0B1F3A] text-white shadow-2xs'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* TAB 1: EXECUTIVE OVERVIEW */}
      {activeTab === 'overview' && (
        <>
          <ModuleKpiStrip items={overviewCards} />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
            {canSeeInvoiceSummary && (
              <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      Aylık Gelir Dağılımı
                    </h2>
                    <p className="text-xs text-slate-500">
                      Son 6 aylık satış ve servis faturaları (TL)
                    </p>
                  </div>
                  <Wallet className="w-4 h-4 text-slate-400" />
                </div>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={monthlyTrend} barGap={6}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                      <XAxis dataKey="ay" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `${(v / 1000000).toFixed(1)}M`}
                      />
                      <Tooltip
                        formatter={(val: number) => formatCurrencyTRY(val)}
                        contentStyle={{ borderRadius: '8px', border: '1px solid #e2e8f0', fontSize: '12px' }}
                      />
                      <Bar dataKey="cihazCiro" name="Cihaz & Proje Ciro" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="bakimGaranti" name="Bakım & Garanti" fill="#0056A4" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">Kayıt Dağılımı</h2>
                  <p className="text-xs text-slate-500">Modüllere göre aktif kayıt sayıları</p>
                </div>
                <ClipboardCheck className="w-4 h-4 text-slate-400" />
              </div>
              <div className="h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={funnelData}
                      dataKey="adet"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={42}
                      outerRadius={68}
                      paddingAngle={3}
                    >
                      {funnelData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2">
                {funnelData.map((f) => (
                  <div key={f.name} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: f.color }} />
                      {f.name}
                    </span>
                    <span className="font-semibold text-slate-900 tabular-nums">{f.adet}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0056A4]" />
                  Yaklaşan Bakım Sözleşmeleri
                </h3>
                {priceAccess !== 'hidden' && (
                  <span className="text-xs font-bold text-[#0056A4] tabular-nums">
                    {formatAmount(maintenancePipeline)}
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {state.maintenanceQuotes.slice(0, 5).map((mq) => {
                  const cust = state.customers.find((c) => c.id === mq.customerId);
                  return (
                    <div key={mq.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {cust?.name ?? mq.quoteNo}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {mq.slaTier} • Sonraki Bakım: {mq.nextMaintenanceDate}
                        </div>
                      </div>
                      <StatusBadge status={mq.status} />
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0056A4]" />
                  Departmanlar ({visibleDepts.length})
                </h3>
                <span className="text-[11px] text-slate-500">{state.users.length} Aktif Kullanıcı</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {visibleDepts.map((d) => {
                  const userCount = state.users.filter((u) => u.departmentId === d.id).length;
                  return (
                    <div
                      key={d.id}
                      className="border border-slate-200 rounded-md px-3 py-2 flex items-center justify-between bg-slate-50/50"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-bold text-[#0056A4] mr-1.5">{d.code}</span>
                        <span className="font-medium text-slate-800 truncate">{d.name}</span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                        {userCount} kişi
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: SALES & COMMERCIAL KPI */}
      {activeTab === 'sales' && (
        <>
          <ModuleKpiStrip
            items={[
              {
                label: 'Teklif → Sipariş Dönüşüm',
                value: `%${salesMetrics.quoteConvRate}`,
                badge: `${salesMetrics.pendingQuotes} Onay Bekliyor`,
                sublabel: `Toplam ${state.quotes.length} Verilen Teklif`,
                accent: 'blue',
                icon: <FileCheck2 className="w-4 h-4" />,
              },
              ...(priceAccess !== 'hidden'
                ? [
                    {
                      label: 'Toplam Teklif Hacmi',
                      value: formatAmount(salesMetrics.quoteTotalTRY),
                      sublabel: `Ortalama Teklif: ${formatAmount(salesMetrics.avgQuoteTRY)}`,
                      accent: 'navy' as const,
                      icon: <TrendingUp className="w-4 h-4" />,
                    },
                    {
                      label: 'Alınan Sipariş Hacmi',
                      value: formatAmount(salesMetrics.orderTotalTRY),
                      badge: `${state.orders.length} Sipariş`,
                      sublabel: 'Aktif Kurumsal Sipariş Toplamı',
                      accent: 'emerald' as const,
                      icon: <ShoppingCart className="w-4 h-4" />,
                    },
                  ]
                : []),
              {
                label: 'Açık Fırsatlar',
                value: `${salesMetrics.openOpps} Fırsat`,
                sublabel:
                  priceAccess !== 'hidden'
                    ? `Pipeline: ${formatAmount(salesMetrics.oppPipelineTRY)}`
                    : `${state.opportunities.length} Toplam Fırsat`,
                accent: 'amber',
                icon: <Target className="w-4 h-4" />,
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Satış Temsilcisi Özeti
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Sorumlu bazlı teklif, sipariş ve tutar dağılımı
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <th className="py-2 px-3">Sorumlu Kodu / Adı</th>
                      <th className="py-2 px-3 text-right">Teklif Adedi</th>
                      <th className="py-2 px-3 text-right">Sipariş Adedi</th>
                      {priceAccess !== 'hidden' && (
                        <th className="py-2 px-3 text-right">Toplam Teklif Hacmi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {salesMetrics.repBoard.map((r) => {
                      const usr = state.users.find((u) => u.salesRepCode === r.rep);
                      return (
                        <tr key={r.rep} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3">
                            <span className="font-mono font-bold text-[#0056A4]">{r.rep}</span>
                            {usr && <span className="ml-2 text-slate-700 font-medium">{usr.name}</span>}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold">{r.quotes}</td>
                          <td className="py-2.5 px-3 text-right tabular-nums font-semibold text-emerald-700">
                            {r.orders}
                          </td>
                          {priceAccess !== 'hidden' && (
                            <td className="py-2.5 px-3 text-right tabular-nums font-bold text-slate-900">
                              {formatAmount(r.volumeTRY)}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">Döviz Cinsi Dağılımı</h3>
              <p className="text-xs text-slate-500 mb-3">Verilen tekliflerin döviz kırılımı</p>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={salesMetrics.currencyPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={68}
                      paddingAngle={4}
                    >
                      {salesMetrics.currencyPie.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2 text-xs">
                {salesMetrics.currencyPie.map((c) => (
                  <div key={c.name} className="flex justify-between">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: c.color }} />
                      {c.name}
                    </span>
                    <strong className="tabular-nums">{c.value} Teklif</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 3: WAREHOUSE, STOCK & LOGISTICS KPI */}
      {activeTab === 'warehouse' && (
        <>
          <ModuleKpiStrip
            items={[
              {
                label: 'Toplam Fiziksel Stok',
                value: `${warehouseMetrics.totalStockQty} Adet`,
                badge: `${state.products.length} SKU`,
                sublabel: `${MIKRO_WAREHOUSES.length} Mikro Deposu Toplamı`,
                accent: 'navy',
                icon: <Package className="w-4 h-4" />,
              },
              {
                label: 'Kritik / Tükenen Stok',
                value: `${warehouseMetrics.criticalProducts} Kritik`,
                badge: `${warehouseMetrics.outOfStock} Stok Yok`,
                sublabel: '6 adet ve altı kritik eşik takibi',
                accent: 'red',
                icon: <AlertTriangle className="w-4 h-4" />,
              },
              {
                label: 'Sipariş Sevk Karşılama',
                value: `%${warehouseMetrics.dispatchFillRate}`,
                badge: `Kalite %${warehouseMetrics.qcRate}`,
                sublabel: `${state.preparations.length} Hazırlık Formu`,
                accent: 'blue',
                icon: <ClipboardCheck className="w-4 h-4" />,
              },
              {
                label: 'Sevkiyat Teslimat',
                value: `${warehouseMetrics.deliveredShips} / ${state.shipments.length}`,
                badge: `${warehouseMetrics.inTransitShips} Yolda`,
                sublabel: `${state.warehouseTransfers.length} Depolar Arası Transfer`,
                accent: 'emerald',
                icon: <Truck className="w-4 h-4" />,
              },
            ]}
          />

          <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
            <h3 className="text-sm font-semibold text-slate-900 mb-1">
              Depo Bazlı Stok Dağılımı
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Depolardaki mevcut ürün adetleri
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={warehouseMetrics.whDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  <Bar dataKey="adet" name="Stok Adedi" fill="#0056A4" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}

      {/* TAB 4: TECHNICAL SERVICE, STARTUP & WARRANTY KPI */}
      {activeTab === 'service' && (
        <>
          <ModuleKpiStrip
            items={[
              {
                label: 'İş Emri Tamamlama Oranı',
                value: `%${serviceMetrics.completionRate}`,
                badge: `${serviceMetrics.completed}/${state.startups.length}`,
                sublabel: `${serviceMetrics.waitingParts} Yedek Parça Bekleyen`,
                accent: 'emerald',
                icon: <CheckCircle2 className="w-4 h-4" />,
              },
              {
                label: 'Garantili Cihaz Sicili',
                value: `${serviceMetrics.activeWarranty} Aktif`,
                badge: `${serviceMetrics.expiredWarranty} Garanti Dışı`,
                sublabel: `Toplam ${state.devices.length} Kayıtlı Seri No`,
                accent: 'blue',
                icon: <ShieldCheck className="w-4 h-4" />,
              },
              {
                label: 'Toplam Saha Yol & Hakediş',
                value: `${serviceMetrics.totalKm} km`,
                badge:
                  costAccess !== 'hidden' ? formatAmount(serviceMetrics.totalHakedis) : undefined,
                sublabel: 'Teknik servis saha operasyon verisi',
                accent: 'amber',
                icon: <Wrench className="w-4 h-4" />,
              },
              {
                label: 'Planlı Bakım Sözleşmeleri',
                value: `${state.maintenanceQuotes.length} Sözleşme`,
                sublabel:
                  priceAccess !== 'hidden'
                    ? `Toplam Hacim: ${formatAmount(maintenancePipeline)}`
                    : 'Aktif SLA bakım kayıtları',
                accent: 'navy',
                icon: <CalendarClock className="w-4 h-4" />,
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Servis Tipine Göre İş Emirleri
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                İşlem türüne göre kayıt sayıları
              </p>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={serviceMetrics.byServiceType}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#475569' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                    <Bar dataKey="adet" name="İş Emri Sayısı" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Teknisyen / Mühendis İş Yükü
              </h3>
              <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                {serviceMetrics.engineerLoad.map((e) => (
                  <div key={e.name} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">{e.name}</div>
                      <div className="text-[10px] text-slate-500">
                        {e.done}/{e.total} tamamlandı • {e.km} km
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-[#0056A4] font-bold tabular-nums">
                      {e.total} İş Emri
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 5: FINANCE, RISK & COLLECTION KPI (Zero-Leakage) */}
      {activeTab === 'finance' && canSeeInvoiceSummary && canSeeCustomerRisk && (
        <>
          <ModuleKpiStrip
            items={[
              {
                label: 'Toplam Faturalanan',
                value: formatAmount(financeMetrics.totalInvoiced),
                badge: `${state.invoices.length} Fatura`,
                sublabel: 'e-Fatura & Hizmet Faturaları',
                accent: 'navy',
                icon: <Wallet className="w-4 h-4" />,
              },
              {
                label: 'Tahsil Edilen Tutar',
                value: formatAmount(financeMetrics.totalCollected),
                badge: `%${financeMetrics.collectionRate}`,
                sublabel: 'Gerçekleşen tahsilat oranı',
                accent: 'emerald',
                icon: <CheckCircle2 className="w-4 h-4" />,
              },
              {
                label: 'Açık Alacak Bakiyesi',
                value: formatAmount(financeMetrics.totalOpenReceivable),
                sublabel: 'Vadesi bekleyen / kısmi ödenen',
                accent: 'red',
                icon: <AlertTriangle className="w-4 h-4" />,
              },
              {
                label: 'Cari Kredi Risk Kullanımı',
                value: `%${financeMetrics.riskUtilRate}`,
                badge: `${state.customers.length} Cari`,
                sublabel: 'Toplam Bakiye / Kredi Limiti',
                accent: 'amber',
                icon: <Building2 className="w-4 h-4" />,
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-3">
                Yüksek Bakiyeli Cariler
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500">
                      <th className="py-2 px-3">Cari Unvanı</th>
                      <th className="py-2 px-3 text-right">Güncel Bakiye</th>
                      <th className="py-2 px-3 text-right">Kredi Limiti</th>
                      <th className="py-2 px-3 text-right">Risk Kullanımı</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {financeMetrics.topRiskCustomers.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-900">{c.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{c.code}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums font-semibold">
                          {c.porkodCreditDataAvailable === false ? 'ERP verisi yok' : formatAmount(c.balance)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-600">
                          {c.porkodCreditDataAvailable === false ? 'ERP verisi yok' : formatAmount(c.creditLimit)}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums">
                          <span
                            className={`px-2 py-0.5 rounded font-bold text-[11px] ${
                              c.utilPct >= 80
                                ? 'bg-red-50 text-red-700'
                                : c.utilPct >= 50
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            %{c.utilPct}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">Fatura Durum Dağılımı</h3>
              <p className="text-xs text-slate-500 mb-3">Ödenen, kısmi ödenen ve taslak faturalar</p>
              <div className="h-48">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={financeMetrics.invStatusPie}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={40}
                      outerRadius={68}
                      paddingAngle={4}
                    >
                      {financeMetrics.invStatusPie.map((e) => (
                        <Cell key={e.name} fill={e.color} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={{ borderRadius: '8px', fontSize: '12px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-1.5 mt-2 text-xs">
                {financeMetrics.invStatusPie.map((s) => (
                  <div key={s.name} className="flex justify-between">
                    <span className="flex items-center gap-2 text-slate-600">
                      <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: s.color }} />
                      {s.name}
                    </span>
                    <strong className="tabular-nums">{s.value} Adet</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 6: AGENT / SELF-HEALING MONITORING */}
      {activeTab === 'agents' && (
        <>
          <ModuleKpiStrip
            items={[
              {
                label: 'Aktif Ajan Sayısı',
                value: `${agentMetrics.runningAgents}/${agentMetrics.totalAgents}`,
                badge: agentMetrics.systemHealth.overall === 'healthy' ? 'Sistem Sağlıklı' : agentMetrics.systemHealth.overall === 'degraded' ? 'Sistem Degradet' : 'Sistem Kritik',
                sublabel: `Son kontrol: ${new Date(agentMetrics.systemHealth.lastCheck).toLocaleTimeString('tr-TR')}`,
                accent: agentMetrics.systemHealth.overall === 'healthy' ? 'emerald' : agentMetrics.systemHealth.overall === 'degraded' ? 'amber' : 'red',
                icon: <Activity className="w-4 h-4" />,
              },
              {
                label: 'Toplam Tespit Edilen Bulgular',
                value: `${agentMetrics.totalFindings}`,
                badge: `${agentMetrics.fixedFindings} Düzeltildi`,
                sublabel: `Kritik: ${agentMetrics.criticalFindings} • Uyarı: ${agentMetrics.warningFindings} • Bilgi: ${agentMetrics.infoFindings}`,
                accent: agentMetrics.criticalFindings > 0 ? 'red' : agentMetrics.warningFindings > 0 ? 'amber' : 'blue',
                icon: <AlertTriangle className="w-4 h-4" />,
              },
              {
                label: 'Otomatik İyileştirme',
                value: `${agentMetrics.autoHealedAgents} Ajan`,
                badge: `${agentMetrics.totalFixable} Düzeltilebilir`,
                sublabel: 'Çökmüş ajanı otomatik yeniden başlatma',
                accent: 'blue',
                icon: <RefreshCw className="w-4 h-4" />,
              },
              {
                label: 'Bekleyen Manuel Müdahale',
                value: `${agentMetrics.criticalFindings + agentMetrics.warningFindings}`,
                badge: 'Otomatik düzeltilemeyen',
                sublabel: 'Ajan Monitörü panelinden düzenleyin',
                accent: agentMetrics.criticalFindings > 0 ? 'red' : 'amber',
                icon: <Zap className="w-4 h-4" />,
              },
            ]}
          />

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Agent Status Cards */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Ajan Durumları
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Tüm sistem ajanlarının canlılık ve otomatik iyileştirme durumu
              </p>
              <div className="divide-y divide-slate-100">
                {agentHub.getAllConfigs().map((cfg) => {
                  const result = agentHub.getResults().get(cfg.id);
                  const st = result?.status || 'idle';
                  const isRunning = agentHub.isAgentRunning(cfg.id);
                  const uptime = agentHub.getAgentUptime(cfg.id);
                  const restarts = agentHub.getAgentRestartCount(cfg.id);
                  const failures = agentHub.getAgentFailureCount(cfg.id);
                  const agentFindings = agentHub.getFindings().filter((f) => f.agentId === cfg.id);
                  const unFixed = agentFindings.filter((f) => !f.fixed);
                  const color =
                    st === 'healthy'
                      ? 'text-emerald-600 bg-emerald-50'
                      : st === 'warning'
                      ? 'text-amber-600 bg-amber-50'
                      : st === 'critical'
                      ? 'text-red-600 bg-red-50'
                      : 'text-slate-500 bg-slate-50';
                  return (
                    <div key={cfg.id} className="p-3 flex items-center justify-between">
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className={`w-2 h-2 rounded-full ${isRunning ? 'bg-blue-400 animate-pulse' : 'bg-slate-400'}`}></div>
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-baseline gap-2">
                            <span className="font-semibold text-slate-900 text-sm truncate">{cfg.name}</span>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${color}`}>{st}</span>
                          </div>
                          <div className="text-[10px] text-slate-500 truncate">{cfg.description}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5 space-y-1">
                            {uptime > 0 && <div>Çalışma süresi: ${Math.floor(uptime / 1000)}s</div>}
                            {restarts > 0 && <div className="text-orange-600">Yeniden başlatma: {restarts}</div>}
                            {failures > 0 && <div className="text-red-600">Ardışık hata: {failures}</div>}
                            <div>Bulgu: {unFixed.length} beklemede</div>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => agentHub.runAgentOnce(cfg.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                          title="Şimdi çalıştır"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => agentHub.restartAgent(cfg.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-orange-50 hover:text-orange-600 transition-colors"
                          title="Yeniden başlat"
                        >
                          <Activity className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Recent Findings */}
            <div className="bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
              <h3 className="text-sm font-semibold text-slate-900 mb-1">
                Son Tespit Edilen Bulgular
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Ajanlar tarafından tespit edilen ve düzeltme bekleyen kayıtlar
              </p>
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {agentHub.getFindings().slice(0, 20).length === 0 ? (
                  <div className="p-4 text-center text-slate-400 text-sm">
                    <CheckCircle2 className="w-6 h-6 mx-auto mb-2 opacity-50" />
                    <div>Bulgu bulunamadı. Sistem temiz.</div>
                  </div>
                ) : (
                  agentHub.getFindings().slice(0, 20).map((f) => {
                    const sevColor =
                      f.severity === 'critical'
                        ? 'text-red-600 bg-red-50'
                        : f.severity === 'warning'
                        ? 'text-amber-600 bg-amber-50'
                        : 'text-blue-600 bg-blue-50';
                    return (
                      <div key={f.id} className="p-2.5 flex items-start justify-between">
                        <div className="flex items-start gap-2 flex-1 min-w-0">
                          <div className={`w-2 h-2 rounded-full mt-1 ${sevColor.split(' ')[1]}`}></div>
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-baseline gap-1">
                              <span className="font-semibold text-slate-900 text-xs truncate">{f.title}</span>
                              <span className={`px-1 py-0 rounded text-[10px] font-bold ${sevColor}`}>{f.severity}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 mt-0.5">{f.description}</div>
                            <div className="text-[10px] text-slate-400 mt-1">
                              {new Date(f.detectedAt).toLocaleString('tr-TR')} • {f.fixed ? 'Düzeltildi' : 'Beklemede'}
                            </div>
                          </div>
                        </div>
                        {!f.fixed && f.autoFixable && (
                          <button
                            onClick={() => agentHub.fixFinding(f.id)}
                            className="px-2 py-1 rounded-md text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700"
                            title="Düzelt"
                          >
                            <Zap className="w-3 h-3" />
                          </button>
                        )}
                        {f.fixed && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Düzeltildi
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
              <div className="mt-3 flex justify-end">
                <button
                  onClick={() => agentHub.fixAllFixable()}
                  className="px-3 py-1.5 rounded-md text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <Zap className="w-3.5 h-3.5" /> Tümünü Düzelt
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
