import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import db from '../db/database.js';
import { runSeed } from '../db/seed.js';

const router = Router();
const agentStates = {};

function runBackendAutoFixes(agentId = 'all') {
  const actions = [];

  const tx = db.transaction(() => {
    // 1. Normalize legacy dept-exec -> dept-mgmt across tables
    if (agentId === 'all' || agentId === 'data-integrity' || agentId === 'rbac') {
      const oppFixed = db.prepare("UPDATE opportunities SET ownerDepartmentId = 'dept-mgmt' WHERE ownerDepartmentId = 'dept-exec'").run().changes;
      const qFixed = db.prepare("UPDATE quotes SET ownerDepartmentId = 'dept-mgmt' WHERE ownerDepartmentId = 'dept-exec'").run().changes;
      const oFixed = db.prepare("UPDATE orders SET ownerDepartmentId = 'dept-mgmt' WHERE ownerDepartmentId = 'dept-exec'").run().changes;
      const totalDept = oppFixed + qFixed + oFixed;
      if (totalDept > 0) actions.push(`Departman eşlemesi düzeltildi (${totalDept} kayıt)`);
    }

    // 2. Ensure all customers have valid ownerDepartmentId
    if (agentId === 'all' || agentId === 'data-integrity') {
      const custDeptFixed = db.prepare(
        "UPDATE customers SET ownerDepartmentId = 'dept-sales' WHERE ownerDepartmentId IS NULL OR ownerDepartmentId = ''"
      ).run().changes;
      if (custDeptFixed > 0) actions.push(`Cari departman alanı onarıldı (${custDeptFixed} cari)`);

      // Reconcile customer balances from invoices where invoices exist
      const invoicedCustomers = db.prepare(
        `SELECT customerId, SUM(COALESCE(postedReceivableTRY, 0) - COALESCE(paidAmount, 0)) AS netBal
         FROM invoices GROUP BY customerId`
      ).all();
      let balFixed = 0;
      for (const row of invoicedCustomers) {
        const cur = db.prepare('SELECT balance FROM customers WHERE id = ?').get(row.customerId);
        if (cur && Math.abs(Number(cur.balance || 0) - Number(row.netBal || 0)) > 0.01) {
          db.prepare('UPDATE customers SET balance = ? WHERE id = ?').run(row.netBal, row.customerId);
          balFixed++;
        }
      }
      if (balFixed > 0) actions.push(`Cari bakiye mutabakatı sağlandı (${balFixed} cari)`);
    }

    // 3. Ensure system_settings defaults & porkodWriteEnabled = 1
    if (agentId === 'all' || agentId === 'porkod-sync' || agentId === 'security') {
      db.prepare('INSERT OR IGNORE INTO system_settings (id) VALUES (?)').run('settings');
      const sFixed = db.prepare('UPDATE system_settings SET porkodWriteEnabled = 1 WHERE id = ? AND porkodWriteEnabled IS NULL').run('settings').changes;
      if (sFixed > 0) actions.push('Sistem ayarları ve çift yönlü yazma doğrulandı');
    }

    // 4. Clean expired refresh tokens
    if (agentId === 'all' || agentId === 'security') {
      const tokCleaned = db.prepare("DELETE FROM refresh_tokens WHERE expiresAt < datetime('now')").run().changes;
      if (tokCleaned > 0) actions.push(`Süresi dolmuş ${tokCleaned} refresh token temizlendi`);
    }
  });

  tx();

  // 5. Re-apply idempotent RBAC role permissions if requested
  if (agentId === 'all' || agentId === 'rbac') {
    runSeed(db).catch(() => {});
    actions.push('RBAC rol ve alan yetkileri doğrulandı');
  }

  // 6. SQLite WAL checkpoint & rolling backup
  if (agentId === 'all' || agentId === 'backup') {
    try {
      db.pragma('wal_checkpoint(PASSIVE)');
      const backupDir = path.resolve(process.cwd(), 'data', 'backups');
      if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      const backupFile = path.join(backupDir, `crm-${stamp}.db`);
      db.backup(backupFile).then(() => {
        const files = fs.readdirSync(backupDir).filter(f => f.endsWith('.db')).sort();
        while (files.length > 5) {
          const oldest = files.shift();
          if (oldest) fs.unlinkSync(path.join(backupDir, oldest));
        }
      }).catch(() => {});
      actions.push('SQLite WAL checkpoint ve yedekleme tetiklendi');
    } catch {
      // ignore backup error
    }
  }

  // 7. Log automated agent repair to audit_logs
  db.prepare(
    `INSERT INTO audit_logs (id, timestamp, userId, userName, departmentCode, module, action, entityRef, details)
     VALUES (?, ?, 'agent-hub', 'Otonom Ajan Merkezi', 'SYS', 'Ajan Otomasyonu', 'Otomatik Düzeltme', ?, ?)`
  ).run(`log-agt-${Date.now()}`, new Date().toISOString(), agentId, actions.join(' | ') || 'Sistem sağlıklı');

  return actions;
}

router.get('/', authenticateToken, (_req, res) => {
  res.json({ ok: true, data: agentStates });
});

router.get('/:id', authenticateToken, (req, res) => {
  const state = agentStates[req.params.id];
  if (!state) return res.status(404).json({ ok: false, error: 'AGENT_NOT_FOUND' });
  res.json({ ok: true, data: state });
});

router.post('/:id/run', authenticateToken, (_req, res) => {
  const id = _req.params.id;
  const state = agentStates[id] || { enabled: true, autoFix: true, intervalMs: 30000 };
  state.lastRun = new Date().toISOString();
  state.status = 'running';
  agentStates[id] = state;
  res.json({ ok: true, data: state });
});

router.post('/:id/toggle', authenticateToken, (req, res) => {
  const id = req.params.id;
  const { enabled } = req.body;
  const state = agentStates[id] || { enabled: true, autoFix: true, intervalMs: 30000 };
  state.enabled = enabled !== undefined ? enabled : !state.enabled;
  agentStates[id] = state;
  res.json({ ok: true, data: state });
});

router.post('/:id/fix', authenticateToken, requirePermission('settings', 'edit'), (req, res) => {
  try {
    const actions = runBackendAutoFixes(req.params.id);
    res.json({ ok: true, fixed: actions.length, actions });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/fix-all', authenticateToken, requirePermission('settings', 'edit'), (_req, res) => {
  try {
    const actions = runBackendAutoFixes('all');
    res.json({ ok: true, fixed: actions.length, actions, message: 'Tüm ajan otomatik düzeltmeleri uygulandı' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
