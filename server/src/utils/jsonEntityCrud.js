import db from '../db/database.js';

/**
 * Hydrates a SQLite row that stores structured extra fields in a JSON `payload` column.
 */
export function hydratePayloadRow(row, jsonColumns = ['items']) {
  if (!row) return null;
  const extra = safeParse(row.payload, {});
  const cleanRow = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null && v !== undefined && k !== 'payload') {
      cleanRow[k] = v;
    }
  }
  const hydrated = { ...extra, ...cleanRow };
  for (const col of jsonColumns) {
    if (typeof hydrated[col] === 'string') {
      hydrated[col] = safeParse(hydrated[col], []);
    }
  }
  return hydrated;
}

function safeParse(str, fallback) {
  try {
    return str ? JSON.parse(str) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Registers standard GET list, GET by id, POST, PUT, DELETE routes for a JSON-payload table.
 */
export function registerJsonEntityRoutes(router, basePath, config) {
  const {
    table,
    idPrefix,
    orderBy = 'createdAt DESC',
    columns,
    jsonColumns = ['items'],
    notFoundError = 'NOT_FOUND',
    middleware = {},
  } = config;

  const mwList = middleware.list || [];
  const mwCreate = middleware.create || [];
  const mwEdit = middleware.edit || [];
  const mwDelete = middleware.delete || [];

  router.get(basePath, ...mwList, (_req, res) => {
    const rows = db.prepare(`SELECT * FROM ${table} ORDER BY ${orderBy}`).all();
    res.json({ ok: true, data: rows.map(r => hydratePayloadRow(r, jsonColumns)) });
  });

  router.get(`${basePath}/:id`, ...mwList, (req, res) => {
    const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id);
    if (!row) return res.status(404).json({ ok: false, error: notFoundError });
    res.json({ ok: true, data: hydratePayloadRow(row, jsonColumns) });
  });

  router.post(basePath, ...mwCreate, (req, res) => {
    try {
      const body = req.body || {};
      const id = body.id || `${idPrefix}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      const knownSet = new Set(['id', ...columns]);
      const extra = {};
      for (const [k, v] of Object.entries(body)) {
        if (!knownSet.has(k)) extra[k] = v;
      }

      const colNames = ['id', ...columns, 'payload'];
      const placeholders = colNames.map(() => '?').join(', ');
      const values = [
        id,
        ...columns.map(col => {
          const val = body[col];
          if (jsonColumns.includes(col)) return JSON.stringify(val ?? []);
          if (typeof val === 'boolean') return val ? 1 : 0;
          return val ?? null;
        }),
        JSON.stringify(extra),
      ];

      db.prepare(`INSERT INTO ${table} (${colNames.join(', ')}) VALUES (${placeholders})`).run(...values);
      const created = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
      res.status(201).json({ ok: true, data: hydratePayloadRow(created, jsonColumns) });
    } catch (err) {
      if (String(err.message).includes('UNIQUE constraint failed')) {
        return res.status(409).json({ ok: false, error: 'RECORD_ALREADY_EXISTS' });
      }
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.put(`${basePath}/:id`, ...mwEdit, (req, res) => {
    const existing = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: notFoundError });
    try {
      const body = req.body || {};
      const knownSet = new Set(['id', ...columns]);
      const existingExtra = safeParse(existing.payload, {});
      const nextExtra = { ...existingExtra };
      for (const [k, v] of Object.entries(body)) {
        if (!knownSet.has(k)) nextExtra[k] = v;
      }

      const setClauses = columns.map(col => `${col} = COALESCE(?, ${col})`);
      setClauses.push('payload = ?');
      const values = [
        ...columns.map(col => {
          if (body[col] === undefined) return undefined;
          if (jsonColumns.includes(col)) return JSON.stringify(body[col]);
          if (typeof body[col] === 'boolean') return body[col] ? 1 : 0;
          return body[col];
        }),
        JSON.stringify(nextExtra),
        req.params.id,
      ];

      db.prepare(`UPDATE ${table} SET ${setClauses.join(', ')} WHERE id = ?`).run(...values);
      const updated = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(req.params.id);
      res.json({ ok: true, data: hydratePayloadRow(updated, jsonColumns) });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.delete(`${basePath}/:id`, ...mwDelete, (req, res) => {
    const existing = db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(req.params.id);
    if (!existing) return res.status(404).json({ ok: false, error: notFoundError });
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(req.params.id);
    res.json({ ok: true });
  });
}
