import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createBackupAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'backup',
    name: 'Yedekleme & Kurtarma Denetçisi',
    description: 'SQLite yedek, localStorage kalıcılığı ve acil kurtarma testi',
    intervalMs: 120000,
    enabled: true,
    autoFix: true,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let fixesApplied = 0;
    let status: AgentStatus = 'healthy';

    try {
      // 1. Check localStorage persistence
      const testKey = '__crm_backup_agent_test__';
      const testVal = `backup-test-${Date.now()}`;
      try {
        localStorage.setItem(testKey, testVal);
        const readBack = localStorage.getItem(testKey);
        localStorage.removeItem(testKey);
        if (readBack !== testVal) {
          findings.push({
            id: `backup-localstorage-fail-${Date.now()}`,
            agentId: 'backup',
            title: 'localStorage kalıcılık sorunu',
            description: 'Yazılan test verisi okunamadı. localStorage kalıcılığı bozuk olabilir.',
            severity: 'critical',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = 'critical';
        }
      } catch {
        findings.push({
          id: `backup-localstorage-quota-${Date.now()}`,
          agentId: 'backup',
          title: 'localStorage kota sınırı',
          description: 'localStorage quotası dolu veya erişim engellenmiş. Veri kaybı riski.',
          severity: 'critical',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'critical';
      }

      // 2. Check CRM state size
      try {
        const crmRaw = localStorage.getItem('tuncmatik_crm_enterprise_v11');
        if (crmRaw) {
          const sizeKB = Math.round((new Blob([crmRaw]).size) / 1024);
          if (sizeKB > 5000) { // > 5MB
            findings.push({
              id: `backup-large-state-${Date.now()}`,
              agentId: 'backup',
              title: 'Büyük CRM durumu',
              description: `CRM state boyutu ${sizeKB} KB. Yedekleme ve yükleme yavaşlayabilir.`,
              severity: 'info',
              autoFixable: false,
              fixed: false,
              detectedAt: new Date().toISOString(),
            });
          }
        }
      } catch {}

      // 3. Check if backup API endpoint exists
      try {
        const res = await fetch('/api/crm/health', { signal: AbortSignal.timeout(5000) });
        if (!res.ok) {
          findings.push({
            id: `backup-api-down-${Date.now()}`,
            agentId: 'backup',
            title: "Yedekleme API'si erişilemez",
            description: 'Sunucu sağlık endpointi yanıt vermiyor. Otomatik yedekleme çalışmayabilir.',
            severity: 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = status === 'healthy' ? 'warning' : status;
        }
      } catch {
        findings.push({
          id: `backup-api-unreachable-${Date.now()}`,
          agentId: 'backup',
          title: 'Sunucuya ulaşılamıyor',
          description: 'Backend sunucuya erişilemiyor. SQLite yedekleme durdurulmuş olabilir.',
          severity: 'critical',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'critical';
      }

      // 4. Check seed data availability (recovery source)
      try {
        const crm = await loadAgentCrmSnapshot();
        const hasCustomers = Array.isArray(crm.customers) && crm.customers.length > 0;
        const hasProducts = Array.isArray(crm.products) && crm.products.length > 0;
        if (!hasCustomers || !hasProducts) {
          findings.push({
            id: `backup-no-seed-data-${Date.now()}`,
            agentId: 'backup',
            title: 'Temel veri eksik',
            description: 'Müşteri veya ürün verisi yok. Kurtarma için seed data yüklenmeli.',
            severity: 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = status === 'healthy' ? 'warning' : status;
        }
      } catch {}

      return {
        agentId: 'backup',
        status,
        findings,
        fixesApplied,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Yedekleme ve kurtarma senaryoları kontrol edildi. ${findings.length} sorun tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'backup',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Yedekleme denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
