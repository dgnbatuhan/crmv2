import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { registerJsonEntityRoutes } from '../utils/jsonEntityCrud.js';

const router = Router();
router.use(authenticateToken);

registerJsonEntityRoutes(router, '/transfers', {
  table: 'warehouse_transfers',
  idPrefix: 'trf',
  columns: ['transferNo', 'sourceWarehouse', 'targetWarehouse', 'status', 'ownerDepartmentId', 'notes', 'items', 'transferDate'],
  jsonColumns: ['items'],
  notFoundError: 'TRANSFER_NOT_FOUND',
  middleware: {
    list: [requirePermission('warehouseTransfer', 'view')],
    create: [requirePermission('warehouseTransfer', 'create')],
    edit: [requirePermission('warehouseTransfer', 'edit')],
    delete: [requirePermission('warehouseTransfer', 'delete')],
  },
});

registerJsonEntityRoutes(router, '/preparations', {
  table: 'preparations',
  idPrefix: 'prp',
  columns: ['prepNo', 'orderId', 'orderNo', 'customerId', 'warehouse', 'assignedUserId', 'ownerDepartmentId', 'status', 'items', 'notes'],
  jsonColumns: ['items'],
  notFoundError: 'PREPARATION_NOT_FOUND',
  middleware: {
    list: [requirePermission('preparation', 'view')],
    create: [requirePermission('preparation', 'create')],
    edit: [requirePermission('preparation', 'edit')],
    delete: [requirePermission('preparation', 'delete')],
  },
});

registerJsonEntityRoutes(router, '/shipments', {
  table: 'shipments',
  idPrefix: 'shp',
  columns: ['shipmentNo', 'orderId', 'prepId', 'customerId', 'shippingAddressId', 'ownerDepartmentId', 'carrier', 'trackingNo', 'waybillNo', 'status', 'shipDate', 'deliveredDate', 'items', 'notes'],
  jsonColumns: ['items'],
  notFoundError: 'SHIPMENT_NOT_FOUND',
  middleware: {
    list: [requirePermission('shipment', 'view')],
    create: [requirePermission('shipment', 'create')],
    edit: [requirePermission('shipment', 'edit')],
    delete: [requirePermission('shipment', 'delete')],
  },
});

export default router;
