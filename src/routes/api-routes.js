import { Router } from 'express';
import {
  getSchedulesForTrip,
  getSchedulesForTripAndMonth
} from '../controllers/schedules.js';
import {
  getUsers,
  updateUser,
  deleteUser
} from '../controllers/users.js';
import { requireApiLogin } from '../middleware/auth.js';

const router = Router();

router.get('/trips/:id/schedules', (req, res) => {
  if (req.query.month !== undefined) {
    return getSchedulesForTripAndMonth(req, res);
  }

  return getSchedulesForTrip(req, res);
});

/**
 * @openapi
 * /api/users:
 *   get:
 *     summary: Get users visible to the authenticated user (all users for admins, own record for customers)
 *     tags:
 *       - Users
 *     responses:
 *       200:
 *         description: Array of safe user objects (without passwordHash)
 *       401:
 *         description: Authentication required
 *       500:
 *         description: Unable to retrieve users
 */
router.get('/users', requireApiLogin, getUsers);

/**
 * @openapi
 * /api/users/{id}:
 *   put:
 *     summary: Update a user's details (self or admin; only admins may change roles)
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - displayName
 *               - username
 *               - email
 *             properties:
 *               displayName:
 *                 type: string
 *               username:
 *                 type: string
 *               email:
 *                 type: string
 *               role:
 *                 type: string
 *                 enum:
 *                   - customer
 *                   - admin
 *     responses:
 *       200:
 *         description: User updated successfully
 *       400:
 *         description: Invalid user id or fields
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Forbidden
 *       404:
 *         description: User not found
 *       409:
 *         description: Duplicate username or email
 *       500:
 *         description: Unable to update user
 */
router.put('/users/:id', requireApiLogin, updateUser);

/**
 * @openapi
 * /api/users/{id}:
 *   delete:
 *     summary: Delete a user account (self or admin)
 *     tags:
 *       - Users
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         description: MongoDB ObjectId of the user
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Authenticated user deleted their own account and session was cleared
 *       204:
 *         description: User deleted by an administrator
 *       400:
 *         description: Invalid user id
 *       401:
 *         description: Authentication required
 *       403:
 *         description: Forbidden
 *       404:
 *         description: User not found
 *       500:
 *         description: Unable to delete user
 */
router.delete('/users/:id', requireApiLogin, deleteUser);

export default router;
