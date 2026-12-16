import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, (_req, res) => {
  const opportunities = db.prepare('SELECT * FROM opportunities ORDER BY createdAt DESC').all();
  res.json({ ok: true, data: opportunities });
});

router.get('/:id', authenticateToken, (req, res) => {
  const opportunity = db.prepare('SELECT * FROM opportunities WHERE id = ?').get(req.params.id);
  if (!opportunity) return res.status(404).json({ ok: false, error: 'OPPORTUNITY_NOT_FOUND' });
  res.json({ ok: true, data: opportunity });
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { code, title, customerId, ...rest } = req.body;
    if (!code || !title || !customerId) {
      return res.status(400).json({ ok: false, error: 'code, title ve customerId gerekli' });
    }
    const id = rest.id || `opp-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    db.prepare(
      `INSERT INTO opportunities (id, code, title, customerId, ownerDepartmentId, source, sectorGroup,
        valueRange, estimatedAmountTRY, ownerName, projectCode, status, createdAt, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, code, title, customerId, rest.ownerDepartmentId || 'dept-sales', rest.source || 'Mevcut Müşteri',
      rest.sectorGroup || '', rest.valueRange || '', rest.estimatedAmountTRY || 0, rest.ownerName || '',
      rest.projectCode || '', rest.status || 'Açık', rest.createdAt || new Date().toISOString(), rest.notes || ''
    );
    const created = db.prepare('SELECT * FROM opportunities WHERE id = ?').get(id);
    res.status(201).json({ ok: true, data: created });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'OPPORTUNITY_CODE_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM opportunities WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'OPPORTUNITY_NOT_FOUND' });
  try {
    const { code, title, customerId, ...rest } = req.body;
    db.prepare(
      `UPDATE opportunities SET code = COALESCE(?, code), title = COALESCE(?, title), customerId = COALESCE(?, customerId),
        ownerDepartmentId = COALESCE(?, ownerDepartmentId), source = COALESCE(?, source), sectorGroup = COALESCE(?, sectorGroup),
        valueRange = COALESCE(?, valueRange), estimatedAmountTRY = COALESCE(?, estimatedAmountTRY),
        ownerName = COALESCE(?, ownerName), projectCode = COALESCE(?, projectCode), status = COALESCE(?, status),
        notes = COALESCE(?, notes) WHERE id = ?`
    ).run(
      code, title, customerId, rest.ownerDepartmentId, rest.source, rest.sectorGroup,
      rest.valueRange, rest.estimatedAmountTRY, rest.ownerName, rest.projectCode,
      rest.status, rest.notes, id
    );
    const updated = db.prepare('SELECT * FROM opportunities WHERE id = ?').get(id);
    res.json({ ok: true, data: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM opportunities WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'OPPORTUNITY_NOT_FOUND' });
  db.prepare('DELETE FROM opportunities WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
