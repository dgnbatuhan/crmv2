import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createPorkodSyncAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'porkod-sync',
    name: 'Porkod Entegrasyon Denetçisi',
    description: 'ERP köprüsü, müşteri/yazma senkronu ve test DB koruması',
    intervalMs: 60000,
    enabled: true,
    autoFix: true,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let status: AgentStatus = 'healthy';

    try {
      // 1. Check Porkod connection status
      let porkodConnected = false;
      try {
        const res = await fetch('/api/porkod/status', { signal: AbortSignal.timeout(5000) });
        const json = await res.json();
        porkodConnected = json.connected === true;
      } catch {}

      if (!porkodConnected) {
        findings.push({
          id: `porkod-disconnected-${Date.now()}`,
          agentId: 'porkod-sync',
          title: 'Porkod ERP bağlantısı kesik',
          description: 'Porkod köprüsüne erişilemiyor. CRUD işlemleri yerel modda devam ediyor.',
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 2. Check for dirty records waiting to sync from live CRM state
      try {
        const crm = await loadAgentCrmSnapshot();
        const dirtyQuotes = (crm.quotes || []).filter((q: any) => q.porkodDirty);
        const dirtyOrders = (crm.orders || []).filter((o: any) => o.porkodDirty);
        const dirtyOpps = (crm.opportunities || []).filter((op: any) => op.porkodDirty);
        const dirtyTotal = dirtyQuotes.length + dirtyOrders.length + dirtyOpps.length;
        if (dirtyTotal > 0) {
          findings.push({
            id: `porkod-dirty-records-${Date.now()}`,
            agentId: 'porkod-sync',
            title: 'Porkod senkronizasyon bekleyen kayıtlar',
            description: `${dirtyTotal} fırsat/teklif/sipariş Porkod'a yazılmayı bekliyor (porkodDirty=true).`,
            severity: dirtyTotal > 10 ? 'warning' : 'info',
            autoFixable: true,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          if (status === 'healthy') status = 'warning';
        }
      } catch {}

      // 3. Only warn about missing cookie if Porkod bridge is actually disconnected
      if (!porkodConnected) {
        const cookie = typeof localStorage !== 'undefined' ? localStorage.getItem('porkod_cookie') || '' : '';
        if (!cookie) {
          findings.push({
            id: `porkod-no-cookie-${Date.now()}`,
            agentId: 'porkod-sync',
            title: 'Porkod session cookie eksik',
            description: 'Porkod ERP köprüsü bağlı değil ve yerel session cookie tanımlanmamış.',
            severity: 'info',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
        }
      }

      return {
        agentId: 'porkod-sync',
        status,
        findings,
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Porkod entegrasyonu kontrol edildi. ${findings.length} bulgu tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'porkod-sync',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Porkod denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
