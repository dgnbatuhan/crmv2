import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import db from '../db/database.js';

const router = Router();

router.get('/', authenticateToken, (_req, res) => {
  const products = db.prepare('SELECT * FROM products ORDER BY name').all();
  res.json({ ok: true, data: products.map(p => ({ ...p, warehouseStock: JSON.parse(p.warehouseStock || '{}') })) });
});

router.get('/:id', authenticateToken, (req, res) => {
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return res.status(404).json({ ok: false, error: 'PRODUCT_NOT_FOUND' });
  res.json({ ok: true, data: { ...product, warehouseStock: JSON.parse(product.warehouseStock || '{}') } });
});

router.post('/', authenticateToken, (req, res) => {
  try {
    const { sku, name, ...rest } = req.body;
    if (!sku || !name) {
      return res.status(400).json({ ok: false, error: 'sku ve name gerekli' });
    }
    const id = `prod-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const warehouseStock = rest.warehouseStock ? JSON.stringify(rest.warehouseStock) : '{}';
    db.prepare(
      `INSERT INTO products (id, sku, name, brand, category, powerRating, priceListName, listPrice, costPrice,
        vatRate, stockQty, warehouseStock, defaultWarrantyMonths, maxDiscountPercent,
        porkodCostDataAvailable, porkodPolicyDataAvailable, porkodWarehouseDataAvailable)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id, sku, name, rest.brand || '', rest.category || 'Online UPS', rest.powerRating || '',
      rest.priceListName || '', rest.listPrice || 0, rest.costPrice || 0, rest.vatRate || 20,
      rest.stockQty || 0, warehouseStock, rest.defaultWarrantyMonths || 24, rest.maxDiscountPercent || 15,
      rest.porkodCostDataAvailable ? 1 : 0, rest.porkodPolicyDataAvailable ? 1 : 0,
      rest.porkodWarehouseDataAvailable ? 1 : 0
    );
    const created = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.status(201).json({ ok: true, data: { ...created, warehouseStock: JSON.parse(created.warehouseStock || '{}') } });
  } catch (err) {
    if (err.message.includes('UNIQUE constraint failed')) {
      return res.status(409).json({ ok: false, error: 'PRODUCT_SKU_EXISTS' });
    }
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.put('/:id', authenticateToken, (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ ok: false, error: 'PRODUCT_NOT_FOUND' });
  try {
    const { sku, name, ...rest } = req.body;
    const warehouseStock = rest.warehouseStock ? JSON.stringify(rest.warehouseStock) : undefined;
    db.prepare(
      `UPDATE products SET sku = COALESCE(?, sku), name = COALESCE(?, name), brand = COALESCE(?, brand),
        category = COALESCE(?, category), powerRating = COALESCE(?, powerRating), priceListName = COALESCE(?, priceListName),
        listPrice = COALESCE(?, listPrice), costPrice = COALESCE(?, costPrice), vatRate = COALESCE(?, vatRate),
        stockQty = COALESCE(?, stockQty), warehouseStock = COALESCE(?, warehouseStock),
        defaultWarrantyMonths = COALESCE(?, defaultWarrantyMonths), maxDiscountPercent = COALESCE(?, maxDiscountPercent),
        updatedAt = datetime('now') WHERE id = ?`
    ).run(
      sku, name, rest.brand, rest.category, rest.powerRating, rest.priceListName,
      rest.listPrice, rest.costPrice, rest.vatRate, rest.stockQty, warehouseStock,
      rest.defaultWarrantyMonths, rest.maxDiscountPercent, id
    );
    const updated = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    res.json({ ok: true, data: { ...updated, warehouseStock: JSON.parse(updated.warehouseStock || '{}') } });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.delete('/:id', authenticateToken, (req, res) => {
  const existing = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ ok: false, error: 'PRODUCT_NOT_FOUND' });
  db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

export default router;
