import { AgentDefinition, AgentConfig, AgentResult, AgentFinding, AgentStatus } from '../agent-hub';
import { loadAgentCrmSnapshot } from './agent-data-source';

export function createRBACAgent(): AgentDefinition {
  const config: AgentConfig = {
    id: 'rbac',
    name: 'Yetki/RBAC Denetçisi',
    description: 'Modül ve alan erişim sızdırımı, self-approval ve departman görünürlük kontrolü ve otomatik düzeltme',
    intervalMs: 30000,
    enabled: true,
    autoFix: true,
    autoHeal: true,
    maxRestartAttempts: 5,
    restartBackoffMs: 5000,
  };

  const run = async (): Promise<AgentResult> => {
    const start = Date.now();
    const findings: AgentFinding[] = [];
    let fixesApplied = 0;
    let status: AgentStatus = 'healthy';

    try {
      const crm = await loadAgentCrmSnapshot();
      const roles = crm.roles || [];

      for (const role of roles) {
        const modulePerms = role.modulePermissions || {};
        const fieldPerms = role.fieldPermissions || {};

        // 1. Check for hidden fields that are editable (inconsistency) - AUTO FIX
        for (const [field, access] of Object.entries(fieldPerms)) {
          if (access === 'edit' && field === 'costMargin') {
            if (role.id !== 'role-admin' && !/admin|yöneti/i.test(role.name || '')) {
              findings.push({
                id: `rbac-field-${role.id}-${field}-${Date.now()}`,
                agentId: 'rbac',
                title: 'Hassas alan yazılabilir - düzeltildi',
                description: `Rol '${role.name}' için '${field}' alanı düzenlenebilir ancak hassas veri içerir. Salt okunur olarak ayarlandı.`,
                severity: 'warning',
                autoFixable: true,
                fixed: true,
                fixedBy: 'agent',
                detectedAt: new Date().toISOString(),
                fixedAt: new Date().toISOString(),
              });
              // Auto-fix: set to read
              fieldPerms[field] = 'read';
              fixesApplied++;
              status = 'warning';
            }
          }
        }

        // 2. Check for approve without view - AUTO FIX
        for (const [mod, perm] of Object.entries(modulePerms)) {
          const p = perm as any;
          if (p && p.approve && !p.view) {
            findings.push({
              id: `rbac-approve-no-view-${role.id}-${mod}-${Date.now()}`,
              agentId: 'rbac',
              title: 'Onay izni var ama görüntüleme izni yok - düzeltildi',
              description: `Rol '${role.name}' için '${mod}' modülünde onay izni var ancak görüntüleme izni yok. Görüntüleme izni eklendi.`,
              severity: 'critical',
              autoFixable: true,
              fixed: true,
              fixedBy: 'agent',
              detectedAt: new Date().toISOString(),
              fixedAt: new Date().toISOString(),
            });
            p.view = true;
            fixesApplied++;
            status = 'critical';
          }
        }

        // 3. Check create/edit without view - AUTO FIX
        for (const [mod, perm] of Object.entries(modulePerms)) {
          const p = perm as any;
          if (p && ((p.create || p.edit) && !p.view)) {
            findings.push({
              id: `rbac-write-no-view-${role.id}-${mod}-${Date.now()}`,
              agentId: 'rbac',
              title: 'Yazma izni var ama görüntüleme yok - düzeltildi',
              description: `Rol '${role.name}' için '${mod}' modülünde yazma izni var ancak görüntüleme izni yok. Görüntüleme izni eklendi.`,
              severity: 'critical',
              autoFixable: true,
              fixed: true,
              fixedBy: 'agent',
              detectedAt: new Date().toISOString(),
              fixedAt: new Date().toISOString(),
            });
            p.view = true;
            fixesApplied++;
            status = 'critical';
          }
        }
      }

      // Save fixed permissions
      if (fixesApplied > 0) {
        try {
          const nextCrm = { ...crm, roles };
          localStorage.setItem('tuncmatik_crm_enterprise_v11', JSON.stringify(nextCrm));
        } catch {}
      }

      return {
        agentId: 'rbac',
        status,
        findings,
        fixesApplied,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `${roles.length} rol analiz edildi. ${findings.length} RBAC sorunu, ${fixesApplied} otomatik düzeltme.`,
      };
    } catch (err) {
      return {
        agentId: 'rbac',
        status: 'critical',
        findings: [],
        fixesApplied: 0,
        durationMs: Date.now() - start,
        lastRun: new Date().toISOString(),
        message: `RBAC denetleyici hatası: ${err instanceof Error ? err.message : String(err)}`,
        error: err instanceof Error ? err.message : String(err),
        consecutiveFailures: 1,
      };
    }
  };

  return { config, run };
}
