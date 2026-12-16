import db from '../db/database.js';

function safeJson(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Resolves the current user's DB record and role permissions.
 */
export function resolveUserRole(userId) {
  const user = db.prepare('SELECT id, email, roleId, departmentId FROM users WHERE id = ?').get(userId);
  if (!user) return null;
  const role = db.prepare('SELECT id, name, modulePermissions, fieldPermissions FROM roles WHERE id = ?').get(user.roleId);
  return {
    user,
    roleId: user.roleId,
    permissions: role ? safeJson(role.modulePermissions, {}) : {},
    fieldPermissions: role ? safeJson(role.fieldPermissions, {}) : {},
  };
}

/**
 * Express middleware enforcing module-level RBAC permission (view, create, edit, delete, approve).
 */
export function requirePermission(moduleKey, action = 'view') {
  return (req, res, next) => {
    const authUser = req.user;
    if (!authUser) {
      return res.status(401).json({ ok: false, error: 'NO_TOKEN' });
    }

    const resolved = resolveUserRole(authUser.id);
    if (!resolved) {
      return res.status(401).json({ ok: false, error: 'USER_INACTIVE_OR_MISSING' });
    }

    if (
      resolved.roleId === 'role-admin' ||
      resolved.roleId === 'admin' ||
      authUser.role === 'role-admin' ||
      authUser.role === 'admin'
    ) {
      req.rbac = resolved;
      return next();
    }

    const modPerm = resolved.permissions?.[moduleKey];
    if (!modPerm || modPerm[action] !== true) {
      return res.status(403).json({
        ok: false,
        error: 'FORBIDDEN_INSUFFICIENT_PERMISSION',
        module: moduleKey,
        action,
      });
    }

    req.rbac = resolved;
    return next();
  };
}
