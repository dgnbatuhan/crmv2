import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import db from './db/database.js';
import authRoutes from './routes/auth.js';
import customerRoutes from './routes/customers.js';
import productRoutes from './routes/products.js';
import opportunityRoutes from './routes/opportunities.js';
import quoteRoutes from './routes/quotes.js';
import orderRoutes from './routes/orders.js';
import deviceRoutes from './routes/devices.js';
import invoiceRoutes from './routes/invoices.js';
import auditRoutes from './routes/audit.js';
import settingsRoutes from './routes/settings.js';
import agentRoutes from './routes/agents.js';
import operationsRoutes from './routes/operations.js';
import serviceRoutes from './routes/service.js';
import orgRoutes from './routes/org.js';
import timelineRoutes from './routes/timeline.js';
import bootstrapRoutes from './routes/bootstrap.js';
import syncRoutes from './routes/sync.js';
import { runMigrations } from './db/migrate.js';

runMigrations(db);

const app = express();
const PORT = Number(process.env.CRM_API_PORT || process.env.PORT) || 4001;

app.use(helmet());
const LOCAL_ORIGIN_RX =
  /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}|[a-z0-9.-]+\.local)(:\d+)?$/i;
const EXTRA_ORIGINS = new Set(
  String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin || LOCAL_ORIGIN_RX.test(origin) || EXTRA_ORIGINS.has(origin)) return cb(null, true);
      return cb(new Error('ORIGIN_NOT_ALLOWED'));
    },
    credentials: true,
  })
);
app.use(morgan('dev'));
app.use(express.json({ limit: '2mb' }));

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  message: { ok: false, error: 'RATE_LIMIT_EXCEEDED' },
});
app.use('/api/', apiLimiter);

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'tuncmatik-crm-api', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/opportunities', opportunityRoutes);
app.use('/api/quotes', quoteRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/devices', deviceRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api', operationsRoutes);
app.use('/api', serviceRoutes);
app.use('/api/org', orgRoutes);
app.use('/api', timelineRoutes);
app.use('/api/bootstrap', bootstrapRoutes);
app.use('/api/sync', syncRoutes);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ ok: false, error: 'INTERNAL_SERVER_ERROR' });
});

const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isDirectRun && process.env.NODE_ENV !== 'test') {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 CRM API sunucu ${PORT} portunda çalışıyor`);
  });
}

export default app;
