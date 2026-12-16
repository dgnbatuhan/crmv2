import { CurrencyCode, MikroWarehouse } from '../services/mikroErpAdapter';

export type ModuleId =
  | 'kpi'
  | 'pipeline'
  | 'opportunities'
  | 'quotes'
  | 'orders'
  | 'customers'
  | 'products'
  | 'devices'
  | 'warehouseTransfer'
  | 'preparation'
  | 'shipment'
  | 'startup'
  | 'maintenance'
  | 'invoices'
  | 'ledgers'
  | 'automation'
  | 'audit'
  | 'settings'
  | 'org'
  | 'approvals'
  | 'calendar'
  | 'reports'
  | 'agent-monitor';

export type FieldKey =
  | 'unitPrice'
  | 'discount'
  | 'costMargin'
  | 'shippingAddress'
  | 'serialNumbers'
  | 'warrantyTerms'
  | 'invoiceApproval'
  | 'customerFinancials';

export type FieldAccess = 'hidden' | 'read' | 'edit';

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
}

export interface ToastMessage {
  id: string;
  kind: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface ActorAttribution {
  id: string;
  name: string;
  departmentCode: string;
  initials: string;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  supervisorUserId?: string;
  canViewSubDepartments: boolean;
  visibleDepartmentIds: string[];
  description: string;
}

export interface Role {
  id: string;
  name: string;
  departmentId: string;
  description: string;
  modulePermissions: Partial<Record<ModuleId, ModulePermission>>;
  fieldPermissions: Record<FieldKey, FieldAccess>;
}

export interface ApprovalHistoryEntry {
  decision: 'approved' | 'rejected';
  reason: string;
  reviewerId: string;
  reviewerName: string;
  decidedAt: string;
}

export interface User {
  id: string;
  name: string;
  title: string;
  gradeLevel: string;
  isSupervisor?: boolean;
  salesRepCode?: string;
  email: string;
  departmentId: string;
  roleId: string;
  avatarInitials: string;
}

export interface PorkodSelectOption {
  value: string;
  label: string;
}

export interface ShippingAddress {
  id: string;
  label: string;
  city: string;
  district: string;
  fullAddress: string;
  contactName: string;
  contactPhone: string;
}

export interface Customer {
  id: string;
  code: string; // Mikro Cari Kodu (M1.xxxxxx)
  accountingCode: string; // 120.01.01...
  name: string;
  connectionType: 'Müşteri' | 'Bayi' | 'Dağıtıcı' | 'Son Kullanıcı';
  customerGroup: 'KURUMSAL' | 'BAYİ' | 'GES' | 'VERİ MERKEZİ';
  salesRepCode: string;
  responsibilityCenter: string;
  eInvoiceType: 'Ticari Fatura' | 'Temel Fatura';
  billingAddress: string;
  taxOffice: string;
  taxNumber: string;
  sector: string;
  phone: string;
  email: string;
  creditLimit: number;
  balance: number;
  porkodCreditDataAvailable?: boolean;
  porkodRecordIncomplete?: boolean;
  ownerDepartmentId: string;
  addresses: ShippingAddress[];
  customFieldValues?: Record<string, string | number | boolean>;
}

export interface Product {
  id: string;
  sku: string; // TSKxxxx
  name: string;
  brand: string;
  category: 'Online UPS' | 'Endüstriyel UPS' | 'Akü Grubu' | 'Solar İnvertör' | 'Regülatör';
  powerRating: string;
  priceListName: string;
  listPrice: number;
  costPrice: number;
  vatRate: number;
  stockQty: number;
  warehouseStock: Partial<Record<MikroWarehouse, number>>;
  defaultWarrantyMonths: number;
  maxDiscountPercent: number;
  porkodCostDataAvailable?: boolean;
  porkodPolicyDataAvailable?: boolean;
  porkodWarehouseDataAvailable?: boolean;
}

export interface OrderLineItem {
  id: string;
  porkodSatirId?: string;
  lineType?: 'Stok' | 'Hizmet' | 'Masraf';
  productId: string;
  quantity: number;
  deliveredQty?: number;
  currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
  exchangeRate?: number; // TL rate per 1 unit of currency (1 for TRY)
  unitPrice: number; // Price in `currency` (or TRY if currency omitted)
  discountPercent: number;
  discount2Percent?: number;
  vatRate: number;
  serialNumbers: string[];
}

// --- PORKOD: FIRSATLAR ---
export interface Opportunity {
  id: string;
  code: string; // FRS-2026-xxx
  title: string;
  customerId: string;
  ownerDepartmentId?: string;
  source: 'Web / Portal' | 'Saha Ziyareti' | 'Bayi Yönlendirme' | 'Mevcut Müşteri' | 'İhale / Kurumsal';
  sectorGroup: string;
  valueRange: '5.000 - 10.000 USD' | '10.000 - 25.000 USD' | '25.000 - 50.000 USD' | '50.000 - 100.000 USD' | '100.000 USD +';
  estimatedAmountTRY: number;
  ownerName: string;
  projectCode: string;
  status: 'Açık' | 'Teklife Çevrildi' | 'Kazanıldı' | 'Kaybedildi';
  createdAt: string;
  notes: string;
}

// --- PORKOD: CİHAZ SİCİL & GARANTİ KARTI ---
export interface DeviceRecord {
  id: string;
  serialNo: string;
  productId: string;
  customerId: string;
  ownerDepartmentId?: string;
  shippingAddressId: string;
  warehouse: MikroWarehouse;
  warrantyStartDate: string;
  warrantyEndDate: string;
  noWarranty?: boolean;
  linkedInvoiceNo?: string;
  linkedWaybillNo?: string;
  projectCode: string;
  responsibilityCenter: string;
  notes: string;
  customFieldValues?: Record<string, string | number | boolean>;
}

// --- PORKOD: DEPOLAR ARASI SEVK ---
export interface WarehouseTransfer {
  id: string;
  transferNo: string; // DAS-2026-xxx
  date: string;
  sourceWarehouse: MikroWarehouse;
  targetWarehouse: MikroWarehouse;
  productId: string;
  quantity: number;
  responsibleName: string;
  ownerDepartmentId?: string;
  notes: string;
}

// --- PORKOD: TEKNİK SERVİS ALT SEKMELER ---
export interface ServicePartLine {
  id: string;
  lineType: 'Stok' | 'Hizmet' | 'İşçilik';
  productId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  status: 'Kullanıldı' | 'Talep Edildi' | 'Garanti Kapsamında';
  stockDeducted?: boolean;
}

export interface ServiceActionLog {
  id: string;
  status: string;
  staffName: string;
  date: string;
  actionText: string;
}

// --- PORKOD / MIKRO ERP: VERİLEN TEKLİFLER ---
export type QuoteStatus =
  | 'Hazırlanıyor'
  | 'Onay Bekliyor'
  | 'Onaylandı'
  | 'Siparişe Çevrildi'
  | 'İptal Edildi';

export interface SalesQuote {
  id: string;
  quoteNo: string; // TKL2026-xxx
  opportunityId?: string;
  createdByUserId?: string;
  porkodSeri?: string;
  porkodSira?: string;
  porkodId?: string;
  revisionNo: number;
  customerId: string;
  shippingAddressId: string;
  billingAddressId?: string;
  billingAddressText?: string;
  contactCode?: string;
  contactName?: string;
  ownerDepartmentId: string;
  salesRepCode: string;
  salesRepName?: string;
  responsibilityCenter: string;
  projectCode: string;
  opportunityRef?: string;
  documentNo?: string;
  documentDate?: string;
  startDate?: string;
  closingReason?: string;
  porkodLocked?: boolean;
  currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
  exchangeRate?: number;
  deviceSerialNo?: string;
  deviceModel?: string;
  customerTrackingNo?: string;
  deliveryType?: string;
  paymentPlanDays?: number;
  issueDate: string;
  validUntil: string;
  status: QuoteStatus;
  items: OrderLineItem[];
  notes: string;
  porkodDirty?: boolean;
  porkodWriteError?: string;
  porkodDataWarnings?: string[];
  approvalReason?: string;
  approvalNote?: string;
  approvalApproved?: boolean;
  approvalHistory?: ApprovalHistoryEntry[];
  customFieldValues?: Record<string, string | number | boolean>;
}

// --- PORKOD / MIKRO ERP: ALINAN SİPARİŞLER ---
export type SalesOrderStatus =
  | 'Hazırlanıyor'
  | 'Onay Bekliyor'
  | 'Onaylandı'
  | 'Kısmi Sevk Edildi'
  | 'Sevk Edildi'
  | 'İptal Edildi';

export interface SalesOrder {
  id: string;
  orderNo: string; // SIP2026-xxx
  createdByUserId?: string;
  porkodSeri?: string;
  porkodSira?: string;
  porkodId?: string;
  quoteRef?: string;
  orderType: 'Normal' | 'Konsinye' | 'İhracat';
  warehouse: MikroWarehouse;
  currency?: 'TRY' | 'USD' | 'EUR' | 'GBP';
  exchangeRate?: number;
  deviceSerialNo?: string;
  deviceModel?: string;
  customerTrackingNo?: string;
  deliveryType?: string;
  paymentPlanDays?: number;
  customerId: string;
  shippingAddressId: string;
  billingAddressId?: string;
  billingAddressText?: string;
  contactCode?: string;
  contactName?: string;
  ownerDepartmentId: string;
  salesRepCode: string;
  salesRepName?: string;
  responsibilityCenter: string;
  projectCode: string;
  documentNo?: string;
  documentDate?: string;
  exportCode?: string;
  exportDeliveryType?: string;
  orderSource?: string;
  orderSourceDocNo?: string;
  orderGroupNo?: string;
  orderDate: string;
  deliveryDate: string;
  status: SalesOrderStatus;
  items: OrderLineItem[];
  notes: string;
  porkodDirty?: boolean;
  porkodWriteError?: string;
  porkodDataWarnings?: string[];
  approvalReason?: string;
  approvalNote?: string;
  approvalApproved?: boolean;
  approvalHistory?: ApprovalHistoryEntry[];
  customFieldValues?: Record<string, string | number | boolean>;
}

// --- OPERASYON FORMLARI ---
export type PrepStatus = 'Planlandı' | 'Hazırlanıyor' | 'Kalite Kontrolde' | 'Sevke Hazır';

export interface PreparationForm {
  id: string;
  formNo: string;
  orderRef?: string;
  orderType?: 'Normal' | 'Konsinye' | 'İhracat';
  projectCode: string;
  responsibilityCenter: string;
  salesRepCode: string;
  sourceWarehouse: MikroWarehouse;
  targetWarehouse: MikroWarehouse;
  customerId: string;
  shippingAddressId: string;
  ownerDepartmentId: string;
  assignedTo: string;
  teamLeadUserId?: string;
  assignedToUserId?: string;
  assignedByUserId?: string;
  assignedAt?: string;
  customizationNotes?: string;
  createdAt: string;
  targetDate: string;
  status: PrepStatus;
  items: OrderLineItem[];
  qcChecklist: {
    physicalCheck: boolean;
    batteryTest: boolean;
    firmwareUpdated: boolean;
    accessoriesComplete: boolean;
    packagingVerified: boolean;
  };
  notes: string;
}

export type ShipmentStatus = 'Sevk Bekliyor' | 'Yolda' | 'Teslim Edildi';

export interface ShipmentRecord {
  id: string;
  shipmentNo: string;
  preparationFormId?: string;
  orderRef?: string;
  sourceWarehouse: MikroWarehouse;
  shipmentType: 'Normal' | 'Konsinye' | 'İhracat';
  customerId: string;
  shippingAddressId: string;
  ownerDepartmentId: string;
  waybillNo: string;
  carrier: string;
  vehiclePlate: string;
  dispatchDate: string;
  deliveredDate?: string;
  status: ShipmentStatus;
  stockDeducted?: boolean;
  items: OrderLineItem[];
  notes: string;
}

export type StartupStatus =
  | 'İlk Kayıt'
  | 'Planlandı'
  | 'Sahada'
  | 'TEKLİF VERİLECEK'
  | 'YEDEK PARÇA BEKLİYOR'
  | 'KARGO İÇİN PAKETLEME'
  | 'ARIZA TAMAMLANDI'
  | 'BAKIM YAPILDI'
  | 'ÜRÜN TESLİM HAZIR'
  | 'AKÜ DEĞİŞİMİ TAMAMLANDI'
  | 'Tamamlandı';

export type ServiceWorkOrderType =
  | 'DEVREYE ALMA'
  | 'ÜRÜN HAZIRLIK'
  | 'BAKIM'
  | 'ARIZA'
  | 'AKÜ DEĞİŞİMİ'
  | 'KEŞİF'
  | 'MONTAJ / DE-MONTAJ'
  | 'BAYİ SEVK'
  | 'YAZILIM GÜNCELLEME'
  | 'İÇ SERVİS'
  | 'TEKNİK SERVİS'
  | 'CİHAZ DEPOSU';

export interface StartupForm {
  id: string;
  startupNo: string;
  serviceType?: ServiceWorkOrderType;
  shipmentId?: string;
  requestSource?: 'İç Operasyon' | 'Dış Portal (Müşteri/Bayi)';
  externalCustomerName?: string;
  externalAddressText?: string;
  externalContactPhone?: string;
  externalContactEmail?: string;
  externalTaxNumber?: string;
  deviceModel?: string;
  siteReadyChecklist?: {
    powerPanelReady: boolean;
    groundingReady: boolean;
    cablingCompleted: boolean;
  };
  serviceMovement: 'Yerinde Teknik Servis' | 'Teknik Serviste Servis';
  customerId?: string;
  shippingAddressId?: string;
  ownerDepartmentId: string;
  engineerName: string;
  commissionDate: string;
  warrantyEndDate: string;
  status: StartupStatus;
  devicesRegistered?: boolean;
  serialNumbers: string[];
  measurements: {
    inputVoltageV: number;
    outputVoltageV: number;
    inputR?: number;
    inputS?: number;
    inputT?: number;
    outputR?: number;
    outputS?: number;
    outputT?: number;
    inputNeutralGroundV?: number;
    frequencyHz: number;
    loadPercent: number;
    batteryVoltageV: number;
    batteryBrand?: string;
    batteryAh?: number;
    batteryCount?: number;
    ambientTempC: number;
    groundingOk: boolean;
  };
  measurementsAvailable?: boolean;
  travelKm?: number;
  travelFeeTRY?: number;
  travelBranch?: string;
  extraFeeTRY?: number;
  hakedisPaid?: boolean;
  serviceActions?: ServiceActionLog[];
  serviceParts?: ServicePartLine[];
  customerSignatory: string;
  notes: string;
  customFieldValues?: Record<string, string | number | boolean>;
}

export type MaintenanceQuoteStatus = 'Taslak' | 'Gönderildi' | 'Onaylandı' | 'Faturalandı';
export type MaintenanceQuoteType = 'Planlı Bakım' | 'Garanti Uzatma' | 'Bakım + Garanti Uzatma';
export type SlaTier = 'Silver' | 'Gold' | 'Platinum 7/24';

export interface ServiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
  vatRate: number;
}

export interface MaintenanceQuote {
  id: string;
  quoteNo: string; // BKM2026-xxx
  startupFormId?: string;
  customerId: string;
  ownerDepartmentId: string;
  type: MaintenanceQuoteType;
  slaTier: SlaTier;
  autoRenew: boolean;
  extensionYears: number;
  warrantyExtended?: boolean;
  maintenanceIntervalMonths: number;
  nextMaintenanceDate: string;
  validUntil: string;
  status: MaintenanceQuoteStatus;
  items: ServiceLineItem[];
  notes: string;
  customFieldValues?: Record<string, string | number | boolean>;
}

export type InvoiceStatus = 'Taslak' | 'Onaylandı' | 'Kısmi Ödendi' | 'Ödendi';

export interface Invoice {
  id: string;
  invoiceNo: string; // TME2026...
  invoiceType: 'Toptan' | 'Perakende' | 'Hizmet Faturası';
  eInvoice: boolean;
  eInvoiceType: 'Ticari Fatura' | 'Temel Fatura';
  responsibilityCenter: string;
  sourceType: 'Sevkiyat' | 'Bakım / Garanti';
  sourceRef: string;
  customerId: string;
  ownerDepartmentId: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  subTotal: number;
  discountTotal: number;
  vatTotal: number;
  grandTotal: number;
  paidAmount: number;
  postedReceivableTRY?: number;
  notes: string;
}

// --- BITRIX24: TIMELINE & AUTOMATION ROBOTS ---
export type PipelineStageId =
  | 'quote'
  | 'order'
  | 'preparation'
  | 'shipment'
  | 'startup'
  | 'maintenance'
  | 'invoice';

export interface TimelineEntry {
  id: string;
  entityId: string;
  automationKey?: string;
  type: 'comment' | 'task' | 'system' | 'call';
  authorName: string;
  authorInitials: string;
  content: string;
  dueDate?: string;
  assignedToUserId?: string;
  completed?: boolean;
  createdAt: string;
}

export interface AutomationRule {
  id: string;
  stage: PipelineStageId;
  kind: 'trigger' | 'robot';
  title: string;
  timing: string;
  targetRole: string;
  enabled: boolean;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  departmentCode: string;
  module: string;
  action: string;
  entityRef: string;
  details: string;
}

export interface CustomStage {
  id: string;
  label: string;
  color: string;
  borderTop: string;
}

export interface CustomProcessItem {
  id: string;
  stageId: string;
  docNo: string;
  title: string;
  customerId: string;
  ownerName: string;
  amountTRY: number;
  status: string;
  dueDate: string;
  notes: string;
}

export interface CustomFieldDef {
  id: string;
  table:
    | 'Verilen Teklifler'
    | 'Alınan Siparişler'
    | 'Cariler'
    | 'Cihazlar'
    | 'Teknik Servis İş Emri'
    | 'Sözleşmeler';
  fieldKey: string;
  label: string;
  type: 'TextBox' | 'Number' | 'Date' | 'SelectBox' | 'CheckBox';
  options?: string[];
  required: boolean;
  active: boolean;
}

export type DocumentTemplateCode =
  | 'quote_tr'
  | 'quote_en'
  | 'order_cargo'
  | 'shipment_waybill'
  | 'startup_report'
  | 'invoice_official';

export interface DocumentTemplateConfig {
  id: string;
  code: DocumentTemplateCode;
  name: string;
  headerTitle: string;
  termsText: string;
  bankInfo: string;
  footerNote: string;
  showMultiCurrency: boolean;
}

export interface SystemSettings {
  exchangeRates: { USD: number; EUR: number; GBP: number };
  defaultVatRate: number;
  defaultPaymentDays: number;
  defaultWarehouse: MikroWarehouse;
  seriesPrefixes: {
    quote: string;
    order: string;
    preparation: string;
    shipment: string;
    startup: string;
    maintenance: string;
    invoice: string;
  };
  customFields: CustomFieldDef[];
  templates: DocumentTemplateConfig[];
  porkodWriteEnabled?: boolean;
}

export interface CRMState {
  activeUserId: string;
  activeRoleOverrideId?: string;
  activeCompanyId: string;
  displayCurrency: CurrencyCode;
  displayCurrencyByUser?: Record<string, CurrencyCode>;
  lastMikroSyncAt: string;
  systemSettings?: SystemSettings;
  departments: Department[];
  roles: Role[];
  users: User[];
  customers: Customer[];
  products: Product[];
  opportunities: Opportunity[];
  devices: DeviceRecord[];
  warehouseTransfers: WarehouseTransfer[];
  quotes: SalesQuote[];
  orders: SalesOrder[];
  preparations: PreparationForm[];
  shipments: ShipmentRecord[];
  startups: StartupForm[];
  maintenanceQuotes: MaintenanceQuote[];
  invoices: Invoice[];
  timeline: TimelineEntry[];
  readNotificationsByUser?: Record<string, Record<string, string>>;
  automationRules: AutomationRule[];
  auditLogs: AuditLogEntry[];
  customStages: CustomStage[];
  customProcesses: CustomProcessItem[];
}
