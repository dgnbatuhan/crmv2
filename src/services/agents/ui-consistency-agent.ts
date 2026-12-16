import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';

export function createUIConsistencyAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'ui-consistency',
    name: 'UI Tutarlılık Denetçisi',
    description: 'Kırık linkler, erişilebilirlik, kontrast ve Türkçe karakter kontrolü',
    intervalMs: 60000,
    enabled: true,
    autoFix: false,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let status: AgentStatus = 'healthy';

    try {
      // 1. Check for broken images
      const images = Array.from(document.querySelectorAll('img'));
      let brokenImgs = 0;
      for (const img of images) {
        const src = img.getAttribute('src');
        if (src && !src.startsWith('data:') && !src.startsWith('http')) {
          try {
            const res = await fetch(src, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
            if (!res.ok) brokenImgs++;
          } catch {
            brokenImgs++;
          }
        }
      }
      if (brokenImgs > 0) {
        findings.push({
          id: `ui-broken-img-${Date.now()}`,
          agentId: 'ui-consistency',
          title: 'Kırık görseller',
          description: `${brokenImgs} görsel yüklenemedi (404 veya bağlantı hatası).`,
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 2. Check for Turkish character issues in visible text
      const turkishChars = /[çğıöşüÇĞİÖŞÜ]/;
      const textNodes = Array.from(document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, span, button, a, label'));
      let turkishIssues = 0;
      for (const el of textNodes) {
        const text = el.textContent || '';
        if (turkishChars.test(text) && text.includes('?')) {
          // Might be encoding issue
          turkishIssues++;
        }
      }
      if (turkishIssues > 5) {
        findings.push({
          id: `ui-turkish-char-${Date.now()}`,
          agentId: 'ui-consistency',
          title: 'Türkçe karakter sorunları',
          description: `${turkishIssues} öğede Türkçe karakter encoding sorunu olabilir.`,
          severity: 'info',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
      }

      // 3. Check for missing alt attributes on images
      const imgsNoAlt = images.filter((img) => !img.getAttribute('alt') && !img.getAttribute('aria-label'));
      if (imgsNoAlt.length > 0) {
        findings.push({
          id: `ui-missing-alt-${Date.now()}`,
          agentId: 'ui-consistency',
          title: 'Erişilebilirlik: eksik alt metin',
          description: `${imgsNoAlt.length} görselin alt (alt) metinu veya aria-label tanımlı değil.`,
          severity: 'info',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
      }

      // 4. Check color contrast roughly (look for low contrast text)
      // Simplified: just check if body has readable text color
      const body = document.body;
      const style = getComputedStyle(body);
      const bgColor = style.backgroundColor;
      const textColor = style.color;
      if (bgColor === textColor) {
        findings.push({
          id: `ui-low-contrast-${Date.now()}`,
          agentId: 'ui-consistency',
          title: 'Düşük renk kontrastı',
          description: 'Gövde arkaplan ve yazı rengi aynı, erişilebilirlik riski vardır.',
          severity: 'warning',
          autoFixable: false,
          fixed: false,
          detectedAt: new Date().toISOString(),
        });
        status = 'warning';
      }

      // 5. Check for console errors

      return {
        agentId: 'ui-consistency',
        status,
        findings,
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${images.length} görsel, ${textNodes.length} metin öğesi kontrol edildi. ${findings.length} UI sorunu tespit edildi.`,
      };
    } catch (err) {
      return {
        agentId: 'ui-consistency',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `UI tutarlılık denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  };

  return { config, run };
}
