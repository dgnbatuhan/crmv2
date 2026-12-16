import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import process from 'node:process';

process.env.NODE_ENV = 'test';

const { default: app } = await import('../src/app.js');
const { runSeed } = await import('../src/db/seed.js');
const { default: db } = await import('../src/db/database.js');

let server;
let baseUrl;
let adminToken;
let adminRefreshToken;
let salesToken;

const createdIds = {
  quotes: [],
  orders: [],
  preparations: [],
  shipments: [],
  startups: [],
  invoices: [],
};

async function apiFetch(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const json = await res.json();
  return { status: res.status, json };
}

describe('Tunçmatik CRM Backend API & RBAC Integration', () => {
  before(async () => {
    await runSeed(db);
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}/api`;
  });

  after(async () => {
    for (const id of createdIds.invoices) db.prepare('DELETE FROM invoices WHERE id = ?').run(id);
    for (const id of createdIds.startups) db.prepare('DELETE FROM startups WHERE id = ?').run(id);
    for (const id of createdIds.shipments) db.prepare('DELETE FROM shipments WHERE id = ?').run(id);
    for (const id of createdIds.preparations) db.prepare('DELETE FROM preparations WHERE id = ?').run(id);
    for (const id of createdIds.orders) db.prepare('DELETE FROM orders WHERE id = ?').run(id);
    for (const id of createdIds.quotes) db.prepare('DELETE FROM quotes WHERE id = ?').run(id);
    db.prepare("UPDATE customers SET balance = 0 WHERE id = 'cust-1'").run();
    if (server) await new Promise((resolve) => server.close(resolve));
  });

  it('health endpoint returns ok', async () => {
    const { status, json } = await apiFetch('/health');
    assert.equal(status, 200);
    assert.equal(json.ok, true);
  });

  it('authenticates admin and sales users and supports refresh rotation', async () => {
    const adminLogin = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'admin@tuncmatik.com', password: 'Tuncmatik2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.json.ok, true);
    adminToken = adminLogin.json.accessToken;
    adminRefreshToken = adminLogin.json.refreshToken;
    assert.ok(adminToken);
    assert.ok(adminRefreshToken);

    const me = await apiFetch('/auth/me', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, 'admin@tuncmatik.com');

    const refreshed = await apiFetch('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: adminRefreshToken }),
    });
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.json.accessToken);

    const salesLogin = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'satis@tuncmatik.com', password: 'Tuncmatik2026!' }),
    });
    assert.equal(salesLogin.status, 200);
    salesToken = salesLogin.json.accessToken;
    assert.ok(salesToken);
  });

  it('enforces RBAC: sales user cannot update system settings or create invoices', async () => {
    const settingsRes = await apiFetch('/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ porkodWriteEnabled: true }),
    });
    assert.equal(settingsRes.status, 403);
    assert.equal(settingsRes.json.error, 'FORBIDDEN_INSUFFICIENT_PERMISSION');

    const invoiceRes = await apiFetch('/invoices', {
      method: 'POST',
      headers: { Authorization: `Bearer ${salesToken}` },
      body: JSON.stringify({ invoiceNo: 'INV-FORBIDDEN', customerId: 'cust-1' }),
    });
    assert.equal(invoiceRes.status, 403);
  });

  it('validates payloads via Zod and returns 400 VALIDATION_ERROR', async () => {
    const res = await apiFetch('/customers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ code: '', name: '' }),
    });
    assert.equal(res.status, 400);
    assert.equal(res.json.error, 'VALIDATION_ERROR');
  });

  it('persists Porkod write-through toggle in settings and hydrates via bootstrap', async () => {
    const enableRes = await apiFetch('/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ porkodWriteEnabled: true }),
    });
    assert.equal(enableRes.status, 200);
    assert.equal(enableRes.json.data.porkodWriteEnabled, true);

    const boot = await apiFetch('/bootstrap', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(boot.status, 200);
    assert.equal(boot.json.data.systemSettings.porkodWriteEnabled, true);
    assert.ok(boot.json.data.customers.length >= 1);
    assert.ok(boot.json.data.products.length >= 3);

    // Keep two-way write-through enabled by default
    await apiFetch('/settings', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ porkodWriteEnabled: true }),
    });
  });

  it('executes full Quote -> Order -> Preparation -> Shipment -> Startup -> Invoice SQLite workflow', async () => {
    const suffix = Date.now();
    const quoteRes = await apiFetch('/quotes', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        quoteNo: `ST-TEST-${suffix}`,
        customerId: 'cust-1',
        status: 'Onaylandı',
        items: [{ id: `qi-${suffix}`, productId: 'prd-1', quantity: 2, unitPrice: 1850, vatRate: 20 }],
      }),
    });
    assert.equal(quoteRes.status, 201);
    createdIds.quotes.push(quoteRes.json.data.id);

    const orderRes = await apiFetch('/orders', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        orderNo: `SIP-TEST-${suffix}`,
        quoteRef: quoteRes.json.data.quoteNo,
        customerId: 'cust-1',
        status: 'Onaylandı',
        items: [{ id: `oi-${suffix}`, productId: 'prd-1', quantity: 2, unitPrice: 1850, vatRate: 20 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    createdIds.orders.push(orderRes.json.data.id);

    const prepRes = await apiFetch('/preparations', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        prepNo: `HZR-TEST-${suffix}`,
        orderId: orderRes.json.data.id,
        orderNo: orderRes.json.data.orderNo,
        customerId: 'cust-1',
        status: 'Sevke Hazır',
        items: [{ productId: 'prd-1', quantity: 2, serialNumbers: ['SN-001', 'SN-002'] }],
      }),
    });
    assert.equal(prepRes.status, 201);
    createdIds.preparations.push(prepRes.json.data.id);

    const shipRes = await apiFetch('/shipments', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        shipmentNo: `SVK-TEST-${suffix}`,
        orderId: orderRes.json.data.id,
        prepId: prepRes.json.data.id,
        customerId: 'cust-1',
        status: 'Teslim Edildi',
        items: [{ productId: 'prd-1', quantity: 2 }],
      }),
    });
    assert.equal(shipRes.status, 201);
    createdIds.shipments.push(shipRes.json.data.id);

    const startupRes = await apiFetch('/startups', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        startupNo: `TS-TEST-${suffix}`,
        customerId: 'cust-1',
        orderId: orderRes.json.data.id,
        shipmentId: shipRes.json.data.id,
        deviceSerialNo: 'SN-001',
        status: 'Tamamlandı',
      }),
    });
    assert.equal(startupRes.status, 201);
    createdIds.startups.push(startupRes.json.data.id);

    const invRes = await apiFetch('/invoices', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        invoiceNo: `TME-TEST-${suffix}`,
        customerId: 'cust-1',
        status: 'Onaylandı',
        grandTotal: 150000,
        postedReceivableTRY: 150000,
        paidAmount: 50000,
      }),
    });
    assert.equal(invRes.status, 201);
    createdIds.invoices.push(invRes.json.data.id);

    const custCheck = await apiFetch('/customers/cust-1', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(custCheck.status, 200);
    assert.equal(custCheck.json.data.balance, 100000);
    assert.ok(Array.isArray(custCheck.json.data.addresses));

    const newCustRes = await apiFetch('/customers', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        code: `120.TEST.${suffix}`,
        name: 'Porkod Parite Test A.Ş.',
        addresses: [
          { label: 'Fabrika', city: 'Ankara', district: 'Sincan', fullAddress: 'OSB 1. Cad. No:5' },
        ],
      }),
    });
    assert.equal(newCustRes.status, 201);
    assert.equal(newCustRes.json.data.addresses.length, 1);
    assert.equal(newCustRes.json.data.addresses[0].city, 'Ankara');
    db.prepare('DELETE FROM customers WHERE id = ?').run(newCustRes.json.data.id);
  });
});
