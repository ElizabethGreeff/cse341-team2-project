import { describe, expect, test } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import { createUser } from '../src/models/users.js';
import User from '../src/models/schemas/users.js';
import Role from '../src/models/schemas/roles.js';

const createAdminAndLogin = async (email, username, displayName, password) => {
  const userId = await createUser(displayName, username, email, password);
  const adminRole = await Role.findOne({ name: 'admin' });
  await User.findByIdAndUpdate(userId, { role: adminRole._id });

  const agent = request.agent(app);
  const loginRes = await agent
    .post('/login')
    .type('form')
    .send({ email, password });

  expect(loginRes.status).toBe(302);
  return { agent, userId };
};

const createCustomerAndLogin = async (email, username, displayName, password) => {
  const userId = await createUser(displayName, username, email, password);

  const agent = request.agent(app);
  const loginRes = await agent
    .post('/login')
    .type('form')
    .send({ email, password });

  expect(loginRes.status).toBe(302);
  return { agent, userId };
};

describe('Protected User Admin Page and API (Feature Set 3)', () => {
  test('redirects signed-out visitors from GET /users to /login', async () => {
    const response = await request(app).get('/users');

    expect(response.status).toBe(302);
    expect(response.headers.location).toBe('/login');
  });

  test('returns 401 for signed-out calls to /api/users endpoints', async () => {
    const fakeId = new mongoose.Types.ObjectId().toString();

    const rGet = await request(app).get('/api/users');
    const rPut = await request(app).put(`/api/users/${fakeId}`).send({
      displayName: 'Test',
      username: 'testuser',
      email: 'test@example.com'
    });
    const rDel = await request(app).delete(`/api/users/${fakeId}`);

    expect(rGet.status).toBe(401);
    expect(rPut.status).toBe(401);
    expect(rDel.status).toBe(401);
  });

  test('customer sees only their own account, can update/delete self, and gets 403 on other users', async () => {
    const otherId = await createUser('Other User', 'otheruser', 'other@example.com', 'Password123!');
    const { agent, userId } = await createCustomerAndLogin(
      'alice@example.com',
      'alice',
      'Alice Rider',
      'Password123!'
    );

    const pageRes = await agent.get('/users');
    expect(pageRes.status).toBe(200);
    expect(pageRes.text).toContain('My Account');

    const listRes = await agent.get('/api/users');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].id).toBe(userId);
    expect(listRes.body[0]).not.toHaveProperty('passwordHash');

    // Cannot update another user
    const forbiddenUpdate = await agent.put(`/api/users/${otherId}`).send({
      displayName: 'Hacked',
      username: 'hacked',
      email: 'hacked@example.com'
    });
    expect(forbiddenUpdate.status).toBe(403);

    // Cannot escalate own role to admin
    const escalateRole = await agent.put(`/api/users/${userId}`).send({
      displayName: 'Alice Rider',
      username: 'alice',
      email: 'alice@example.com',
      role: 'admin'
    });
    expect(escalateRole.status).toBe(403);

    // Can update own profile
    const ownUpdate = await agent.put(`/api/users/${userId}`).send({
      displayName: 'Alice Updated',
      username: 'alice_updated',
      email: 'alice.updated@example.com'
    });
    expect(ownUpdate.status).toBe(200);
    expect(ownUpdate.body.displayName).toBe('Alice Updated');
    expect(ownUpdate.body.username).toBe('alice_updated');
    expect(ownUpdate.body.role).toBe('customer');
    expect(ownUpdate.body).not.toHaveProperty('passwordHash');

    // Cannot delete another user
    const forbiddenDelete = await agent.delete(`/api/users/${otherId}`);
    expect(forbiddenDelete.status).toBe(403);

    // Can delete own account and session is cleared
    const selfDelete = await agent.delete(`/api/users/${userId}`);
    expect(selfDelete.status).toBe(200);
    expect(selfDelete.body.selfDeleted).toBe(true);

    const afterDelete = await agent.get('/api/users');
    expect(afterDelete.status).toBe(401);
  });

  test('admin sees dashboard link, all users, and can update/delete any user', async () => {
    const targetId = await createUser('Bob Customer', 'bob', 'bob@example.com', 'Password123!');
    const { agent } = await createAdminAndLogin(
      'admin@example.com',
      'adminuser',
      'Admin Boss',
      'Password123!'
    );

    // Admin dashboard includes link to /users
    const dashRes = await agent.get('/admin');
    expect(dashRes.status).toBe(200);
    expect(dashRes.text).toContain('/users');

    // Admin gets all users without passwordHash
    const listRes = await agent.get('/api/users');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(2);
    expect(listRes.body.every((u) => !Object.hasOwn(u, 'passwordHash'))).toBe(true);

    // Admin updates another user including role
    const updateRes = await agent.put(`/api/users/${targetId}`).send({
      displayName: 'Bob Promoted',
      username: 'bob_admin',
      email: 'bob.admin@example.com',
      role: 'admin'
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.displayName).toBe('Bob Promoted');
    expect(updateRes.body.role).toBe('admin');

    // Invalid ObjectId returns 400
    const badIdRes = await agent.put('/api/users/not-a-valid-id').send({
      displayName: 'X',
      username: 'x',
      email: 'x@example.com'
    });
    expect(badIdRes.status).toBe(400);

    // Non-existent valid ObjectId returns 404
    const missingId = new mongoose.Types.ObjectId().toString();
    const notFoundRes = await agent.put(`/api/users/${missingId}`).send({
      displayName: 'Ghost',
      username: 'ghost',
      email: 'ghost@example.com'
    });
    expect(notFoundRes.status).toBe(404);

    // Admin deletes another user -> 204
    const deleteRes = await agent.delete(`/api/users/${targetId}`);
    expect(deleteRes.status).toBe(204);

    // Deleting again -> 404
    const deleteAgain = await agent.delete(`/api/users/${targetId}`);
    expect(deleteAgain.status).toBe(404);
  });
});
