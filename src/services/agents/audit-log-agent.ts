import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createAuditLogAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'audit-log',
    name: 'Güvenlik Log Analisti',
    description: 'Brute force, yetkisiz erişim, off-hours ve yüksek riskli işlem analizi',
    intervalMs: 30000,
    enabled: true,
    autoFix: false,
  };

  const isOffHours = (): boolean => {
    const h = new Date().getHours();
    return h < 8 || h > 20; // Outside 08:00-20:00
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let status: AgentStatus = 'healthy';

    try {
      const crm = await loadAgentCrmSnapshot();
      const logs = crm.auditLogs || [];

      // 1. Failed login attempts (brute force detection)
      const failedLogins = logs.filter((l: any) => l.action && /giriş|login|auth/i.test(l.action) && /başarısız|fail|error/i.test(l.details || ''));
      const recentFailed = failedLogins.filter((l: any) => {
        const d = new Date(l.timestamp);
        return Date.now() - d.getTime() < 300000; // Last 5 minutes
      });
      if (recentFailed.length >= 5) {
        findings.push({
          id: `audit-brute-force-${Date.now()}`,
          agentId: 'audit-log',
          title: 'Brute force giriş denemesi tespit edildi',
          description: `Son 5 dakikada ${recentFailed.length} başarısız giriş denemesi kaydedildi.`,
          severity: 'critical',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'critical';
      }

      // 2. Unauthorized access attempts (401/403)
      const unauthorized = logs.filter((l: any) => l.action && /yetkisiz|unauthorized|401|403|erosion/i.test(l.action + ' ' + (l.details || '')));
      if (unauthorized.length > 0) {
        findings.push({
          id: `audit-unauthorized-${Date.now()}`,
          agentId: 'audit-log',
          title: 'Yetkisiz erişim denemeleri',
          description: `${unauthorized.length} yetkisiz erişim kaydı tespit edildi.`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = status === 'healthy' ? 'warning' : status;
      }

      // 3. High-risk operations (invoice delete, customer update, etc.)
      const highRiskActions = logs.filter((l: any) =>
        /fatura sil|delete.*invoice|cari güncelle|customer.*update|sil|delete/i.test(l.action + ' ' + (l.details || ''))
      );
      const recentHighRisk = highRiskActions.filter((l: any) => {
        const d = new Date(l.timestamp);
        return Date.now() - d.getTime() < 3600000; // Last 1 hour
      });
      if (recentHighRisk.length > 10) {
        findings.push({
          id: `audit-high-risk-${Date.now()}`,
          agentId: 'audit-log',
          title: 'Yüksek riskli işlem yoğunluğu',
          description: `Son 1 saatte ${recentHighRisk.length} yüksek riskli işlem (fatura/cari silme/güncelleme) gerçekleşti.`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = status === 'healthy' ? 'warning' : status;
      }

      // 4. Off-hours critical activity
      if (isOffHours()) {
        const offHoursLogs = logs.filter((l: any) => {
          const d = new Date(l.timestamp);
          const dh = d.getHours();
          return dh < 8 || dh > 20;
        });
        const criticalOffHours = offHoursLogs.filter((l: any) =>
          /fatura|fatura sil|cari güncelle|customer update|yönetici|admin/i.test(l.action + ' ' + (l.details || ''))
        );
        if (criticalOffHours.length > 0) {
          findings.push({
            id: `audit-off-hours-${Date.now()}`,
            agentId: 'audit-log',
            title: 'İş saatleri dışında kritik aktivite',
            description: `İş saatleri dışında (08:00-20:00) ${criticalOffHours.length} kritik işlem kaydı bulundu.`,
            severity: 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = status === 'healthy' ? 'warning' : status;
        }
      }

      // 5. Same IP multiple users (session sharing)
      const userIps: Record<string, Set<string>> = {};
      logs.forEach((l: any) => {
        if (l.userId && l.ip) {
          if (!userIps[l.userId]) userIps[l.userId] = new Set();
          userIps[l.userId].add(l.ip);
        }
      });
      const sharedSessions = Object.entries(userIps).filter(([, ips]) => ips.size > 3);
      if (sharedSessions.length > 0) {
        findings.push({
          id: `audit-session-share-${Date.now()}`,
          agentId: 'audit-log',
          title: 'Oturum paylaşımı şüphesi',
          description: `${sharedSessions.length} kullanıcının 3'den fazla farklı IP'den giriş yaptığı tespit edildi.`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = status === 'healthy' ? 'warning' : status;
      }

      return {
        agentId: 'audit-log',
        status,
        findings,
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${logs.length} denetim kaydı analiz edildi. ${findings.length} şüpheli aktivite tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'audit-log',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Audit log denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
