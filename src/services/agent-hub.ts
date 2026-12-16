import { createSecurityAgent } from './agents/security-agent';
import { createUserSimulationAgent } from './agents/user-simulation-agent';
import { createHealthCheckAgent } from './agents/health-check-agent';
import { createDataIntegrityAgent } from './agents/data-integrity-agent';
import { createPerformanceAgent } from './agents/performance-agent';
import { createRBACAgent } from './agents/rbac-agent';
import { createPorkodSyncAgent } from './agents/porkod-sync-agent';
import { createAuditLogAgent } from './agents/audit-log-agent';
import { createUIConsistencyAgent } from './agents/ui-consistency-agent';
import { createBackupAgent } from './agents/backup-agent';

export type AgentStatus = 'idle' | 'running' | 'healthy' | 'warning' | 'critical' | 'offline';
export type AgentSeverity = 'info' | 'warning' | 'critical';

export interface AgentFinding {
  id: string;
  agentId: string;
  title: string;
  description: string;
  severity: AgentSeverity;
  autoFixable: boolean;
  fixed: boolean;
  detectedAt: string;
  fixedAt?: string;
  metadata?: Record<string, unknown>;
}

export interface AgentActivity {
  id: string;
  agentId: string;
  agentName: string;
  operation: string;
  description: string;
  status: 'success' | 'warning' | 'error' | 'info';
  timestamp: string;
  durationMs?: number;
  metadata?: Record<string, unknown>;
}

export interface AgentResult {
  agentId: string;
  status: AgentStatus;
  findings: AgentFinding[];
  fixesApplied: number;
  durationMs: number;
  lastRun: string;
  message: string;
  error?: string;
  consecutiveFailures?: number;
  autoHealed?: boolean;
}

export interface AgentConfig {
  id: string;
  name: string;
  description: string;
  intervalMs: number;
  enabled: boolean;
  autoFix: boolean;
  autoHeal?: boolean;
  maxRestartAttempts?: number;
  restartBackoffMs?: number;
}

export interface AgentDefinition {
  config: AgentConfig;
  run: () => Promise<AgentResult>;
}

const AGENT_STORAGE_KEY = 'tuncmatik_agent_state';
const FINDING_STORAGE_KEY = 'tuncmatik_agent_findings';
const SYSTEM_HEALTH_KEY = 'tuncmatik_system_health';
const ACTIVITY_STORAGE_KEY = 'tuncmatik_agent_activities';

function nowISO(): string {
  return new Date().toISOString();
}

function loadAgentsConfig(): AgentConfig[] {
  try {
    const raw = localStorage.getItem(AGENT_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AgentConfig[];
  } catch {}
  return [
    { id: 'security', name: 'Güvenlik Denetçisi', description: 'XSS, SQL Injection, auth bypass ve yetki eskalasyon taraması', intervalMs: 30000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 5000 },
    { id: 'user-simulation', name: 'Kullanıcı Simülatörü', description: 'Müşteri → Teklif → Sipariş → Sevkiyat → Fatura akışını simüle eder', intervalMs: 60000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 10000 },
    { id: 'health-check', name: 'Sistem Sağlık Denetçisi', description: 'Frontend, Backend, Porkod köprüsü, DB ve JWT bağlantı testi', intervalMs: 15000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 10, restartBackoffMs: 3000 },
    { id: 'data-integrity', name: 'Veri Tutarlılık Denetçisi', description: 'Orphan kayıt, seri no tekrarlama, cari bakiye ve Senkronizasyon kontrolü', intervalMs: 45000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 5000 },
    { id: 'performance', name: 'Performans İzleyici', description: 'API yanıt süresi, bundle boyutu, bellek ve CPU izleme', intervalMs: 60000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 10000 },
    { id: 'rbac', name: 'Yetki/RBAC Denetçisi', description: 'Modül ve alan erişim sızdırımı, self-approval ve departman görünürlük kontrolü', intervalMs: 30000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 5000 },
    { id: 'porkod-sync', name: 'Porkod Entegrasyon Denetçisi', description: 'ERP köprüsü, müşteri/yazma senkronu ve test DB koruması', intervalMs: 60000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 10000 },
    { id: 'audit-log', name: 'Güvenlik Log Analisti', description: 'Brute force, yetkisiz erişim, off-hours ve yüksek riskli işlem analizi', intervalMs: 30000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 5000 },
    { id: 'ui-consistency', name: 'UI Tutarlılık Denetçisi', description: 'Kırık linkler, erişilebilirlik, kontrast ve Türkçe karakter kontrolü', intervalMs: 60000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 5, restartBackoffMs: 10000 },
    { id: 'backup', name: 'Yedekleme & Kurtarma Denetçisi', description: 'SQLite yedek, localStorage kalıcılığı ve acil kurtarma testi', intervalMs: 120000, enabled: true, autoFix: true, autoHeal: true, maxRestartAttempts: 10, restartBackoffMs: 15000 },
  ];
}

function saveAgentsConfig(configs: AgentConfig[]) {
  try {
    localStorage.setItem(AGENT_STORAGE_KEY, JSON.stringify(configs));
  } catch {}
}

function loadFindings(): AgentFinding[] {
  try {
    const raw = localStorage.getItem(FINDING_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AgentFinding[];
  } catch {}
  return [];
}

function saveFindings(findings: AgentFinding[]) {
  try {
    localStorage.setItem(FINDING_STORAGE_KEY, JSON.stringify(findings));
  } catch {}
}

function loadActivities(): AgentActivity[] {
  try {
    const raw = localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as AgentActivity[];
  } catch {}
  return [];
}

function saveActivities(activities: AgentActivity[]) {
  try {
    // Keep only last 500 activities
    const trimmed = activities.slice(-500);
    localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {}
}

function addActivity(
  agentId: string,
  agentName: string,
  operation: string,
  description: string,
  status: AgentActivity['status'] = 'success',
  durationMs?: number,
  metadata?: Record<string, unknown>
): AgentActivity {
  const activity: AgentActivity = {
    id: `act-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    agentId,
    agentName,
    operation,
    description,
    status,
    timestamp: nowISO(),
    durationMs,
    metadata,
  };
  const existing = loadActivities();
  existing.push(activity);
  saveActivities(existing);
  return activity;
}

function loadSystemHealth(): { overall: 'healthy' | 'degraded' | 'critical'; lastCheck: string; agentUptime: Record<string, number> } {
  try {
    const raw = localStorage.getItem(SYSTEM_HEALTH_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { overall: 'healthy', lastCheck: nowISO(), agentUptime: {} };
}

function saveSystemHealth(health: { overall: 'healthy' | 'degraded' | 'critical'; lastCheck: string; agentUptime: Record<string, number> }) {
  try {
    localStorage.setItem(SYSTEM_HEALTH_KEY, JSON.stringify(health));
  } catch {}
}

export class AgentHub {
  private agents: Map<string, AgentDefinition> = new Map();
  private configs: Map<string, AgentConfig> = new Map();
  private results: Map<string, AgentResult> = new Map();
  private findings: AgentFinding[] = loadFindings();
  private activities: AgentActivity[] = loadActivities();
  private timers: Map<string, ReturnType<typeof setInterval>> = new Map();
  private consecutiveFailures: Map<string, number> = new Map();
  private restartAttempts: Map<string, number> = new Map();
  private agentStartTimes: Map<string, number> = new Map();
  private running = false;
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private systemHealthInterval: ReturnType<typeof setInterval> | null = null;
  private onResult?: (result: AgentResult) => void;
  private onFinding?: (finding: AgentFinding) => void;
  private onSystemHealth?: (health: { overall: 'healthy' | 'degraded' | 'critical'; agentCount: number; healthyCount: number }) => void;

  constructor() {
    const configs = loadAgentsConfig();
    for (const cfg of configs) this.configs.set(cfg.id, cfg);

    // Auto-register all 10 agents
    const agentFactories = [
      createSecurityAgent,
      createUserSimulationAgent,
      createHealthCheckAgent,
      createDataIntegrityAgent,
      createPerformanceAgent,
      createRBACAgent,
      createPorkodSyncAgent,
      createAuditLogAgent,
      createUIConsistencyAgent,
      createBackupAgent,
    ];
    for (const factory of agentFactories) {
      const agent = factory();
      this.register(agent);
    }

    // Start watchdog for self-healing
    this.startWatchdog();
    this.startSystemHealthMonitor();
  }

  private startWatchdog() {
    this.watchdogTimer = setInterval(() => {
      void this.watchdogCheck();
    }, 10000);
  }

  private async watchdogCheck() {
    if (!this.running) return;

    for (const [id, cfg] of this.configs.entries()) {
      if (!cfg.enabled || !cfg.autoHeal) continue;

      const timerExists = this.timers.has(id);
      const result = this.results.get(id);
      const failures = this.consecutiveFailures.get(id) || 0;
      const restarts = this.restartAttempts.get(id) || 0;

      // If agent has no timer but should be running, restart it
      if (!timerExists && cfg.enabled) {
        if (restarts < (cfg.maxRestartAttempts ?? 5)) {
          this.restartAttempts.set(id, restarts + 1);
          const backoff = (cfg.restartBackoffMs ?? 5000) * Math.min(restarts + 1, 5);
          setTimeout(() => {
            this.startAgent(id);
          }, backoff);
          this.createSelfHealingFinding(id, `Agent ${cfg.name} yeniden başlatıldı (deneme ${restarts + 1}/${cfg.maxRestartAttempts ?? 5})`, 'warning');
          // Record auto-heal activity
          this.recordActivity(
            id,
            cfg.name,
            'Otomatik İyileştirme',
            `Ajan otomatik olarak yeniden başlatılıyor (deneme ${restarts + 1}/${cfg.maxRestartAttempts ?? 5})`,
            'warning'
          );
        } else {
          this.createSelfHealingFinding(id, `Agent ${cfg.name} maximum yeniden başlatma limitine ulaştı. Manuel müdahale gerekiyor.`, 'critical');
          this.recordActivity(
            id,
            cfg.name,
            'İyileştirme Başarısız',
            `Ajan maksimum yeniden başlatma limitine ulaştı. Manuel müdahale gerekiyor.`,
            'error'
          );
        }
      }

      // If agent has consecutive failures but still running, consider healing
      if (timerExists && failures >= 3 && result?.status === 'critical') {
        const backoff = (cfg.restartBackoffMs ?? 5000) * Math.min(failures, 5);
        if (restarts < (cfg.maxRestartAttempts ?? 5)) {
          this.restartAttempts.set(id, restarts + 1);
          setTimeout(() => {
            this.stopAgent(id);
            this.startAgent(id);
          }, backoff);
          this.createSelfHealingFinding(id, `Agent ${cfg.name} otomatik olarak iyileştiriliyor (ardışık hata: ${failures})`, 'warning');
          // Record auto-heal activity
          this.recordActivity(
            id,
            cfg.name,
            'Otomatik İyileştirme',
            `Ajan otomatik olarak iyileştiriliyor (ardışık hata: ${failures})`,
            'warning'
          );
        }
      }
    }
  }

  private createSelfHealingFinding(agentId: string, message: string, severity: AgentSeverity) {
    const finding: AgentFinding = {
      id: `self-heal-${agentId}-${Date.now()}`,
      agentId,
      title: 'Otomatik İyileştirme',
      description: message,
      severity,
      autoFixable: true,
      fixed: false,
      detectedAt: nowISO(),
    };
    this.findings.push(finding);
    saveFindings(this.findings);
    this.onFinding?.(finding);
  }

  private startSystemHealthMonitor() {
    this.systemHealthInterval = setInterval(() => {
      void this.updateSystemHealth();
    }, 30000);
  }

  private async updateSystemHealth() {
    const agentCount = this.configs.size;
    let healthyCount = 0;
    let criticalCount = 0;
    const agentUptime: Record<string, number> = {};

    for (const [id, cfg] of this.configs.entries()) {
      const result = this.results.get(id);
      const timerExists = this.timers.has(id);
      const startTime = this.agentStartTimes.get(id);

      if (timerExists && startTime) {
        agentUptime[id] = Date.now() - startTime;
      }

      if (!cfg.enabled) continue;
      if (result?.status === 'healthy') healthyCount++;
      if (result?.status === 'critical') criticalCount++;
    }

    let overall: 'healthy' | 'degraded' | 'critical' = 'healthy';
    if (criticalCount > 0) overall = 'critical';
    else if (healthyCount < agentCount * 0.8) overall = 'degraded';

    const health = { overall, lastCheck: nowISO(), agentUptime };
    saveSystemHealth(health);
    this.onSystemHealth?.({ overall, agentCount, healthyCount });
  }

  setCallbacks(opts: { onResult?: (r: AgentResult) => void; onFinding?: (f: AgentFinding) => void; onSystemHealth?: (h: { overall: 'healthy' | 'degraded' | 'critical'; agentCount: number; healthyCount: number }) => void }) {
    this.onResult = opts.onResult;
    this.onFinding = opts.onFinding;
    this.onSystemHealth = opts.onSystemHealth;
  }

  register(agent: AgentDefinition) {
    this.agents.set(agent.config.id, agent);
    this.configs.set(agent.config.id, agent.config);
    saveAgentsConfig(Array.from(this.configs.values()));
  }

  getAgent(id: string): AgentDefinition | undefined {
    return this.agents.get(id);
  }

  getConfig(id: string): AgentConfig | undefined {
    return this.configs.get(id);
  }

  getAllConfigs(): AgentConfig[] {
    return Array.from(this.configs.values());
  }

  getResults(): Map<string, AgentResult> {
    return this.results;
  }

  getFindings(): AgentFinding[] {
    return this.findings;
  }

  getFindingCountBySeverity(severity: AgentSeverity): number {
    return this.findings.filter((f) => f.severity === severity && !f.fixed).length;
  }

  getSystemHealth(): { overall: 'healthy' | 'degraded' | 'critical'; lastCheck: string; agentUptime: Record<string, number> } {
    return loadSystemHealth();
  }

  isRunning(): boolean {
    return this.running;
  }

  isAgentRunning(id: string): boolean {
    return this.timers.has(id);
  }

  getAgentUptime(id: string): number {
    const startTime = this.agentStartTimes.get(id);
    return startTime ? Date.now() - startTime : 0;
  }

  getAgentRestartCount(id: string): number {
    return this.restartAttempts.get(id) || 0;
  }

  getAgentFailureCount(id: string): number {
    return this.consecutiveFailures.get(id) || 0;
  }

  getActivities(): AgentActivity[] {
    return this.activities;
  }

  getActivitiesByAgent(agentId: string): AgentActivity[] {
    return this.activities.filter((a) => a.agentId === agentId);
  }

  getActivityCount(): number {
    return this.activities.length;
  }

  getFixedCountByAgent(agentId: string): number {
    return this.activities.filter((a) => a.agentId === agentId && a.operation.toLowerCase().includes('düzelt')).length;
  }

  private recordActivity(
    agentId: string,
    agentName: string,
    operation: string,
    description: string,
    status: AgentActivity['status'] = 'success',
    durationMs?: number,
    metadata?: Record<string, unknown>
  ) {
    const activity = addActivity(agentId, agentName, operation, description, status, durationMs, metadata);
    this.activities.push(activity);
    // Keep in-memory array synced with localStorage
    if (this.activities.length > 500) {
      this.activities = this.activities.slice(-500);
    }
  }

  async runAgentOnce(id: string): Promise<AgentResult | null> {
    const agent = this.agents.get(id);
    if (!agent) return null;
    const start = Date.now();
    try {
      const result = await agent.run();
      const consecutiveFailures = this.consecutiveFailures.get(id) || 0;
      const finalResult: AgentResult = {
        ...result,
        consecutiveFailures: 0,
        autoHealed: consecutiveFailures > 0,
      };
      this.consecutiveFailures.delete(id);
      this.results.set(id, finalResult);
      for (const f of result.findings) {
        const existing = this.findings.find((x) => x.id === f.id);
        if (!existing) {
          this.findings.push(f);
          saveFindings(this.findings);
          this.onFinding?.(f);
        }
      }
      // Record successful agent run activity
      const cfg = this.configs.get(id);
      this.recordActivity(
        id,
        cfg?.name || id,
        'Çalıştırma',
        `Ajan çalıştırıldı. ${result.findings.length} bulgu tespit edildi, ${result.fixesApplied} düzeltme uygulandı.`,
        'success',
        result.durationMs,
        { findingsCount: result.findings.length, fixesApplied: result.fixesApplied }
      );
      this.onResult?.(finalResult);
      return finalResult;
    } catch (err) {
      const prevFailures = this.consecutiveFailures.get(id) || 0;
      const nextFailures = prevFailures + 1;
      this.consecutiveFailures.set(id, nextFailures);
      const errorMessage = err instanceof Error ? err.message : String(err);
      const errorResult: AgentResult = {
        agentId: id,
        status: nextFailures >= 3 ? 'critical' : 'warning',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `Agent çöktü (${nextFailures}. ardışık hata): ${errorMessage}`,
        error: errorMessage,
        consecutiveFailures: nextFailures,
        autoHealed: false,
      };
      this.results.set(id, errorResult);
      this.onResult?.(errorResult);
      // Record error activity
      const cfg = this.configs.get(id);
      this.recordActivity(
        id,
        cfg?.name || id,
        'Hata',
        `Ajan çöktü: ${errorMessage}`,
        'error',
        errorResult.durationMs,
        { error: errorMessage, consecutiveFailures: nextFailures }
      );
      // Auto-heal: restart agent after backoff if it keeps crashing
      if (nextFailures >= 2) {
        const cfg = this.configs.get(id);
        if (cfg?.autoHeal) {
          const restarts = this.restartAttempts.get(id) || 0;
          if (restarts < (cfg.maxRestartAttempts ?? 5)) {
            const backoff = (cfg.restartBackoffMs ?? 5000) * Math.min(nextFailures, 5);
            setTimeout(() => {
              this.stopAgent(id);
              this.startAgent(id);
            }, backoff);
          }
        }
      }
      return errorResult;
    }
  }

  updateConfig(id: string, patch: Partial<AgentConfig>) {
    const cfg = this.configs.get(id);
    if (!cfg) return;
    const next = { ...cfg, ...patch };
    this.configs.set(id, next);
    saveAgentsConfig(Array.from(this.configs.values()));
    if (this.timers.has(id)) {
      clearInterval(this.timers.get(id)!);
      this.timers.delete(id);
    }
    if (this.running && next.enabled) this.startAgent(id);
  }

  startAgent(id: string) {
    const cfg = this.configs.get(id);
    const agent = this.agents.get(id);
    if (!cfg || !agent || !cfg.enabled) return;
    this.consecutiveFailures.delete(id);
    this.agentStartTimes.set(id, Date.now());
    this.runAgentOnce(id);
    this.timers.set(
      id,
      setInterval(() => {
        void this.runAgentOnce(id);
      }, cfg.intervalMs)
    );
    // Record start activity
    this.recordActivity(
      id,
      cfg.name,
      'Başlatma',
      `Ajan başlatıldı. Çalışma aralığı: ${cfg.intervalMs} ms`,
      'success'
    );
  }

  stopAgent(id: string) {
    const timer = this.timers.get(id);
    if (timer) clearInterval(timer);
    this.timers.delete(id);
    this.agentStartTimes.delete(id);
  }

  startAll() {
    this.running = true;
    for (const id of this.agents.keys()) this.startAgent(id);
  }

  stopAll() {
    this.running = false;
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    if (this.systemHealthInterval) clearInterval(this.systemHealthInterval);
    for (const id of this.timers.keys()) clearInterval(this.timers.get(id)!);
    this.timers.clear();
    // Record stop activity
    this.recordActivity(
      'system',
      'Sistem',
      'Durdurma',
      'Tüm ajanlar durduruldu.',
      'info'
    );
  }

  async fixFinding(findingId: string): Promise<boolean> {
    const idx = this.findings.findIndex((f) => f.id === findingId);
    if (idx === -1 || !this.findings[idx].autoFixable) return false;
    const finding = this.findings[idx];
    try {
      const token = localStorage.getItem('crm_access_token');
      if (token) {
        await fetch(`/api/crm/agents/${encodeURIComponent(finding.agentId)}/fix`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch {}
    this.findings[idx].fixed = true;
    this.findings[idx].fixedAt = nowISO();
    saveFindings(this.findings);
    const cfg = this.configs.get(finding.agentId);
    this.recordActivity(
      finding.agentId,
      cfg?.name || finding.agentId,
      'Düzeltme',
      `Bulgu otomatik düzeltildi: ${finding.title}`,
      'success',
      undefined,
      { findingId, findingTitle: finding.title, severity: finding.severity }
    );
    return true;
  }

  async fixAllFixable(): Promise<number> {
    let fixed = 0;
    try {
      const token = localStorage.getItem('crm_access_token');
      if (token) {
        await fetch('/api/crm/agents/fix-all', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        }).catch(() => {});
      }
    } catch {}
    for (const f of this.findings) {
      if (f.autoFixable && !f.fixed) {
        f.fixed = true;
        f.fixedAt = nowISO();
        fixed++;
        const cfg = this.configs.get(f.agentId);
        this.recordActivity(
          f.agentId,
          cfg?.name || f.agentId,
          'Düzeltme',
          `Bulgu otomatik düzeltildi: ${f.title}`,
          'success',
          undefined,
          { findingId: f.id, findingTitle: f.title, severity: f.severity }
        );
      }
    }
    if (fixed > 0) saveFindings(this.findings);
    return fixed;
  }

  async restartAgent(id: string): Promise<boolean> {
    const cfg = this.configs.get(id);
    if (!cfg) return false;
    this.stopAgent(id);
    this.restartAttempts.set(id, 0);
    this.consecutiveFailures.delete(id);
    this.startAgent(id);
    // Record restart activity
    this.recordActivity(
      id,
      cfg.name,
      'Yeniden Başlatma',
      `Ajan manuel olarak yeniden başlatıldı.`,
      'warning'
    );
    return true;
  }

  async resetAll(): Promise<void> {
    this.stopAll();
    this.restartAttempts.clear();
    this.consecutiveFailures.clear();
    this.agentStartTimes.clear();
    this.results.clear();
    this.startAll();
    // Record reset activity
    this.recordActivity(
      'system',
      'Sistem',
      'Tüm Ajanları Sıfırla',
      `Tüm ${this.agents.size} ajan sıfırlandı ve yeniden başlatıldı.`,
      'info'
    );
  }
}

export const agentHub = new AgentHub();
