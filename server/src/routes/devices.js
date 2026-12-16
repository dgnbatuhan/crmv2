import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, (_req, res) => {
  const devices = db.prepare('SELECT * FROM devices ORDER BY serialNo').all();
  res.json({ ok: true, data: devices.map(d => ({ ...d, customFieldValues: JSON.parse(d.customFieldValues || '{}') })) });
});

router.get('/:id', authenticateToken, (req, res) => {
  const device = db.prepare('SELECT * FROM devices WHERE id = ?').get(req.params.id);
  if (!device) return res.status(404).json({ ok: false, error: 'DEVICE_NOT_FOUND' });
  res.json({ ok: true, data: { ...device, customFieldValues: JSON.parse(device.customFieldValues || '{}') } });
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { serialNo, ...rest } = req.body;
    if (!serialNo) {
      return res.status(400).json({ ok: false, error: 'serialNo gerekli' });
    }
    const id = `dev-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const customFieldValues = rest.customFieldValues ? JSON.stringify(rest.customFieldValues) : '{}';
    db.prepare(
      `INSERT INTO devices (id, serialNo, productId, customerId, ownerDepartmentId, shippingAddressId,
        warehouse, warrantyStartDate, warrantyEndDate, noWarranty, linkedInvoiceNo, linkedWaybillNo,
        projectCode, responsibilityCenter, notes, customFieldValues)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, serialNo, rest.productId || null, rest.customerId || null, rest.ownerDepartmentId || 'dept-service',
      rest.shippingAddressId || null, rest.warehouse || 'Merkez Depo', rest.warrantyStartDate || null,
      rest.warrantyEndDate || null, rest.noWarranty ? 1 : 0, rest.linkedInvoiceNo || null,
      rest.linkedWaybillNo || null, rest.projectCode || '', rest.responsibilityCenter || '',
      rest.notes || '', customFieldValues
    );
    const created = db.prepare('SELECT * FROM devices WHERE id = ?').get(id);
    res.status(201).json({ ok: true, data: { ...created, customFieldValues: JSON.parse(created.customFieldValues || '{}') } });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'DEVICE_SERIAL_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM devices WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'DEVICE_NOT_FOUND' });
  try {
    const { serialNo, ...rest } = req.body;
    const customFieldValues = rest.customFieldValues ? JSON.stringify(rest.customFieldValues) : undefined;
    db.prepare(
      `UPDATE devices SET serialNo = COALESCE(?, serialNo), productId = COALESCE(?, productId),
        customerId = COALESCE(?, customerId), ownerDepartmentId = COALESCE(?, ownerDepartmentId),
        shippingAddressId = COALESCE(?, shippingAddressId), warehouse = COALESCE(?, warehouse),
        warrantyStartDate = COALESCE(?, warrantyStartDate), warrantyEndDate = COALESCE(?, warrantyEndDate),
        noWarranty = COALESCE(?, noWarranty), linkedInvoiceNo = COALESCE(?, linkedInvoiceNo),
        linkedWaybillNo = COALESCE(?, linkedWaybillNo), projectCode = COALESCE(?, projectCode),
        responsibilityCenter = COALESCE(?, responsibilityCenter), notes = COALESCE(?, notes),
        customFieldValues = COALESCE(?, customFieldValues) WHERE id = ?`
    ).run(
      serialNo, rest.productId, rest.customerId, rest.ownerDepartmentId, rest.shippingAddressId,
      rest.warehouse, rest.warrantyStartDate, rest.warrantyEndDate,
      rest.noWarranty !== undefined ? (rest.noWarranty ? 1 : 0) : undefined,
      rest.linkedInvoiceNo, rest.linkedWaybillNo, rest.projectCode, rest.responsibilityCenter,
      rest.notes, customFieldValues, id
    );
    const updated = db.prepare('SELECT * FROM devices WHERE id = ?').get(id);
    res.json({ ok: true, data: { ...updated, customFieldValues: JSON.parse(updated.customFieldValues || '{}') } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM devices WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'DEVICE_NOT_FOUND' });
  db.prepare('DELETE FROM devices WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
