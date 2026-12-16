import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { validateBody, customerCreateSchema } from '../validation/schemas.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, requirePermission('customers', 'view'), (_req, res) => {
  const customers = db.prepare('SELECT * FROM customers ORDER BY name').all();
  res.json({
    ok: true,
    data: customers.map(c => ({
      ...c,
      addresses: db.prepare('SELECT * FROM shipping_addresses WHERE customerId = ?').all(c.id),
      customFieldValues: JSON.parse(c.customFieldValues || '{}'),
    })),
  });
});

router.get('/:id', authenticateToken, (req, res) => {
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id);
  if (!customer) return res.status(404).json({ ok: false, error: 'CUSTOMER_NOT_FOUND' });
  const addresses = db.prepare('SELECT * FROM shipping_addresses WHERE customerId = ?').all(req.params.id);
  res.json({ ok: true, data: { ...customer, customFieldValues: JSON.parse(customer.customFieldValues || '{}'), addresses } });
});

router.post('/', authenticateToken, requirePermission('customers', 'create'), validateBody(customerCreateSchema), (req, res) => {
  try {
    const { code, name, ...rest } = req.body;
    if (!code || !name) {
      return res.status(400).json({ ok: false, error: 'code ve name gerekli' });
    }
    const id = rest.id || `cust-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const customFieldValues = rest.customFieldValues ? JSON.stringify(rest.customFieldValues) : '{}';
    const addressesInput = Array.isArray(rest.addresses) ? rest.addresses : [];

    const createdTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO customers (id, code, name, accountingCode, connectionType, customerGroup, salesRepCode, responsibilityCenter,
          eInvoiceType, billingAddress, taxOffice, taxNumber, sector, phone, email, creditLimit, balance,
          porkodCreditDataAvailable, porkodRecordIncomplete, ownerDepartmentId, customFieldValues)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id, code, name, rest.accountingCode || '', rest.connectionType || 'Müşteri', rest.customerGroup || 'KURUMSAL',
        rest.salesRepCode || '', rest.responsibilityCenter || '', rest.eInvoiceType || 'Ticari Fatura',
        rest.billingAddress || '', rest.taxOffice || '', rest.taxNumber || '', rest.sector || '',
        rest.phone || '', rest.email || '', rest.creditLimit || 0, rest.balance || 0,
        rest.porkodCreditDataAvailable ? 1 : 0, rest.porkodRecordIncomplete ? 1 : 0,
        rest.ownerDepartmentId || 'dept-sales', customFieldValues
      );
      const addrStmt = db.prepare(
        'INSERT OR REPLACE INTO shipping_addresses (id, customerId, label, city, district, fullAddress, contactName, contactPhone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      );
      for (const a of addressesInput) {
        addrStmt.run(
          a.id || `addr-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          id,
          a.label || 'Merkez',
          a.city || '',
          a.district || '',
          a.fullAddress || '',
          a.contactName || '',
          a.contactPhone || ''
        );
      }
      const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
      const addresses = db.prepare('SELECT * FROM shipping_addresses WHERE customerId = ?').all(id);
      return { ...created, addresses, customFieldValues: JSON.parse(created.customFieldValues || '{}') };
    });

    res.status(201).json({ ok: true, data: createdTx() });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'CUSTOMER_CODE_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, requirePermission('customers', 'edit'), (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'CUSTOMER_NOT_FOUND' });
  try {
    const { code, name, ...rest } = req.body;
    const customFieldValues = rest.customFieldValues ? JSON.stringify(rest.customFieldValues) : '{}';
    db.prepare(
      `UPDATE customers SET code = COALESCE(?, code), name = COALESCE(?, name), accountingCode = COALESCE(?, accountingCode),
        connectionType = COALESCE(?, connectionType), customerGroup = COALESCE(?, customerGroup), salesRepCode = COALESCE(?, salesRepCode),
        responsibilityCenter = COALESCE(?, responsibilityCenter), eInvoiceType = COALESCE(?, eInvoiceType),
        billingAddress = COALESCE(?, billingAddress), taxOffice = COALESCE(?, taxOffice), taxNumber = COALESCE(?, taxNumber),
        sector = COALESCE(?, sector), phone = COALESCE(?, phone), email = COALESCE(?, email),
        creditLimit = COALESCE(?, creditLimit), balance = COALESCE(?, balance),
        porkodCreditDataAvailable = COALESCE(?, porkodCreditDataAvailable),
        porkodRecordIncomplete = COALESCE(?, porkodRecordIncomplete),
        ownerDepartmentId = COALESCE(?, ownerDepartmentId), customFieldValues = COALESCE(?, customFieldValues),
        updatedAt = datetime('now') WHERE id = ?`
    ).run(
      code, name, rest.accountingCode, rest.connectionType, rest.customerGroup, rest.salesRepCode,
      rest.responsibilityCenter, rest.eInvoiceType, rest.billingAddress, rest.taxOffice, rest.taxNumber,
      rest.sector, rest.phone, rest.email, rest.creditLimit, rest.balance,
      rest.porkodCreditDataAvailable !== undefined ? (rest.porkodCreditDataAvailable ? 1 : 0) : undefined,
      rest.porkodRecordIncomplete !== undefined ? (rest.porkodRecordIncomplete ? 1 : 0) : undefined,
      rest.ownerDepartmentId, customFieldValues, id
    );
    const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    res.json({ ok: true, data: { ...updated, customFieldValues: JSON.parse(updated.customFieldValues || '{}') } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, requirePermission('customers', 'delete'), (req, res) => {
  const existing = db.prepare('SELECT id FROM customers WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'CUSTOMER_NOT_FOUND' });
  db.prepare('DELETE FROM customers WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// Addresses
router.get('/:customerId/addresses', authenticateToken, (req, res) => {
  const addresses = db.prepare('SELECT * FROM shipping_addresses WHERE customerId = ?').all(req.params.customerId);
  res.json({ ok: true, data: addresses });
});

router.post('/:customerId/addresses', authenticateToken, (req, res) => {
  const { customerId } = req.params;
  const { label, city, district, fullAddress, contactName, contactPhone } = req.body;
  if (!label || !fullAddress) {
    return res.status(400).json({ ok: false, error: 'label ve fullAddress gerekli' });
  }
  const id = `addr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  db.prepare(
    'INSERT INTO shipping_addresses (id, customerId, label, city, district, fullAddress, contactName, contactPhone) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, customerId, label, city || '', district || '', fullAddress, contactName || '', contactPhone || '');
  const created = db.prepare('SELECT * FROM shipping_addresses WHERE id = ?').get(id);
  res.status(201).json({ ok: true, data: created });
});

export default router;
