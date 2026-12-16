import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { validateBody, orderCreateSchema } from '../validation/schemas.js';
import db from '../db/database.js';

const router = Router();

function serializeItems(items, parentId, parentTable) {
  const stmt = db.prepare(
    `INSERT INTO ${parentTable} (id, ${parentTable === 'order_items' ? 'orderId' : 'quoteId'}, porkodSatirId,
      lineType, productId, quantity, deliveredQty, currency, exchangeRate, unitPrice, discountPercent,
      discount2Percent, vatRate, serialNumbers)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const item of items) {
    stmt.run(
      item.id || `oi-${Date.now()}-${Math.floor(Math.random() * 10000)}`, parentId, item.porkodSatirId || null,
      item.lineType || 'Stok', item.productId, item.quantity || 0, item.deliveredQty || 0,
      item.currency || 'TRY', item.exchangeRate || 1, item.unitPrice || 0, item.discountPercent || 0,
      item.discount2Percent || 0, item.vatRate || 20, JSON.stringify(item.serialNumbers || [])
    );
  }
}

function hydrateItems(items) {
  return items.map(it => ({ ...it, serialNumbers: JSON.parse(it.serialNumbers || '[]') }));
}

router.get('/', authenticateToken, requirePermission('orders', 'view'), (_req, res) => {
  const orders = db.prepare('SELECT * FROM orders ORDER BY createdAt DESC').all();
  const enriched = orders.map(o => {
    const items = hydrateItems(db.prepare('SELECT * FROM order_items WHERE orderId = ?').all(o.id));
    return { ...o, items, customFieldValues: JSON.parse(o.customFieldValues || '{}') };
  });
  res.json({ ok: true, data: enriched });
});

router.get('/:id', authenticateToken, requirePermission('orders', 'view'), (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return res.status(404).json({ ok: false, error: 'ORDER_NOT_FOUND' });
  const items = hydrateItems(db.prepare('SELECT * FROM order_items WHERE orderId = ?').all(req.params.id));
  res.json({ ok: true, data: { ...order, items, customFieldValues: JSON.parse(order.customFieldValues || '{}') } });
});

router.post('/', authenticateToken, requirePermission('orders', 'create'), validateBody(orderCreateSchema), (req, res) => {
  try {
    const { items, ...orderData } = req.body;
    if (!orderData.orderNo || !orderData.customerId) {
      return res.status(400).json({ ok: false, error: 'orderNo ve customerId gerekli' });
    }
    const id = orderData.id || `ord-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const customFieldValues = orderData.customFieldValues ? JSON.stringify(orderData.customFieldValues) : '{}';
    db.prepare(
      `INSERT INTO orders (id, orderNo, createdByUserId, porkodSeri, porkodSira, porkodId, quoteRef,
        orderType, warehouse, currency, exchangeRate, deviceSerialNo, deviceModel, customerTrackingNo,
        deliveryType, paymentPlanDays, customerId, shippingAddressId, ownerDepartmentId, salesRepCode,
        responsibilityCenter, projectCode, orderDate, deliveryDate, status, notes, porkodDirty,
        porkodWriteError, approvalReason, approvalNote, approvalApproved, customFieldValues)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, orderData.orderNo, orderData.createdByUserId || null, orderData.porkodSeri || null,
      orderData.porkodSira || null, orderData.porkodId || null, orderData.quoteRef || null,
      orderData.orderType || 'Normal', orderData.warehouse || null,
      orderData.currency || 'TRY', orderData.exchangeRate || 1,
      orderData.deviceSerialNo || null, orderData.deviceModel || null,
      orderData.customerTrackingNo || null, orderData.deliveryType || null,
      orderData.paymentPlanDays || null, orderData.customerId,
      orderData.shippingAddressId || null, orderData.ownerDepartmentId || 'dept-sales',
      orderData.salesRepCode || '', orderData.responsibilityCenter || '',
      orderData.projectCode || '', orderData.orderDate || new Date().toISOString().slice(0, 10),
      orderData.deliveryDate || new Date().toISOString().slice(0, 10),
      orderData.status || 'Hazırlanıyor', orderData.notes || '',
      orderData.porkodDirty ? 1 : 0, orderData.porkodWriteError || null,
      orderData.approvalReason || null, orderData.approvalNote || null,
      orderData.approvalApproved ? 1 : 0, customFieldValues
    );
    if (items && items.length > 0) {
      serializeItems(items, id, 'order_items');
    }
    const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    const orderItems = db.prepare('SELECT * FROM order_items WHERE orderId = ?').all(id);
    res.status(201).json({ ok: true, data: { ...created, items: orderItems, customFieldValues: JSON.parse(created.customFieldValues || '{}') } });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'ORDER_NO_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'ORDER_NOT_FOUND' });
  try {
    const { items, ...orderData } = req.body;
    const customFieldValues = orderData.customFieldValues ? JSON.stringify(orderData.customFieldValues) : undefined;
    db.prepare(
      `UPDATE orders SET orderNo = COALESCE(?, orderNo), createdByUserId = COALESCE(?, createdByUserId),
        porkodSeri = COALESCE(?, porkodSeri), porkodSira = COALESCE(?, porkodSira), porkodId = COALESCE(?, porkodId),
        quoteRef = COALESCE(?, quoteRef), orderType = COALESCE(?, orderType), warehouse = COALESCE(?, warehouse),
        currency = COALESCE(?, currency), exchangeRate = COALESCE(?, exchangeRate),
        deviceSerialNo = COALESCE(?, deviceSerialNo), deviceModel = COALESCE(?, deviceModel),
        customerTrackingNo = COALESCE(?, customerTrackingNo), deliveryType = COALESCE(?, deliveryType),
        paymentPlanDays = COALESCE(?, paymentPlanDays), customerId = COALESCE(?, customerId),
        shippingAddressId = COALESCE(?, shippingAddressId), ownerDepartmentId = COALESCE(?, ownerDepartmentId),
        salesRepCode = COALESCE(?, salesRepCode), responsibilityCenter = COALESCE(?, responsibilityCenter),
        projectCode = COALESCE(?, projectCode), orderDate = COALESCE(?, orderDate),
        deliveryDate = COALESCE(?, deliveryDate), status = COALESCE(?, status),
        notes = COALESCE(?, notes), porkodDirty = COALESCE(?, porkodDirty),
        porkodWriteError = COALESCE(?, porkodWriteError), approvalReason = COALESCE(?, approvalReason),
        approvalNote = COALESCE(?, approvalNote), approvalApproved = COALESCE(?, approvalApproved),
        customFieldValues = COALESCE(?, customFieldValues), updatedAt = datetime('now') WHERE id = ?`
    ).run(
      orderData.orderNo, orderData.createdByUserId, orderData.porkodSeri, orderData.porkodSira,
      orderData.porkodId, orderData.quoteRef, orderData.orderType, orderData.warehouse,
      orderData.currency, orderData.exchangeRate, orderData.deviceSerialNo, orderData.deviceModel,
      orderData.customerTrackingNo, orderData.deliveryType, orderData.paymentPlanDays,
      orderData.customerId, orderData.shippingAddressId, orderData.ownerDepartmentId,
      orderData.salesRepCode, orderData.responsibilityCenter, orderData.projectCode,
      orderData.orderDate, orderData.deliveryDate, orderData.status, orderData.notes,
      orderData.porkodDirty !== undefined ? (orderData.porkodDirty ? 1 : 0) : undefined,
      orderData.porkodWriteError, orderData.approvalReason, orderData.approvalNote,
      orderData.approvalApproved !== undefined ? (orderData.approvalApproved ? 1 : 0) : undefined,
      customFieldValues, id
    );
    if (items && items.length > 0) {
      db.prepare('DELETE FROM order_items WHERE orderId = ?').run(id);
      serializeItems(items, id, 'order_items');
    }
    const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    const orderItems = db.prepare('SELECT * FROM order_items WHERE orderId = ?').all(id);
    res.json({ ok: true, data: { ...updated, items: orderItems, customFieldValues: JSON.parse(updated.customFieldValues || '{}') } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM orders WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'ORDER_NOT_FOUND' });
  db.prepare('DELETE FROM orders WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
