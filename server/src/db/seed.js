import bcrypt from 'bcryptjs';
import db from './database.js';
import { runMigrations } from './migrate.js';

export async function runSeed(targetDb = db) {
  runMigrations(targetDb);

  const departments = [
    { id: 'dept-mgmt', code: 'YNT', name: 'Yönetim', description: 'Üst yönetim ve sistem idaresi', canViewSubDepartments: 1 },
    { id: 'dept-sales', code: 'SAT', name: 'Kurumsal Satış', description: 'Fırsat, teklif ve sipariş yönetimi', canViewSubDepartments: 0 },
    { id: 'dept-warehouse', code: 'DEP', name: 'Depo & Lojistik', description: 'Hazırlık, transfer ve sevkiyat', canViewSubDepartments: 0 },
    { id: 'dept-service', code: 'SRV', name: 'Teknik Servis', description: 'Devreye alma, bakım ve garanti', canViewSubDepartments: 0 },
    { id: 'dept-finance', code: 'FIN', name: 'Finans & Muhasebe', description: 'Fatura, cari ve tahsilat', canViewSubDepartments: 0 },
  ];

  const insertDept = targetDb.prepare(
    'INSERT OR IGNORE INTO departments (id, code, name, description, canViewSubDepartments) VALUES (?, ?, ?, ?, ?)'
  );
  for (const d of departments) {
    insertDept.run(d.id, d.code, d.name, d.description, d.canViewSubDepartments);
  }

  const fullPerms = { view: true, create: true, edit: true, delete: true, approve: true, scope: 'all' };
  const readOnly = { view: true, create: false, edit: false, delete: false, approve: false, scope: 'all' };
  const denied = { view: false, create: false, edit: false, delete: false, approve: false, scope: 'department' };
  const allModules = [
    'kpi', 'pipeline', 'opportunities', 'quotes', 'orders',
    'customers', 'products', 'devices', 'warehouseTransfer',
    'preparation', 'shipment', 'startup', 'maintenance',
    'invoices', 'ledgers', 'automation', 'audit', 'settings',
    'org', 'approvals', 'calendar', 'reports',
  ];

  const makePerms = (overrides = {}, fallback = readOnly) => {
    const out = {};
    for (const m of allModules) out[m] = overrides[m] || fallback;
    return out;
  };

  const roles = [
    {
      id: 'role-admin',
      name: 'Sistem Yöneticisi',
      departmentId: 'dept-mgmt',
      description: 'Tüm modüller ve ayarlar üzerinde tam yetki',
      modulePermissions: makePerms({}, fullPerms),
      fieldPermissions: {
        unitPrice: 'edit',
        discount: 'edit',
        costMargin: 'edit',
        shippingAddress: 'edit',
        serialNumbers: 'edit',
        warrantyTerms: 'edit',
        invoiceApproval: 'edit',
        customerFinancials: 'edit',
      },
    },
    {
      id: 'role-sales',
      name: 'Satış Temsilcisi',
      departmentId: 'dept-sales',
      description: 'Müşteri, fırsat, teklif ve sipariş yönetimi',
      modulePermissions: makePerms({
        kpi: fullPerms,
        pipeline: fullPerms,
        customers: fullPerms,
        products: readOnly,
        opportunities: fullPerms,
        quotes: { view: true, create: true, edit: true, delete: false, approve: false, scope: 'department' },
        orders: { view: true, create: true, edit: true, delete: false, approve: false, scope: 'department' },
        devices: readOnly,
        calendar: fullPerms,
        reports: readOnly,
      }, denied),
      fieldPermissions: {
        unitPrice: 'edit',
        discount: 'edit',
        costMargin: 'hidden',
        shippingAddress: 'edit',
        serialNumbers: 'read',
        warrantyTerms: 'read',
        invoiceApproval: 'hidden',
        customerFinancials: 'read',
      },
    },
    {
      id: 'role-warehouse',
      name: 'Depo & Sevkiyat Sorumlusu',
      departmentId: 'dept-warehouse',
      description: 'Sipariş hazırlık, depo transfer ve sevkiyat işlemleri',
      modulePermissions: makePerms({
        kpi: readOnly,
        products: fullPerms,
        orders: readOnly,
        preparation: fullPerms,
        warehouseTransfer: fullPerms,
        shipment: fullPerms,
        devices: fullPerms,
      }, denied),
      fieldPermissions: {
        unitPrice: 'hidden',
        discount: 'hidden',
        costMargin: 'hidden',
        shippingAddress: 'edit',
        serialNumbers: 'edit',
        warrantyTerms: 'read',
        invoiceApproval: 'hidden',
        customerFinancials: 'hidden',
      },
    },
    {
      id: 'role-service',
      name: 'Teknik Servis Mühendisi',
      departmentId: 'dept-service',
      description: 'Devreye alma, cihaz garanti ve bakım sözleşmeleri',
      modulePermissions: makePerms({
        kpi: readOnly,
        customers: readOnly,
        products: readOnly,
        startup: fullPerms,
        devices: fullPerms,
        maintenance: fullPerms,
        calendar: fullPerms,
      }, denied),
      fieldPermissions: {
        unitPrice: 'read',
        discount: 'hidden',
        costMargin: 'hidden',
        shippingAddress: 'read',
        serialNumbers: 'edit',
        warrantyTerms: 'edit',
        invoiceApproval: 'hidden',
        customerFinancials: 'hidden',
      },
    },
    {
      id: 'role-finance',
      name: 'Finans Uzmanı',
      departmentId: 'dept-finance',
      description: 'Fatura kesimi, cari hesap ve tahsilat takibi',
      modulePermissions: makePerms({
        kpi: readOnly,
        customers: fullPerms,
        quotes: readOnly,
        orders: { ...readOnly, approve: true },
        approvals: fullPerms,
        invoices: fullPerms,
        ledgers: fullPerms,
        reports: readOnly,
        audit: readOnly,
      }, { ...denied, scope: 'all' }),
      fieldPermissions: {
        unitPrice: 'edit',
        discount: 'edit',
        costMargin: 'edit',
        shippingAddress: 'read',
        serialNumbers: 'read',
        warrantyTerms: 'read',
        invoiceApproval: 'edit',
        customerFinancials: 'edit',
      },
    },
  ];

  const insertRole = targetDb.prepare(
    `INSERT INTO roles (id, name, departmentId, description, modulePermissions, fieldPermissions)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       modulePermissions = excluded.modulePermissions,
       fieldPermissions = excluded.fieldPermissions`
  );
  for (const r of roles) {
    insertRole.run(r.id, r.name, r.departmentId, r.description, JSON.stringify(r.modulePermissions), JSON.stringify(r.fieldPermissions));
  }

  const defaultPasswordHash = await bcrypt.hash('Tuncmatik2026!', 10);
  const users = [
    { id: 'usr-admin', email: 'admin@tuncmatik.com', name: 'Sistem Yöneticisi', title: 'CRM Admin', departmentId: 'dept-mgmt', roleId: 'role-admin', salesRepCode: 'ADM', avatarInitials: 'SY' },
    { id: 'usr-sales', email: 'satis@tuncmatik.com', name: 'Ahmet Yılmaz', title: 'Kurumsal Satış Uzmanı', departmentId: 'dept-sales', roleId: 'role-sales', salesRepCode: 'PLS01', avatarInitials: 'AY' },
    { id: 'usr-warehouse', email: 'depo@tuncmatik.com', name: 'Mehmet Demir', title: 'Depo & Lojistik Şefi', departmentId: 'dept-warehouse', roleId: 'role-warehouse', salesRepCode: '', avatarInitials: 'MD' },
    { id: 'usr-service', email: 'servis@tuncmatik.com', name: 'Caner Kaya', title: 'Saha Servis Mühendisi', departmentId: 'dept-service', roleId: 'role-service', salesRepCode: '', avatarInitials: 'CK' },
    { id: 'usr-finance', email: 'finans@tuncmatik.com', name: 'Zeynep Arslan', title: 'Finans Yöneticisi', departmentId: 'dept-finance', roleId: 'role-finance', salesRepCode: '', avatarInitials: 'ZA' },
  ];

  const insertUser = targetDb.prepare(
    `INSERT OR IGNORE INTO users (id, name, title, salesRepCode, email, passwordHash, departmentId, roleId, avatarInitials)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const u of users) {
    insertUser.run(u.id, u.name, u.title, u.salesRepCode, u.email, defaultPasswordHash, u.departmentId, u.roleId, u.avatarInitials);
  }
  targetDb.prepare(
    "UPDATE users SET roleId = 'role-admin' WHERE email = 'admin@tuncmatik.com' AND roleId NOT IN (SELECT id FROM roles)"
  ).run();

  targetDb.prepare(
    `INSERT OR IGNORE INTO customers (id, code, name, taxOffice, taxNumber, billingAddress, phone, email, customerGroup, creditLimit, balance, ownerDepartmentId)
     VALUES ('cust-1', '120.01.001', 'Anadolu Enerji Sistemleri A.Ş.', 'Büyük Mükellefler', '1234567890', 'Dudullu OSB 2. Cad. No:14 Ümraniye/İstanbul', '0216 555 0101', 'info@anadoluenerji.com.tr', 'KURUMSAL', 500000, 0, 'dept-sales')`
  ).run();

  targetDb.prepare(
    `INSERT OR IGNORE INTO shipping_addresses (id, customerId, label, city, district, fullAddress, contactName, contactPhone)
     VALUES ('addr-1', 'cust-1', 'Merkez Fabrika', 'İstanbul', 'Ümraniye', 'Dudullu OSB 2. Cad. No:14 Ümraniye/İstanbul', 'Murat Çelik', '0216 555 0101')`
  ).run();

  targetDb.prepare(
    `INSERT OR IGNORE INTO products (id, sku, name, category, brand, listPrice, costPrice, vatRate, stockQty, warehouseStock, defaultWarrantyMonths, maxDiscountPercent)
     VALUES
     ('prd-1', 'TM-UPS-10K', 'Tunçmatik Newtech Pro 10kVA Online UPS', 'Online UPS', 'Tunçmatik', 1850, 1200, 20, 14, '{"Merkez Depo":10,"Ankara Depo":4}', 24, 15),
     ('prd-2', 'TM-UPS-20K', 'Tunçmatik Newtech Eco 20kVA 3/3 Online UPS', 'Online UPS', 'Tunçmatik', 3200, 2100, 20, 8, '{"Merkez Depo":6,"İzmir Depo":2}', 24, 15),
     ('prd-3', 'TM-BAT-9AH', 'Tunçmatik 12V 9Ah VRLA Kuru Tip Akü', 'Akü', 'Tunçmatik', 28, 18, 20, 120, '{"Merkez Depo":90,"Ankara Depo":30}', 12, 20)`
  ).run();
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isDirectRun) {
  await runSeed(db);
  console.log('✓ Kurumsal veritabanı seed işlemi tamamlandı');
  db.close();
}
