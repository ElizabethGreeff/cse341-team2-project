import bcrypt from 'bcrypt';
import User from './schemas/users.js';
import Role from './schemas/roles.js';

/**
 * Format a populated Mongoose user document into a safe public object
 * without exposing passwordHash.
 * @param {object} userDoc
 * @returns {object|null}
 */
export function serializeUser(userDoc) {
  if (!userDoc) {
    return null;
  }

  return {
    id: userDoc._id.toString(),
    displayName: userDoc.displayName,
    username: userDoc.username,
    email: userDoc.email,
    role: userDoc.role?.name || 'customer',
    createdAt: userDoc.createdAt,
    updatedAt: userDoc.updatedAt
  };
}

/**
 * Create a new user with the customer role by default.
 * @param {string} displayName
 * @param {string} username
 * @param {string} email
 * @param {string} password - plain text password (will be hashed)
 * @returns {Promise<string>} the new user's id as a string
 */
export async function createUser(displayName, username, email, password) {
  const customerRole = await Role.findOne({ name: 'customer' });
  if (!customerRole) {
    throw new Error('Default customer role not found. Run db:import first.');
  }

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await User.create({
    displayName,
    username,
    email,
    passwordHash,
    role: customerRole._id
  });

  return user._id.toString();
}

/**
 * Find a user by email and populate the role.
 * @param {string} email
 * @returns {Promise<object|null>}
 */
export async function findUserByEmail(email) {
  return User.findOne({ email: email.toLowerCase() }).populate('role');
}

/**
 * Find a user by username and populate the role.
 * @param {string} username
 * @returns {Promise<object|null>}
 */
export async function findUserByUsername(username) {
  return User.findOne({ username: username.toLowerCase() }).populate('role');
}

/**
 * Verify a plain-text password against a stored hash.
 * @param {string} password
 * @param {string} passwordHash
 * @returns {Promise<boolean>}
 */
export async function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

/**
 * Find a user by id and populate the role.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function findUserById(id) {
  return User.findById(id).populate('role');
}

/**
 * Retrieve all users with populated roles (passwordHash excluded).
 * @returns {Promise<object[]>}
 */
export async function getAllUsers() {
  const users = await User.find({})
    .select('-passwordHash')
    .populate('role')
    .sort({ username: 1 })
    .lean();

  return users.map(serializeUser);
}

/**
 * Retrieve one safe user object by id (passwordHash excluded).
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function getSafeUserById(id) {
  const user = await User.findById(id)
    .select('-passwordHash')
    .populate('role')
    .lean();

  return serializeUser(user);
}

/**
 * Update allowed fields of a user by id and return the updated safe user object.
 * @param {string} id
 * @param {{ displayName?: string, username?: string, email?: string, roleName?: string }} updates
 * @returns {Promise<object|null>}
 */
export async function updateUserById(id, updates) {
  const allowedUpdates = {};

  if (updates.displayName !== undefined) {
    allowedUpdates.displayName = updates.displayName.trim();
  }
  if (updates.username !== undefined) {
    allowedUpdates.username = updates.username.trim().toLowerCase();
  }
  if (updates.email !== undefined) {
    allowedUpdates.email = updates.email.trim().toLowerCase();
  }
  if (updates.roleName !== undefined) {
    const roleDoc = await Role.findOne({ name: updates.roleName });
    if (!roleDoc) {
      const error = new Error('Invalid role name');
      error.code = 'INVALID_ROLE';
      throw error;
    }
    allowedUpdates.role = roleDoc._id;
  }

  const updated = await User.findByIdAndUpdate(id, allowedUpdates, {
    returnDocument: 'after',
    runValidators: true
  })
    .select('-passwordHash')
    .populate('role')
    .lean();

  return serializeUser(updated);
}

/**
 * Delete a user by id.
 * @param {string} id
 * @returns {Promise<object|null>}
 */
export async function deleteUserById(id) {
  const deleted = await User.findByIdAndDelete(id)
    .select('-passwordHash')
    .populate('role')
    .lean();

  return serializeUser(deleted);
}
