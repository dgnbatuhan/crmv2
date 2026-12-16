import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { validateBody, quoteCreateSchema } from '../validation/schemas.js';
import db from '../db/database.js';

const router = Router();

function serializeItems(items, parentId, parentTable) {
  const stmt = db.prepare(
    `INSERT INTO ${parentTable} (id, ${parentTable === 'quote_items' ? 'quoteId' : 'orderId'}, porkodSatirId,
      lineType, productId, quantity, deliveredQty, currency, exchangeRate, unitPrice, discountPercent,
      discount2Percent, vatRate, serialNumbers)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of items) {
    stmt.run(
      item.id || `qi-${Date.now()}-${Math.floor(Math.random() * 10000)}`, parentId, item.porkodSatirId || null,
      item.lineType || 'Stok', item.productId, item.quantity || 0, item.deliveredQty || 0,
      item.currency || 'TRY', item.exchangeRate || 1, item.unitPrice || 0, item.discountPercent || 0,
      item.discount2Percent || 0, item.vatRate || 20, JSON.stringify(item.serialNumbers || [])
    );
  }
}

function hydrateItems(items) {
  return items.map(it => ({ ...it, serialNumbers: JSON.parse(it.serialNumbers || '[]') }));
}

router.get('/', authenticateToken, requirePermission('quotes', 'view'), (_req, res) => {
  const quotes = db.prepare('SELECT * FROM quotes ORDER BY createdAt DESC').all();
  const enriched = quotes.map(q => {
    const items = hydrateItems(db.prepare('SELECT * FROM quote_items WHERE quoteId = ?').all(q.id));
    return { ...q, items, customFieldValues: JSON.parse(q.customFieldValues || '{}') };
  });
  res.json({ ok: true, data: enriched });
});

router.get('/:id', authenticateToken, requirePermission('quotes', 'view'), (req, res) => {
  const quote = db.prepare('SELECT * FROM quotes WHERE id = ?').get(req.params.id);
  if (!quote) return res.status(404).json({ ok: false, error: 'QUOTE_NOT_FOUND' });
  const items = hydrateItems(db.prepare('SELECT * FROM quote_items WHERE quoteId = ?').all(req.params.id));
  res.json({ ok: true, data: { ...quote, items, customFieldValues: JSON.parse(quote.customFieldValues || '{}') } });
});

router.post('/', authenticateToken, requirePermission('quotes', 'create'), validateBody(quoteCreateSchema), (req, res) => {
  try {
    const { items, ...quoteData } = req.body;
    if (!quoteData.quoteNo || !quoteData.customerId) {
      return res.status(400).json({ ok: false, error: 'quoteNo ve customerId gerekli' });
    }
    const id = quoteData.id || `qt-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const customFieldValues = quoteData.customFieldValues ? JSON.stringify(quoteData.customFieldValues) : '{}';
    db.prepare(
      `INSERT INTO quotes (id, quoteNo, opportunityId, createdByUserId, porkodSeri, porkodSira, porkodId,
        revisionNo, customerId, shippingAddressId, ownerDepartmentId, salesRepCode, responsibilityCenter,
        projectCode, currency, exchangeRate, deviceSerialNo, deviceModel, customerTrackingNo,
        deliveryType, paymentPlanDays, issueDate, validUntil, status, notes, porkodDirty, porkodWriteError,
        approvalReason, approvalNote, approvalApproved, customFieldValues)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, quoteData.quoteNo, quoteData.opportunityId || null, quoteData.createdByUserId || null,
      quoteData.porkodSeri || null, quoteData.porkodSira || null, quoteData.porkodId || null,
      quoteData.revisionNo || 1, quoteData.customerId, quoteData.shippingAddressId || null,
      quoteData.ownerDepartmentId || 'dept-sales', quoteData.salesRepCode || '',
      quoteData.responsibilityCenter || '', quoteData.projectCode || '',
      quoteData.currency || 'TRY', quoteData.exchangeRate || 1,
      quoteData.deviceSerialNo || null, quoteData.deviceModel || null,
      quoteData.customerTrackingNo || null, quoteData.deliveryType || null,
      quoteData.paymentPlanDays || null, quoteData.issueDate || new Date().toISOString().slice(0, 10),
      quoteData.validUntil || new Date().toISOString().slice(0, 10),
      quoteData.status || 'Hazırlanıyor', quoteData.notes || '',
      quoteData.porkodDirty ? 1 : 0, quoteData.porkodWriteError || null,
      quoteData.approvalReason || null, quoteData.approvalNote || null,
      quoteData.approvalApproved ? 1 : 0, customFieldValues
    );
    if (items && items.length > 0) {
      serializeItems(items, id, 'quote_items');
    }
    const created = db.prepare('SELECT * FROM quotes WHERE id = ?').get(id);
    const quoteItems = db.prepare('SELECT * FROM quote_items WHERE quoteId = ?').all(id);
    res.status(201).json({ ok: true, data: { ...created, items: quoteItems, customFieldValues: JSON.parse(created.customFieldValues || '{}') } });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'QUOTE_NO_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM quotes WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'QUOTE_NOT_FOUND' });
  try {
    const { items, ...quoteData } = req.body;
    const customFieldValues = quoteData.customFieldValues ? JSON.stringify(quoteData.customFieldValues) : undefined;
    db.prepare(
      `UPDATE quotes SET quoteNo = COALESCE(?, quoteNo), opportunityId = COALESCE(?, opportunityId),
        createdByUserId = COALESCE(?, createdByUserId), porkodSeri = COALESCE(?, porkodSeri),
        porkodSira = COALESCE(?, porkodSira), porkodId = COALESCE(?, porkodId),
        revisionNo = COALESCE(?, revisionNo), customerId = COALESCE(?, customerId),
        shippingAddressId = COALESCE(?, shippingAddressId), ownerDepartmentId = COALESCE(?, ownerDepartmentId),
        salesRepCode = COALESCE(?, salesRepCode), responsibilityCenter = COALESCE(?, responsibilityCenter),
        projectCode = COALESCE(?, projectCode), currency = COALESCE(?, currency),
        exchangeRate = COALESCE(?, exchangeRate), deviceSerialNo = COALESCE(?, deviceSerialNo),
        deviceModel = COALESCE(?, deviceModel), customerTrackingNo = COALESCE(?, customerTrackingNo),
        deliveryType = COALESCE(?, deliveryType), paymentPlanDays = COALESCE(?, paymentPlanDays),
        issueDate = COALESCE(?, issueDate), validUntil = COALESCE(?, validUntil),
        status = COALESCE(?, status), notes = COALESCE(?, notes),
        porkodDirty = COALESCE(?, porkodDirty), porkodWriteError = COALESCE(?, porkodWriteError),
        approvalReason = COALESCE(?, approvalReason), approvalNote = COALESCE(?, approvalNote),
        approvalApproved = COALESCE(?, approvalApproved),
        customFieldValues = COALESCE(?, customFieldValues), updatedAt = datetime('now') WHERE id = ?`
    ).run(
      quoteData.quoteNo, quoteData.opportunityId, quoteData.createdByUserId, quoteData.porkodSeri,
      quoteData.porkodSira, quoteData.porkodId, quoteData.revisionNo, quoteData.customerId,
      quoteData.shippingAddressId, quoteData.ownerDepartmentId, quoteData.salesRepCode,
      quoteData.responsibilityCenter, quoteData.projectCode, quoteData.currency, quoteData.exchangeRate,
      quoteData.deviceSerialNo, quoteData.deviceModel, quoteData.customerTrackingNo,
      quoteData.deliveryType, quoteData.paymentPlanDays, quoteData.issueDate, quoteData.validUntil,
      quoteData.status, quoteData.notes,
      quoteData.porkodDirty !== undefined ? (quoteData.porkodDirty ? 1 : 0) : undefined,
      quoteData.porkodWriteError, quoteData.approvalReason, quoteData.approvalNote,
      quoteData.approvalApproved !== undefined ? (quoteData.approvalApproved ? 1 : 0) : undefined,
      customFieldValues, id
    );
    if (Array.isArray(items)) {
      db.prepare('DELETE FROM quote_items WHERE quoteId = ?').run(id);
      if (items.length > 0) serializeItems(items, id, 'quote_items');
    }
    const updated = db.prepare('SELECT * FROM quotes WHERE id = ?').get(id);
    const quoteItems = hydrateItems(db.prepare('SELECT * FROM quote_items WHERE quoteId = ?').all(id));
    res.json({ ok: true, data: { ...updated, items: quoteItems, customFieldValues: JSON.parse(updated.customFieldValues || '{}') } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM quotes WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'QUOTE_NOT_FOUND' });
  db.prepare('DELETE FROM quotes WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
