import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();
const PORKOD_BRIDGE_URL = (process.env.PORKOD_BRIDGE_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');

router.post('/porkod', authenticateToken, async (req, res) => {
  try {
    const { resetLocal = false, payload } = req.body || {};

    let data = payload;
    if (!data) {
      const upstream = await fetch(`${PORKOD_BRIDGE_URL}/api/porkod/sync`, { method: 'POST' });
      const json = await upstream.json();
      if (!upstream.ok || !json.ok) {
        return res.status(502).json({ ok: false, error: json.error || 'PORKOD_SYNC_FAILED' });
      }
      data = json.data || json;
    }

    const customers = Array.isArray(data.customers) ? data.customers : [];
    const products = Array.isArray(data.products) ? data.products : [];
    const opportunities = Array.isArray(data.opportunities) ? data.opportunities : [];
    const quotes = Array.isArray(data.quotes) ? data.quotes : [];
    const orders = Array.isArray(data.orders) ? data.orders : [];
    const startups = Array.isArray(data.startups) ? data.startups : [];

    const tx = db.transaction(() => {
      if (resetLocal) {
        db.exec(`
          DELETE FROM quote_items;
          DELETE FROM quotes;
          DELETE FROM order_items;
          DELETE FROM orders;
          DELETE FROM shipping_addresses;
          DELETE FROM opportunities;
          DELETE FROM devices;
          DELETE FROM invoices;
          DELETE FROM warehouse_transfers;
          DELETE FROM preparations;
          DELETE FROM shipments;
          DELETE FROM startups;
          DELETE FROM maintenance_quotes;
          DELETE FROM timeline_events;
          DELETE FROM audit_logs;
          DELETE FROM customers;
          DELETE FROM products;
        `);
      }

      const upsertCust = db.prepare(
        `INSERT OR REPLACE INTO customers (
          id, code, accountingCode, name, connectionType, customerGroup, salesRepCode,
          responsibilityCenter, eInvoiceType, billingAddress, taxOffice, taxNumber, sector,
          phone, email, creditLimit, balance, porkodCreditDataAvailable, porkodRecordIncomplete,
          ownerDepartmentId, customFieldValues, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      const upsertAddr = db.prepare(
        `INSERT OR REPLACE INTO shipping_addresses (id, customerId, label, city, district, fullAddress, contactName, contactPhone)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const c of customers) {
        if (!c?.id || !c?.code) continue;
        upsertCust.run(
          c.id, c.code, c.accountingCode || '', c.name || c.code, c.connectionType || 'Müşteri',
          c.customerGroup || 'KURUMSAL', c.salesRepCode || '', c.responsibilityCenter || '',
          c.eInvoiceType || 'Ticari Fatura', c.billingAddress || '', c.taxOffice || '',
          c.taxNumber || '', c.sector || '', c.phone || '', c.email || '',
          Number(c.creditLimit || 0), Number(c.balance || 0),
          c.porkodCreditDataAvailable ? 1 : 0, c.porkodRecordIncomplete ? 1 : 0,
          c.ownerDepartmentId || 'dept-sales', JSON.stringify(c.customFieldValues || {})
        );
        if (Array.isArray(c.addresses)) {
          for (const a of c.addresses) {
            upsertAddr.run(
              a.id || `addr-${c.id}-${Math.floor(Math.random() * 10000)}`,
              c.id, a.label || 'Merkez', a.city || '', a.district || '',
              a.fullAddress || '', a.contactName || '', a.contactPhone || ''
            );
          }
        }
      }

      const upsertProd = db.prepare(
        `INSERT OR REPLACE INTO products (
          id, sku, name, brand, category, powerRating, priceListName, listPrice, costPrice,
          vatRate, stockQty, warehouseStock, defaultWarrantyMonths, maxDiscountPercent,
          porkodCostDataAvailable, porkodPolicyDataAvailable, porkodWarehouseDataAvailable, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      for (const p of products) {
        if (!p?.id || !p?.sku) continue;
        upsertProd.run(
          p.id, p.sku, p.name || p.sku, p.brand || '', p.category || '', p.powerRating || '',
          p.priceListName || '', Number(p.listPrice || 0), Number(p.costPrice || 0),
          Number(p.vatRate ?? 20), Number(p.stockQty || 0), JSON.stringify(p.warehouseStock || {}),
          Number(p.defaultWarrantyMonths ?? 24), Number(p.maxDiscountPercent ?? 15),
          p.porkodCostDataAvailable ? 1 : 0, p.porkodPolicyDataAvailable ? 1 : 0,
          p.porkodWarehouseDataAvailable ? 1 : 0
        );
      }

      const upsertOpp = db.prepare(
        `INSERT OR REPLACE INTO opportunities (
          id, code, title, customerId, ownerDepartmentId, source, sectorGroup,
          valueRange, estimatedAmountTRY, ownerName, projectCode, status, createdAt, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      for (const op of opportunities) {
        if (!op?.id || !op?.code || !op?.customerId) continue;
        upsertOpp.run(
          op.id, op.code, op.title || op.code, op.customerId, op.ownerDepartmentId || 'dept-mgmt',
          op.source || 'Porkod', op.sectorGroup || '', op.valueRange || '',
          Number(op.estimatedAmountTRY || 0), op.ownerName || '', op.projectCode || '',
          op.status || 'Açık', op.createdAt || new Date().toISOString().slice(0, 10), op.notes || ''
        );
      }

      const upsertQuote = db.prepare(
        `INSERT OR REPLACE INTO quotes (
          id, quoteNo, opportunityId, createdByUserId, porkodSeri, porkodSira, porkodId,
          revisionNo, customerId, shippingAddressId, ownerDepartmentId, salesRepCode,
          responsibilityCenter, projectCode, currency, exchangeRate, deviceSerialNo,
          deviceModel, customerTrackingNo, deliveryType, paymentPlanDays, issueDate,
          validUntil, status, notes, porkodDirty, porkodWriteError, approvalReason,
          approvalNote, approvalApproved, customFieldValues, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      const delQuoteItems = db.prepare('DELETE FROM quote_items WHERE quoteId = ?');
      const insQuoteItem = db.prepare(
        `INSERT INTO quote_items (id, quoteId, porkodSatirId, lineType, productId, quantity, deliveredQty, currency, exchangeRate, unitPrice, discountPercent, discount2Percent, vatRate, serialNumbers)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const q of quotes) {
        if (!q?.id || !q?.quoteNo || !q?.customerId) continue;
        upsertQuote.run(
          q.id, q.quoteNo, q.opportunityId || null, q.createdByUserId || null,
          q.porkodSeri || null, q.porkodSira || null, q.porkodId || null,
          Number(q.revisionNo || 1), q.customerId, q.shippingAddressId || null,
          q.ownerDepartmentId || 'dept-sales', q.salesRepCode || '',
          q.responsibilityCenter || '', q.projectCode || '', q.currency || 'TRY',
          Number(q.exchangeRate || 1), q.deviceSerialNo || null, q.deviceModel || null,
          q.customerTrackingNo || null, q.deliveryType || null, q.paymentPlanDays ?? null,
          q.issueDate || '', q.validUntil || '', q.status || 'Hazırlanıyor', q.notes || '',
          q.porkodDirty ? 1 : 0, q.porkodWriteError || null, q.approvalReason || null,
          q.approvalNote || null, q.approvalApproved ? 1 : 0, JSON.stringify(q.customFieldValues || {})
        );
        delQuoteItems.run(q.id);
        for (const it of (q.items || [])) {
          insQuoteItem.run(
            it.id || `qi-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            q.id, it.porkodSatirId || null, it.lineType || 'Stok', it.productId,
            Number(it.quantity || 0), Number(it.deliveredQty || 0), it.currency || 'TRY',
            Number(it.exchangeRate || 1), Number(it.unitPrice || 0),
            Number(it.discountPercent || 0), Number(it.discount2Percent || 0),
            Number(it.vatRate ?? 20), JSON.stringify(it.serialNumbers || [])
          );
        }
      }

      const upsertOrder = db.prepare(
        `INSERT OR REPLACE INTO orders (
          id, orderNo, createdByUserId, porkodSeri, porkodSira, porkodId, quoteRef,
          orderType, warehouse, currency, exchangeRate, deviceSerialNo, deviceModel,
          customerTrackingNo, deliveryType, paymentPlanDays, customerId, shippingAddressId,
          ownerDepartmentId, salesRepCode, responsibilityCenter, projectCode, orderDate,
          deliveryDate, status, notes, porkodDirty, porkodWriteError, approvalReason,
          approvalNote, approvalApproved, customFieldValues, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      const delOrderItems = db.prepare('DELETE FROM order_items WHERE orderId = ?');
      const insOrderItem = db.prepare(
        `INSERT INTO order_items (id, orderId, porkodSatirId, lineType, productId, quantity, deliveredQty, currency, exchangeRate, unitPrice, discountPercent, discount2Percent, vatRate, serialNumbers)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );

      for (const o of orders) {
        if (!o?.id || !o?.orderNo || !o?.customerId) continue;
        upsertOrder.run(
          o.id, o.orderNo, o.createdByUserId || null, o.porkodSeri || null,
          o.porkodSira || null, o.porkodId || null, o.quoteRef || null,
          o.orderType || 'Normal', o.warehouse || null, o.currency || 'TRY',
          Number(o.exchangeRate || 1), o.deviceSerialNo || null, o.deviceModel || null,
          o.customerTrackingNo || null, o.deliveryType || null, o.paymentPlanDays ?? null,
          o.customerId, o.shippingAddressId || null, o.ownerDepartmentId || 'dept-sales',
          o.salesRepCode || '', o.responsibilityCenter || '', o.projectCode || '',
          o.orderDate || '', o.deliveryDate || '', o.status || 'Hazırlanıyor', o.notes || '',
          o.porkodDirty ? 1 : 0, o.porkodWriteError || null, o.approvalReason || null,
          o.approvalNote || null, o.approvalApproved ? 1 : 0, JSON.stringify(o.customFieldValues || {})
        );
        delOrderItems.run(o.id);
        for (const it of (o.items || [])) {
          insOrderItem.run(
            it.id || `oi-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
            o.id, it.porkodSatirId || null, it.lineType || 'Stok', it.productId,
            Number(it.quantity || 0), Number(it.deliveredQty || 0), it.currency || 'TRY',
            Number(it.exchangeRate || 1), Number(it.unitPrice || 0),
            Number(it.discountPercent || 0), Number(it.discount2Percent || 0),
            Number(it.vatRate ?? 20), JSON.stringify(it.serialNumbers || [])
          );
        }
      }

      const upsertStartup = db.prepare(
        `INSERT OR REPLACE INTO startups (
          id, startupNo, workOrderType, customerId, orderId, shipmentId, deviceId,
          deviceSerialNo, productId, ownerDepartmentId, assignedEngineerId, portalToken,
          status, scheduledDate, completedDate, warrantyStart, warrantyEnd, payload, notes, updatedAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      );
      for (const s of startups) {
        if (!s?.id || !s?.startupNo) continue;
        upsertStartup.run(
          s.id, s.startupNo, s.workOrderType || 'Devreye Alma', s.customerId || null,
          s.orderId || null, s.shipmentId || null, s.deviceId || null,
          s.deviceSerialNo || null, s.productId || null, s.ownerDepartmentId || 'dept-service',
          s.assignedEngineerId || null, s.portalToken || null, s.status || 'Planlandı',
          s.scheduledDate || null, s.completedDate || null, s.warrantyStart || null,
          s.warrantyEnd || null, JSON.stringify(s), s.notes || ''
        );
      }
    });

    tx();

    res.json({
      ok: true,
      counts: {
        customers: customers.length,
        products: products.length,
        quotes: quotes.length,
        orders: orders.length,
        startups: startups.length,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
