import { FieldAccess, FieldKey, ModuleId, ModulePermission, Role, User } from '../types/crm';

type PresetKey =
  | 'admin'
  | 'exec_sub'
  | 'sales_mgr'
  | 'sales_rep'
  | 'export_rep'
  | 'export_reports'
  | 'finance_mgr'
  | 'accounting'
  | 'ops_mgr'
  | 'prep_staff'
  | 'logistics_mgr'
  | 'logistics_staff'
  | 'service_mgr'
  | 'service_staff'
  | 'service_sales_mgr'
  | 'service_sales'
  | 'spare'
  | 'dealer_srv'
  | 'customer_care'
  | 'hr_admin'
  | 'reception';

const ALL_TRUE: ModulePermission = { view: true, create: true, edit: true, approve: true };
const VIEW_ONLY: ModulePermission = { view: true, create: false, edit: false, approve: false };
const EDIT_NO_APP: ModulePermission = { view: true, create: true, edit: true, approve: false };
const CREATE_ONLY: ModulePermission = { view: true, create: true, edit: false, approve: false };
const NONE: ModulePermission = { view: false, create: false, edit: false, approve: false };

function buildPreset(preset: PresetKey): {
  modulePermissions: Partial<Record<ModuleId, ModulePermission>>;
  fieldPermissions: Record<FieldKey, FieldAccess>;
  canViewReports: boolean;
  canApproveReportsAndCalendar: boolean;
} {
  switch (preset) {
    case 'admin':
      return {
        modulePermissions: {
          kpi: ALL_TRUE, pipeline: ALL_TRUE, opportunities: ALL_TRUE, quotes: ALL_TRUE,
          orders: ALL_TRUE, customers: ALL_TRUE, products: ALL_TRUE, devices: ALL_TRUE,
          warehouseTransfer: ALL_TRUE, preparation: ALL_TRUE, shipment: ALL_TRUE,
          startup: ALL_TRUE, maintenance: ALL_TRUE, invoices: ALL_TRUE, ledgers: VIEW_ONLY,
          automation: ALL_TRUE, audit: VIEW_ONLY, settings: ALL_TRUE, org: ALL_TRUE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'edit', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'edit', invoiceApproval: 'edit', customerFinancials: 'edit',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'exec_sub':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: ALL_TRUE, opportunities: ALL_TRUE, quotes: ALL_TRUE,
          orders: ALL_TRUE, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: VIEW_ONLY,
          warehouseTransfer: VIEW_ONLY, preparation: VIEW_ONLY, shipment: VIEW_ONLY,
          startup: VIEW_ONLY, maintenance: ALL_TRUE, invoices: VIEW_ONLY, ledgers: VIEW_ONLY,
          automation: VIEW_ONLY, audit: VIEW_ONLY, settings: NONE, org: VIEW_ONLY,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'read', shippingAddress: 'read',
          serialNumbers: 'read', warrantyTerms: 'edit', invoiceApproval: 'read', customerFinancials: 'read',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'sales_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: ALL_TRUE, opportunities: ALL_TRUE, quotes: ALL_TRUE,
          orders: ALL_TRUE, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: VIEW_ONLY,
          warehouseTransfer: NONE, preparation: CREATE_ONLY, shipment: VIEW_ONLY,
          startup: VIEW_ONLY, maintenance: ALL_TRUE, invoices: VIEW_ONLY, ledgers: VIEW_ONLY,
          automation: NONE, audit: VIEW_ONLY, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'read', shippingAddress: 'edit',
          serialNumbers: 'read', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'read',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'sales_rep':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: EDIT_NO_APP, quotes: EDIT_NO_APP,
          orders: EDIT_NO_APP, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: NONE,
          warehouseTransfer: NONE, preparation: { view: false, create: true, edit: false, approve: false },
          shipment: VIEW_ONLY, startup: NONE, maintenance: EDIT_NO_APP, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'hidden', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'read',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: false,
      };

    case 'export_rep':
    case 'export_reports':
      return {
        modulePermissions: {
          kpi: preset === 'export_reports' ? VIEW_ONLY : NONE,
          pipeline: EDIT_NO_APP, opportunities: EDIT_NO_APP, quotes: EDIT_NO_APP,
          orders: EDIT_NO_APP, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: NONE,
          warehouseTransfer: NONE, preparation: { view: false, create: true, edit: false, approve: false },
          shipment: VIEW_ONLY, startup: NONE, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'hidden', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'read',
        },
        canViewReports: preset === 'export_reports',
        canApproveReportsAndCalendar: false,
      };

    case 'finance_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: VIEW_ONLY,
          orders: VIEW_ONLY, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: NONE,
          warehouseTransfer: NONE, preparation: NONE, shipment: VIEW_ONLY,
          startup: NONE, maintenance: VIEW_ONLY, invoices: ALL_TRUE, ledgers: VIEW_ONLY,
          automation: NONE, audit: VIEW_ONLY, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'read', discount: 'read', costMargin: 'edit', shippingAddress: 'read',
          serialNumbers: 'hidden', warrantyTerms: 'read', invoiceApproval: 'edit', customerFinancials: 'edit',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'accounting':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: VIEW_ONLY, opportunities: NONE, quotes: VIEW_ONLY,
          orders: VIEW_ONLY, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: NONE,
          warehouseTransfer: NONE, preparation: NONE, shipment: VIEW_ONLY,
          startup: NONE, maintenance: VIEW_ONLY, invoices: EDIT_NO_APP, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'read', discount: 'read', costMargin: 'read', shippingAddress: 'read',
          serialNumbers: 'hidden', warrantyTerms: 'read', invoiceApproval: 'read', customerFinancials: 'edit',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: false,
      };

    case 'ops_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: VIEW_ONLY, customers: VIEW_ONLY, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: ALL_TRUE, preparation: ALL_TRUE, shipment: EDIT_NO_APP,
          startup: NONE, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'read',
          serialNumbers: 'edit', warrantyTerms: 'read', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'prep_staff':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: VIEW_ONLY, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: EDIT_NO_APP, preparation: EDIT_NO_APP, shipment: VIEW_ONLY,
          startup: NONE, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'read',
          serialNumbers: 'edit', warrantyTerms: 'read', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'logistics_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: EDIT_NO_APP, customers: VIEW_ONLY, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: ALL_TRUE, preparation: VIEW_ONLY, shipment: ALL_TRUE,
          startup: NONE, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'hidden', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'logistics_staff':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: VIEW_ONLY, customers: VIEW_ONLY, products: VIEW_ONLY, devices: VIEW_ONLY,
          warehouseTransfer: EDIT_NO_APP, preparation: VIEW_ONLY, shipment: EDIT_NO_APP,
          startup: NONE, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'hidden', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'spare':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: VIEW_ONLY, customers: VIEW_ONLY, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: EDIT_NO_APP, preparation: VIEW_ONLY, shipment: EDIT_NO_APP,
          startup: EDIT_NO_APP, maintenance: NONE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'read', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'service_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: ALL_TRUE, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: VIEW_ONLY, products: VIEW_ONLY, devices: ALL_TRUE,
          warehouseTransfer: EDIT_NO_APP, preparation: VIEW_ONLY, shipment: VIEW_ONLY,
          startup: ALL_TRUE, maintenance: ALL_TRUE, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'read', discount: 'read', costMargin: 'read', shippingAddress: 'read',
          serialNumbers: 'edit', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'service_staff':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: VIEW_ONLY, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: VIEW_ONLY, preparation: NONE, shipment: NONE,
          startup: EDIT_NO_APP, maintenance: EDIT_NO_APP, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'read',
          serialNumbers: 'edit', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'service_sales_mgr':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: ALL_TRUE, opportunities: ALL_TRUE, quotes: ALL_TRUE,
          orders: ALL_TRUE, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: ALL_TRUE,
          warehouseTransfer: NONE, preparation: NONE, shipment: VIEW_ONLY,
          startup: ALL_TRUE, maintenance: ALL_TRUE, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'read', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'read',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: true,
      };

    case 'service_sales':
      return {
        modulePermissions: {
          kpi: VIEW_ONLY, pipeline: EDIT_NO_APP, opportunities: EDIT_NO_APP, quotes: EDIT_NO_APP,
          orders: EDIT_NO_APP, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: EDIT_NO_APP,
          warehouseTransfer: NONE, preparation: NONE, shipment: NONE,
          startup: EDIT_NO_APP, maintenance: EDIT_NO_APP, invoices: NONE, ledgers: VIEW_ONLY,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'edit', discount: 'edit', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'edit', warrantyTerms: 'edit', invoiceApproval: 'hidden', customerFinancials: 'read',
        },
        canViewReports: true,
        canApproveReportsAndCalendar: false,
      };

    case 'dealer_srv':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: EDIT_NO_APP, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: VIEW_ONLY, products: VIEW_ONLY, devices: VIEW_ONLY,
          warehouseTransfer: NONE, preparation: NONE, shipment: NONE,
          startup: EDIT_NO_APP, maintenance: NONE, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'read',
          serialNumbers: 'edit', warrantyTerms: 'read', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'customer_care':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: VIEW_ONLY, opportunities: CREATE_ONLY, quotes: NONE,
          orders: VIEW_ONLY, customers: EDIT_NO_APP, products: VIEW_ONLY, devices: VIEW_ONLY,
          warehouseTransfer: NONE, preparation: NONE, shipment: VIEW_ONLY,
          startup: CREATE_ONLY, maintenance: VIEW_ONLY, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'edit',
          serialNumbers: 'read', warrantyTerms: 'read', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'hr_admin':
      return {
        modulePermissions: {
          kpi: NONE, pipeline: VIEW_ONLY, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: NONE, products: NONE, devices: NONE,
          warehouseTransfer: NONE, preparation: NONE, shipment: NONE,
          startup: NONE, maintenance: NONE, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: VIEW_ONLY,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'hidden',
          serialNumbers: 'hidden', warrantyTerms: 'hidden', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };

    case 'reception':
    default:
      return {
        modulePermissions: {
          kpi: NONE, pipeline: VIEW_ONLY, opportunities: NONE, quotes: NONE,
          orders: NONE, customers: VIEW_ONLY, products: NONE, devices: NONE,
          warehouseTransfer: NONE, preparation: NONE, shipment: VIEW_ONLY,
          startup: VIEW_ONLY, maintenance: NONE, invoices: NONE, ledgers: NONE,
          automation: NONE, audit: NONE, settings: NONE, org: NONE,
        },
        fieldPermissions: {
          unitPrice: 'hidden', discount: 'hidden', costMargin: 'hidden', shippingAddress: 'read',
          serialNumbers: 'hidden', warrantyTerms: 'hidden', invoiceApproval: 'hidden', customerFinancials: 'hidden',
        },
        canViewReports: false,
        canApproveReportsAndCalendar: false,
      };
  }
}

const RAW_ROLES: { id: string; name: string; departmentId: string; description: string; preset: PresetKey }[] = [
  {
    "id": "pk-role-3034",
    "name": "Alt Yönetim",
    "departmentId": "dept-exec",
    "description": "Üst yönetim ve departmanlar arası raporlama/onay yetkisi",
    "preset": "exec_sub"
  },
  {
    "id": "pk-role-3035",
    "name": "Bilgi İşlem",
    "departmentId": "dept-exec",
    "description": "Tunçmatik Bilgi İşlem — tam sistem ve denetim yetkisi",
    "preset": "admin"
  },
  {
    "id": "pk-role-3036",
    "name": "Bölge Sorumlusu",
    "departmentId": "dept-sales",
    "description": "Bölge Sorumlusu — bölgesel satış onay, teklif, sipariş ve cari yönetimi",
    "preset": "sales_mgr"
  },
  {
    "id": "pk-role-3037",
    "name": "Danışma",
    "departmentId": "dept-ops",
    "description": "Danışma — ziyaretçi/kargo takibi, takvim ve temel cari iletişim görüntüleme",
    "preset": "reception"
  },
  {
    "id": "pk-role-3038",
    "name": "Depo",
    "departmentId": "dept-logistics",
    "description": "Depo Uzmanı — depo çıkışı, irsaliye, sevkiyat ve depolar arası sevk",
    "preset": "logistics_staff"
  },
  {
    "id": "pk-role-3139",
    "name": "Depo Müdür",
    "departmentId": "dept-logistics",
    "description": "Depo Müdürü — depo operasyon onayı, sevkiyat ve stok kontrolü",
    "preset": "logistics_mgr"
  },
  {
    "id": "pk-role-3039",
    "name": "Finans",
    "departmentId": "dept-finance",
    "description": "Finans — fatura onayı, tahsilat, cari kredi risk ve ticari limit onayı",
    "preset": "finance_mgr"
  },
  {
    "id": "pk-role-3040",
    "name": "İdari İşler",
    "departmentId": "dept-ops",
    "description": "İdari İşler — organizasyon şeması ve kurumsal takvim görüntüleme",
    "preset": "hr_admin"
  },
  {
    "id": "pk-role-3041",
    "name": "İhracat",
    "departmentId": "dept-export",
    "description": "İhracat Uzmanı — yurtdışı satış, dövizli teklif ve proforma yönetimi",
    "preset": "export_rep"
  },
  {
    "id": "pk-role-3982",
    "name": "İhracat + Raporlar",
    "departmentId": "dept-export",
    "description": "İhracat Kıdemli Uzman — yurtdışı satış, proforma ve ihracat raporları",
    "preset": "export_reports"
  },
  {
    "id": "pk-role-3327",
    "name": "İnsan Kaynakları",
    "departmentId": "dept-ops",
    "description": "İnsan Kaynakları — organizasyon yapısı, personel ve takvim görüntüleme",
    "preset": "hr_admin"
  },
  {
    "id": "pk-role-3042",
    "name": "Mali İşler",
    "departmentId": "dept-finance",
    "description": "Mali İşler — finansal denetim, e-Fatura onayı, cari risk ve limit onayı",
    "preset": "finance_mgr"
  },
  {
    "id": "pk-role-3043",
    "name": "Muhasebe",
    "departmentId": "dept-finance",
    "description": "Muhasebe Uzmanı — e-Fatura kayıt, tahsilat işleme ve cari/stok föyleri",
    "preset": "accounting"
  },
  {
    "id": "pk-role-3902",
    "name": "Müşteri Hizmetleri",
    "departmentId": "dept-service",
    "description": "Müşteri Hizmetleri — çağrı merkezi, servis kaydı açma ve teslimat bilgilendirme",
    "preset": "customer_care"
  },
  {
    "id": "pk-role-3044",
    "name": "Operasyon",
    "departmentId": "dept-ops",
    "description": "Operasyon & Ürün Hazırlık Sorumlusu — ekip atama, QC onay ve hazırlık yönetimi",
    "preset": "ops_mgr"
  },
  {
    "id": "pk-role-3045",
    "name": "Satış",
    "departmentId": "dept-sales",
    "description": "Kurumsal Satış Temsilcisi — fırsat, teklif, sipariş ve cari müşteri yönetimi",
    "preset": "sales_rep"
  },
  {
    "id": "pk-role-3978",
    "name": "Satış (TeknikServis+Satınalma)",
    "departmentId": "dept-sales",
    "description": "Satış & Servis Çözümleri Temsilcisi — teklif, sipariş ve bakım satışı",
    "preset": "service_sales"
  },
  {
    "id": "pk-role-3938",
    "name": "Satış Direktörü",
    "departmentId": "dept-sales",
    "description": "Satış Direktörü — tüm satış ekibi, iskonto/limit onayları ve KPI yönetimi",
    "preset": "sales_mgr"
  },
  {
    "id": "pk-role-3138",
    "name": "Satış Müdür",
    "departmentId": "dept-sales",
    "description": "Satış Müdürü — iskonto/limit onayları, teklif, sipariş ve ekip performansı",
    "preset": "sales_mgr"
  },
  {
    "id": "pk-role-3911",
    "name": "Satış Müdür (Teknikservis)",
    "departmentId": "dept-sales",
    "description": "Satış & Servis Müdürü — ticari ve servis teklif/sipariş onay yönetimi",
    "preset": "service_sales_mgr"
  },
  {
    "id": "pk-role-3455",
    "name": "Satış Müdür(ik)",
    "departmentId": "dept-sales",
    "description": "Satış Müdürü — ticari onay ve satış ekibi koordinasyonu",
    "preset": "sales_mgr"
  },
  {
    "id": "pk-role-3047",
    "name": "Satış(BURSA)",
    "departmentId": "dept-sales",
    "description": "Bursa Bölge Satış Temsilcisi — fırsat, teklif, sipariş ve cari yönetimi",
    "preset": "sales_rep"
  },
  {
    "id": "pk-role-3046",
    "name": "Satış(İZMİR)",
    "departmentId": "dept-sales",
    "description": "İzmir Bölge Satış Temsilcisi — fırsat, teklif, sipariş ve cari yönetimi",
    "preset": "sales_rep"
  },
  {
    "id": "pk-role-3910",
    "name": "Satış(Teknikservis)",
    "departmentId": "dept-sales",
    "description": "Servis Satış Temsilcisi — bakım sözleşmeleri, teklif ve sipariş yönetimi",
    "preset": "service_sales"
  },
  {
    "id": "pk-role-3048",
    "name": "Teknik Servis",
    "departmentId": "dept-service",
    "description": "Saha Teknik Servis Mühendisi — devreye alma (startup), arıza, ölçüm ve cihaz sicili",
    "preset": "service_staff"
  },
  {
    "id": "pk-role-3798",
    "name": "Teknik Servis - Bayi grubu",
    "departmentId": "dept-dealer-srv",
    "description": "Yetkili Servis Bayisi — atanan saha iş emirleri ve teknik ölçüm girişi",
    "preset": "dealer_srv"
  },
  {
    "id": "pk-role-3054",
    "name": "Teknik Servis Müdür",
    "departmentId": "dept-service",
    "description": "Teknik Servis Müdürü — iş emri planlama, hakediş onayı ve garanti yönetimi",
    "preset": "service_mgr"
  },
  {
    "id": "pk-role-3498",
    "name": "Teknik Servis Sorumlusu",
    "departmentId": "dept-service",
    "description": "Teknik Servis Sorumlusu — ekip yönlendirme, startup ve bakım onayları",
    "preset": "service_mgr"
  },
  {
    "id": "pk-role-3050",
    "name": "Teknik Servis ve Depo",
    "departmentId": "dept-spare",
    "description": "Yedek Parça & Servis Depo Uzmanı — parça çıkışı, depo transferi ve iş emri desteği",
    "preset": "spare"
  },
  {
    "id": "pk-role-3051",
    "name": "Teknik Servis ve Satış",
    "departmentId": "dept-service",
    "description": "Teknik Servis ve Satış Uzmanı — iş emirleri, yedek parça teklifi ve bakım satışı",
    "preset": "service_sales"
  },
  {
    "id": "pk-role-3842",
    "name": "TEKNİK SERVİS VE SATIŞ YÖNETİCİSİ. (İZMİR)",
    "departmentId": "dept-service",
    "description": "İzmir Teknik Servis & Satış Yöneticisi — bölgesel servis ve teklif onay yönetimi",
    "preset": "service_sales_mgr"
  },
  {
    "id": "pk-role-3052",
    "name": "Teknik Servis ve Satış(ADANA)",
    "departmentId": "dept-service",
    "description": "Adana Teknik Servis ve Satış Uzmanı — saha iş emirleri ve bakım teklifleri",
    "preset": "service_sales"
  },
  {
    "id": "pk-role-3053",
    "name": "Teknik Servis ve Satış(İZMİR)",
    "departmentId": "dept-service",
    "description": "İzmir Teknik Servis ve Satış Uzmanı — saha iş emirleri ve bakım teklifleri",
    "preset": "service_sales"
  },
  {
    "id": "pk-role-3049",
    "name": "Teknik Servis(İZMİR)",
    "departmentId": "dept-service",
    "description": "İzmir Saha Teknik Servis Mühendisi — devreye alma, arıza ve bakım",
    "preset": "service_staff"
  },
  {
    "id": "pk-role-3055",
    "name": "Ürün Hazırlığı",
    "departmentId": "dept-ops",
    "description": "Ürün Hazırlık & QC Uzmanı — cihaz hazırlık, akü testi ve seri no girişi",
    "preset": "prep_staff"
  },
  {
    "id": "pk-role-3567",
    "name": "Ürün Yönetimi",
    "departmentId": "dept-ops",
    "description": "Ürün Yönetimi Sorumlusu — ürün hazırlık koordinasyonu, stok ve QC onayı",
    "preset": "ops_mgr"
  },
  {
    "id": "pk-role-3057",
    "name": "Yönetim",
    "departmentId": "dept-exec",
    "description": "Tunçmatik Üst Yönetim — tam sistem, finans, otomasyon ve denetim yetkisi",
    "preset": "admin"
  }
];

export const REAL_TUNCMATIK_ROLES: Role[] = RAW_ROLES.map((r) => {
  const preset = buildPreset(r.preset);
  const permissions = preset.modulePermissions;
  const hasCommercialApproval =
    permissions.quotes?.approve || permissions.orders?.approve || r.preset === 'finance_mgr';
  return {
    id: r.id,
    name: r.name,
    departmentId: r.departmentId,
    description: r.description,
    fieldPermissions: preset.fieldPermissions,
    modulePermissions: {
      ...permissions,
      approvals: hasCommercialApproval
        ? { view: true, create: false, edit: false, approve: true }
        : NONE,
      calendar: {
        view:
          permissions.pipeline?.view ||
          permissions.startup?.view ||
          permissions.maintenance?.view ||
          permissions.invoices?.view ||
          r.preset === 'hr_admin' ||
          r.preset === 'reception',
        create: !!(
          permissions.pipeline?.create || permissions.startup?.create
        ),
        edit: !!(
          permissions.pipeline?.edit || permissions.startup?.edit
        ),
        approve: preset.canApproveReportsAndCalendar,
      },
      reports: preset.canViewReports
        ? {
            view: true,
            create: false,
            edit: false,
            approve: preset.canApproveReportsAndCalendar,
          }
        : NONE,
    },
  };
});

const RAW_TUNCMATIK_USERS: User[] = [
  {
    "id": "pk-usr-5425",
    "name": "Admin (Sistem Yöneticisi)",
    "title": "Sistem Yöneticisi",
    "email": "admin@tuncmatik.com",
    "departmentId": "dept-exec",
    "roleId": "pk-role-3057",
    "gradeLevel": "L1",
    "avatarInitials": "AY"
  },
  {
    "id": "pk-usr-9603",
    "name": "Batuhan Doğan",
    "title": "Yönetim / Sistem Yöneticisi",
    "email": "b.dogan@tuncmatik.com",
    "salesRepCode": "CP.0106",
    "departmentId": "dept-exec",
    "roleId": "pk-role-3057",
    "gradeLevel": "L1",
    "avatarInitials": "BD"
  },
  {
    "id": "pk-usr-6747",
    "name": "Ekrem Ergin",
    "title": "Yönetim / Sistem Yöneticisi",
    "email": "e.ergin@tuncmatik.com",
    "salesRepCode": "CP.0011",
    "departmentId": "dept-exec",
    "roleId": "pk-role-3057",
    "gradeLevel": "L1",
    "avatarInitials": "EE"
  },
  {
    "id": "pk-usr-7709",
    "name": "Adnan Ek",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "a.ek@tuncmatik.com",
    "salesRepCode": "CP.0096",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AE"
  },
  {
    "id": "pk-usr-6853",
    "name": "Ahmet Anıl Kaya",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "a.kaya@tuncmatik.com",
    "salesRepCode": "CP.0047",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AK"
  },
  {
    "id": "pk-usr-7321",
    "name": "Ahmet Erdinç Bacak",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.bacak@tuncmatik.com",
    "salesRepCode": "CP.0053",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AB"
  },
  {
    "id": "pk-usr-7208",
    "name": "Ali Maldır",
    "title": "Müşteri Hizmetleri Uzmanı",
    "email": "a.maldir@tuncmatik.com",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3902",
    "gradeLevel": "L3",
    "avatarInitials": "AM"
  },
  {
    "id": "pk-usr-6883",
    "name": "Alican Sadıç",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "a.sadic@tuncmatik.com",
    "salesRepCode": "CP.0001",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "AS"
  },
  {
    "id": "pk-usr-8946",
    "name": "Apı / Porkod",
    "title": "Operasyon & Ürün Hazırlık Uzmanı",
    "email": "api@tuncmatik.com",
    "departmentId": "dept-ops",
    "roleId": "pk-role-3044",
    "gradeLevel": "L3",
    "avatarInitials": "AP"
  },
  {
    "id": "pk-usr-6854",
    "name": "Arzu Beytekin",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "a.beytekin@tuncmatik.com",
    "salesRepCode": "CP.0002",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AB"
  },
  {
    "id": "pk-usr-5458",
    "name": "Atakan Sabah",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "a.sabah@tuncmatik.com",
    "salesRepCode": "CP.0048",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AS"
  },
  {
    "id": "pk-usr-6907",
    "name": "Atakan Subaşı",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "a.subasi@tuncmatik.com",
    "salesRepCode": "CP.0077",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "AS"
  },
  {
    "id": "pk-usr-6890",
    "name": "Aybüke Canruh",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "a.canruh@tuncmatik.com",
    "salesRepCode": "CP.0079",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "AC"
  },
  {
    "id": "pk-usr-6909",
    "name": "Barış Can Aktaş",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.aktas@tuncmatik.com",
    "salesRepCode": "CP.0078",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BA"
  },
  {
    "id": "pk-usr-8154",
    "name": "Batuhan Yenici",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.yenici@tuncmatik.com",
    "salesRepCode": "CP.0103",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BY"
  },
  {
    "id": "pk-usr-7322",
    "name": "Bedri Mutlu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.mutlu@tuncmatik.com",
    "salesRepCode": "CP.0056",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BM"
  },
  {
    "id": "pk-usr-8184",
    "name": "Bekir Ataş",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "b.atas@tuncmatik.com",
    "salesRepCode": "CP.0057",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "BA"
  },
  {
    "id": "pk-usr-6859",
    "name": "Beraat Önre",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.onre@tuncmatik.com",
    "salesRepCode": "CP.0058",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BÖ"
  },
  {
    "id": "pk-usr-7647",
    "name": "Berkan Coşgun",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.cosgun@tuncmatik.com",
    "salesRepCode": "CP.0101",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BC"
  },
  {
    "id": "pk-usr-9366",
    "name": "Berkay Mengüş",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.mengus@tuncmatik.com",
    "salesRepCode": "CP.0132",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BM"
  },
  {
    "id": "pk-usr-7325",
    "name": "Berkay Öniş",
    "title": "Müşteri Hizmetleri Uzmanı",
    "email": "b.onis@tuncmatik.com",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3902",
    "gradeLevel": "L3",
    "avatarInitials": "BÖ"
  },
  {
    "id": "pk-usr-6908",
    "name": "Berkecan Adıgüzel",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "b.adiguzel@tuncmatik.com",
    "salesRepCode": "CP.0160",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "BA"
  },
  {
    "id": "pk-usr-6847",
    "name": "Burak Akdoğan",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.akdogan@tuncmatik.com",
    "salesRepCode": "CP.0059",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BA"
  },
  {
    "id": "pk-usr-7326",
    "name": "Burcu Demirel",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "b.demirel@tuncmatik.com",
    "salesRepCode": "CP.0003",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "BD"
  },
  {
    "id": "pk-usr-9365",
    "name": "Can Çetinel",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "c.cetinel@tuncmatik.com",
    "salesRepCode": "CP.0147",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "CÇ"
  },
  {
    "id": "pk-usr-8282",
    "name": "Can İrinal",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "c.irinal@tuncmatik.com",
    "salesRepCode": "CP.0135",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "Cİ"
  },
  {
    "id": "pk-usr-6850",
    "name": "Cebrail Çetin",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "c.cetin@tuncmatik.com",
    "salesRepCode": "CP.0035",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "CÇ"
  },
  {
    "id": "pk-usr-7114",
    "name": "Cem Er",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "c.er@tuncmatik.com",
    "salesRepCode": "CP.0004",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "CE"
  },
  {
    "id": "pk-usr-7209",
    "name": "Çetin Güzel",
    "title": "Depo & Lojistik Uzmanı",
    "email": "c.guzel@tuncmatik.com",
    "departmentId": "dept-logistics",
    "roleId": "pk-role-3038",
    "gradeLevel": "L3",
    "avatarInitials": "ÇG"
  },
  {
    "id": "pk-usr-9456",
    "name": "Doğan Ham",
    "title": "Finans & Muhasebe Uzmanı",
    "email": "d.ham@tuncmatik.com",
    "departmentId": "dept-finance",
    "roleId": "pk-role-3039",
    "gradeLevel": "L3",
    "avatarInitials": "DH"
  },
  {
    "id": "pk-usr-9597",
    "name": "Doğan Kıncır",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "d.kincir@tuncmatik.com",
    "salesRepCode": "CP.0163",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "DK"
  },
  {
    "id": "pk-usr-7305",
    "name": "Ebru Makinacı",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "e.makinaci@tuncmatik.com",
    "salesRepCode": "CP.0008",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "EM"
  },
  {
    "id": "pk-usr-7308",
    "name": "Ebru Önbaşaran",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.onbasaran@tuncmatik.com",
    "salesRepCode": "CP.0009",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EÖ"
  },
  {
    "id": "pk-usr-5455",
    "name": "Ecem Kaldı",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.kaldi@tuncmatik.com",
    "salesRepCode": "CP.0010",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EK"
  },
  {
    "id": "pk-usr-6775",
    "name": "Emincan Çetin",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.cetin@tuncmatik.com",
    "salesRepCode": "CP.0099",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EÇ"
  },
  {
    "id": "pk-usr-9381",
    "name": "Emir Ekinci",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "e.ekinci@tuncmatik.com",
    "salesRepCode": "CP.0148",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "EE"
  },
  {
    "id": "pk-usr-9358",
    "name": "Emre Akın",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.akin@tuncmatik.com",
    "salesRepCode": "CP.0133",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EA"
  },
  {
    "id": "pk-usr-8155",
    "name": "Enes Bulut",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.bulut@tuncmatik.com",
    "salesRepCode": "CP.0012",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EB"
  },
  {
    "id": "pk-usr-8742",
    "name": "Enes Şen",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.sen@tuncmatik.com",
    "salesRepCode": "CP.0145",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EŞ"
  },
  {
    "id": "pk-usr-6776",
    "name": "Engin Yalçın",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.yalcin@tuncmatik.com",
    "salesRepCode": "CP.0063",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EY"
  },
  {
    "id": "pk-usr-7319",
    "name": "Engin Yıldız",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "e.yildiz@tuncmatik.com",
    "salesRepCode": "CP.0013",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "EY"
  },
  {
    "id": "pk-usr-6868",
    "name": "Erdal Arslan",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.arslan@tuncmatik.com",
    "salesRepCode": "CP.0051",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EA"
  },
  {
    "id": "pk-usr-6866",
    "name": "Eren Hin",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.hin@tuncmatik.com",
    "salesRepCode": "CP.0052",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EH"
  },
  {
    "id": "pk-usr-7876",
    "name": "Esra Ay",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "e.ay@tuncmatik.com",
    "salesRepCode": "CP.0123",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "EA"
  },
  {
    "id": "pk-usr-7210",
    "name": "Esra Cesur",
    "title": "Müşteri Hizmetleri Uzmanı",
    "email": "e.cesur@tuncmatik.com",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3902",
    "gradeLevel": "L3",
    "avatarInitials": "EC"
  },
  {
    "id": "pk-usr-5446",
    "name": "Evren Avcu",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "e.avcu@tuncmatik.com",
    "salesRepCode": "CP.0014",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "EA"
  },
  {
    "id": "pk-usr-5433",
    "name": "Fatih Çelik",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "f.celik@tuncmatik.com",
    "salesRepCode": "CP.0015",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "FÇ"
  },
  {
    "id": "pk-usr-6861",
    "name": "Ferdi Türk",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "f.turk@tuncmatik.com",
    "salesRepCode": "CP.0064",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "FT"
  },
  {
    "id": "pk-usr-6855",
    "name": "Fırat Erkaya",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "f.erkaya@tuncmatik.com",
    "salesRepCode": "CP.0049",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "FE"
  },
  {
    "id": "pk-usr-8363",
    "name": "Furkan Bayrak",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "f.bayrak@tuncmatik.com",
    "salesRepCode": "CP.0138",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "FB"
  },
  {
    "id": "pk-usr-8308",
    "name": "Görkem İlbay",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "g.ilbay@tuncmatik.com",
    "salesRepCode": "CP.0136",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "Gİ"
  },
  {
    "id": "pk-usr-7650",
    "name": "Gülçin Ergüçlü",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "g.erguclu@tuncmatik.com",
    "salesRepCode": "CP.0102",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "GE"
  },
  {
    "id": "pk-usr-5444",
    "name": "Gürcan Solak",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "g.solak@tuncmatik.com",
    "salesRepCode": "CP.0081",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "GS"
  },
  {
    "id": "pk-usr-7328",
    "name": "Halil Aksin",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.aksin@tuncmatik.com",
    "salesRepCode": "CP.0095",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HA"
  },
  {
    "id": "pk-usr-7416",
    "name": "Haluk Ekrem Özkaya",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.ozkaya@tuncmatik.com",
    "salesRepCode": "CP.0098",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HÖ"
  },
  {
    "id": "pk-usr-6867",
    "name": "Harun Kırçıl",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "h.kircil@tuncmatik.com",
    "salesRepCode": "CP.0017",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "HK"
  },
  {
    "id": "pk-usr-6768",
    "name": "Hasan Ulaş",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.ulas@tuncmatik.com",
    "salesRepCode": "CP.0044",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HU"
  },
  {
    "id": "pk-usr-9262",
    "name": "Hüseyin Bilgin",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.bilgin@tuncmatik.com",
    "salesRepCode": "CP.0155",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HB"
  },
  {
    "id": "pk-usr-8169",
    "name": "Hüseyin Kuloğlu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.kuloglu@tuncmatik.com",
    "salesRepCode": "CP.0129",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HK"
  },
  {
    "id": "pk-usr-7318",
    "name": "Hüsnora Yalti",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "h.yalti@tuncmatik.com",
    "salesRepCode": "CP.0018",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "HY"
  },
  {
    "id": "pk-usr-6778",
    "name": "İlhan Varlı",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "i.varli@tuncmatik.com",
    "salesRepCode": "CP.0065",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "İV"
  },
  {
    "id": "pk-usr-6889",
    "name": "İlkana Er",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "i.er@tuncmatik.com",
    "salesRepCode": "CP.0084",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "İE"
  },
  {
    "id": "pk-usr-8715",
    "name": "İlkay Veral",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "i.veral@tuncmatik.com",
    "salesRepCode": "CP.0149",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "İV"
  },
  {
    "id": "pk-usr-6779",
    "name": "İsmail Aydoğdu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "i.aydogdu@tuncmatik.com",
    "salesRepCode": "CP.0037",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "İA"
  },
  {
    "id": "pk-usr-7320",
    "name": "İsmail Yumak",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "i.yumak@tuncmatik.com",
    "salesRepCode": "CP.0019",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "İY"
  },
  {
    "id": "pk-usr-7323",
    "name": "İsmet Durmaz",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "i.durmaz@tuncmatik.com",
    "salesRepCode": "CP.0066",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "İD"
  },
  {
    "id": "pk-usr-6769",
    "name": "Kaan Çelik",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "k.celik@tuncmatik.com",
    "salesRepCode": "CP.0043",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "KÇ"
  },
  {
    "id": "pk-usr-6765",
    "name": "Kardelen Candan",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "k.candan@tuncmatik.com",
    "salesRepCode": "CP.0045",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "KC"
  },
  {
    "id": "pk-usr-9573",
    "name": "Kıvanç Demirel",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "k.demirel@tuncmatik.com",
    "salesRepCode": "CP.0020",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "KD"
  },
  {
    "id": "pk-usr-9512",
    "name": "Mehmed Sönmez",
    "title": "Müşteri Hizmetleri Uzmanı",
    "email": "m.sonmez@tuncmatik.com",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3902",
    "gradeLevel": "L3",
    "avatarInitials": "MS"
  },
  {
    "id": "pk-usr-5437",
    "name": "Mehmet Aslan",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.aslan@tuncmatik.com",
    "salesRepCode": "CP.0022",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MA"
  },
  {
    "id": "pk-usr-8908",
    "name": "Mehmet Aydoğan",
    "title": "Teknik Servis Mühendisi",
    "email": "gaziantepservis@tuncmatik.com",
    "departmentId": "dept-service",
    "roleId": "pk-role-3048",
    "gradeLevel": "L3",
    "avatarInitials": "MA"
  },
  {
    "id": "pk-usr-9500",
    "name": "Mehmet Kakız",
    "title": "Depo & Lojistik Uzmanı",
    "email": "m.kakiz@tuncmatik.com",
    "departmentId": "dept-logistics",
    "roleId": "pk-role-3038",
    "gradeLevel": "L3",
    "avatarInitials": "MK"
  },
  {
    "id": "pk-usr-6869",
    "name": "Mehmet Özer",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.ozer@tuncmatik.com",
    "salesRepCode": "CP.0024",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MÖ"
  },
  {
    "id": "pk-usr-9005",
    "name": "Melisa Polat",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.polat@tuncmatik.com",
    "salesRepCode": "CP.0153",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MP"
  },
  {
    "id": "pk-usr-7586",
    "name": "Merve Yıldırım",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "m.yildirim@tuncmatik.com",
    "salesRepCode": "CP.0100",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "MY"
  },
  {
    "id": "pk-usr-6781",
    "name": "Mesut Yalçın",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.yalcin@tuncmatik.com",
    "salesRepCode": "CP.0067",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MY"
  },
  {
    "id": "pk-usr-7306",
    "name": "Miraç Ağgez",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.aggez@tuncmatik.com",
    "salesRepCode": "CP.0068",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MA"
  },
  {
    "id": "pk-usr-9303",
    "name": "Mustafa Metin Şengel",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.sengel@tuncmatik.com",
    "salesRepCode": "CP.0157",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MŞ"
  },
  {
    "id": "pk-usr-5456",
    "name": "Mustafa Sincar",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "m.sincar@tuncmatik.com",
    "salesRepCode": "CP.0025",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "MS"
  },
  {
    "id": "pk-usr-9380",
    "name": "Nurullah Aktaş",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "n.aktas@tuncmatik.com",
    "salesRepCode": "CP.0146",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "NA"
  },
  {
    "id": "pk-usr-6862",
    "name": "Ogün Demiroğlu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "o.demiroglu@tuncmatik.com",
    "salesRepCode": "CP.0069",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "OD"
  },
  {
    "id": "pk-usr-6856",
    "name": "Oğuzhan Yazıcıoğlu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "o.yazicioglu@tuncmatik.com",
    "salesRepCode": "CP.0050",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "OY"
  },
  {
    "id": "pk-usr-9382",
    "name": "Onur Albayrak",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "o.albayrak@tuncmatik.com",
    "salesRepCode": "CP.0143",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "OA"
  },
  {
    "id": "pk-usr-5426",
    "name": "Ömer Sol",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "o.sol@tuncmatik.com",
    "salesRepCode": "CP.0026",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "ÖS"
  },
  {
    "id": "pk-usr-8185",
    "name": "Ömer Yavuz",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "o.yavuz@tuncmatik.com",
    "salesRepCode": "CP.0128",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "ÖY"
  },
  {
    "id": "pk-usr-8847",
    "name": "Özgür Büyükbaba",
    "title": "Teknik Servis Mühendisi",
    "email": "antalyaservis@tuncmatik.com",
    "departmentId": "dept-service",
    "roleId": "pk-role-3048",
    "gradeLevel": "L3",
    "avatarInitials": "ÖB"
  },
  {
    "id": "pk-usr-5436",
    "name": "Öznur Tas",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "o.tas@tuncmatik.com",
    "salesRepCode": "CP.0027",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "ÖT"
  },
  {
    "id": "pk-usr-7519",
    "name": "Selçuk Aldağ",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.aldag@tuncmatik.com",
    "salesRepCode": "CP.0036",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SA"
  },
  {
    "id": "pk-usr-6849",
    "name": "Selda Mumcu",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.mumcu@tuncmatik.com",
    "salesRepCode": "CP.0040",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SM"
  },
  {
    "id": "pk-usr-6771",
    "name": "Selen Yılmaz",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "s.yilmaz@tuncmatik.com",
    "salesRepCode": "CP.0028",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "SY"
  },
  {
    "id": "pk-usr-7260",
    "name": "Semih Akbulat",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.akbulat@tuncmatik.com",
    "salesRepCode": "CP.0070",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SA"
  },
  {
    "id": "pk-usr-8642",
    "name": "Serhat Kurt",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.kurt@tuncmatik.com",
    "salesRepCode": "CP.0142",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SK"
  },
  {
    "id": "pk-usr-6783",
    "name": "Serhat Özer",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.ozer@tuncmatik.com",
    "salesRepCode": "CP.0071",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SÖ"
  },
  {
    "id": "pk-usr-8619",
    "name": "Serhat Yıldırım",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "s.yildirim@tuncmatik.com",
    "salesRepCode": "CP.0141",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SY"
  },
  {
    "id": "pk-usr-8436",
    "name": "Serkan Özçelik",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "s.ozcelik@tuncmatik.com",
    "salesRepCode": "CP.0139",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "SÖ"
  },
  {
    "id": "pk-usr-6931",
    "name": "Seyid Kadir Görünmek",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "yedekmalzeme@tuncmatik.com",
    "salesRepCode": "CP.0086",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "SG"
  },
  {
    "id": "pk-usr-9447",
    "name": "Test1",
    "title": "Depo & Lojistik Uzmanı",
    "email": "test1@tuncmatik.com",
    "departmentId": "dept-logistics",
    "roleId": "pk-role-3038",
    "gradeLevel": "L3",
    "avatarInitials": "TE"
  },
  {
    "id": "pk-usr-9448",
    "name": "Test2",
    "title": "Finans & Muhasebe Uzmanı",
    "email": "test2@tuncmatik.com",
    "departmentId": "dept-finance",
    "roleId": "pk-role-3039",
    "gradeLevel": "L3",
    "avatarInitials": "TE"
  },
  {
    "id": "pk-usr-7324",
    "name": "Tolga Bados",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "t.bados@tuncmatik.com",
    "salesRepCode": "CP.0072",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "TB"
  },
  {
    "id": "pk-usr-9263",
    "name": "Tolga Çelik",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "t.celik@tuncmatik.com",
    "salesRepCode": "CP.0134",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "TÇ"
  },
  {
    "id": "pk-usr-8253",
    "name": "Tuncer Daldı",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "tuncer.d@tuncmatik.com",
    "salesRepCode": "CP.0092",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "TD"
  },
  {
    "id": "pk-usr-6785",
    "name": "Turgay Daldı",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "t.daldi@tuncmatik.com",
    "salesRepCode": "CP.0073",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "TD"
  },
  {
    "id": "pk-usr-9402",
    "name": "Turgay Yağdoğan",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "t.yagdogan@tuncmatik.com",
    "salesRepCode": "CP.0166",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "TY"
  },
  {
    "id": "pk-usr-6926",
    "name": "Ufuk Kartal",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "u.kartal@tuncmatik.com",
    "salesRepCode": "CP.0093",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "UK"
  },
  {
    "id": "pk-usr-9356",
    "name": "Ümit Emirzeoğlu",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "u.emirzeoglu@tuncmatik.com",
    "salesRepCode": "CP.0158",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "ÜE"
  },
  {
    "id": "pk-usr-9355",
    "name": "Vedat Altürk",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "v.alturk@tuncmatik.com",
    "salesRepCode": "CP.0159",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "VA"
  },
  {
    "id": "pk-usr-9580",
    "name": "Yağız Kayra Kaçar",
    "title": "Depo & Lojistik Uzmanı",
    "email": "k.kacar@tuncmatik.com",
    "departmentId": "dept-logistics",
    "roleId": "pk-role-3038",
    "gradeLevel": "L3",
    "avatarInitials": "YK"
  },
  {
    "id": "pk-usr-9383",
    "name": "Yasin Dağıtmaç",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "y.dagitmac@tuncmatik.com",
    "salesRepCode": "CP.0121",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "YD"
  },
  {
    "id": "pk-usr-7881",
    "name": "Yunus Güner",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "y.guner@tuncmatik.com",
    "salesRepCode": "CP.0125",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "YG"
  },
  {
    "id": "pk-usr-6906",
    "name": "Yusuf Çalışıcı",
    "title": "Teknik Servis & Satış Sorumlusu",
    "email": "y.calisici@tuncmatik.com",
    "salesRepCode": "CP.0075",
    "departmentId": "dept-service",
    "roleId": "pk-role-3051",
    "gradeLevel": "L3",
    "avatarInitials": "YÇ"
  },
  {
    "id": "pk-usr-6786",
    "name": "Yüksel Akçal",
    "title": "Kurumsal Satış Temsilcisi",
    "email": "y.akcal@tuncmatik.com",
    "salesRepCode": "CP.0076",
    "departmentId": "dept-sales",
    "roleId": "pk-role-3045",
    "gradeLevel": "L3",
    "avatarInitials": "YA"
  },
  {
    "id": "corp-usr-ops-lead",
    "name": "Hakan Demir",
    "title": "Üretim & Ürün Hazırlık Sorumlusu",
    "email": "h.demir@tuncmatik.com",
    "departmentId": "dept-ops",
    "roleId": "pk-role-3044",
    "gradeLevel": "L2",
    "isSupervisor": true,
    "avatarInitials": "HD"
  },
  {
    "id": "corp-usr-ops-1",
    "name": "Emre Kılıç",
    "title": "Ürün Hazırlık & Akü Test Uzmanı",
    "email": "e.kilic@tuncmatik.com",
    "departmentId": "dept-ops",
    "roleId": "pk-role-3055",
    "gradeLevel": "L3",
    "avatarInitials": "EK"
  },
  {
    "id": "corp-usr-ops-2",
    "name": "Selin Arslan",
    "title": "Kalite Kontrol (QC) & Donanım Uzmanı",
    "email": "s.arslan@tuncmatik.com",
    "departmentId": "dept-ops",
    "roleId": "pk-role-3055",
    "gradeLevel": "L3",
    "avatarInitials": "SA"
  },
  {
    "id": "corp-usr-spare-lead",
    "name": "Murat Özkan",
    "title": "Yedek Parça Depo Sorumlusu",
    "email": "m.ozkan@tuncmatik.com",
    "departmentId": "dept-spare",
    "roleId": "pk-role-3050",
    "gradeLevel": "L2",
    "isSupervisor": true,
    "avatarInitials": "MÖ"
  },
  {
    "id": "corp-usr-exp-lead",
    "name": "Turgay Yağdoğan",
    "title": "İhracat & Proje Satış Sorumlusu",
    "email": "t.yagdogan@tuncmatik.com",
    "salesRepCode": "CP.0166",
    "departmentId": "dept-export",
    "roleId": "pk-role-3982",
    "gradeLevel": "L2",
    "isSupervisor": true,
    "avatarInitials": "TY"
  },
  {
    "id": "corp-usr-exp-1",
    "name": "Zeynep Karaca",
    "title": "İhracat Operasyon & Proforma Uzmanı",
    "email": "z.karaca@tuncmatik.com",
    "salesRepCode": "CP.0167",
    "departmentId": "dept-export",
    "roleId": "pk-role-3041",
    "gradeLevel": "L3",
    "avatarInitials": "ZK"
  },
  {
    "id": "corp-usr-dealer-1",
    "name": "Mert Kaya",
    "title": "Yetkili Bayi Teknik Servis Sorumlusu",
    "email": "servis@yetkilibayi.com.tr",
    "departmentId": "dept-dealer-srv",
    "roleId": "pk-role-3798",
    "gradeLevel": "L2",
    "isSupervisor": true,
    "avatarInitials": "MK"
  }
];

const USER_TIER_OVERRIDES: Record<string, Partial<User>> = {
  'pk-usr-5425': { isSupervisor: true, gradeLevel: 'L1' },
  'pk-usr-9603': { isSupervisor: true, gradeLevel: 'L1' },
  'pk-usr-6747': { isSupervisor: true, gradeLevel: 'L1' },
  'pk-usr-7709': {
    roleId: 'pk-role-3138',
    title: 'Kurumsal Satış Müdürü',
    gradeLevel: 'L2',
    isSupervisor: true,
  },
  'pk-usr-9500': {
    roleId: 'pk-role-3139',
    title: 'Depo & Lojistik Müdürü',
    gradeLevel: 'L2',
    isSupervisor: true,
  },
  'pk-usr-6883': {
    roleId: 'pk-role-3054',
    title: 'Teknik Servis Müdürü',
    gradeLevel: 'L2',
    isSupervisor: true,
  },
  'pk-usr-9456': {
    roleId: 'pk-role-3039',
    title: 'Finans & Risk Müdürü',
    gradeLevel: 'L2',
    isSupervisor: true,
  },
  'pk-usr-9448': {
    roleId: 'pk-role-3043',
    title: 'Muhasebe Uzmanı',
    gradeLevel: 'L3',
  },
  'pk-usr-7208': {
    departmentId: 'dept-service',
    roleId: 'pk-role-3902',
    title: 'Müşteri Hizmetleri Uzmanı',
  },
};

export const REAL_TUNCMATIK_USERS: User[] = RAW_TUNCMATIK_USERS.map((user) =>
  USER_TIER_OVERRIDES[user.id] ? { ...user, ...USER_TIER_OVERRIDES[user.id] } : user
);

