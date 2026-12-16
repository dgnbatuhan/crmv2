import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { validateBody, invoiceCreateSchema } from '../validation/schemas.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, requirePermission('invoices', 'view'), (_req, res) => {
  const invoices = db.prepare('SELECT * FROM invoices ORDER BY issueDate DESC').all();
  res.json({ ok: true, data: invoices.map(inv => ({ ...inv, eInvoice: Boolean(inv.eInvoice) })) });
});

router.get('/:id', authenticateToken, requirePermission('invoices', 'view'), (req, res) => {
  const invoice = db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id);
  if (!invoice) return res.status(404).json({ ok: false, error: 'INVOICE_NOT_FOUND' });
  res.json({ ok: true, data: { ...invoice, eInvoice: Boolean(invoice.eInvoice) } });
});

router.post('/', authenticateToken, requirePermission('invoices', 'create'), validateBody(invoiceCreateSchema), (req, res) => {
  try {
    const { invoiceNo, customerId, ...rest } = req.body;
    const id = rest.id || `inv-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const postedAmount = Number(rest.postedReceivableTRY || 0);
    const paidAmount = Number(rest.paidAmount || 0);

    const createTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO invoices (id, invoiceNo, invoiceType, eInvoice, eInvoiceType, responsibilityCenter,
          sourceType, sourceRef, customerId, ownerDepartmentId, issueDate, dueDate, status, subTotal,
          discountTotal, vatTotal, grandTotal, paidAmount, postedReceivableTRY, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id, invoiceNo, rest.invoiceType || 'Toptan', rest.eInvoice ? 1 : 0,
        rest.eInvoiceType || 'Ticari Fatura', rest.responsibilityCenter || '',
        rest.sourceType || 'Sevkiyat', rest.sourceRef || '', customerId,
        rest.ownerDepartmentId || 'dept-finance', rest.issueDate || new Date().toISOString().slice(0, 10),
        rest.dueDate || new Date().toISOString().slice(0, 10), rest.status || 'Taslak',
        rest.subTotal || 0, rest.discountTotal || 0, rest.vatTotal || 0, rest.grandTotal || 0,
        paidAmount, postedAmount, rest.notes || ''
      );

      if (postedAmount !== 0 || paidAmount !== 0) {
        const netDelta = postedAmount - paidAmount;
        db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(netDelta, customerId);
      }
      return db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    });

    const created = createTx();
    res.status(201).json({ ok: true, data: { ...created, eInvoice: Boolean(created.eInvoice) } });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'INVOICE_NO_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM invoices WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'INVOICE_NOT_FOUND' });
  try {
    const { invoiceNo, customerId, ...rest } = req.body;
    db.prepare(
      `UPDATE invoices SET invoiceNo = COALESCE(?, invoiceNo), invoiceType = COALESCE(?, invoiceType),
        eInvoice = COALESCE(?, eInvoice), eInvoiceType = COALESCE(?, eInvoiceType),
        responsibilityCenter = COALESCE(?, responsibilityCenter), sourceType = COALESCE(?, sourceType),
        sourceRef = COALESCE(?, sourceRef), customerId = COALESCE(?, customerId),
        ownerDepartmentId = COALESCE(?, ownerDepartmentId), issueDate = COALESCE(?, issueDate),
        dueDate = COALESCE(?, dueDate), status = COALESCE(?, status), subTotal = COALESCE(?, subTotal),
        discountTotal = COALESCE(?, discountTotal), vatTotal = COALESCE(?, vatTotal),
        grandTotal = COALESCE(?, grandTotal), paidAmount = COALESCE(?, paidAmount),
        postedReceivableTRY = COALESCE(?, postedReceivableTRY), notes = COALESCE(?, notes),
        updatedAt = datetime('now') WHERE id = ?`
    ).run(
      invoiceNo, rest.invoiceType, rest.eInvoice !== undefined ? (rest.eInvoice ? 1 : 0) : undefined,
      rest.eInvoiceType, rest.responsibilityCenter, rest.sourceType, rest.sourceRef,
      customerId, rest.ownerDepartmentId, rest.issueDate, rest.dueDate, rest.status,
      rest.subTotal, rest.discountTotal, rest.vatTotal, rest.grandTotal, rest.paidAmount,
      rest.postedReceivableTRY, rest.notes, id
    );
    const updated = db.prepare('SELECT * FROM invoices WHERE id = ?').get(id);
    res.json({ ok: true, data: updated });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM invoices WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'INVOICE_NOT_FOUND' });
  db.prepare('DELETE FROM invoices WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
