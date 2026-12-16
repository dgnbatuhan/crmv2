import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, (_req, res) => {
  const logs = db.prepare('SELECT * FROM audit_logs ORDER BY createdAt DESC LIMIT 500').all();
  res.json({ ok: true, data: logs });
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { id, timestamp, userId, userName, departmentCode, module, action, entityRef, details } = req.body;
    if (!id || !timestamp || !module || !action) {
      return res.status(400).json({ ok: false, error: 'id, timestamp, module ve action gerekli' });
    }
    db.prepare(
      'INSERT INTO audit_logs (id, timestamp, userId, userName, departmentCode, module, action, entityRef, details) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(id, timestamp, userId || null, userName || null, departmentCode || null, module, action, entityRef || null, details || null);
    res.status(201).json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
