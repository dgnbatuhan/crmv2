import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  RefreshCw,
  Play,
  Pause,
  StopCircle,
  CheckCircle,
  Info,
  Zap,
  Save,
  Activity,
  Shield,
  Database,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import {
  agentHub,
  AgentStatus,
} from '../../services/agent-hub';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';

const STATUS_COLORS: Record<AgentStatus, { bg: string; text: string; border: string; dot: string }> = {
  idle: { bg: 'bg-slate-50', text: 'text-slate-500', border: 'border-slate-200', dot: 'bg-slate-400' },
  running: { bg: 'bg-blue-50', text: 'text-blue-600', border: 'border-blue-200', dot: 'bg-blue-400 animate-pulse' },
  healthy: { bg: 'bg-emerald-50', text: 'text-emerald-600', border: 'border-emerald-200', dot: 'bg-emerald-400' },
  warning: { bg: 'bg-amber-50', text: 'text-amber-600', border: 'border-amber-200', dot: 'bg-amber-400' },
  critical: { bg: 'bg-red-50', text: 'text-red-600', border: 'border-red-200', dot: 'bg-red-400 animate-pulse' },
  offline: { bg: 'bg-slate-100', text: 'text-slate-400', border: 'border-slate-300', dot: 'bg-slate-300' },
};

const OPERATION_COLORS: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
  Çalıştırma: { bg: 'bg-blue-50', text: 'text-blue-600', icon: <Activity className="w-3 h-3" /> },
  Düzeltme: { bg: 'bg-emerald-50', text: 'text-emerald-600', icon: <Save className="w-3 h-3" /> },
  Başlatma: { bg: 'bg-blue-50', text: 'text-blue-600', icon: <Play className="w-3 h-3" /> },
  'Yeniden Başlatma': { bg: 'bg-orange-50', text: 'text-orange-600', icon: <RefreshCw className="w-3 h-3" /> },
  'Otomatik İyileştirme': { bg: 'bg-amber-50', text: 'text-amber-600', icon: <Shield className="w-3 h-3" /> },
  Hata: { bg: 'bg-red-50', text: 'text-red-600', icon: <AlertTriangle className="w-3 h-3" /> },
  Durdurma: { bg: 'bg-slate-50', text: 'text-slate-600', icon: <StopCircle className="w-3 h-3" /> },
  'Tüm Ajanları Sıfırla': { bg: 'bg-slate-50', text: 'text-slate-600', icon: <Database className="w-3 h-3" /> },
};

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return iso;
  }
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch {
    return iso;
  }
}

const FILTER_OPTIONS: Array<{ id: 'all' | 'success' | 'warning' | 'error' | 'info'; label: string; icon: React.ReactNode }> = [
  { id: 'all', label: 'Tümü', icon: <Info className="w-3 h-3" /> },
  { id: 'success', label: 'Başarılı', icon: <CheckCircle className="w-3 h-3" /> },
  { id: 'warning', label: 'Uyarı', icon: <AlertTriangle className="w-3 h-3" /> },
  { id: 'error', label: 'Hata', icon: <AlertTriangle className="w-3 h-3" /> },
  { id: 'info', label: 'Bilgi', icon: <Info className="w-3 h-3" /> },
];

export function AgentMonitorModule() {
  const { hasModulePerm } = useCRM();
  const perm = hasModulePerm('automation');

  const [isRunning, setIsRunning] = useState(agentHub.isRunning());
  const [fixModalOpen, setFixModalOpen] = useState(false);
  const [showActivity, setShowActivity] = useState(true);
  const [activityFilter, setActivityFilter] = useState<'all' | 'success' | 'warning' | 'error' | 'info'>('all');

  useEffect(() => {
    if (!perm.view) return;

    agentHub.setCallbacks({
      onResult: () => {
        setIsRunning(agentHub.isRunning());
      },
      onFinding: () => {
        // Findings are read directly from agentHub in render
      },
      onSystemHealth: () => {
        // System health updated
      },
    });

    if (!agentHub.isRunning()) {
      agentHub.startAll();
    }
  }, [perm.view]);

  const handleStartAll = () => {
    agentHub.startAll();
    setIsRunning(true);
  };

  const handleStopAll = () => {
    agentHub.stopAll();
    setIsRunning(false);
  };

  const handleRunOnce = async (id: string) => {
    await agentHub.runAgentOnce(id);
    setIsRunning(agentHub.isRunning());
  };

  const handleRestartAgent = async (id: string) => {
    await agentHub.restartAgent(id);
    setIsRunning(agentHub.isRunning());
  };

  const handleToggleAgent = (id: string, enabled: boolean) => {
    agentHub.updateConfig(id, { enabled });
    if (enabled) agentHub.startAgent(id);
    else agentHub.stopAgent(id);
  };

  const handleFixAll = async () => {
    await agentHub.fixAllFixable();
    setFixModalOpen(false);
  };

  const handleResetAll = async () => {
    await agentHub.resetAll();
    setIsRunning(agentHub.isRunning());
  };

  if (!perm.view) return <AccessDeniedBanner moduleName="Ajan Monitörü & Sistem Sağlığı" />;

  const configs = agentHub.getAllConfigs();
  const results = agentHub.getResults();
  const findings = agentHub.getFindings();
  const activities = agentHub.getActivities();

  // Summary counts
  const totalFixes = activities.filter((a) => a.operation === 'Düzeltme').length;
  const totalRuns = activities.filter((a) => a.operation === 'Çalıştırma').length;
  const totalErrors = activities.filter((a) => a.status === 'error').length;
  const totalHeals = activities.filter((a) => a.operation === 'Otomatik İyileştirme').length;

  // Filtered activities
  const filteredActivities = activities
    .filter((a) => activityFilter === 'all' || a.status === activityFilter)
    .slice(0, 100);

  // Per-agent summary
  const agentSummary = configs.map((cfg) => {
    const agentActivities = activities.filter((a) => a.agentId === cfg.id);
    const fixes = agentActivities.filter((a) => a.operation === 'Düzeltme').length;
    const runs = agentActivities.filter((a) => a.operation === 'Çalıştırma').length;
    const errors = agentActivities.filter((a) => a.status === 'error').length;
    const lastActivity = agentActivities[agentActivities.length - 1];
    const result = results.get(cfg.id);
    const isAgentRunning = agentHub.isAgentRunning(cfg.id);
    return {
      ...cfg,
      fixes,
      runs,
      errors,
      lastActivity,
      result,
      isAgentRunning,
    };
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Ajan Monitörü & Sistem Sağlığı"
        subtitle="10 otomatik ajan sürekli döngüde çalışır. Her işlem ve düzeltme saatlik olarak kaydedilir."
        actions={
          <>
            <button
              onClick={isRunning ? handleStopAll : handleStartAll}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition-colors ${
                isRunning
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-[#0B1F3A] text-white hover:bg-[#143057]'
              }`}
            >
              {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              <span>{isRunning ? 'Tüm Ajanları Durdur' : 'Tüm Ajanları Başlat'}</span>
            </button>
            <button
              onClick={handleResetAll}
              className="ml-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700"
            >
              <Activity className="w-4 h-4" /> Sıfırla & Yeniden Başlat
            </button>
            <button
              onClick={() => setFixModalOpen(true)}
              className="ml-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Zap className="w-4 h-4" /> Tümünü Düzelt
            </button>
            <button
              onClick={() => window.location.reload()}
              className="ml-2 inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200"
            >
              <RefreshCw className="w-4 h-4" /> Yeniden Başlat
            </button>
          </>
        }
      />

      {/* Global Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-slate-100 text-slate-600">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Toplam Ajan</div>
              <div className="text-xl font-bold text-slate-900">{configs.length}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-50 text-blue-600">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Toplam İşlem</div>
              <div className="text-xl font-bold text-blue-600">{totalRuns}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <Save className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Toplam Düzeltme</div>
              <div className="text-xl font-bold text-emerald-600">{totalFixes}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Otomatik İyileştirme</div>
              <div className="text-xl font-bold text-amber-600">{totalHeals}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-red-50 text-red-600">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Hata / Kritik</div>
              <div className="text-xl font-bold text-red-600">{totalErrors}</div>
            </div>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-blue-100 text-blue-600">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Aktivite Kaydı</div>
              <div className="text-xl font-bold text-blue-600">{activities.length}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Activity Filter Tabs */}
      <div className="flex flex-wrap gap-1 mb-4 border-b border-slate-200 pb-2">
        {FILTER_OPTIONS.map((f) => (
          <button
            key={f.id}
            onClick={() => setActivityFilter(f.id)}
            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
              activityFilter === f.id
                ? 'bg-[#0B1F3A] text-white shadow-sm'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {f.icon}
            {f.label}
          </button>
        ))}
      </div>

      {/* Per-Agent Operation Summary */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm">Ajan Bazlı İşlem Özeti</h3>
          <span className="text-xs font-bold text-slate-400">{configs.length} ajan</span>
        </div>
        <div className="divide-y divide-slate-100">
          {agentSummary.map((a) => {
            const result = a.result;
            const st = result?.status || 'idle';
            const color = STATUS_COLORS[st];
            return (
              <div key={a.id} className="p-3 flex items-center justify-between">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`w-2 h-2 rounded-full ${a.isAgentRunning ? 'bg-blue-400 animate-pulse' : 'bg-slate-400'}`}></div>
                  <div className="flex flex-col min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold text-slate-900 text-sm truncate">{a.name}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${color.text}`}
                      >
                        {st}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500 truncate">{a.description}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 space-y-1">
                      <div className="flex justify-between">
                        <span>Çalışma:</span>
                        <span className="font-mono text-slate-700">{a.runs}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-emerald-600">Düzeltme:</span>
                        <span className="font-mono text-emerald-700">{a.fixes}</span>
                      </div>
                      {a.errors > 0 && (
                        <div className="flex justify-between">
                          <span className="text-red-600">Hata:</span>
                          <span className="font-mono text-red-700">{a.errors}</span>
                        </div>
                      )}
                      {a.lastActivity && (
                        <div className="flex justify-between">
                          <span>Son İşlem:</span>
                          <span className="font-mono text-slate-500">{formatTime(a.lastActivity.timestamp)}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRunOnce(a.id)}
                    className="p-1.5 rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                    title="Şimdi çalıştır"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleToggleAgent(a.id, !a.enabled)}
                    className="p-1.5 rounded-md text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                    title={a.enabled ? 'Devre dışı bırak' : 'Etkinleştir'}
                  >
                    {a.enabled ? <StopCircle className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    onClick={() => handleRestartAgent(a.id)}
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

      {/* Live Activity Feed */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-slate-900 text-sm">Canlı Aktivite Akışı</h3>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                isRunning ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              {isRunning ? 'CANLI' : 'DURDU'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowActivity(!showActivity)}
              className="p-1.5 rounded-md text-slate-400 hover:bg-slate-200 transition-colors"
              title={showActivity ? 'Gizle' : 'Göster'}
            >
              <Activity className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {showActivity && (
          <div className="divide-y divide-slate-50 max-h-[600px] overflow-y-auto">
            {filteredActivities.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-sm">
                <Info className="w-6 h-6 mx-auto mb-2 opacity-50" />
                <div>Henüz aktivite kaydı yok.</div>
              </div>
            ) : (
              filteredActivities.map((act) => {
                const opStyle = OPERATION_COLORS[act.operation] || {
                  bg: 'bg-slate-50',
                  text: 'text-slate-600',
                  icon: <Info className="w-3 h-3" />,
                };
                const statusColor =
                  act.status === 'error'
                    ? 'text-red-600 bg-red-50'
                    : act.status === 'warning'
                    ? 'text-amber-600 bg-amber-50'
                    : act.status === 'info'
                    ? 'text-blue-600 bg-blue-50'
                    : 'text-emerald-600 bg-emerald-50';
                return (
                  <div key={act.id} className="p-2.5 flex items-start justify-between">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <div className={`w-2 h-2 rounded-full mt-1 ${opStyle.bg.split(' ')[1]}`}></div>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="font-semibold text-slate-900 text-xs truncate">{act.agentName}</span>
                          <span
                            className={`px-1 py-0 rounded text-[10px] font-bold ${statusColor}`}
                          >
                            {act.status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${opStyle.bg} ${opStyle.text}`}>
                            {opStyle.icon}
                            {act.operation}
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">
                            {formatTime(act.timestamp)} • {formatDate(act.timestamp)}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">{act.description}</div>
                      </div>
                    </div>
                    <div className="flex items-end gap-1">
                      {act.durationMs !== undefined && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-500">
                          {act.durationMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Fix All Confirmation Modal */}
      <Modal
        open={fixModalOpen}
        onClose={() => setFixModalOpen(false)}
        title="Tümünü Düzeltmeyi Onayla"
        subtitle={`Tüm otomatik düzeltilebilir bulgular düzeltilecektir. Bu işlem ${totalFixes + findings.filter((f) => f.autoFixable && !f.fixed).length} düzeltme kaydı oluşturacaktır.`}
      >
        <div className="space-y-3 text-xs">
          <div className="bg-amber-50 border border-amber-100 rounded-lg p-3">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 mt-0.5" />
              <div>
                <div className="font-bold text-amber-800">Otomatik Düzeltme Uyarısı</div>
                <div className="text-amber-600 mt-1">
                  Bu işlem tüm otomatik düzeltilebilir bulguları uygulamaya çalışacaktır. Bazı düzeltmeler veri değişikliği içerebilir.
                </div>
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setFixModalOpen(false)}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              İptal
            </button>
            <button
              onClick={handleFixAll}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
            >
              <Zap className="w-3.5 h-3.5" /> Onayla ve Düzelt
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default AgentMonitorModule;
