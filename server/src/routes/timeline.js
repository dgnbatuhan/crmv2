import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.js';
import { requirePermission } from '../middleware/rbac.js';
import { registerJsonEntityRoutes } from '../utils/jsonEntityCrud.js';

const router = Router();
router.use(authenticateToken);

registerJsonEntityRoutes(router, '/timeline', {
  table: 'timeline_events',
  idPrefix: 'tl',
  orderBy: 'timestamp DESC',
  columns: ['customerId', 'entityType', 'entityId', 'stage', 'title', 'description', 'actorUserId', 'actorName', 'timestamp'],
  jsonColumns: [],
  notFoundError: 'TIMELINE_NOT_FOUND',
});

registerJsonEntityRoutes(router, '/automation', {
  table: 'automation_rules',
  idPrefix: 'auto',
  columns: ['name', 'triggerEvent', 'conditionJson', 'actionType', 'actionConfig', 'enabled'],
  jsonColumns: ['conditionJson', 'actionConfig'],
  notFoundError: 'RULE_NOT_FOUND',
  middleware: {
    list: [requirePermission('settings', 'view')],
    create: [requirePermission('settings', 'edit')],
    edit: [requirePermission('settings', 'edit')],
    delete: [requirePermission('settings', 'delete')],
  },
});

registerJsonEntityRoutes(router, '/custom-stages', {
  table: 'custom_stages',
  idPrefix: 'stg',
  orderBy: 'orderIndex ASC',
  columns: ['name', 'orderIndex', 'color', 'module'],
  jsonColumns: [],
  notFoundError: 'STAGE_NOT_FOUND',
  middleware: {
    list: [requirePermission('settings', 'view')],
    create: [requirePermission('settings', 'edit')],
    edit: [requirePermission('settings', 'edit')],
    delete: [requirePermission('settings', 'delete')],
  },
});

registerJsonEntityRoutes(router, '/custom-processes', {
  table: 'custom_processes',
  idPrefix: 'prc',
  columns: ['stageId', 'title', 'customerId', 'ownerDepartmentId', 'status'],
  jsonColumns: [],
  notFoundError: 'PROCESS_NOT_FOUND',
});

export default router;
