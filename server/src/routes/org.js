import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import db from '../db/database.js';

const router = Router();
router.use(authenticateToken);

function safeJson(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

function sanitizeUser(u) {
  if (!u) return null;
  const { passwordHash: _pw, ...rest } = u;
  return { ...rest, isSupervisor: Boolean(rest.isSupervisor) };
}

// --- DEPARTMENTS ---
router.get('/departments', (_req, res) => {
  const rows = db.prepare('SELECT * FROM departments ORDER BY name ASC').all();
  res.json({
    ok: true,
    data: rows.map(d => ({
      ...d,
      canViewSubDepartments: Boolean(d.canViewSubDepartments),
      visibleDepartmentIds: safeJson(d.visibleDepartmentIds, []),
    })),
  });
});

router.post('/departments', requirePermission('org', 'create'), (req, res) => {
  try {
    const { id, name, code, description, supervisorUserId, parentId, canViewSubDepartments, visibleDepartmentIds } = req.body || {};
    if (!name || !code) return res.status(400).json({ ok: false, error: 'name ve code gerekli' });
    const deptId = id || `dept-${Date.now()}`;
    db.prepare(
      'INSERT INTO departments (id, code, name, parentId, supervisorUserId, canViewSubDepartments, visibleDepartmentIds, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      deptId,
      code,
      name,
      parentId || null,
      supervisorUserId || null,
      canViewSubDepartments ? 1 : 0,
      JSON.stringify(visibleDepartmentIds || []),
      description || ''
    );
    const created = db.prepare('SELECT * FROM departments WHERE id = ?').get(deptId);
    res.status(201).json({
      ok: true,
      data: {
        ...created,
        canViewSubDepartments: Boolean(created.canViewSubDepartments),
        visibleDepartmentIds: safeJson(created.visibleDepartmentIds, []),
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/departments/:id', requirePermission('org', 'edit'), (req, res) => {
  const existing = db.prepare('SELECT id FROM departments WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'DEPARTMENT_NOT_FOUND' });
  const { name, code, description, supervisorUserId, canViewSubDepartments, visibleDepartmentIds } = req.body || {};
  db.prepare(
    `UPDATE departments SET name = COALESCE(?, name), code = COALESCE(?, code),
      description = COALESCE(?, description), supervisorUserId = COALESCE(?, supervisorUserId),
      canViewSubDepartments = COALESCE(?, canViewSubDepartments),
      visibleDepartmentIds = COALESCE(?, visibleDepartmentIds) WHERE id = ?`
  ).run(
    name,
    code,
    description,
    supervisorUserId,
    typeof canViewSubDepartments === 'boolean' ? (canViewSubDepartments ? 1 : 0) : undefined,
    visibleDepartmentIds ? JSON.stringify(visibleDepartmentIds) : undefined,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM departments WHERE id = ?').get(req.params.id);
  res.json({
    ok: true,
    data: {
      ...updated,
      canViewSubDepartments: Boolean(updated.canViewSubDepartments),
      visibleDepartmentIds: safeJson(updated.visibleDepartmentIds, []),
    },
  });
});

// --- ROLES ---
router.get('/roles', (_req, res) => {
  const rows = db.prepare('SELECT * FROM roles ORDER BY name ASC').all();
  res.json({
    ok: true,
    data: rows.map(r => ({
      ...r,
      modulePermissions: safeJson(r.modulePermissions, {}),
      fieldPermissions: safeJson(r.fieldPermissions, {}),
    })),
  });
});

router.post('/roles', requirePermission('org', 'create'), (req, res) => {
  try {
    const { id, name, departmentId, description, modulePermissions, permissions, fieldPermissions } = req.body || {};
    if (!name) return res.status(400).json({ ok: false, error: 'name gerekli' });
    const roleId = id || `role-${Date.now()}`;
    db.prepare(
      'INSERT INTO roles (id, name, departmentId, description, modulePermissions, fieldPermissions) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      roleId,
      name,
      departmentId || 'dept-mgmt',
      description || '',
      JSON.stringify(modulePermissions || permissions || {}),
      JSON.stringify(fieldPermissions || {})
    );
    const created = db.prepare('SELECT * FROM roles WHERE id = ?').get(roleId);
    res.status(201).json({
      ok: true,
      data: {
        ...created,
        modulePermissions: safeJson(created.modulePermissions, {}),
        fieldPermissions: safeJson(created.fieldPermissions, {}),
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/roles/:id', requirePermission('org', 'edit'), (req, res) => {
  const existing = db.prepare('SELECT id FROM roles WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'ROLE_NOT_FOUND' });
  const { name, departmentId, description, modulePermissions, permissions, fieldPermissions } = req.body || {};
  const perms = modulePermissions || permissions;
  db.prepare(
    `UPDATE roles SET name = COALESCE(?, name), departmentId = COALESCE(?, departmentId),
      description = COALESCE(?, description), modulePermissions = COALESCE(?, modulePermissions),
      fieldPermissions = COALESCE(?, fieldPermissions) WHERE id = ?`
  ).run(
    name,
    departmentId,
    description,
    perms ? JSON.stringify(perms) : undefined,
    fieldPermissions ? JSON.stringify(fieldPermissions) : undefined,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM roles WHERE id = ?').get(req.params.id);
  res.json({
    ok: true,
    data: {
      ...updated,
      modulePermissions: safeJson(updated.modulePermissions, {}),
      fieldPermissions: safeJson(updated.fieldPermissions, {}),
    },
  });
});

// --- USERS ---
router.get('/users', (_req, res) => {
  const rows = db.prepare('SELECT * FROM users ORDER BY name ASC').all();
  res.json({ ok: true, data: rows.map(sanitizeUser) });
});

router.post('/users', requirePermission('org', 'create'), async (req, res) => {
  try {
    const { id, email, password, name, fullName, title, gradeLevel, isSupervisor, departmentId, roleId, salesRepCode, avatarInitials } = req.body || {};
    const displayName = name || fullName;
    if (!email || !displayName) return res.status(400).json({ ok: false, error: 'email ve name gerekli' });
    const userId = id || `usr-${Date.now()}`;
    const passwordHash = await bcrypt.hash(password || 'Tuncmatik2026!', 10);
    db.prepare(
      `INSERT INTO users (id, name, title, gradeLevel, isSupervisor, salesRepCode, email, passwordHash, departmentId, roleId, avatarInitials)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      displayName,
      title || '',
      gradeLevel || '',
      isSupervisor ? 1 : 0,
      salesRepCode || '',
      email,
      passwordHash,
      departmentId || 'dept-sales',
      roleId || 'role-sales',
      avatarInitials || displayName.slice(0, 2).toUpperCase()
    );
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    res.status(201).json({ ok: true, data: sanitizeUser(created) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'EMAIL_ALREADY_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/users/:id', requirePermission('org', 'edit'), async (req, res) => {
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'USER_NOT_FOUND' });
  const { name, fullName, title, gradeLevel, isSupervisor, departmentId, roleId, salesRepCode, avatarInitials, password } = req.body || {};
  const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;
  db.prepare(
    `UPDATE users SET name = COALESCE(?, name), title = COALESCE(?, title),
      gradeLevel = COALESCE(?, gradeLevel), isSupervisor = COALESCE(?, isSupervisor),
      departmentId = COALESCE(?, departmentId), roleId = COALESCE(?, roleId),
      salesRepCode = COALESCE(?, salesRepCode), avatarInitials = COALESCE(?, avatarInitials),
      passwordHash = COALESCE(?, passwordHash), updatedAt = datetime('now') WHERE id = ?`
  ).run(
    name || fullName,
    title,
    gradeLevel,
    typeof isSupervisor === 'boolean' ? (isSupervisor ? 1 : 0) : undefined,
    departmentId,
    roleId,
    salesRepCode,
    avatarInitials,
    passwordHash,
    req.params.id
  );
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  res.json({ ok: true, data: sanitizeUser(updated) });
});

export default router;
