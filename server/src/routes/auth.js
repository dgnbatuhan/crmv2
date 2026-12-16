import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken, authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();

// Register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, departmentId, roleId } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ ok: false, error: 'name, email ve password gerekli' });
    }
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      return res.status(409).json({ ok: false, error: 'EMAIL_ALREADY_EXISTS' });
    }
    const id = `usr-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const passwordHash = await bcrypt.hash(password, 10);
    db.prepare(
      'INSERT INTO users (id, name, email, passwordHash, departmentId, roleId, avatarInitials) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, name, email, passwordHash, departmentId || 'dept-sales', roleId || 'role-sales', name.split(' ').map(n => n[0]).join(''));
    const accessToken = generateAccessToken({ id, email, role: roleId || 'role-sales' });
    const refreshToken = generateRefreshToken({ id, email });
    db.prepare('INSERT INTO refresh_tokens (id, userId, token, expiresAt) VALUES (?, ?, ?, ?)').run(
      `rt-${Date.now()}`,
      id,
      refreshToken,
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    );
    res.json({ ok: true, accessToken, refreshToken, user: { id, name, email, departmentId, roleId } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: 'email ve password gerekli' });
    }
    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user) {
      return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });
    }
    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      return res.status(401).json({ ok: false, error: 'INVALID_CREDENTIALS' });
    }
    const accessToken = generateAccessToken({ id: user.id, email: user.email, role: user.roleId });
    const refreshToken = generateRefreshToken({ id: user.id, email: user.email });
    db.prepare('INSERT INTO refresh_tokens (id, userId, token, expiresAt) VALUES (?, ?, ?, ?)').run(
      `rt-${Date.now()}`,
      user.id,
      refreshToken,
      new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
    );
    res.json({
      ok: true,
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        departmentId: user.departmentId,
        roleId: user.roleId,
        title: user.title,
        salesRepCode: user.salesRepCode,
        avatarInitials: user.avatarInitials,
      },
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Refresh
router.post('/refresh', (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(401).json({ ok: false, error: 'REFRESH_TOKEN_REQUIRED' });
    }
    const stored = db.prepare('SELECT * FROM refresh_tokens WHERE token = ?').get(refreshToken);
    if (!stored || new Date(stored.expiresAt) < new Date()) {
      return res.status(401).json({ ok: false, error: 'REFRESH_TOKEN_INVALID_OR_EXPIRED' });
    }
    const decoded = verifyRefreshToken(refreshToken);
    const accessToken = generateAccessToken({ id: decoded.id, email: decoded.email, role: decoded.role });
    res.json({ ok: true, accessToken });
  } catch (err) {
    res.status(401).json({ ok: false, error: 'REFRESH_TOKEN_INVALID' });
  }
});

// Logout
router.post('/logout', authenticateToken, (req, res) => {
  try {
    const { refreshToken } = req.body;
    if (refreshToken) {
      db.prepare('DELETE FROM refresh_tokens WHERE token = ?').run(refreshToken);
    }
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Me
router.get('/me', authenticateToken, (req, res) => {
  const user = db.prepare('SELECT id, name, email, departmentId, roleId, title, salesRepCode, avatarInitials FROM users WHERE id = ?').get(req.user.id);
  if (!user) {
    return res.status(404).json({ ok: false, error: 'USER_NOT_FOUND' });
  }
  res.json({ ok: true, user });
});

export default router;
