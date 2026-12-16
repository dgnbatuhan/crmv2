import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';

const dbDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

const db = new Database(path.join(dbDir, 'crm.db'));
db.pragma('foreign_keys = ON');

const schema = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  title TEXT,
  gradeLevel TEXT,
  isSupervisor INTEGER DEFAULT 0,
  salesRepCode TEXT,
  email TEXT UNIQUE NOT NULL,
  passwordHash TEXT NOT NULL,
  departmentId TEXT NOT NULL,
  roleId TEXT NOT NULL,
  avatarInitials TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  parentId TEXT,
  supervisorUserId TEXT,
  canViewSubDepartments INTEGER DEFAULT 0,
  visibleDepartmentIds TEXT DEFAULT '[]',
  description TEXT,
  createdAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  departmentId TEXT NOT NULL,
  description TEXT,
  modulePermissions TEXT DEFAULT '{}',
  fieldPermissions TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  accountingCode TEXT,
  name TEXT NOT NULL,
  connectionType TEXT DEFAULT 'Müşteri',
  customerGroup TEXT DEFAULT 'KURUMSAL',
  salesRepCode TEXT,
  responsibilityCenter TEXT,
  eInvoiceType TEXT DEFAULT 'Ticari Fatura',
  billingAddress TEXT,
  taxOffice TEXT,
  taxNumber TEXT,
  sector TEXT,
  phone TEXT,
  email TEXT,
  creditLimit REAL DEFAULT 0,
  balance REAL DEFAULT 0,
  porkodCreditDataAvailable INTEGER DEFAULT 0,
  porkodRecordIncomplete INTEGER DEFAULT 0,
  ownerDepartmentId TEXT,
  customFieldValues TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shipping_addresses (
  id TEXT PRIMARY KEY,
  customerId TEXT NOT NULL,
  label TEXT NOT NULL,
  city TEXT,
  district TEXT,
  fullAddress TEXT,
  contactName TEXT,
  contactPhone TEXT,
  FOREIGN KEY (customerId) REFERENCES customers(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  brand TEXT,
  category TEXT,
  powerRating TEXT,
  priceListName TEXT,
  listPrice REAL DEFAULT 0,
  costPrice REAL DEFAULT 0,
  vatRate REAL DEFAULT 0,
  stockQty REAL DEFAULT 0,
  warehouseStock TEXT DEFAULT '{}',
  defaultWarrantyMonths INTEGER DEFAULT 24,
  maxDiscountPercent INTEGER DEFAULT 15,
  porkodCostDataAvailable INTEGER DEFAULT 0,
  porkodPolicyDataAvailable INTEGER DEFAULT 0,
  porkodWarehouseDataAvailable INTEGER DEFAULT 0,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL,
  customerId TEXT NOT NULL,
  ownerDepartmentId TEXT,
  source TEXT,
  sectorGroup TEXT,
  valueRange TEXT,
  estimatedAmountTRY REAL DEFAULT 0,
  ownerName TEXT,
  projectCode TEXT,
  status TEXT DEFAULT 'Açık',
  createdAt TEXT,
  notes TEXT,
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS quotes (
  id TEXT PRIMARY KEY,
  quoteNo TEXT UNIQUE NOT NULL,
  opportunityId TEXT,
  createdByUserId TEXT,
  porkodSeri TEXT,
  porkodSira TEXT,
  porkodId TEXT,
  revisionNo INTEGER DEFAULT 1,
  customerId TEXT NOT NULL,
  shippingAddressId TEXT,
  ownerDepartmentId TEXT,
  salesRepCode TEXT,
  responsibilityCenter TEXT,
  projectCode TEXT,
  currency TEXT DEFAULT 'TRY',
  exchangeRate REAL DEFAULT 1,
  deviceSerialNo TEXT,
  deviceModel TEXT,
  customerTrackingNo TEXT,
  deliveryType TEXT,
  paymentPlanDays INTEGER,
  issueDate TEXT,
  validUntil TEXT,
  status TEXT DEFAULT 'Hazırlanıyor',
  notes TEXT,
  porkodDirty INTEGER DEFAULT 0,
  porkodWriteError TEXT,
  approvalReason TEXT,
  approvalNote TEXT,
  approvalApproved INTEGER DEFAULT 0,
  customFieldValues TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS quote_items (
  id TEXT PRIMARY KEY,
  quoteId TEXT NOT NULL,
  porkodSatirId TEXT,
  lineType TEXT DEFAULT 'Stok',
  productId TEXT NOT NULL,
  quantity REAL DEFAULT 0,
  deliveredQty REAL DEFAULT 0,
  currency TEXT DEFAULT 'TRY',
  exchangeRate REAL DEFAULT 1,
  unitPrice REAL DEFAULT 0,
  discountPercent REAL DEFAULT 0,
  discount2Percent REAL DEFAULT 0,
  vatRate REAL DEFAULT 0,
  serialNumbers TEXT DEFAULT '[]',
  FOREIGN KEY (quoteId) REFERENCES quotes(id) ON DELETE CASCADE,
  FOREIGN KEY (productId) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  orderNo TEXT UNIQUE NOT NULL,
  createdByUserId TEXT,
  porkodSeri TEXT,
  porkodSira TEXT,
  porkodId TEXT,
  quoteRef TEXT,
  orderType TEXT DEFAULT 'Normal',
  warehouse TEXT,
  currency TEXT DEFAULT 'TRY',
  exchangeRate REAL DEFAULT 1,
  deviceSerialNo TEXT,
  deviceModel TEXT,
  customerTrackingNo TEXT,
  deliveryType TEXT,
  paymentPlanDays INTEGER,
  customerId TEXT NOT NULL,
  shippingAddressId TEXT,
  ownerDepartmentId TEXT,
  salesRepCode TEXT,
  responsibilityCenter TEXT,
  projectCode TEXT,
  orderDate TEXT,
  deliveryDate TEXT,
  status TEXT DEFAULT 'Hazırlanıyor',
  notes TEXT,
  porkodDirty INTEGER DEFAULT 0,
  porkodWriteError TEXT,
  approvalReason TEXT,
  approvalNote TEXT,
  approvalApproved INTEGER DEFAULT 0,
  customFieldValues TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  orderId TEXT NOT NULL,
  porkodSatirId TEXT,
  lineType TEXT DEFAULT 'Stok',
  productId TEXT NOT NULL,
  quantity REAL DEFAULT 0,
  deliveredQty REAL DEFAULT 0,
  currency TEXT DEFAULT 'TRY',
  exchangeRate REAL DEFAULT 1,
  unitPrice REAL DEFAULT 0,
  discountPercent REAL DEFAULT 0,
  discount2Percent REAL DEFAULT 0,
  vatRate REAL DEFAULT 0,
  serialNumbers TEXT DEFAULT '[]',
  FOREIGN KEY (orderId) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (productId) REFERENCES products(id)
);

CREATE TABLE IF NOT EXISTS devices (
  id TEXT PRIMARY KEY,
  serialNo TEXT UNIQUE NOT NULL,
  productId TEXT,
  customerId TEXT,
  ownerDepartmentId TEXT,
  shippingAddressId TEXT,
  warehouse TEXT,
  warrantyStartDate TEXT,
  warrantyEndDate TEXT,
  noWarranty INTEGER DEFAULT 0,
  linkedInvoiceNo TEXT,
  linkedWaybillNo TEXT,
  projectCode TEXT,
  responsibilityCenter TEXT,
  notes TEXT,
  customFieldValues TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS invoices (
  id TEXT PRIMARY KEY,
  invoiceNo TEXT UNIQUE NOT NULL,
  invoiceType TEXT DEFAULT 'Toptan',
  eInvoice INTEGER DEFAULT 0,
  eInvoiceType TEXT DEFAULT 'Ticari Fatura',
  responsibilityCenter TEXT,
  sourceType TEXT DEFAULT 'Sevkiyat',
  sourceRef TEXT,
  customerId TEXT NOT NULL,
  ownerDepartmentId TEXT,
  issueDate TEXT,
  dueDate TEXT,
  status TEXT DEFAULT 'Taslak',
  subTotal REAL DEFAULT 0,
  discountTotal REAL DEFAULT 0,
  vatTotal REAL DEFAULT 0,
  grandTotal REAL DEFAULT 0,
  paidAmount REAL DEFAULT 0,
  postedReceivableTRY REAL DEFAULT 0,
  notes TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (customerId) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  userId TEXT,
  userName TEXT,
  departmentCode TEXT,
  module TEXT,
  action TEXT,
  entityRef TEXT,
  details TEXT,
  createdAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS system_settings (
  id TEXT PRIMARY KEY DEFAULT 'settings',
  exchangeRates TEXT DEFAULT '{"USD":35.4,"EUR":38.2,"GBP":44.8}',
  defaultVatRate REAL DEFAULT 20,
  defaultPaymentDays INTEGER DEFAULT 30,
  defaultWarehouse TEXT DEFAULT 'Merkez Depo',
  seriesPrefixes TEXT DEFAULT '{"quote":"ST","order":"SIP","preparation":"HZR","shipment":"SVK","startup":"TS","maintenance":"BKM2026","invoice":"TME2026"}',
  customFields TEXT DEFAULT '[]',
  templates TEXT DEFAULT '[]',
  porkodWriteEnabled INTEGER DEFAULT 1,
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS warehouse_transfers (
  id TEXT PRIMARY KEY,
  transferNo TEXT UNIQUE NOT NULL,
  sourceWarehouse TEXT NOT NULL,
  targetWarehouse TEXT NOT NULL,
  status TEXT DEFAULT 'Bekliyor',
  ownerDepartmentId TEXT,
  notes TEXT,
  items TEXT DEFAULT '[]',
  payload TEXT DEFAULT '{}',
  transferDate TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS preparations (
  id TEXT PRIMARY KEY,
  prepNo TEXT UNIQUE NOT NULL,
  orderId TEXT,
  orderNo TEXT,
  customerId TEXT,
  warehouse TEXT,
  assignedUserId TEXT,
  ownerDepartmentId TEXT,
  status TEXT DEFAULT 'Planlandı',
  items TEXT DEFAULT '[]',
  payload TEXT DEFAULT '{}',
  notes TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shipments (
  id TEXT PRIMARY KEY,
  shipmentNo TEXT UNIQUE NOT NULL,
  orderId TEXT,
  prepId TEXT,
  customerId TEXT,
  shippingAddressId TEXT,
  ownerDepartmentId TEXT,
  carrier TEXT,
  trackingNo TEXT,
  waybillNo TEXT,
  status TEXT DEFAULT 'Sevk Bekliyor',
  shipDate TEXT,
  deliveredDate TEXT,
  items TEXT DEFAULT '[]',
  payload TEXT DEFAULT '{}',
  notes TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS startups (
  id TEXT PRIMARY KEY,
  startupNo TEXT UNIQUE NOT NULL,
  workOrderType TEXT DEFAULT 'Devreye Alma',
  customerId TEXT,
  orderId TEXT,
  shipmentId TEXT,
  deviceId TEXT,
  deviceSerialNo TEXT,
  productId TEXT,
  ownerDepartmentId TEXT,
  assignedEngineerId TEXT,
  portalToken TEXT,
  status TEXT DEFAULT 'Planlandı',
  scheduledDate TEXT,
  completedDate TEXT,
  warrantyStart TEXT,
  warrantyEnd TEXT,
  payload TEXT DEFAULT '{}',
  notes TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS maintenance_quotes (
  id TEXT PRIMARY KEY,
  quoteNo TEXT UNIQUE NOT NULL,
  quoteType TEXT DEFAULT 'Planlı Bakım',
  slaTier TEXT DEFAULT 'Gold',
  customerId TEXT,
  deviceId TEXT,
  ownerDepartmentId TEXT,
  status TEXT DEFAULT 'Taslak',
  currency TEXT DEFAULT 'TRY',
  exchangeRate REAL DEFAULT 1,
  items TEXT DEFAULT '[]',
  payload TEXT DEFAULT '{}',
  subTotal REAL DEFAULT 0,
  vatTotal REAL DEFAULT 0,
  grandTotal REAL DEFAULT 0,
  notes TEXT,
  createdAt TEXT DEFAULT (datetime('now')),
  updatedAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  customerId TEXT,
  entityType TEXT,
  entityId TEXT,
  stage TEXT,
  title TEXT NOT NULL,
  description TEXT,
  actorUserId TEXT,
  actorName TEXT,
  payload TEXT DEFAULT '{}',
  timestamp TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS automation_rules (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  triggerEvent TEXT NOT NULL,
  conditionJson TEXT DEFAULT '{}',
  actionType TEXT NOT NULL,
  actionConfig TEXT DEFAULT '{}',
  enabled INTEGER DEFAULT 1,
  payload TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_stages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  orderIndex INTEGER DEFAULT 0,
  color TEXT,
  module TEXT,
  payload TEXT DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS custom_processes (
  id TEXT PRIMARY KEY,
  stageId TEXT,
  title TEXT NOT NULL,
  customerId TEXT,
  ownerDepartmentId TEXT,
  status TEXT,
  payload TEXT DEFAULT '{}',
  createdAt TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id TEXT PRIMARY KEY,
  userId TEXT NOT NULL,
  token TEXT NOT NULL,
  expiresAt TEXT NOT NULL,
  createdAt TEXT DEFAULT (datetime('now')),
  FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_customers_code ON customers(code);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name);
CREATE INDEX IF NOT EXISTS idx_products_sku ON products(sku);
CREATE INDEX IF NOT EXISTS idx_quotes_quoteNo ON quotes(quoteNo);
CREATE INDEX IF NOT EXISTS idx_orders_orderNo ON orders(orderNo);
CREATE INDEX IF NOT EXISTS idx_invoices_invoiceNo ON invoices(invoiceNo);
CREATE INDEX IF NOT EXISTS idx_audit_logs_createdAt ON audit_logs(createdAt);
CREATE INDEX IF NOT EXISTS idx_transfers_no ON warehouse_transfers(transferNo);
CREATE INDEX IF NOT EXISTS idx_preparations_no ON preparations(prepNo);
CREATE INDEX IF NOT EXISTS idx_shipments_no ON shipments(shipmentNo);
CREATE INDEX IF NOT EXISTS idx_startups_no ON startups(startupNo);
CREATE INDEX IF NOT EXISTS idx_maintenance_no ON maintenance_quotes(quoteNo);

INSERT OR IGNORE INTO system_settings (id) VALUES ('settings');
`;

export function seedDefaultAdmin(targetDb = db) {
  const existing = targetDb.prepare('SELECT id, departmentId FROM users WHERE email = ?').get('admin@tuncmatik.com');
  if (existing) {
    if (existing.departmentId === 'dept-exec') {
      targetDb.prepare("UPDATE users SET departmentId = 'dept-mgmt' WHERE id = ?").run(existing.id);
    }
    return;
  }
  const passwordHash = bcrypt.hashSync('Tuncmatik2026!', 10);
  targetDb.prepare(
    'INSERT INTO users (id, name, email, passwordHash, departmentId, roleId, avatarInitials, isSupervisor, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(
    'usr-admin',
    'Sistem Yöneticisi',
    'admin@tuncmatik.com',
    passwordHash,
    'dept-mgmt',
    'role-admin',
    'SY',
    1,
    'Genel Müdür'
  );
}

export function runMigrations(targetDb = db) {
  targetDb.exec(schema);
  seedDefaultAdmin(targetDb);
  const cols = targetDb.prepare("PRAGMA table_info(system_settings)").all();
  if (!cols.some(c => c.name === 'porkodWriteEnabled')) {
    targetDb.exec('ALTER TABLE system_settings ADD COLUMN porkodWriteEnabled INTEGER DEFAULT 0');
  }
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isDirectRun) {
  runMigrations(db);
  console.log('✓ Veritabanı migrasyonu tamamlandı');
  db.close();
}
