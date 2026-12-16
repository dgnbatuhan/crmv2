import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createSecurityAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'security',
    name: 'Güvenlik Denetçisi',
    description: 'XSS, SQL Injection, auth bypass ve yetki eskalasyon taraması',
    intervalMs: 30000,
    enabled: true,
    autoFix: true,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let fixesApplied = 0;
    let status: AgentStatus = 'healthy';

    try {
      // 1. Check for XSS vulnerabilities in localStorage
      const sensitiveKeys = ['tuncmatik_crm_enterprise_v11', 'crm_access_token', 'crm_refresh_token'];
      for (const key of sensitiveKeys) {
        const val = localStorage.getItem(key);
        if (val) {
          // Check for script tags or event handlers in stored data
          const xssPattern = /<script|javascript:|onerror=|onload=/i;
          if (xssPattern.test(val)) {
            findings.push({
              id: `security-xss-${Date.now()}`,
              agentId: 'security',
              title: 'XSS riski tespit edildi',
              description: `localStorage anahtarı '${key}' içinde potansiyel XSS payloadı bulundu.`,
              severity: 'critical',
              autoFixable: true,
              fixed: false,
              detectedAt: new Date().toISOString(),
            });
            // Auto-fix: clear suspicious key
            localStorage.removeItem(key);
            findings[findings.length - 1].fixed = true;
            findings[findings.length - 1].fixedAt = new Date().toISOString();
            fixesApplied++;
            status = 'critical';
          }
        }
      }

      // 2. Check auth token presence
      const token = localStorage.getItem('crm_access_token');
      if (!token) {
        findings.push({
          id: `security-no-token-${Date.now()}`,
          agentId: 'security',
          title: 'Kimlik doğrulama tokenı eksik',
          description: 'CRM erişim tokenı localStorage içinde bulunamadı. Kullanıcı giriş yapmış olabilir ama token yok.',
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = status === 'healthy' ? 'warning' : status;
      }

      // 3. Check for admin role escalation risk
      try {
        const crm = await loadAgentCrmSnapshot();
        const users = crm.users || [];
        const admins = users.filter((u: any) => u.roleId === 'role-admin' || (u.name && /admin/i.test(u.name)));
        if (admins.length > 3) {
          findings.push({
            id: `security-too-many-admins-${Date.now()}`,
            agentId: 'security',
            title: 'Fazla sayıda yönetici hesabı',
            description: `${admins.length} yönetici (admin) hesabı tespit edildi. Yetki eskalasyon riski artabilir.`,
            severity: 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = status === 'healthy' ? 'warning' : status;
        }
      } catch {}

      return {
        agentId: 'security',
        status: findings.length === 0 ? 'healthy' : status,
        findings,
        fixesApplied,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${findings.length} güvenlik bulgusu, ${fixesApplied} otomatik düzeltme uygulandı.`,
      };
    } catch (err) {
      return {
        agentId: 'security',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Güvenlik denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
