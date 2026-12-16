import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';

export function createPerformanceAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'performance',
    name: 'Performans İzleyici',
    description: 'API yanıt süresi, bundle boyutu, bellek ve CPU izleme',
    intervalMs: 60000,
    enabled: true,
    autoFix: false,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let status: AgentStatus = 'healthy';

    try {
      // 1. Memory usage
      if ((performance as any).memory) {
        const mem = (performance as any).memory;
        const usedMB = Math.round(mem.usedJSHeapSize / 1048576);
        const limitMB = Math.round(mem.jsHeapSizeLimit / 1048576);
        const pct = Math.round((mem.usedJSHeapSize / mem.jsHeapSizeLimit) * 100);
        if (pct > 85) {
          findings.push({
            id: `perf-high-memory-${Date.now()}`,
            agentId: 'performance',
            title: 'Yüksek bellek kullanımı',
            description: `Bellek kullanımı %${pct} (${usedMB}MB / ${limitMB}MB).`,
            severity: pct > 95 ? 'critical' : 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = pct > 95 ? 'critical' : 'warning';
        }
      }

      // 2. API response time test
      const apiStart = Date.now();
      try {
        await fetch('/api/crm/health', { signal: AbortSignal.timeout(5000) });
        const apiMs = Date.now() - apiStart;
        if (apiMs > 2000) {
          findings.push({
            id: `perf-slow-api-${Date.now()}`,
            agentId: 'performance',
            title: 'Yavaş API yanıtı',
            description: `Backend API yanıt süresi ${apiMs}ms (eşik: 2000ms).`,
            severity: apiMs > 5000 ? 'critical' : 'warning',
            autoFixable: false,
            fixed: false,
            detectedAt: new Date().toISOString(),
          });
          status = status === 'healthy' ? 'warning' : status;
        }
      } catch {
        findings.push({
          id: `perf-api-timeout-${Date.now()}`,
          agentId: 'performance',
          title: 'API zaman aşımı',
          description: 'Backend API yanıt vermedi (5 saniye aşımına uğradı).',
          severity: 'critical',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'critical';
      }

      // 3. Long tasks / FPS estimate
      const frameStart = performance.now();
      await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(r));
      const frameMs = performance.now() - frameStart;
      if (frameMs > 16) {
        findings.push({
          id: `perf-low-fps-${Date.now()}`,
          agentId: 'performance',
          title: 'Düşük kare hızı',
          description: `Render kare süresi ${frameMs.toFixed(1)}ms (60 FPS için ~16.6ms beklenir).`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = status === 'healthy' ? 'warning' : status;
      }

      return {
        agentId: 'performance',
        status,
        findings,
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Performans metrikleri ölçüldü. ${findings.length} performans uyarısı tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'performance',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Performans izleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
