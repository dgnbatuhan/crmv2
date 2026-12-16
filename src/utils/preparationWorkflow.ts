import { Department, Role, User } from '../types/crm';
import { getModulePermission } from './permissions';

export const PREPARATION_DEPARTMENT_ID = 'dept-ops';

export function getPreparationTeamMembers(users: User[], roles: Role[]): User[] {
  const opsMembers = users.filter((user) => {
    const role = roles.find((item) => item.id === user.roleId);
    return (
      (user.departmentId === PREPARATION_DEPARTMENT_ID || user.departmentId === 'dept-logistics') &&
      getModulePermission(role, 'preparation').edit
    );
  });
  return opsMembers.sort((a, b) => a.name.localeCompare(b.name, 'tr'));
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
    (department) => department.id === PREPARATION_DEPARTMENT_ID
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
  if (activeUser.departmentId === 'dept-exec') return true;
  if (!teamLeadUserId || teamLeadUserId === activeUser.id) return true;
  // When simulating or acting as an Operations / Preparation supervisor role in dept-ops
  if (activeUser.departmentId === PREPARATION_DEPARTMENT_ID && activeUser.isSupervisor) {
    return true;
  }
  return false;
}
