import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';
import { hydratePayloadRow } from '../utils/jsonEntityCrud.js';

const router = Router();

function safeJson(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

function stripNulls(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== null) out[k] = v;
  }
  return out;
}

router.get('/', authenticateToken, (_req, res) => {
  const departments = db.prepare('SELECT * FROM departments ORDER BY name ASC').all().map(d => ({
    ...d,
    canViewSubDepartments: Boolean(d.canViewSubDepartments),
    visibleDepartmentIds: safeJson(d.visibleDepartmentIds, []),
  }));
  const roles = db.prepare('SELECT * FROM roles ORDER BY name ASC').all().map(r => ({
    ...r,
    modulePermissions: safeJson(r.modulePermissions, {}),
    fieldPermissions: safeJson(r.fieldPermissions, {}),
  }));
  const users = db.prepare('SELECT id, name, title, gradeLevel, isSupervisor, salesRepCode, email, departmentId, roleId, avatarInitials, createdAt FROM users ORDER BY name ASC').all()
    .map(u => ({ ...u, isSupervisor: Boolean(u.isSupervisor) }));

  const customers = db.prepare('SELECT * FROM customers ORDER BY name ASC').all().map(c => {
    const addresses = db.prepare('SELECT * FROM shipping_addresses WHERE customerId = ?').all(c.id).map(stripNulls);
    return stripNulls({
      ...c,
      addresses,
      customFieldValues: safeJson(c.customFieldValues, {}),
      porkodCreditDataAvailable: Boolean(c.porkodCreditDataAvailable),
      porkodRecordIncomplete: Boolean(c.porkodRecordIncomplete),
    });
  });

  const products = db.prepare('SELECT * FROM products ORDER BY name ASC').all().map(p => stripNulls({
    ...p,
    warehouseStock: safeJson(p.warehouseStock, {}),
    porkodCostDataAvailable: Boolean(p.porkodCostDataAvailable),
    porkodPolicyDataAvailable: Boolean(p.porkodPolicyDataAvailable),
    porkodWarehouseDataAvailable: Boolean(p.porkodWarehouseDataAvailable),
  }));

  const opportunities = db.prepare('SELECT * FROM opportunities ORDER BY createdAt DESC').all().map(stripNulls);
  const quotes = db.prepare('SELECT * FROM quotes ORDER BY createdAt DESC').all().map(q => stripNulls({
    ...q,
    items: db.prepare('SELECT * FROM quote_items WHERE quoteId = ?').all(q.id).map(it => stripNulls({ ...it, serialNumbers: safeJson(it.serialNumbers, []) })),
    customFieldValues: safeJson(q.customFieldValues, {}),
  }));
  const orders = db.prepare('SELECT * FROM orders ORDER BY createdAt DESC').all().map(o => stripNulls({
    ...o,
    items: db.prepare('SELECT * FROM order_items WHERE orderId = ?').all(o.id).map(it => stripNulls({ ...it, serialNumbers: safeJson(it.serialNumbers, []) })),
    customFieldValues: safeJson(o.customFieldValues, {}),
  }));
  const devices = db.prepare('SELECT * FROM devices ORDER BY createdAt DESC').all().map(stripNulls);
  const invoices = db.prepare('SELECT * FROM invoices ORDER BY issueDate DESC').all().map(inv => stripNulls({ ...inv, eInvoice: Boolean(inv.eInvoice) }));
  const warehouseTransfers = db.prepare('SELECT * FROM warehouse_transfers ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, ['items']));
  const preparations = db.prepare('SELECT * FROM preparations ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, ['items']));
  const shipments = db.prepare('SELECT * FROM shipments ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, ['items']));
  const startups = db.prepare('SELECT * FROM startups ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, []));
  const maintenanceQuotes = db.prepare('SELECT * FROM maintenance_quotes ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, ['items']));
  const timeline = db.prepare('SELECT * FROM timeline_events ORDER BY timestamp DESC LIMIT 250').all().map(r => hydratePayloadRow(r, []));
  const automationRules = db.prepare('SELECT * FROM automation_rules ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, ['conditionJson', 'actionConfig']));
  const customStages = db.prepare('SELECT * FROM custom_stages ORDER BY orderIndex ASC').all().map(r => hydratePayloadRow(r, []));
  const customProcesses = db.prepare('SELECT * FROM custom_processes ORDER BY createdAt DESC').all().map(r => hydratePayloadRow(r, []));
  const auditLogs = db.prepare('SELECT * FROM audit_logs ORDER BY createdAt DESC LIMIT 200').all();

  const settingsRow = db.prepare('SELECT * FROM system_settings WHERE id = ?').get('settings');
  const systemSettings = settingsRow ? {
    exchangeRates: safeJson(settingsRow.exchangeRates, { USD: 35.4, EUR: 38.2, GBP: 44.8 }),
    defaultVatRate: settingsRow.defaultVatRate ?? 20,
    defaultPaymentDays: settingsRow.defaultPaymentDays ?? 30,
    defaultWarehouse: settingsRow.defaultWarehouse || 'Merkez Depo',
    seriesPrefixes: safeJson(settingsRow.seriesPrefixes, { quote: 'ST', order: 'SIP', preparation: 'HZR', shipment: 'SVK', startup: 'TS', maintenance: 'BKM2026', invoice: 'TME2026' }),
    customFields: safeJson(settingsRow.customFields, []),
    templates: safeJson(settingsRow.templates, []),
    porkodWriteEnabled: Boolean(settingsRow.porkodWriteEnabled),
  } : undefined;

  res.json({
    ok: true,
    data: {
      departments,
      roles,
      users,
      customers,
      products,
      opportunities,
      quotes,
      orders,
      devices,
      invoices,
      warehouseTransfers,
      preparations,
      shipments,
      startups,
      maintenanceQuotes,
      timeline,
      automationRules,
      customStages,
      customProcesses,
      auditLogs,
      systemSettings,
    },
  });
});

export default router;
