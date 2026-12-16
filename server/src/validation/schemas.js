import { z } from 'zod';

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'VALIDATION_ERROR',
        details: parsed.error.issues.map(i => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

export const customerCreateSchema = z.object({
  code: z.string().min(1, 'Cari kodu zorunludur'),
  name: z.string().min(1, 'Cari ünvanı zorunludur'),
}).passthrough();

export const productCreateSchema = z.object({
  sku: z.string().min(1, 'Stok kodu zorunludur'),
  name: z.string().min(1, 'Ürün adı zorunludur'),
}).passthrough();

export const quoteCreateSchema = z.object({
  quoteNo: z.string().min(1, 'Teklif no zorunludur'),
  customerId: z.string().min(1, 'Müşteri seçimi zorunludur'),
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.number().nonnegative(),
  }).passthrough()).optional(),
}).passthrough();

export const orderCreateSchema = z.object({
  orderNo: z.string().min(1, 'Sipariş no zorunludur'),
  customerId: z.string().min(1, 'Müşteri seçimi zorunludur'),
  items: z.array(z.object({
    productId: z.string().min(1),
    quantity: z.number().nonnegative(),
  }).passthrough()).optional(),
}).passthrough();

export const invoiceCreateSchema = z.object({
  invoiceNo: z.string().min(1, 'Fatura no zorunludur'),
  customerId: z.string().min(1, 'Müşteri seçimi zorunludur'),
}).passthrough();
