import { describe, it, expect, beforeEach } from 'vitest';
import { agentHub } from './agent-hub';

describe('Agent Hub', () => {
  beforeEach(() => {
    // Reset agent hub state
    agentHub.stopAll();
  });

  it('registers all 10 agents', () => {
    const configs = agentHub.getAllConfigs();
    expect(configs.length).toBe(10);
    const agentIds = configs.map((c) => c.id);
    expect(agentIds).toContain('security');
    expect(agentIds).toContain('user-simulation');
    expect(agentIds).toContain('health-check');
    expect(agentIds).toContain('data-integrity');
    expect(agentIds).toContain('performance');
    expect(agentIds).toContain('rbac');
    expect(agentIds).toContain('porkod-sync');
    expect(agentIds).toContain('audit-log');
    expect(agentIds).toContain('ui-consistency');
    expect(agentIds).toContain('backup');
  });

  it('all agents are enabled by default', () => {
    const configs = agentHub.getAllConfigs();
    for (const cfg of configs) {
      expect(cfg.enabled).toBe(true);
    }
  });

  it('can start and stop all agents', () => {
    agentHub.startAll();
    expect(agentHub.isRunning()).toBe(true);
    agentHub.stopAll();
    expect(agentHub.isRunning()).toBe(false);
  });

  it('can toggle individual agent', () => {
    const cfg = agentHub.getConfig('security');
    expect(cfg?.enabled).toBe(true);
    agentHub.updateConfig('security', { enabled: false });
    const updated = agentHub.getConfig('security');
    expect(updated?.enabled).toBe(false);
    agentHub.updateConfig('security', { enabled: true });
    expect(agentHub.getConfig('security')?.enabled).toBe(true);
  });

  it('running an agent returns a result', async () => {
    const result = await agentHub.runAgentOnce('security');
    expect(result).not.toBeNull();
    expect(result!.agentId).toBe('security');
    expect(result!.status).toBeDefined();
    expect(result!.findings).toBeInstanceOf(Array);
    expect(result!.durationMs).toBeGreaterThanOrEqual(0);
  });

  it('tracks findings across agents', async () => {
    await agentHub.runAgentOnce('security');
    const findings = agentHub.getFindings();
    expect(findings).toBeInstanceOf(Array);
  });

  it('can fix a finding', async () => {
    // Run security agent which may auto-fix XSS issues
    await agentHub.runAgentOnce('security');
    const findings = agentHub.getFindings();
    const fixable = findings.find((f) => f.autoFixable && !f.fixed);
    if (fixable) {
      const ok = await agentHub.fixFinding(fixable.id);
      expect(ok).toBe(true);
      const updated = agentHub.getFindings().find((f) => f.id === fixable.id);
      expect(updated?.fixed).toBe(true);
    }
  });

  it('can fix all fixable findings', async () => {
    await agentHub.runAgentOnce('security');
    await agentHub.runAgentOnce('data-integrity');
    const fixed = await agentHub.fixAllFixable();
    expect(typeof fixed).toBe('number');
    expect(fixed).toBeGreaterThanOrEqual(0);
  });

  it('getting finding counts by severity works', () => {
    const critical = agentHub.getFindingCountBySeverity('critical');
    const warning = agentHub.getFindingCountBySeverity('warning');
    const info = agentHub.getFindingCountBySeverity('info');
    expect(typeof critical).toBe('number');
    expect(typeof warning).toBe('number');
    expect(typeof info).toBe('number');
  });

  it('agent config has correct structure', () => {
    const configs = agentHub.getAllConfigs();
    for (const cfg of configs) {
      expect(cfg.id).toBeDefined();
      expect(cfg.name).toBeDefined();
      expect(cfg.description).toBeDefined();
      expect(cfg.intervalMs).toBeGreaterThan(0);
      expect(typeof cfg.enabled).toBe('boolean');
      expect(typeof cfg.autoFix).toBe('boolean');
    }
  });

  it('all agent intervals are reasonable (not too fast, not too slow)', () => {
    const configs = agentHub.getAllConfigs();
    for (const cfg of configs) {
      expect(cfg.intervalMs).toBeGreaterThanOrEqual(15000); // at least 15s
      expect(cfg.intervalMs).toBeLessThanOrEqual(300000); // at most 5min
    }
  });

  it('tracks activities when agent runs', async () => {
    await agentHub.runAgentOnce('security');
    const activities = agentHub.getActivities();
    expect(activities.length).toBeGreaterThan(0);
    const runActivity = activities.find((a) => a.operation === 'Çalıştırma' && a.agentId === 'security');
    expect(runActivity).toBeDefined();
    expect(runActivity?.status).toBe('success');
    expect(runActivity?.timestamp).toBeDefined();
  });

  it('tracks activities when fixing findings', async () => {
    await agentHub.runAgentOnce('security');
    const findings = agentHub.getFindings();
    const fixable = findings.find((f) => f.autoFixable && !f.fixed);
    if (fixable) {
      await agentHub.fixFinding(fixable.id);
      const activities = agentHub.getActivities();
      const fixActivity = activities.find((a) => a.operation === 'Düzeltme');
      expect(fixActivity).toBeDefined();
      expect(fixActivity?.status).toBe('success');
    }
  });

  it('getActivitiesByAgent filters correctly', async () => {
    await agentHub.runAgentOnce('security');
    await agentHub.runAgentOnce('rbac');
    const securityActivities = agentHub.getActivitiesByAgent('security');
    const rbacActivities = agentHub.getActivitiesByAgent('rbac');
    expect(securityActivities.length).toBeGreaterThan(0);
    expect(rbacActivities.length).toBeGreaterThan(0);
    expect(securityActivities.every((a) => a.agentId === 'security')).toBe(true);
    expect(rbacActivities.every((a) => a.agentId === 'rbac')).toBe(true);
  });

  it('activity has timestamp in HH:mm:ss format', async () => {
    await agentHub.runAgentOnce('security');
    const activities = agentHub.getActivities();
    const last = activities[activities.length - 1];
    const timePart = last.timestamp.split('T')[1]?.split('.')[0];
    expect(timePart).toMatch(/\d{2}:\d{2}:\d{2}/);
  });

  it('records start and stop activities', () => {
    agentHub.startAll();
    const activities = agentHub.getActivities();
    const startActivity = activities.find((a) => a.operation === 'Başlatma');
    expect(startActivity).toBeDefined();
    agentHub.stopAll();
    const stopActivity = activities.find((a) => a.operation === 'Durdurma');
    expect(stopActivity).toBeDefined();
  });

  it('records restart activity', async () => {
    await agentHub.restartAgent('security');
    const activities = agentHub.getActivities();
    const restartActivity = activities.find((a) => a.operation === 'Yeniden Başlatma');
    expect(restartActivity).toBeDefined();
  });
});
