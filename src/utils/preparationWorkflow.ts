import { Department, Role, User } from '../types/crm';
import { getModulePermission } from './permissions';

export const PREPARATION_DEPARTMENT_ID = 'dept-ops';
const PREPARATION_DEPARTMENT_IDS = new Set([
  PREPARATION_DEPARTMENT_ID,
  'dept-logistics',
  'dept-warehouse',
  'dept-service',
]);

export function getPreparationTeamMembers(users: User[], roles: Role[]): User[] {
  const opsMembers = users.filter((user) => {
    const role = roles.find((item) => item.id === user.roleId);
    return (
      PREPARATION_DEPARTMENT_IDS.has(user.departmentId) &&
      getModulePermission(role, 'preparation').edit
    );
  });
  if (opsMembers.length > 0) {
    return opsMembers.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }
  // Fallback: any active user whose role has preparation.edit permission
  return users
    .filter((user) => {
      const role = roles.find((item) => item.id === user.roleId);
      return getModulePermission(role, 'preparation').edit;
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'tr'));
}

export function getPreparationTeamLead(
  users: User[],
  roles: Role[],
  departments: Department[]
): User | undefined {
  const teamMembers = getPreparationTeamMembers(users, roles);
  const teamLeads = teamMembers.filter((user) => {
    const role = roles.find((item) => item.id === user.roleId);
    return getModulePermission(role, 'preparation').approve;
  });
  const departmentLeadId = departments.find(
    (department) => PREPARATION_DEPARTMENT_IDS.has(department.id) && department.supervisorUserId
  )?.supervisorUserId;

  return (
    teamLeads.find((user) => user.id === departmentLeadId) ??
    users.find((user) => user.id === departmentLeadId) ??
    teamLeads[0] ??
    teamMembers[0]
  );
}

export function canManagePreparationAssignment(
  activeUser: User,
  activeRole: Role | undefined,
  teamLeadUserId?: string
): boolean {
  if (!getModulePermission(activeRole, 'preparation').approve) return false;
  if (activeUser.departmentId === 'dept-exec' || activeUser.departmentId === 'dept-mgmt') {
    return true;
  }
  if (!teamLeadUserId || teamLeadUserId === activeUser.id) return true;
  if (PREPARATION_DEPARTMENT_IDS.has(activeUser.departmentId) && activeUser.isSupervisor) {
    return true;
  }
  return false;
}
