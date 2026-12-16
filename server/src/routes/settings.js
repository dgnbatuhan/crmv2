import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import db from '../db/database.js';

const router = Router();

function formatSettings(settings) {
  if (!settings) {
    return {
      exchangeRates: { USD: 35.4, EUR: 38.2, GBP: 44.8 },
      defaultVatRate: 20,
      defaultPaymentDays: 30,
      defaultWarehouse: 'Merkez Depo',
      seriesPrefixes: { quote: 'ST', order: 'SIP', preparation: 'HZR', shipment: 'SVK', startup: 'TS', maintenance: 'BKM2026', invoice: 'TME2026' },
      customFields: [],
      templates: [],
      porkodWriteEnabled: true,
    };
  }
  return {
    ...settings,
    exchangeRates: JSON.parse(settings.exchangeRates || '{}'),
    seriesPrefixes: JSON.parse(settings.seriesPrefixes || '{}'),
    customFields: JSON.parse(settings.customFields || '[]'),
    templates: JSON.parse(settings.templates || '[]'),
    porkodWriteEnabled: Boolean(settings.porkodWriteEnabled),
  };
}

router.get('/', authenticateToken, (_req, res) => {
  const settings = db.prepare('SELECT * FROM system_settings WHERE id = ?').get('settings');
  res.json({ ok: true, data: formatSettings(settings) });
});

router.put('/', authenticateToken, requirePermission('settings', 'edit'), (req, res) => {
  try {
    const { exchangeRates, defaultVatRate, defaultPaymentDays, defaultWarehouse, seriesPrefixes, customFields, templates, porkodWriteEnabled } = req.body;
    db.prepare(
      `UPDATE system_settings SET exchangeRates = COALESCE(?, exchangeRates), defaultVatRate = COALESCE(?, defaultVatRate),
        defaultPaymentDays = COALESCE(?, defaultPaymentDays), defaultWarehouse = COALESCE(?, defaultWarehouse),
        seriesPrefixes = COALESCE(?, seriesPrefixes), customFields = COALESCE(?, customFields),
        templates = COALESCE(?, templates), porkodWriteEnabled = COALESCE(?, porkodWriteEnabled),
        updatedAt = datetime('now') WHERE id = 'settings'`
    ).run(
      exchangeRates ? JSON.stringify(exchangeRates) : undefined,
      defaultVatRate, defaultPaymentDays, defaultWarehouse,
      seriesPrefixes ? JSON.stringify(seriesPrefixes) : undefined,
      customFields ? JSON.stringify(customFields) : undefined,
      templates ? JSON.stringify(templates) : undefined,
      typeof porkodWriteEnabled === 'boolean' ? (porkodWriteEnabled ? 1 : 0) : undefined
    );
    const updated = db.prepare('SELECT * FROM system_settings WHERE id = ?').get('settings');
    res.json({ ok: true, data: formatSettings(updated) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

export default router;
