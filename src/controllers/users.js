import mongoose from 'mongoose';
import {
  getAllUsers as findAllUsers,
  getSafeUserById,
  updateUserById,
  deleteUserById
} from '../models/users.js';

const VALID_ROLES = ['customer', 'admin'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const canManageUser = (reqUser, targetUserId) => {
  return reqUser.role === 'admin' || reqUser.id === targetUserId;
};

/**
 * GET /users – render the protected User Admin EJS page.
 */
export const usersAdminPage = (req, res) => {
  return res.render('users', {
    title: 'User Management'
  });
};

/**
 * GET /api/users – return all users for admins, or only the signed-in user's record for customers.
 */
export const getUsers = async (req, res) => {
  try {
    if (req.user.role === 'admin') {
      const users = await findAllUsers();
      return res.status(200).json(users);
    }

    const ownUser = await getSafeUserById(req.user.id);
    if (!ownUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    return res.status(200).json([ownUser]);
  } catch (error) {
    console.error('GET /api/users failed:', error);
    return res.status(500).json({ message: 'Unable to retrieve users.' });
  }
};

/**
 * PUT /api/users/:id – update a user's profile (self or admin; only admin may change roles).
 */
export const updateUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user id.' });
    }

    if (!canManageUser(req.user, id)) {
      return res.status(403).json({ message: 'Forbidden: you can only update your own account.' });
    }

    const { displayName, username, email, role } = req.body ?? {};

    if (
      typeof displayName !== 'string' ||
      !displayName.trim() ||
      typeof username !== 'string' ||
      !username.trim() ||
      typeof email !== 'string' ||
      !EMAIL_REGEX.test(email.trim())
    ) {
      return res.status(400).json({
        message: 'Valid displayName, username, and email are required.'
      });
    }

    const updates = {
      displayName,
      username,
      email
    };

    if (role !== undefined) {
      if (req.user.role !== 'admin') {
        if (role !== req.user.role) {
          return res.status(403).json({
            message: 'Forbidden: only administrators can change user roles.'
          });
        }
      } else {
        if (typeof role !== 'string' || !VALID_ROLES.includes(role.trim().toLowerCase())) {
          return res.status(400).json({
            message: 'Role must be either customer or admin.'
          });
        }
        updates.roleName = role.trim().toLowerCase();
      }
    }

    const updatedUser = await updateUserById(id, updates);
    if (!updatedUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Keep the signed-in session synchronized if the user updated their own record
    if (req.user.id === updatedUser.id && req.session?.user) {
      req.session.user = {
        id: updatedUser.id,
        displayName: updatedUser.displayName,
        username: updatedUser.username,
        email: updatedUser.email,
        role: updatedUser.role
      };
    }

    return res.status(200).json(updatedUser);
  } catch (error) {
    console.error('PUT /api/users/:id failed:', error);

    if (error.code === 11000) {
      return res.status(409).json({
        message: 'A user with that username or email already exists.'
      });
    }

    if (error.name === 'ValidationError' || error.name === 'CastError' || error.code === 'INVALID_ROLE') {
      return res.status(400).json({ message: 'Invalid user data.' });
    }

    return res.status(500).json({ message: 'Unable to update user.' });
  }
};

/**
 * DELETE /api/users/:id – delete a user (self or admin).
 */
export const deleteUser = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid user id.' });
    }

    if (!canManageUser(req.user, id)) {
      return res.status(403).json({ message: 'Forbidden: you can only delete your own account.' });
    }

    const deletedUser = await deleteUserById(id);
    if (!deletedUser) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (req.user.id === deletedUser.id && req.session) {
      await new Promise((resolve) => {
        req.session.destroy(() => {
          resolve();
        });
      });
      return res.status(200).json({
        message: 'Your account has been deleted.',
        selfDeleted: true
      });
    }

    return res.status(204).send();
  } catch (error) {
    console.error('DELETE /api/users/:id failed:', error);
    return res.status(500).json({ message: 'Unable to delete user.' });
  }
};
