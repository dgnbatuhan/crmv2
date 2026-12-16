export type ModuleKey =
  | 'org'
  | 'dashboard'
  | 'opportunities'
  | 'quotes'
  | 'orders'
  | 'customers'
  | 'products'
  | 'warehouse'
  | 'shipment'
  | 'service'
  | 'finance'
  | 'settings';

export type FieldAccess = 'hidden' | 'read' | 'edit';

export type FieldKey =
  | 'unitPrice'
  | 'discount'
  | 'costMargin'
  | 'shippingAddress'
  | 'serialNumbers'
  | 'warrantyTerms'
  | 'invoiceApproval'
  | 'customerFinancials';

export interface ModulePermission {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
}

export interface LookupOption {
  id: string;
  code: string;
  label: string;
  color?: string;
  active: boolean;
}

export type LookupCategoryKey =
  | 'groupTypes'
  | 'jobTypes'
  | 'gradeLevels'
  | 'responsibilityCenters'
  | 'orgStatuses';

export interface LookupCategoryMeta {
  key: LookupCategoryKey;
  title: string;
  description: string;
}

export interface CustomFieldEntry {
  id: string;
  key: string;
  value: string;
}

export interface OrgGroup {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  groupType: string;
  status: string;
  responsibilityCenter: string;
  defaultJobType: string;
  supervisorUserId?: string;
  canViewSubGroups: boolean;
  visibleGroupIds: string[];
  description: string;
  customFields: CustomFieldEntry[];
  sortOrder: number;
}

export interface OrgUser {
  id: string;
  name: string;
  title: string;
  gradeLevel: string;
  isSupervisor: boolean;
  salesRepCode?: string;
  email: string;
  phone?: string;
  groupId: string;
  roleId: string;
  active: boolean;
  avatarInitials: string;
}

export interface OrgRole {
  id: string;
  name: string;
  groupId: string;
  description: string;
  modulePermissions: Record<string, ModulePermission>;
  fieldPermissions: Record<FieldKey, FieldAccess>;
}

export interface OrgState {
  organizationTitle: string;
  groups: OrgGroup[];
  users: OrgUser[];
  roles: OrgRole[];
  lookups: Record<LookupCategoryKey, LookupOption[]>;
  activeUserId: string;
}
