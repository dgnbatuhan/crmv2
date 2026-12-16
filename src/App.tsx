import React, { Component, Suspense, lazy, useEffect, useState } from 'react';
import { CRMProvider, useCRM } from './context/CRMContext';
import { ModuleId } from './types/crm';
import { NAV_GROUPS, Sidebar } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { Login } from './pages/Login';
import { getAccessToken, getMe, logout, setAccessToken } from './services/api';

const KpiDashboard = lazy(() => import('./components/modules/KpiDashboard').then((m) => ({ default: m.KpiDashboard })));
const PipelineModule = lazy(() => import('./components/modules/PipelineModule').then((m) => ({ default: m.PipelineModule })));
const OpportunitiesModule = lazy(() => import('./components/modules/OpportunitiesModule').then((m) => ({ default: m.OpportunitiesModule })));
const QuotesModule = lazy(() => import('./components/modules/QuotesModule').then((m) => ({ default: m.QuotesModule })));
const OrdersModule = lazy(() => import('./components/modules/OrdersModule').then((m) => ({ default: m.OrdersModule })));
const CustomersView = lazy(() => import('./components/modules/CustomersView').then((m) => ({ default: m.CustomersView })));
const ProductsView = lazy(() => import('./components/modules/ProductsView').then((m) => ({ default: m.ProductsView })));
const DevicesModule = lazy(() => import('./components/modules/DevicesModule').then((m) => ({ default: m.DevicesModule })));
const WarehouseTransferModule = lazy(() => import('./components/modules/WarehouseTransferModule').then((m) => ({ default: m.WarehouseTransferModule })));
const PreparationModule = lazy(() => import('./components/modules/PreparationModule').then((m) => ({ default: m.PreparationModule })));
const ShipmentModule = lazy(() => import('./components/modules/ShipmentModule').then((m) => ({ default: m.ShipmentModule })));
const StartupModule = lazy(() => import('./components/modules/StartupModule').then((m) => ({ default: m.StartupModule })));
const MaintenanceModule = lazy(() => import('./components/modules/MaintenanceModule').then((m) => ({ default: m.MaintenanceModule })));
const InvoiceModule = lazy(() => import('./components/modules/InvoiceModule').then((m) => ({ default: m.InvoiceModule })));
const LedgersModule = lazy(() => import('./components/modules/LedgersModule').then((m) => ({ default: m.LedgersModule })));
const AutomationModule = lazy(() => import('./components/modules/AutomationModule').then((m) => ({ default: m.AutomationModule })));
const AuditLogModule = lazy(() => import('./components/modules/AuditLogModule').then((m) => ({ default: m.AuditLogModule })));
const OrgPermissionsModule = lazy(() => import('./components/modules/OrgPermissionsModule').then((m) => ({ default: m.OrgPermissionsModule })));
const SystemSettingsModule = lazy(() => import('./components/modules/SystemSettingsModule').then((m) => ({ default: m.SystemSettingsModule })));
const ExternalStartupPortal = lazy(() => import('./components/modules/ExternalStartupPortal').then((m) => ({ default: m.ExternalStartupPortal })));
const ApprovalsModule = lazy(() => import('./components/modules/ApprovalsModule').then((m) => ({ default: m.ApprovalsModule })));
const CalendarModule = lazy(() => import('./components/modules/CalendarModule').then((m) => ({ default: m.CalendarModule })));
const ReportsModule = lazy(() => import('./components/modules/ReportsModule').then((m) => ({ default: m.ReportsModule })));
const AgentMonitorModule = lazy(() => import('./components/modules/AgentMonitorModule').then((m) => ({ default: m.AgentMonitorModule })));

class ModuleErrorBoundary extends Component<
  { resetKey: string; children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error) {
      this.setState({ error: null });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-900">
          <h3 className="text-sm font-bold">Modül yüklenirken beklenmeyen bir hata oluştu</h3>
          <p className="mt-1 text-xs text-rose-700 font-mono">{this.state.error.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
          >
            Yeniden Dene
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const CRMShell: React.FC<{ onLogout?: () => void }> = ({ onLogout }) => {
  const { activeUser, hasModulePerm, toasts, dismissToast } = useCRM();
  const [activeModule, setActiveModule] = useState<ModuleId>('pipeline');
  const [externalPortalOpen, setExternalPortalOpen] = useState<boolean>(
    () => window.location.hash === '#devreye-alma-talebi'
  );

  useEffect(() => {
    const onHash = () => {
      setExternalPortalOpen(window.location.hash === '#devreye-alma-talebi');
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const openExternalPortal = () => {
    window.location.hash = '#devreye-alma-talebi';
    setExternalPortalOpen(true);
  };

  const closeExternalPortal = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setExternalPortalOpen(false);
    setActiveModule('startup');
  };

  // Strict Zero-Leakage: If the active user doesn't have permission for the current module,
  // automatically redirect to their first permitted module.
  useEffect(() => {
    if (!hasModulePerm(activeModule).view) {
      for (const g of NAV_GROUPS) {
        for (const item of g.items) {
          if (hasModulePerm(item.id).view) {
            setTimeout(() => setActiveModule(item.id), 0);
            return;
          }
        }
      }
    }
  }, [activeUser.id, activeUser.roleId, activeModule, hasModulePerm]);

  if (externalPortalOpen) {
    return <Suspense fallback={<div className="p-8 text-sm text-slate-500">Modül yükleniyor...</div>}><ExternalStartupPortal onBackToCRM={closeExternalPortal} /></Suspense>;
  }

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-slate-50 text-slate-900">
      <div className="sticky top-0 z-30 w-full shrink-0">
        <Sidebar activeModule={activeModule} onSelect={setActiveModule} />
        <Topbar onNavigateModule={setActiveModule} onLogout={onLogout} />
      </div>
      <main className="mx-auto w-full min-w-0 max-w-[1600px] flex-1 px-4 py-5 sm:px-6 lg:px-8">
          <ModuleErrorBoundary resetKey={activeModule}>
          <Suspense fallback={<div className="rounded-lg border border-slate-200 bg-white p-8 text-sm text-slate-500">Modül yükleniyor...</div>}>
          {activeModule === 'kpi' && <KpiDashboard />}
          {activeModule === 'pipeline' && (
            <PipelineModule onNavigateModule={setActiveModule} />
          )}
          {activeModule === 'opportunities' && (
            <OpportunitiesModule onNavigateQuotes={() => setActiveModule('quotes')} />
          )}
          {activeModule === 'quotes' && (
            <QuotesModule onNavigateOrders={() => setActiveModule('orders')} />
          )}
          {activeModule === 'orders' && (
            <OrdersModule
              onNavigatePrep={() => setActiveModule('preparation')}
              onNavigateShipment={() => setActiveModule('shipment')}
            />
          )}
          {activeModule === 'customers' && <CustomersView />}
          {activeModule === 'products' && <ProductsView />}
          {activeModule === 'devices' && (
            <DevicesModule onNavigateStartup={() => setActiveModule('startup')} />
          )}
          {activeModule === 'warehouseTransfer' && <WarehouseTransferModule />}
          {activeModule === 'preparation' && (
            <PreparationModule onNavigateShipment={() => setActiveModule('shipment')} />
          )}
          {activeModule === 'shipment' && (
            <ShipmentModule onNavigateStartup={() => setActiveModule('startup')} />
          )}
          {activeModule === 'startup' && (
            <StartupModule
              onNavigateMaintenance={() => setActiveModule('maintenance')}
              onOpenExternalPortal={openExternalPortal}
            />
          )}
          {activeModule === 'maintenance' && (
            <MaintenanceModule onNavigateInvoices={() => setActiveModule('invoices')} />
          )}
          {activeModule === 'invoices' && <InvoiceModule />}
          {activeModule === 'ledgers' && <LedgersModule />}
          {activeModule === 'automation' && <AutomationModule />}
          {activeModule === 'audit' && <AuditLogModule />}
          {activeModule === 'org' && <OrgPermissionsModule />}
          {activeModule === 'settings' && <SystemSettingsModule />}
          {activeModule === 'approvals' && <ApprovalsModule />}
          {activeModule === 'calendar' && <CalendarModule />}
          {activeModule === 'reports' && <ReportsModule />}
          {activeModule === 'agent-monitor' && <AgentMonitorModule />}
          </Suspense>
          </ModuleErrorBoundary>
      </main>
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-[70] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
        >
          {toasts.map((toast) => {
            const tone =
              toast.kind === 'error'
                ? 'bg-red-950 text-white border-red-700'
                : toast.kind === 'warning'
                  ? 'bg-amber-950 text-amber-50 border-amber-700'
                  : toast.kind === 'success'
                    ? 'bg-emerald-950 text-emerald-50 border-emerald-700'
                    : 'bg-[#0B1F3A] text-white border-slate-700';
            return (
              <div
                key={toast.id}
                className={`pointer-events-auto rounded-lg border px-4 py-3 shadow-xl text-xs flex items-start justify-between gap-3 ${tone}`}
              >
                <div className="min-w-0">
                  <div className="font-bold">{toast.title}</div>
                  {toast.message && (
                    <div className="text-[11px] opacity-90 mt-0.5 break-words">{toast.message}</div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="shrink-0 text-white/70 hover:text-white font-bold px-1"
                  aria-label="Bildirimi kapat"
                >
                  ×
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const token = getAccessToken() || (() => {
      try {
        return localStorage.getItem('crm_access_token');
      } catch {
        return null;
      }
    })();

    if (!token) {
      setTimeout(() => {
        setIsAuthenticated(false);
        setLoading(false);
      }, 0);
      return;
    }

    setAccessToken(token);
    getMe()
      .then(() => {
        if (active) setIsAuthenticated(true);
      })
      .catch(() => {
        setAccessToken(null);
        if (active) setIsAuthenticated(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  const handleLogout = async () => {
    await logout();
    setIsAuthenticated(false);
  };

  return (
    <CRMProvider>
      <CRMShell onLogout={handleLogout} />
    </CRMProvider>
  );
}
