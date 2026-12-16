import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { execSync } from 'child_process';
import http from 'node:http';
import { AddressInfo } from 'node:net';

let serverProcess: ReturnType<typeof execSync> | null = null;
let serverPort = 0;

function startServer(): Promise<number> {
  return new Promise((resolve, reject) => {
    // Start the backend server on a random port
    const proc = execSync('PORT=0 node server/src/app.js', {
      cwd: 'C:\\Users\\Batuhan\\.gemini\\antigravity\\scratch\\crm',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 5000,
    });
    serverProcess = proc;
    // Read port from stdout
    const output = proc.stdout.toString();
    const match = output.match(/port[^\d]*(\d+)/i);
    if (match) {
      serverPort = Number(match[1]);
      resolve(serverPort);
    } else {
      setTimeout(() => resolve(4001), 2000);
    }
  });
}

function stopServer() {
  if (serverProcess) {
    try { serverProcess.kill('SIGTERM'); } catch {}
    serverProcess = null;
  }
}

function request(path: string, method = 'GET', body?: unknown): Promise<{ status: number; data: any }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        hostname: 'localhost',
        port: serverPort || 4001,
        path,
        method,
        headers: { 'Content-Type': 'application/json' },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode!, data: JSON.parse(data) });
          } catch {
            resolve({ status: res.statusCode!, data: data });
          }
        });
      }
    );
    req.on('error', reject);
    if (body) req.write(JSON.stringify(body));
    req.end();
  });
}

describe('Backend API', () => {
  beforeEach(async () => {
    await startServer();
  });

  afterEach(() => {
    stopServer();
  });

  it('health endpoint returns ok', async () => {
    const res = await request('/api/health');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('customers list returns data', async () => {
    const res = await request('/api/customers');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
    expect(Array.isArray(res.data.data)).toBe(true);
  });

  it('create and get customer', async () => {
    const customer = {
      code: 'TEST-001',
      name: 'Test Müşteri',
      taxNumber: '1234567890',
      email: 'test@example.com',
      creditLimit: 100000,
      balance: 0,
    };
    const createRes = await request('/api/customers', 'POST', customer);
    expect(createRes.status).toBe(201);
    expect(createRes.data.ok).toBe(true);
    const id = createRes.data.data.id;
    const getRes = await request(`/api/customers/${id}`);
    expect(getRes.status).toBe(200);
    expect(getRes.data.data.name).toBe('Test Müşteri');
  });

  it('products list returns data', async () => {
    const res = await request('/api/products');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('quotes list returns data', async () => {
    const res = await request('/api/quotes');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('orders list returns data', async () => {
    const res = await request('/api/orders');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('devices list returns data', async () => {
    const res = await request('/api/devices');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('invoices list returns data', async () => {
    const res = await request('/api/invoices');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('audit log list returns data', async () => {
    const res = await request('/api/audit');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('settings get returns data', async () => {
    const res = await request('/api/settings');
    expect(res.status).toBe(200);
    expect(res.data.ok).toBe(true);
  });

  it('404 for unknown route', async () => {
    const res = await request('/api/unknown');
    expect(res.status).toBe(404);
  });
});
