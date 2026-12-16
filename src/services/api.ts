const API_BASE = '/api/crm';

let accessToken: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

try {
  accessToken = localStorage.getItem('crm_access_token');
  refreshToken = localStorage.getItem('crm_refresh_token');
} catch {
  // ignore storage errors
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  try {
    if (token) {
      localStorage.setItem('crm_access_token', token);
    } else {
      localStorage.removeItem('crm_access_token');
    }
  } catch {
    // ignore storage errors
  }
}

export function setRefreshToken(token: string | null) {
  refreshToken = token;
  try {
    if (token) {
      localStorage.setItem('crm_refresh_token', token);
    } else {
      localStorage.removeItem('crm_refresh_token');
    }
  } catch {
    // ignore storage errors
  }
}

export function getAccessToken(): string | null {
  return accessToken;
}

async function tryRefreshAccessToken(): Promise<string | null> {
  if (!refreshToken) return null;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      const json = await res.json();
      if (res.ok && json.ok && json.accessToken) {
        setAccessToken(json.accessToken);
        return json.accessToken as string;
      }
      setAccessToken(null);
      setRefreshToken(null);
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function request(
  input: string,
  init: RequestInit = {},
  allowRetry = true
): Promise<Response> {
  const url = input.startsWith('http') ? input : `${API_BASE}${input}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401 && allowRetry && refreshToken && !url.includes('/auth/refresh')) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      return request(input, init, false);
    }
  }
  return res;
}

export const api = {
  get: (path: string) => request(path),
  post: (path: string, body: unknown) =>
    request(path, { method: 'POST', body: JSON.stringify(body) }),
  put: (path: string, body: unknown) =>
    request(path, { method: 'PUT', body: JSON.stringify(body) }),
  delete: (path: string) => request(path, { method: 'DELETE' }),
};

// Auth
export async function login(email: string, password: string) {
  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || 'Login failed');
  setAccessToken(json.accessToken);
  if (json.refreshToken) setRefreshToken(json.refreshToken);
  return json;
}

export async function register(
  name: string,
  email: string,
  password: string,
  departmentId?: string,
  roleId?: string
) {
  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password, departmentId, roleId }),
  });
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || 'Register failed');
  setAccessToken(json.accessToken);
  if (json.refreshToken) setRefreshToken(json.refreshToken);
  return json;
}

export async function logout() {
  const currentRefresh = refreshToken;
  setAccessToken(null);
  setRefreshToken(null);
  await fetch(`${API_BASE}/auth/logout`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken: currentRefresh }),
  }).catch(() => {});
}

export async function getMe() {
  const res = await request('/auth/me');
  const json = await res.json();
  if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to get user');
  return json.user;
}

// Customers
export const customersApi = {
  list: () => api.get('/customers').then((r) => r.json()),
  get: (id: string) => api.get(`/customers/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/customers', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/customers/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/customers/${id}`).then((r) => r.json()),
  listAddresses: (customerId: string) =>
    api.get(`/customers/${customerId}/addresses`).then((r) => r.json()),
  createAddress: (customerId: string, body: unknown) =>
    api.post(`/customers/${customerId}/addresses`, body).then((r) => r.json()),
};

// Products
export const productsApi = {
  list: () => api.get('/products').then((r) => r.json()),
  get: (id: string) => api.get(`/products/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/products', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/products/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/products/${id}`).then((r) => r.json()),
};

// Opportunities
export const opportunitiesApi = {
  list: () => api.get('/opportunities').then((r) => r.json()),
  get: (id: string) => api.get(`/opportunities/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/opportunities', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/opportunities/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/opportunities/${id}`).then((r) => r.json()),
};

// Quotes
export const quotesApi = {
  list: () => api.get('/quotes').then((r) => r.json()),
  get: (id: string) => api.get(`/quotes/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/quotes', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/quotes/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/quotes/${id}`).then((r) => r.json()),
};

// Orders
export const ordersApi = {
  list: () => api.get('/orders').then((r) => r.json()),
  get: (id: string) => api.get(`/orders/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/orders', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/orders/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/orders/${id}`).then((r) => r.json()),
};

// Devices
export const devicesApi = {
  list: () => api.get('/devices').then((r) => r.json()),
  get: (id: string) => api.get(`/devices/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/devices', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/devices/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/devices/${id}`).then((r) => r.json()),
};

// Invoices
export const invoicesApi = {
  list: () => api.get('/invoices').then((r) => r.json()),
  get: (id: string) => api.get(`/invoices/${id}`).then((r) => r.json()),
  create: (body: unknown) => api.post('/invoices', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/invoices/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/invoices/${id}`).then((r) => r.json()),
};

// Audit
export const auditApi = {
  list: () => api.get('/audit').then((r) => r.json()),
  create: (body: unknown) => api.post('/audit', body).then((r) => r.json()),
};

// Settings
export const settingsApi = {
  get: () => api.get('/settings').then((r) => r.json()),
  update: (body: unknown) => api.put('/settings', body).then((r) => r.json()),
};

// Bootstrap
export const bootstrapApi = {
  get: () => api.get('/bootstrap').then((r) => r.json()),
};

// Operations (Transfers, Preparations, Shipments)
export const transfersApi = {
  list: () => api.get('/transfers').then((r) => r.json()),
  create: (body: unknown) => api.post('/transfers', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/transfers/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/transfers/${id}`).then((r) => r.json()),
};

export const preparationsApi = {
  list: () => api.get('/preparations').then((r) => r.json()),
  create: (body: unknown) => api.post('/preparations', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/preparations/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/preparations/${id}`).then((r) => r.json()),
};

export const shipmentsApi = {
  list: () => api.get('/shipments').then((r) => r.json()),
  create: (body: unknown) => api.post('/shipments', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/shipments/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/shipments/${id}`).then((r) => r.json()),
};

// Service (Startups, Maintenance)
export const startupsApi = {
  list: () => api.get('/startups').then((r) => r.json()),
  create: (body: unknown) => api.post('/startups', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/startups/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/startups/${id}`).then((r) => r.json()),
};

export const maintenanceApi = {
  list: () => api.get('/maintenance').then((r) => r.json()),
  create: (body: unknown) => api.post('/maintenance', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/maintenance/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/maintenance/${id}`).then((r) => r.json()),
};

// Org (Users, Departments, Roles)
export const orgApi = {
  listUsers: () => api.get('/org/users').then((r) => r.json()),
  createUser: (body: unknown) => api.post('/org/users', body).then((r) => r.json()),
  updateUser: (id: string, body: unknown) => api.put(`/org/users/${id}`, body).then((r) => r.json()),
  listDepartments: () => api.get('/org/departments').then((r) => r.json()),
  createDepartment: (body: unknown) => api.post('/org/departments', body).then((r) => r.json()),
  updateDepartment: (id: string, body: unknown) => api.put(`/org/departments/${id}`, body).then((r) => r.json()),
  listRoles: () => api.get('/org/roles').then((r) => r.json()),
  createRole: (body: unknown) => api.post('/org/roles', body).then((r) => r.json()),
  updateRole: (id: string, body: unknown) => api.put(`/org/roles/${id}`, body).then((r) => r.json()),
};

// Timeline & Automation & Custom Processes
export const timelineApi = {
  list: () => api.get('/timeline').then((r) => r.json()),
  create: (body: unknown) => api.post('/timeline', body).then((r) => r.json()),
};

export const automationApi = {
  list: () => api.get('/automation').then((r) => r.json()),
  create: (body: unknown) => api.post('/automation', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/automation/${id}`, body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/automation/${id}`).then((r) => r.json()),
};

export const customStagesApi = {
  list: () => api.get('/custom-stages').then((r) => r.json()),
  create: (body: unknown) => api.post('/custom-stages', body).then((r) => r.json()),
  delete: (id: string) => api.delete(`/custom-stages/${id}`).then((r) => r.json()),
};

export const customProcessesApi = {
  list: () => api.get('/custom-processes').then((r) => r.json()),
  create: (body: unknown) => api.post('/custom-processes', body).then((r) => r.json()),
  update: (id: string, body: unknown) => api.put(`/custom-processes/${id}`, body).then((r) => r.json()),
};

export const syncApi = {
  syncPorkod: (body: { resetLocal?: boolean; payload?: unknown }) =>
    api.post('/sync/porkod', body).then((r) => r.json()),
};
