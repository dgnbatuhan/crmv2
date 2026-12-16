import React, { useState } from 'react';
import {
  Check,
  Eye,
  GitBranch,
  Lock,
  Network,
  Pencil,
  Plus,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useCRM } from '../../context/CRMContext';
import { Department, FieldAccess, FieldKey, ModuleId, User } from '../../types/crm';
import {
  FIELD_LABELS,
  getDescendantDepartmentIds,
  getModulePermission,
  MODULE_LABELS,
} from '../../utils/permissions';
import { AccessDeniedBanner, Modal, PageHeader } from '../ui/CorporateUI';

type OrgTab = 'hierarchy' | 'permissions' | 'users';

const ALL_MODULES: ModuleId[] = [
  'kpi',
  'pipeline',
  'opportunities',
  'quotes',
  'orders',
  'customers',
  'products',
  'devices',
  'warehouseTransfer',
  'preparation',
  'shipment',
  'startup',
  'maintenance',
  'invoices',
  'ledgers',
  'automation',
  'audit',
  'org',
  'settings',
  'approvals',
  'calendar',
  'reports',
];

const ALL_FIELDS: FieldKey[] = [
  'unitPrice',
  'discount',
  'costMargin',
  'shippingAddress',
  'serialNumbers',
  'warrantyTerms',
  'invoiceApproval',
  'customerFinancials',
];

export const OrgPermissionsModule: React.FC = () => {
  const {
    state,
    activeUser,
    hasModulePerm,
    notify,
    updateDepartment,
    addDepartment,
    updateRoleModulePerm,
    updateRoleFieldPerm,
    updateUserAssignment,
    addUser,
    updateUser,
    deleteUser,
  } = useCRM();

  const perm = hasModulePerm('org');
  const [tab, setTab] = useState<OrgTab>('hierarchy');
  const [selectedDeptId, setSelectedDeptId] = useState<string>(state.departments[0]?.id ?? '');
  const [selectedRoleId, setSelectedRoleId] = useState<string>(state.roles[2]?.id ?? state.roles[0]?.id ?? '');
  const [addDeptOpen, setAddDeptOpen] = useState(false);

  // User Create / Edit Modal state
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [uName, setUName] = useState('');
  const [uTitle, setUTitle] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uRepCode, setURepCode] = useState('');
  const [uDeptId, setUDeptId] = useState(state.departments[0]?.id ?? 'dept-sales');
  const [uRoleId, setURoleId] = useState(state.roles[2]?.id ?? state.roles[0]?.id ?? 'role-sales');

  const openNewUserModal = () => {
    setEditingUserId(null);
    setUName('');
    setUTitle('');
    setUEmail('');
    setURepCode(`CP.0${170 + state.users.length}`);
    setUDeptId(state.departments[0]?.id ?? 'dept-sales');
    setURoleId(state.roles[2]?.id ?? state.roles[0]?.id ?? 'role-sales');
    setUserModalOpen(true);
  };

  const openEditUserModal = (u: User) => {
    setEditingUserId(u.id);
    setUName(u.name);
    setUTitle(u.title);
    setUEmail(u.email);
    setURepCode(u.salesRepCode ?? '');
    setUDeptId(u.departmentId);
    setURoleId(u.roleId);
    setUserModalOpen(true);
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!uName.trim()) return;
    const parts = uName.trim().split(/\s+/);
    const initials =
      parts.length >= 2
        ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase()
        : uName.trim().slice(0, 2).toUpperCase();
    const existing = editingUserId
      ? state.users.find((x) => x.id === editingUserId)
      : undefined;
    const payload: User = {
      id: editingUserId ?? `usr-${Date.now()}`,
      name: uName.trim(),
      title: uTitle.trim() || 'CRM Kullanıcısı',
      email: uEmail.trim() || `${uName.trim().toLowerCase().replace(/\s+/g, '.')}@tuncmatik.com`,
      salesRepCode: uRepCode.trim() || undefined,
      departmentId: uDeptId,
      roleId: uRoleId,
      gradeLevel: existing?.gradeLevel ?? 'L3',
      isSupervisor: existing?.isSupervisor,
      avatarInitials: initials,
    };
    if (editingUserId) {
      updateUser(payload);
    } else {
      addUser(payload);
    }
    setUserModalOpen(false);
  };

  // Add department state
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [newDeptParent, setNewDeptParent] = useState<string>('dept-exec');
  const [newDeptDesc, setNewDeptDesc] = useState('');

  if (!perm.view) {
    return <AccessDeniedBanner moduleName="Organizasyon & Yetki Yönetimi" />;
  }

  const canEdit = perm.edit;
  const selectedDept =
    state.departments.find((d) => d.id === selectedDeptId) ?? state.departments[0];
  const selectedRole = state.roles.find((r) => r.id === selectedRoleId) ?? state.roles[0];

  const computeEffectiveVisibility = (dept: Department): string[] => {
    const set = new Set<string>([dept.id]);
    if (dept.canViewSubDepartments) {
      for (const sub of getDescendantDepartmentIds(dept.id, state.departments)) {
        set.add(sub);
      }
    }
    for (const id of dept.visibleDepartmentIds) set.add(id);
    return Array.from(set);
  };

  const toggleCrossVisibility = (dept: Department, targetId: string) => {
    if (!canEdit) return;
    const exists = dept.visibleDepartmentIds.includes(targetId);
    const next = exists
      ? dept.visibleDepartmentIds.filter((x) => x !== targetId)
      : [...dept.visibleDepartmentIds, targetId];
    updateDepartment({ ...dept, visibleDepartmentIds: next });
  };

  const handleAddDepartment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeptName.trim() || !newDeptCode.trim()) return;
    const created: Department = {
      id: `dept-${Date.now()}`,
      code: newDeptCode.toUpperCase().slice(0, 4),
      name: newDeptName.trim(),
      parentId: newDeptParent || null,
      canViewSubDepartments: true,
      visibleDepartmentIds: [],
      description: newDeptDesc.trim() || 'Özel tanımlı kurumsal bölüm',
    };
    addDepartment(created);
    setSelectedDeptId(created.id);
    setAddDeptOpen(false);
    setNewDeptName('');
    setNewDeptCode('');
    setNewDeptDesc('');
  };

  // Recursive tree renderer (cycle-safe)
  const renderDeptTree = (
    parentId: string | null,
    depth = 0,
    visited = new Set<string>()
  ): React.ReactNode => {
    const children = state.departments.filter(
      (d) => d.parentId === parentId && !visited.has(d.id)
    );
    return children.map((d) => {
      const nextVisited = new Set(visited);
      nextVisited.add(d.id);
      const isSelected = d.id === selectedDept?.id;
      const userCount = state.users.filter((u) => u.departmentId === d.id).length;
      return (
        <div key={d.id}>
          <button
            onClick={() => setSelectedDeptId(d.id)}
            style={{ paddingLeft: `${12 + depth * 20}px` }}
            className={`w-full flex items-center justify-between pr-3 py-2.5 rounded-md text-left text-xs transition-colors mb-1 border ${
              isSelected
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <GitBranch
                className={`w-3.5 h-3.5 shrink-0 ${
                  isSelected ? 'text-blue-300' : 'text-slate-400'
                }`}
              />
              <span
                className={`font-mono text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                  isSelected ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {d.code}
              </span>
              <span className="font-semibold truncate">{d.name}</span>
            </span>
            <span
              className={`text-[11px] shrink-0 ${
                isSelected ? 'text-slate-300' : 'text-slate-400'
              }`}
            >
              {userCount} kişi
            </span>
          </button>
          {renderDeptTree(d.id, depth + 1, nextVisited)}
        </div>
      );
    });
  };

  return (
    <div>
      <PageHeader
        title="Kullanıcı ve Yetki Yönetimi"
        actions={
          canEdit && tab === 'hierarchy' ? (
            <button
              onClick={() => setAddDeptOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
            >
              <Plus className="w-4 h-4" />
              Yeni Bölüm Ekle
            </button>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 mb-6">
        {[
          { id: 'hierarchy' as OrgTab, label: 'Organizasyon Şeması & Görünürlük Algoritması', icon: Network },
          { id: 'permissions' as OrgTab, label: 'Rol, Modül & Alan Bazlı Yetkiler', icon: Shield },
          { id: 'users' as OrgTab, label: 'Kullanıcı & Bölüm Atamaları', icon: Users },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                active
                  ? 'border-[#0056A4] text-[#0056A4]'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: ORGANIZATION HIERARCHY & VISIBILITY ALGORITHM */}
      {tab === 'hierarchy' && selectedDept && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Org Tree */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Kurumsal Bölüm Hiyerarşisi
            </h2>
            <div>{renderDeptTree(null)}</div>
          </div>

          {/* Right: Algorithm Rules */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-5 shadow-2xs space-y-5 text-xs">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-[#0056A4] bg-blue-50 px-2 py-0.5 rounded">
                    {selectedDept.code}
                  </span>
                  <h3 className="text-base font-bold text-slate-900">{selectedDept.name}</h3>
                </div>
                <p className="text-slate-500 mt-1">{selectedDept.description}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Üst Bölüm (Bağlı Olduğu Birim)
                </label>
                <select
                  disabled={!canEdit}
                  value={selectedDept.parentId ?? ''}
                  onChange={(e) => {
                    const res = updateDepartment({
                      ...selectedDept,
                      parentId: e.target.value || null,
                    });
                    if (!res.ok) notify('error', 'Hiyerarşi Hatası', res.message);
                  }}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white disabled:bg-slate-50"
                >
                  <option value="">(Kök / Üst Yönetim)</option>
                  {(() => {
                    const forbidden = new Set([
                      selectedDept.id,
                      ...getDescendantDepartmentIds(selectedDept.id, state.departments),
                    ]);
                    return state.departments
                      .filter((d) => !forbidden.has(d.id))
                      .map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.code} — {d.name}
                        </option>
                      ));
                  })()}
                </select>
              </div>

              <div className="flex items-end">
                <label className="flex items-center gap-2.5 p-2.5 rounded-md border border-slate-200 bg-slate-50 w-full cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={selectedDept.canViewSubDepartments}
                    onChange={(e) =>
                      updateDepartment({
                        ...selectedDept,
                        canViewSubDepartments: e.target.checked,
                      })
                    }
                    className="rounded border-slate-300"
                  />
                  <div>
                    <div className="font-semibold text-slate-800">
                      Alt Bölümleri Otomatik Gör
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Hiyerarşideki tüm alt birimlerin verilerini miras alır
                    </div>
                  </div>
                </label>
              </div>
            </div>

            {/* Cross-department visibility matrix */}
            <div>
              <div className="font-semibold text-slate-700 mb-2">
                Çapraz Bölüm Görüntüleme İzni
              </div>
              <p className="text-[11px] text-slate-500 mb-3">
                Bu bölümde görevli kullanıcıların hiyerarşi dışında ek olarak hangi bölümlerin
                kayıtlarını görebileceğini seçin:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {state.departments
                  .filter((d) => d.id !== selectedDept.id)
                  .map((target) => {
                    const checked = selectedDept.visibleDepartmentIds.includes(target.id);
                    return (
                      <button
                        key={target.id}
                        type="button"
                        disabled={!canEdit}
                        onClick={() => toggleCrossVisibility(selectedDept, target.id)}
                        className={`flex items-center justify-between px-3 py-2 rounded-md border text-left transition-colors ${
                          checked
                            ? 'bg-blue-50/70 border-blue-200 text-[#0B1F3A]'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        } disabled:opacity-60`}
                      >
                        <span className="flex items-center gap-2">
                          <span className="font-mono text-[10px] font-semibold bg-white border border-slate-200 px-1.5 py-0.5 rounded">
                            {target.code}
                          </span>
                          <span className="font-medium">{target.name}</span>
                        </span>
                        {checked && <Check className="w-4 h-4 text-[#0056A4]" />}
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Supervisors & Staff in Department (Bitrix24 Pattern) */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                Bölüm Süpervizörleri & Kadrosu
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {state.users
                  .filter((u) => u.departmentId === selectedDept.id)
                  .map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center gap-2.5 bg-white border border-slate-200 rounded p-2"
                    >
                      <div className="w-7 h-7 rounded-full bg-[#0B1F3A] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {u.avatarInitials}
                      </div>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                          {u.name}
                          {u.isSupervisor && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-50 text-[#0056A4] text-[9px] font-bold uppercase">
                              Süpervizör
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">{u.gradeLevel}</div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>

            {/* Computed Effective Scope Preview */}
            <div className="bg-slate-900 text-slate-100 rounded-md p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 mb-2">
                Organizasyon Algoritması — Hesaplanan Erişim Kapsamı
              </div>
              <div className="flex flex-wrap gap-1.5">
                {computeEffectiveVisibility(selectedDept).map((vid) => {
                  const d = state.departments.find((x) => x.id === vid);
                  if (!d) return null;
                  return (
                    <span
                      key={vid}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 text-white text-[11px] font-medium"
                    >
                      <span className="font-mono text-blue-300">{d.code}</span>
                      {d.name}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROLE MODULE & FIELD-LEVEL PERMISSIONS */}
      {tab === 'permissions' && selectedRole && (
        <div className="space-y-5">
          {/* Role selector pills */}
          <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-2xs flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 mr-2">Düzenlenecek Rol:</span>
            {state.roles.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedRoleId(r.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                  selectedRole.id === r.id
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {r.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
            {/* Field-Level Permission Matrix */}
            <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">
                  Alan Bazlı Yetkilendirme (Field-Level Security)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Her hassas alan için Gizli, Salt Okunur veya Düzenlenebilir seviyesini anlık
                  olarak değiştirin.
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {ALL_FIELDS.map((fieldKey) => {
                  const meta = FIELD_LABELS[fieldKey];
                  const current = selectedRole.fieldPermissions[fieldKey];
                  return (
                    <div
                      key={fieldKey}
                      className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-slate-900">{meta.label}</div>
                        <div className="text-[11px] text-slate-500">{meta.description}</div>
                      </div>
                      <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 shrink-0">
                        {(
                          [
                            { val: 'hidden', label: 'Gizli', icon: Lock },
                            { val: 'read', label: 'Salt Okunur', icon: Eye },
                            { val: 'edit', label: 'Düzenle', icon: Pencil },
                          ] as { val: FieldAccess; label: string; icon: React.ComponentType<{ className?: string }> }[]
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const isSelected = current === opt.val;
                          const activeCls =
                            opt.val === 'hidden'
                              ? 'bg-red-600 text-white'
                              : opt.val === 'read'
                                ? 'bg-amber-500 text-white'
                                : 'bg-emerald-600 text-white';
                          return (
                            <button
                              key={opt.val}
                              type="button"
                              disabled={!canEdit}
                              onClick={() =>
                                updateRoleFieldPerm(selectedRole.id, fieldKey, opt.val)
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                                isSelected ? activeCls : 'text-slate-600 hover:text-slate-900'
                              } disabled:opacity-60`}
                            >
                              <Icon className="w-3 h-3" />
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Module-Level Permission Matrix */}
            <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
                <h3 className="text-sm font-bold text-slate-900">
                  Modül Bazlı İşlem Yetkileri (RBAC)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Bu rolün hangi ekranları görebileceğini, kayıt açabileceğini ve
                  onaylayabileceğini belirleyin.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/70 border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2.5 px-4">Modül</th>
                      <th className="py-2.5 px-2 text-center">Görüntüle</th>
                      <th className="py-2.5 px-2 text-center">Oluştur</th>
                      <th className="py-2.5 px-2 text-center">Düzenle</th>
                      <th className="py-2.5 px-2 text-center">Onayla</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ALL_MODULES.map((mod) => {
                      const mp = getModulePermission(selectedRole, mod);
                      return (
                        <tr key={mod} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-medium text-slate-800">
                            {MODULE_LABELS[mod]}
                          </td>
                          {(['view', 'create', 'edit', 'approve'] as const).map((k) => (
                            <td key={k} className="py-3 px-2 text-center">
                              <input
                                type="checkbox"
                                disabled={!canEdit}
                                checked={mp[k]}
                                onChange={(e) =>
                                  updateRoleModulePerm(
                                    selectedRole.id,
                                    mod,
                                    k,
                                    e.target.checked
                                  )
                                }
                                className="w-4 h-4 rounded border-slate-300 text-[#0056A4] cursor-pointer disabled:opacity-50"
                              />
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: USER ASSIGNMENTS */}
      {tab === 'users' && (
        <div className="bg-white border border-slate-200 rounded-lg shadow-2xs overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs font-bold text-[#0B1F3A]">
                Sistem Kullanıcıları & Sorumlu Havuzu ({state.users.length} Kişi)
              </div>
              <div className="text-[11px] text-slate-500">
                Buraya eklenen kullanıcılar Teklif, Sipariş, Startup, İş Emri ve Fırsat ekranlarında sorumlu olarak seçilebilir.
              </div>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={openNewUserModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-[#0B1F3A] text-white text-xs font-semibold hover:bg-[#143057]"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Yeni Kullanıcı Ekle
              </button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Kullanıcı</th>
                  <th className="py-3 px-4">Plasiyer / Sorumlu Kodu</th>
                  <th className="py-3 px-4">E-Posta</th>
                  <th className="py-3 px-4">Atandığı Bölüm</th>
                  <th className="py-3 px-4">Yetki Rolü</th>
                  {canEdit && <th className="py-3 px-4 text-right">İşlem</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {state.users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/60">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-full bg-[#0B1F3A] text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                          {u.avatarInitials}
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{u.name}</div>
                          <div className="text-[11px] text-slate-500">{u.title}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] font-semibold text-[#0056A4]">
                      {u.salesRepCode ?? '—'}
                    </td>
                    <td className="py-3.5 px-4 text-slate-600 font-mono text-[11px]">{u.email}</td>
                    <td className="py-3.5 px-4">
                      <select
                        disabled={!canEdit}
                        value={u.departmentId}
                        onChange={(e) =>
                          updateUserAssignment(u.id, e.target.value, u.roleId)
                        }
                        className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-xs disabled:bg-slate-50"
                      >
                        {state.departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.code} — {d.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        disabled={!canEdit}
                        value={u.roleId}
                        onChange={(e) =>
                          updateUserAssignment(u.id, u.departmentId, e.target.value)
                        }
                        className="border border-slate-300 rounded-md px-2.5 py-1.5 bg-white text-xs disabled:bg-slate-50"
                      >
                        {state.roles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    {canEdit && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openEditUserModal(u)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-medium"
                        >
                          <Pencil className="w-3 h-3" />
                          Düzenle
                        </button>
                        {u.id !== activeUser.id && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`${u.name} kullanıcısını silmek istediğinize emin misiniz?`)) {
                                deleteUser(u.id);
                              }
                            }}
                            className="inline-flex items-center p-1 rounded border border-red-200 text-red-600 hover:bg-red-50"
                            title="Kullanıcıyı Sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit User Modal */}
      <Modal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        title={editingUserId ? 'Kullanıcı Profilini Düzenle' : 'Yeni CRM Kullanıcısı Ekle'}
        subtitle="Eklenen kullanıcılar tüm Teklif, Sipariş, Fırsat ve Teknik Servis sorumlu listelerine otomatik dahil edilir"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveUser} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Ad Soyad *</label>
              <input
                type="text"
                required
                placeholder="Örn: Emre Karahan"
                value={uName}
                onChange={(e) => setUName(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Unvan / Görev *</label>
              <input
                type="text"
                required
                placeholder="Örn: Saha Teknik Servis Mühendisi"
                value={uTitle}
                onChange={(e) => setUTitle(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kurumsal E-Posta</label>
              <input
                type="email"
                placeholder="ad.soyad@tuncmatik.com"
                value={uEmail}
                onChange={(e) => setUEmail(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">
                Plasiyer / Sorumlu Kodu
              </label>
              <input
                type="text"
                placeholder="Örn: CP.0185 veya TS.008"
                value={uRepCode}
                onChange={(e) => setURepCode(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 mb-1">Departman *</label>
              <select
                value={uDeptId}
                onChange={(e) => setUDeptId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {state.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Yetki Rolü *</label>
              <select
                value={uRoleId}
                onChange={(e) => setURoleId(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {state.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setUserModalOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              {editingUserId ? 'Değişiklikleri Kaydet' : 'Kullanıcıyı Ekle'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Department Modal */}
      <Modal
        open={addDeptOpen}
        onClose={() => setAddDeptOpen(false)}
        title="Yeni Kurumsal Bölüm Ekle"
        subtitle="Organizasyon ağacına yeni bir birim ekleyin"
      >
        <form onSubmit={handleAddDepartment} className="space-y-4 text-xs">
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block font-medium text-slate-700 mb-1">Bölüm Adı</label>
              <input
                type="text"
                required
                placeholder="Örn: İhracat & Uluslararası Satış"
                value={newDeptName}
                onChange={(e) => setNewDeptName(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-700 mb-1">Kısa Kod</label>
              <input
                type="text"
                required
                maxLength={4}
                placeholder="İHR"
                value={newDeptCode}
                onChange={(e) => setNewDeptCode(e.target.value)}
                className="w-full border border-slate-300 rounded-md px-3 py-2 uppercase font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Üst Bölüm</label>
            <select
              value={newDeptParent}
              onChange={(e) => setNewDeptParent(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              <option value="">(Kök Bölüm)</option>
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 mb-1">Açıklama</label>
            <input
              type="text"
              value={newDeptDesc}
              onChange={(e) => setNewDeptDesc(e.target.value)}
              placeholder="Bölüm sorumluluk kapsamı..."
              className="w-full border border-slate-300 rounded-md px-3 py-2"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAddDeptOpen(false)}
              className="px-3.5 py-2 rounded-md border border-slate-200 text-slate-600 font-medium"
            >
              İptal
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-md bg-[#0B1F3A] text-white font-semibold hover:bg-[#143057]"
            >
              Bölümü Ekle
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
