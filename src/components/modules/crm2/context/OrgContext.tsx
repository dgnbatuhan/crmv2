import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INITIAL_ORG_STATE } from './data/seedOrgData';
import {
  FieldAccess,
  FieldKey,
  LookupCategoryKey,
  LookupOption,
  ModulePermission,
  OrgGroup,
  OrgRole,
  OrgState,
  OrgUser,
} from './types/org';

const STORAGE_KEY = 'crm2_org_state_v1';

export function getDescendantGroupIds(groupId: string, groups: OrgGroup[]): string[] {
  const result: string[] = [];
  const queue = [groupId];
  const visited = new Set<string>([groupId]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const g of groups) {
      if (g.parentId === current && !visited.has(g.id)) {
        visited.add(g.id);
        result.push(g.id);
        queue.push(g.id);
      }
    }
  }
  return result;
}

export function getGroupPath(groupId: string, groups: OrgGroup[]): OrgGroup[] {
  const path: OrgGroup[] = [];
  let current = groups.find((g) => g.id === groupId);
  const guard = new Set<string>();
  while (current && !guard.has(current.id)) {
    guard.add(current.id);
    path.unshift(current);
    current = current.parentId ? groups.find((g) => g.id === current!.parentId) : undefined;
  }
  return path;
}

interface OrgContextValue {
  state: OrgState;
  activeUser: OrgUser;
  activeGroup: OrgGroup | undefined;
  activeRole: OrgRole | undefined;
  setActiveUserId: (id: string) => void;
  setOrganizationTitle: (title: string) => void;
  addGroup: (group: Omit<OrgGroup, 'id' | 'sortOrder'>) => OrgGroup;
  updateGroup: (group: OrgGroup) => void;
  deleteGroup: (groupId: string) => { ok: boolean; reason?: string };
  addUser: (user: Omit<OrgUser, 'id' | 'avatarInitials'>) => OrgUser;
  updateUser: (user: OrgUser) => void;
  deleteUser: (userId: string) => void;
  addRole: (name: string, groupId: string, description: string) => OrgRole;
  updateRoleModulePerm: (
    roleId: string,
    moduleKey: string,
    permKey: keyof ModulePermission,
    value: boolean
  ) => void;
  updateRoleFieldPerm: (roleId: string, fieldKey: FieldKey, access: FieldAccess) => void;
  addLookupOption: (category: LookupCategoryKey, option: Omit<LookupOption, 'id'>) => void;
  updateLookupOption: (category: LookupCategoryKey, option: LookupOption) => void;
  deleteLookupOption: (category: LookupCategoryKey, optionId: string) => void;
  exportStateJson: () => string;
  importStateJson: (json: string) => { ok: boolean; error?: string };
  resetToDefaults: () => void;
}

const OrgContext = createContext<OrgContextValue | null>(null);

function loadInitialState(): OrgState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_ORG_STATE;
    const parsed = JSON.parse(raw) as Partial<OrgState>;
    if (!Array.isArray(parsed.groups) || !Array.isArray(parsed.users) || !Array.isArray(parsed.roles)) {
      return INITIAL_ORG_STATE;
    }
    return {
      ...INITIAL_ORG_STATE,
      ...parsed,
      lookups: {
        ...INITIAL_ORG_STATE.lookups,
        ...(parsed.lookups ?? {}),
      },
    };
  } catch {
    return INITIAL_ORG_STATE;
  }
}

function makeInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const OrgProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<OrgState>(loadInitialState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota errors
    }
  }, [state]);

  const activeUser = useMemo(
    () => state.users.find((u) => u.id === state.activeUserId) ?? state.users[0],
    [state.users, state.activeUserId]
  );

  const activeGroup = useMemo(
    () => state.groups.find((g) => g.id === activeUser?.groupId),
    [state.groups, activeUser]
  );

  const activeRole = useMemo(
    () => state.roles.find((r) => r.id === activeUser?.roleId),
    [state.roles, activeUser]
  );

  const setActiveUserId = (id: string) => {
    setState((prev) => ({ ...prev, activeUserId: id }));
  };

  const setOrganizationTitle = (title: string) => {
    setState((prev) => ({ ...prev, organizationTitle: title }));
  };

  const addGroup = (input: Omit<OrgGroup, 'id' | 'sortOrder'>): OrgGroup => {
    const siblings = state.groups.filter((g) => g.parentId === input.parentId);
    const created: OrgGroup = {
      ...input,
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sortOrder: siblings.length + 1,
    };
    setState((prev) => ({
      ...prev,
      groups: [...prev.groups, created],
    }));
    return created;
  };

  const updateGroup = (updated: OrgGroup) => {
    setState((prev) => {
      const descendants = new Set(getDescendantGroupIds(updated.id, prev.groups));
      const safeParentId =
        updated.parentId === updated.id || (updated.parentId && descendants.has(updated.parentId))
          ? prev.groups.find((g) => g.id === updated.id)?.parentId ?? null
          : updated.parentId;
      return {
        ...prev,
        groups: prev.groups.map((g) =>
          g.id === updated.id ? { ...updated, parentId: safeParentId } : g
        ),
      };
    });
  };

  const deleteGroup = (groupId: string): { ok: boolean; reason?: string } => {
    const hasChildren = state.groups.some((g) => g.parentId === groupId);
    if (hasChildren) {
      return {
        ok: false,
        reason: 'Bu grubun altında alt gruplar bulunuyor. Önce alt grupları taşıyın veya silin.',
      };
    }
    const hasUsers = state.users.some((u) => u.groupId === groupId);
    if (hasUsers) {
      return {
        ok: false,
        reason: 'Bu gruba bağlı kullanıcılar var. Önce kullanıcıları başka bir gruba aktarın.',
      };
    }
    setState((prev) => ({
      ...prev,
      groups: prev.groups
        .filter((g) => g.id !== groupId)
        .map((g) => ({
          ...g,
          visibleGroupIds: g.visibleGroupIds.filter((vid) => vid !== groupId),
        })),
    }));
    return { ok: true };
  };

  const addUser = (input: Omit<OrgUser, 'id' | 'avatarInitials'>): OrgUser => {
    const created: OrgUser = {
      ...input,
      id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      avatarInitials: makeInitials(input.name),
    };
    setState((prev) => ({ ...prev, users: [...prev.users, created] }));
    return created;
  };

  const updateUser = (updated: OrgUser) => {
    setState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === updated.id ? { ...updated, avatarInitials: makeInitials(updated.name) } : u
      ),
    }));
  };

  const deleteUser = (userId: string) => {
    setState((prev) => {
      if (prev.users.length <= 1) return prev;
      const remaining = prev.users.filter((u) => u.id !== userId);
      return {
        ...prev,
        users: remaining,
        activeUserId: prev.activeUserId === userId ? remaining[0].id : prev.activeUserId,
        groups: prev.groups.map((g) =>
          g.supervisorUserId === userId ? { ...g, supervisorUserId: undefined } : g
        ),
      };
    });
  };

  const addRole = (name: string, groupId: string, description: string): OrgRole => {
    const baseRole = state.roles[state.roles.length - 1] ?? INITIAL_ORG_STATE.roles[1];
    const created: OrgRole = {
      id: `role-${Date.now()}`,
      name: name.trim(),
      groupId,
      description: description.trim() || 'Özel tanımlı rol',
      modulePermissions: JSON.parse(JSON.stringify(baseRole.modulePermissions)),
      fieldPermissions: JSON.parse(JSON.stringify(baseRole.fieldPermissions)),
    };
    setState((prev) => ({ ...prev, roles: [...prev.roles, created] }));
    return created;
  };

  const updateRoleModulePerm = (
    roleId: string,
    moduleKey: string,
    permKey: keyof ModulePermission,
    value: boolean
  ) => {
    setState((prev) => ({
      ...prev,
      roles: prev.roles.map((r) => {
        if (r.id !== roleId) return r;
        const current = r.modulePermissions[moduleKey as any];
        const nextPerm = { ...current, [permKey]: value };
        if (permKey === 'view' && !value) {
          nextPerm.create = false;
          nextPerm.edit = false;
          nextPerm.approve = false;
        }
        if (permKey !== 'view' && value) {
          nextPerm.view = true;
        }
        return {
          ...r,
          modulePermissions: { ...r.modulePermissions, [moduleKey as any]: nextPerm },
        };
      }),
    }));
  };

  const updateRoleFieldPerm = (roleId: string, fieldKey: FieldKey, access: FieldAccess) => {
    setState((prev) => ({
      ...prev,
      roles: prev.roles.map((r) =>
        r.id === roleId
          ? { ...r, fieldPermissions: { ...r.fieldPermissions, [fieldKey]: access } }
          : r
      ),
    }));
  };

  const addLookupOption = (category: LookupCategoryKey, option: Omit<LookupOption, 'id'>) => {
    const created: LookupOption = {
      ...option,
      id: `opt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    };
    setState((prev) => ({
      ...prev,
      lookups: {
        ...prev.lookups,
        [category]: [...prev.lookups[category], created],
      },
    }));
  };

  const updateLookupOption = (category: LookupCategoryKey, option: LookupOption) => {
    setState((prev) => ({
      ...prev,
      lookups: {
        ...prev.lookups,
        [category]: prev.lookups[category].map((item) =>
          item.id === option.id ? option : item
        ),
      },
    }));
  };

  const deleteLookupOption = (category: LookupCategoryKey, optionId: string) => {
    setState((prev) => ({
      ...prev,
      lookups: {
        ...prev.lookups,
        [category]: prev.lookups[category].filter((item) => item.id !== optionId),
      },
    }));
  };

  const exportStateJson = () => JSON.stringify(state, null, 2);

  const importStateJson = (json: string): { ok: boolean; error?: string } => {
    try {
      const parsed = JSON.parse(json) as OrgState;
      if (!Array.isArray(parsed.groups) || !Array.isArray(parsed.users) || !parsed.lookups) {
        return { ok: false, error: 'Geçersiz CRM2 veri formatı.' };
      }
      setState(parsed);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'JSON okunamadı.' };
    }
  };

  const resetToDefaults = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_ORG_STATE);
  };

  return (
    <OrgContext.Provider
      value={{
        state,
        activeUser,
        activeGroup,
        activeRole,
        setActiveUserId,
        setOrganizationTitle,
        addGroup,
        updateGroup,
        deleteGroup,
        addUser,
        updateUser,
        deleteUser,
        addRole,
        updateRoleModulePerm,
        updateRoleFieldPerm,
        addLookupOption,
        updateLookupOption,
        deleteLookupOption,
        exportStateJson,
        importStateJson,
        resetToDefaults,
      }}
    >
      {children}
    </OrgContext.Provider>
  );
};

export function useOrg(): OrgContextValue {
  const ctx = useContext(OrgContext);
  if (!ctx) throw new Error('useOrg must be used within OrgProvider');
  return ctx;
}
