import { Router } from 'express';
import {
  registerPage,
  register,
  loginPage,
  login,
  logout,
  adminDashboard
} from '../controllers/auth.js';
import { usersAdminPage } from '../controllers/users.js';
import { requirePageLogin, requirePageRole } from '../middleware/auth.js';

const router = Router();

// Registration
router.get('/register', registerPage);
router.post('/register', register);

// Login / Logout
router.get('/login', loginPage);
router.post('/login', login);
router.post('/logout', logout);

// Admin Dashboard – requires signed-in admin
router.get('/admin', requirePageRole('admin'), adminDashboard);

// Protected User Admin page – requires any signed-in user
router.get('/users', requirePageLogin, usersAdminPage);

export default router;
