import { describe, it, expect } from 'vitest';
import {
  getModulePermission,
  getFieldAccess,
  getVisibleDepartmentIds,
  canViewDepartmentRecord,
  applyModulePermissionChange,
  calcLineTotals,
} from '../utils/permissions';
import { Role, User, Department } from '../types/crm';

const mockRole: Role = {
  id: 'role-sales',
  name: 'Satış Temsilcisi',
  departmentId: 'dept-sales',
  description: 'Satış departmanı yetkisi',
  modulePermissions: {
    quotes: { view: true, create: true, edit: true, approve: false },
    orders: { view: true, create: true, edit: true, approve: false },
    customers: { view: true, create: true, edit: true, approve: false },
    products: { view: true, create: false, edit: false, approve: false },
    approvals: { view: true, create: false, edit: false, approve: true },
  },
  fieldPermissions: {
    unitPrice: 'edit',
    discount: 'read',
    costMargin: 'hidden',
    shippingAddress: 'edit',
    serialNumbers: 'hidden',
    warrantyTerms: 'read',
    invoiceApproval: 'hidden',
    customerFinancials: 'read',
  },
};

const mockUser: User = {
  id: 'usr-1',
  name: 'Test Kullanıcı',
  title: 'Satış Temsilcisi',
  gradeLevel: 'L3',
  isSupervisor: false,
  email: 'test@tuncmatik.com',
  departmentId: 'dept-sales',
  roleId: 'role-sales',
  avatarInitials: 'TK',
};

const mockDepartments: Department[] = [
  {
    id: 'dept-exec',
    code: 'YNT',
    name: 'Genel Yönetim',
    parentId: null,
    supervisorUserId: 'usr-1',
    canViewSubDepartments: true,
    visibleDepartmentIds: ['dept-sales', 'dept-ops'],
    description: 'Yönetim',
  },
  {
    id: 'dept-sales',
    code: 'STS',
    name: 'Satış',
    parentId: 'dept-exec',
    supervisorUserId: undefined,
    canViewSubDepartments: false,
    visibleDepartmentIds: [],
    description: 'Satış',
  },
];

describe('RBAC - Modül İzinleri', () => {
  it('teklif modülünde view/create/edit izni olmalı, approve olmamalı', () => {
    const perm = getModulePermission(mockRole, 'quotes');
    expect(perm.view).toBe(true);
    expect(perm.create).toBe(true);
    expect(perm.edit).toBe(true);
    expect(perm.approve).toBe(false);
  });

  it('ürün modülünde create/edit yok', () => {
    const perm = getModulePermission(mockRole, 'products');
    expect(perm.view).toBe(true);
    expect(perm.create).toBe(false);
    expect(perm.edit).toBe(false);
  });

  it('onay modülünde approve izni var', () => {
    const perm = getModulePermission(mockRole, 'approvals');
    expect(perm.approve).toBe(true);
  });

  return undefined;
});

describe('RBAC - Alan Erişimi', () => {
  it('unitPrice edit erişimi var', () => {
    expect(getFieldAccess(mockRole, 'unitPrice')).toBe('edit');
  });

  it('costMargin gizli', () => {
    expect(getFieldAccess(mockRole, 'costMargin')).toBe('hidden');
  });
});

describe('RBAC - Departman Görünürlüğü', () => {
  it('satış kullanıcısı kendi departmanını görebilir', () => {
    const visible = getVisibleDepartmentIds(mockUser, mockDepartments);
    expect(visible.has('dept-sales')).toBe(true);
  });

  it('satış kullanıcısı departman dışındaki kaydı göremez', () => {
    expect(canViewDepartmentRecord(mockUser, 'dept-finance', mockDepartments)).toBe(false);
  });

  it('satış kullanıcısı kendi departmanındaki kaydı görebilir', () => {
    expect(canViewDepartmentRecord(mockUser, 'dept-sales', mockDepartments)).toBe(true);
  });
});

describe('RBAC - İzin Değişikliği', () => {
  it('view devre dışı bırakınca create/edit/approve de devre dışı olur', () => {
    const base: { view: boolean; create: boolean; edit: boolean; approve: boolean } = {
      view: true, create: true, edit: true, approve: true,
    };
    const next = applyModulePermissionChange(base, 'view', false);
    expect(next.view).toBe(false);
    expect(next.create).toBe(false);
    expect(next.edit).toBe(false);
    expect(next.approve).toBe(false);
  });

  it('create etkinleştirilince view otomatik etkinleşir', () => {
    const base: { view: boolean; create: boolean; edit: boolean; approve: boolean } = {
      view: false, create: false, edit: false, approve: false,
    };
    const next = applyModulePermissionChange(base, 'create', true);
    expect(next.view).toBe(true);
    expect(next.create).toBe(true);
  });
});

describe('Hesaplama - Satır Toplamları', () => {
  it('basit satır toplamını hesaplar', () => {
    const items = [
      { quantity: 2, unitPrice: 100, currency: 'TRY' as const, exchangeRate: 1, discountPercent: 0, discount2Percent: 0, vatRate: 20 },
    ];
    const result = calcLineTotals(items);
    expect(result.subTotal).toBe(200);
    expect(result.discountTotal).toBe(0);
    expect(result.vatTotal).toBe(40);
    expect(result.netTotal).toBe(200);
    expect(result.grandTotal).toBe(240);
  });

  it('iskonto uygulanan satır hesaplar', () => {
    const items = [
      { quantity: 1, unitPrice: 1000, currency: 'TRY' as const, exchangeRate: 1, discountPercent: 10, discount2Percent: 0, vatRate: 20 },
    ];
    const result = calcLineTotals(items);
    expect(result.subTotal).toBe(1000);
    expect(result.discountTotal).toBe(100);
    expect(result.netTotal).toBe(900);
    expect(result.vatTotal).toBe(180);
    expect(result.grandTotal).toBe(1080);
  });
});
