import { Router } from 'express';
import {
  registerPage,
  register,
  loginPage,
  login,
  logout,
  adminDashboard
} from '../controllers/auth.js';

import {
    requireApiLogin,
    requireApiRole,
    requirePageLogin,
    requirePageRole
 } from '../middleware/auth.js';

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


// Page routes: render EJS or redirect to the login page
router.get('/account', requirePageLogin, registerPage);

// API routes: send JSON errors that fetch() can inspect
router.get('/orders/me', requireApiLogin, adminDashboard);
router.delete('/projects/:id', requireApiRole('admin'), adminDashboard);

export default router;

// Protected User Admin page – requires any signed-in user
router.get('/users', requirePageLogin, usersAdminPage);

export default router;
