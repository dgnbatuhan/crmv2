import {
  Department,
  FieldAccess,
  FieldKey,
  ModuleId,
  ModulePermission,
  Role,
  User,
} from '../types/crm';
import { resolveCurrencyRate } from '../services/mikroErpAdapter';

export const MODULE_LABELS: Record<ModuleId, string> = {
  kpi: 'KPI & Yönetici Paneli',
  pipeline: 'Süreç Hattı (Kanban)',
  opportunities: 'Fırsatlar',
  quotes: 'Verilen Teklifler',
  orders: 'Alınan Siparişler & Depo Sevk',
  customers: 'Cariler & Sevk Adresleri',
  products: 'Ürün & Fiyat Kataloğu',
  devices: 'Cihaz Sicil & Garanti',
  warehouseTransfer: 'Depolar Arası Sevk',
  preparation: 'Ürün Hazırlık Formu',
  shipment: 'Ürün Sevkiyat',
  startup: 'Startup & Teknik Servis İş Emri',
  maintenance: 'Planlı Bakım & Garanti Uzatma',
  invoices: 'Fatura & Tahsilat',
  ledgers: 'Cari & Stok Föyleri',
  automation: 'Otomasyon Kuralları (Robotlar)',
  audit: 'Sistem İşlem Logları',
  settings: 'Sistem Ayarları, Özel Alan & Şablonlar',
  org: 'Organizasyon & Yetki Yönetimi',
  approvals: 'Onay Merkezi',
  calendar: 'Takvim & Saha Planlama',
  reports: 'Kurumsal Raporlama Merkezi',
  'agent-monitor': 'Ajan Monitörü & Sistem Sağlığı',
};

export const FIELD_LABELS: Record<FieldKey, { label: string; description: string }> = {
  unitPrice: {
    label: 'Birim Fiyat & Tutarlar',
    description: 'Ürün liste fiyatı, teklif tutarı ve satır toplamları',
  },
  discount: {
    label: 'İskonto Oranı (%)',
    description: 'Müşteri özel iskonto oranları ve indirim tutarları',
  },
  costMargin: {
    label: 'Maliyet & Kâr Marjı',
    description: 'Ürün alış/üretim maliyeti, servis hakedişi ve brüt kârlılık göstergeleri',
  },
  shippingAddress: {
    label: 'Sevk Adresi & Lojistik',
    description: 'Teslimat lokasyonu, yetkili kişi ve nakliye bilgileri',
  },
  serialNumbers: {
    label: 'Seri No & Teknik Ölçüm',
    description: 'Cihaz seri numaraları, QC kontrol ve startup ölçüm verileri',
  },
  warrantyTerms: {
    label: 'Garanti & Bakım Şartları',
    description: 'Garanti bitiş tarihi, uzatma süresi ve bakım periyodu',
  },
  invoiceApproval: {
    label: 'Fatura Onay & Tahsilat',
    description: 'Fatura kesme, onaylama ve ödeme durumu güncelleme',
  },
  customerFinancials: {
    label: 'Cari Risk & Bakiye',
    description: 'Müşteri kredi limiti, açık bakiye ve finansal özet',
  },
};

/**
 * Recursively collects all descendant department IDs for a given department,
 * guarded against cycles via `visited`.
 */
export function getDescendantDepartmentIds(
  departmentId: string,
  departments: Department[],
  visited = new Set<string>()
): string[] {
  if (visited.has(departmentId)) return [];
  visited.add(departmentId);

  const children = departments.filter((d) => d.parentId === departmentId);
  const result: string[] = [];
  for (const child of children) {
    if (!visited.has(child.id)) {
      result.push(child.id);
      result.push(...getDescendantDepartmentIds(child.id, departments, visited));
    }
  }
  return result;
}

export function wouldCreateDepartmentCycle(
  departmentId: string,
  candidateParentId: string | null,
  departments: Department[]
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === departmentId) return true;
  const descendants = getDescendantDepartmentIds(departmentId, departments);
  return descendants.includes(candidateParentId);
}

/**
 * Computes the complete set of department IDs whose records a user can view:
 * 1. User's own department
 * 2. Descendant departments (if canViewSubDepartments === true)
 * 3. Explicitly granted cross-department visibility (visibleDepartmentIds)
 */
export function getVisibleDepartmentIds(
  user: User,
  departments: Department[]
): Set<string> {
  if (user.departmentId === 'dept-exec') {
    return new Set(departments.map((d) => d.id));
  }
  const dept = departments.find((d) => d.id === user.departmentId);
  const visible = new Set<string>();
  if (!dept) return visible;

  visible.add(dept.id);

  if (dept.canViewSubDepartments) {
    for (const subId of getDescendantDepartmentIds(dept.id, departments)) {
      visible.add(subId);
    }
  }

  for (const explicitId of dept.visibleDepartmentIds) {
    visible.add(explicitId);
  }

  return visible;
}

export function canViewDepartmentRecord(
  user: User,
  recordDepartmentId: string | undefined,
  departments: Department[]
): boolean {
  if (!recordDepartmentId) return true;
  const visible = getVisibleDepartmentIds(user, departments);
  return visible.has(recordDepartmentId);
}

export function getModulePermission(
  role: Role | undefined,
  moduleId: ModuleId
): ModulePermission {
  if (!role) {
    return { view: false, create: false, edit: false, approve: false };
  }
  const legacyPermissions = role.modulePermissions;
  const existing = legacyPermissions[moduleId];
  if (existing) {
    return {
      view: Boolean(existing.view),
      create: Boolean(existing.create),
      edit: Boolean(existing.edit),
      approve: Boolean(existing.approve),
    };
  }
  if (moduleId === 'approvals') {
    const approve = !!legacyPermissions.quotes?.approve || !!legacyPermissions.orders?.approve;
    return { view: approve, create: false, edit: false, approve };
  }
  if (moduleId === 'calendar') {
    return {
      view: !!(
        legacyPermissions.pipeline?.view ||
        legacyPermissions.startup?.view ||
        legacyPermissions.maintenance?.view ||
        legacyPermissions.invoices?.view
      ),
      create: false,
      edit: false,
      approve: /yönetim|müdür|direktör|sorumlu|finans|admin/i.test(role.name),
    };
  }
  if (moduleId === 'reports') {
    return {
      view: !!(
        legacyPermissions.kpi?.view ||
        legacyPermissions.quotes?.view ||
        legacyPermissions.startup?.view ||
        legacyPermissions.invoices?.view
      ),
      create: false,
      edit: false,
      approve: /yönetim|müdür|direktör|sorumlu|finans|admin/i.test(role.name),
    };
  }
  if (moduleId === 'agent-monitor') {
    return {
      view: !!(
        legacyPermissions.settings?.view ||
        legacyPermissions.audit?.view ||
        legacyPermissions.automation?.view ||
        legacyPermissions.org?.view ||
        legacyPermissions.approvals?.view
      ),
      create: false,
      edit: false,
      approve: /yönetim|müdür|direktör|sorumlu|finans|admin/i.test(role.name),
    };
  }
  return {
    view: false,
    create: false,
    edit: false,
    approve: false,
  };
}

/**
 * Updates a single permission flag while maintaining logical invariants:
 * - Disabling `view` automatically disables `create`, `edit`, and `approve`.
 * - Enabling `create`, `edit`, or `approve` automatically enables `view`.
 */
export function applyModulePermissionChange(
  base: ModulePermission,
  key: keyof ModulePermission,
  value: boolean
): ModulePermission {
  const next: ModulePermission = {
    view: Boolean(base.view),
    create: Boolean(base.create),
    edit: Boolean(base.edit),
    approve: Boolean(base.approve),
    [key]: value,
  };
  if (key === 'view' && !value) {
    next.create = false;
    next.edit = false;
    next.approve = false;
  } else if (key !== 'view' && value) {
    next.view = true;
  }
  return next;
}

export function getFieldAccess(role: Role | undefined, field: FieldKey): FieldAccess {
  if (!role) return 'hidden';
  return role.fieldPermissions[field] ?? 'hidden';
}

export function formatCurrencyTRY(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function resolveItemRateTRY(
  item: {
    currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
    exchangeRate?: number;
  },
  fallbackRates?: Partial<Record<'TRY' | 'USD' | 'EUR' | 'GBP', number>>
): number {
  const cur = item.currency ?? 'TRY';
  if (cur === 'TRY') return 1;
  if (item.exchangeRate && Number.isFinite(item.exchangeRate) && item.exchangeRate > 0) {
    return item.exchangeRate;
  }
  return resolveCurrencyRate(cur, fallbackRates);
}

export function calcLineTotals(
  items: {
    quantity: number;
    unitPrice: number;
    currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
    exchangeRate?: number;
    discountPercent: number;
    discount2Percent?: number;
    vatRate: number;
  }[],
  fallbackRates?: Partial<Record<'TRY' | 'USD' | 'EUR' | 'GBP', number>>
) {
  let subTotal = 0;
  let discountTotal = 0;
  let vatTotal = 0;

  for (const item of items) {
    const qty = Math.max(0, Number(item.quantity) || 0);
    const price = Math.max(0, Number(item.unitPrice) || 0);
    const disc1 = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
    const disc2 = Math.min(100, Math.max(0, Number(item.discount2Percent) || 0));
    const vatPct = Math.max(0, Number(item.vatRate) || 0);
    const rate = resolveItemRateTRY(item, fallbackRates);

    const gross = qty * price * rate;
    const afterDisc1 = gross * (1 - disc1 / 100);
    const afterDisc2 = afterDisc1 * (1 - disc2 / 100);
    const disc = gross - afterDisc2;
    const vat = afterDisc2 * (vatPct / 100);

    subTotal += gross;
    discountTotal += disc;
    vatTotal += vat;
  }

  return {
    subTotal,
    discountTotal,
    netTotal: subTotal - discountTotal,
    vatTotal,
    grandTotal: subTotal - discountTotal + vatTotal,
  };
}
