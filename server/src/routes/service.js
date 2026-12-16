import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { registerJsonEntityRoutes } from '../utils/jsonEntityCrud.js';

const router = Router();
router.use(authenticateToken);

registerJsonEntityRoutes(router, '/startups', {
  table: 'startups',
  idPrefix: 'stp',
  columns: ['startupNo', 'workOrderType', 'customerId', 'orderId', 'shipmentId', 'deviceId', 'deviceSerialNo', 'productId', 'ownerDepartmentId', 'assignedEngineerId', 'portalToken', 'status', 'scheduledDate', 'completedDate', 'warrantyStart', 'warrantyEnd', 'notes'],
  jsonColumns: [],
  notFoundError: 'STARTUP_NOT_FOUND',
  middleware: {
    list: [requirePermission('startup', 'view')],
    create: [requirePermission('startup', 'create')],
    edit: [requirePermission('startup', 'edit')],
    delete: [requirePermission('startup', 'delete')],
  },
});

registerJsonEntityRoutes(router, '/maintenance', {
  table: 'maintenance_quotes',
  idPrefix: 'mnt',
  columns: ['quoteNo', 'quoteType', 'slaTier', 'customerId', 'deviceId', 'ownerDepartmentId', 'status', 'currency', 'exchangeRate', 'items', 'subTotal', 'vatTotal', 'grandTotal', 'notes'],
  jsonColumns: ['items'],
  notFoundError: 'MAINTENANCE_QUOTE_NOT_FOUND',
  middleware: {
    list: [requirePermission('maintenance', 'view')],
    create: [requirePermission('maintenance', 'create')],
    edit: [requirePermission('maintenance', 'edit')],
    delete: [requirePermission('maintenance', 'delete')],
  },
});

export default router;
