import { Router } from 'express';
import authRoutes from '../../modules/auth/auth.routes.js';
import departmentRoutes from '../../modules/department/department.routes.js';
import leaveRoutes from '../../modules/leave/leave.routes.js';
import fileRoutes from '../../modules/file/file.routes.js';
import roleRoutes from '../../modules/role/role.routes.js';
import userRoutes from '../../modules/user/user.routes.js';

const router = Router();

router.use('/auth', authRoutes);
router.use('/files', fileRoutes);
router.use('/roles', roleRoutes);
router.use('/departments', departmentRoutes);
router.use('/users', userRoutes);
router.use('/leave', leaveRoutes);

export default router;
