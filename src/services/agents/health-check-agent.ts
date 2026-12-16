import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus, AgentSeverity } from '../agent-hub';

export function createHealthCheckAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'health-check',
    name: 'Sistem Sağlık Denetçisi',
    description: 'Frontend, Backend, Porkod köprüsü, DB ve JWT bağlantı testi',
    intervalMs: 15000,
    enabled: true,
    autoFix: false,
  };

  async function checkEndpoint(url: string, timeoutMs = 5000): Promise<{ ok: boolean; ms: number; error?: string }> {
    const start = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      return { ok: res.ok, ms: Date.now() - start };
    } catch (err) {
      return { ok: false, ms: Date.now() - start, error: err instanceof Error ? err.message : String(err) };
    }
  }

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let overallStatus: AgentStatus = 'healthy';

    const checks: Array<{ name: string; url: string; critical: boolean }> = [
      { name: 'Frontend (Vite)', url: '/', critical: true },
      { name: 'Backend API', url: '/api/crm/health', critical: true },
      { name: 'Porkod Köprüsü', url: '/api/porkod/status', critical: false },
    ];

    for (const check of checks) {
      const result = await checkEndpoint(check.url);
      if (!result.ok) {
        const sev: AgentSeverity = check.critical ? 'critical' : 'warning';
        findings.push({
          id: `health-${check.name.toLowerCase().replace(/\s/g, '-')}-${Date.now()}`,
          agentId: 'health-check',
          title: `${check.name} erişilemez`,
          description: `${check.name} endpoint'i yanıt vermedi. Hata: ${result.error || `HTTP ${result.ms}ms`}`,
          severity: sev,
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        overallStatus = check.critical ? 'critical' : (overallStatus === 'healthy' ? 'warning' : overallStatus);
      }
    }

    // Check JWT token validity
    const token = localStorage.getItem('crm_access_token');
    if (!token) {
      findings.push({
        id: `health-no-jwt-${Date.now()}`,
        agentId: 'health-check',
        title: 'JWT tokenı yok',
        description: 'Erişim tokenı eksik, API istekleri kimliksiz olacak.',
        severity: 'warning',
        autoFixable: false,
        fixed: false,
        detectedAt: new Date().toISOString(),
      });
      overallStatus = overallStatus === 'healthy' ? 'warning' : overallStatus;
    }

    // Check SQLite via backend health
    const dbCheck = await checkEndpoint('/api/crm/health');
    if (!dbCheck.ok) {
      findings.push({
        id: `health-db-${Date.now()}`,
        agentId: 'health-check',
        title: 'Veritabanı bağlantısı kesik',
        description: 'Backend API veya SQLite veritabanına erişilemiyor.',
        severity: 'critical',
        autoFixable: false,
        fixed: false,
        detectedAt: new Date().toISOString(),
      });
      overallStatus = 'critical';
    }

    return {
      agentId: 'health-check',
      status: overallStatus,
      findings,
      fixesApplied: 0,
      durationMs: Date.now() - start,
      lastRun: new Date().toISOString(),
      message: `${checks.length} endpoint kontrol edildi. ${findings.length} sorun tespit edildi.`,
    };
  };

  return { config, run };
}
