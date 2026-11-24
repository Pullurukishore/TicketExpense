import { Router } from 'express';
import {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  getNotifications,
  markAllRead,
} from '../controllers/expense/user.controller';
import { authenticate, requireRole } from '../middleware/auth.middleware';

const router = Router();

router.use(authenticate);

// Notification endpoints for users
router.get('/notifications', getNotifications);
router.put('/notifications/read-all', markAllRead);

// User directory endpoints (Admin only)
router.get('/', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), getUsers);
router.get('/:id', requireRole(['ADMIN', 'ZONE_MANAGER', 'ZONE_USER']), getUserById);
router.post('/', requireRole(['ADMIN']), createUser);
router.put('/:id', requireRole(['ADMIN']), updateUser);
router.delete('/:id', requireRole(['ADMIN']), deleteUser);

export default router;
