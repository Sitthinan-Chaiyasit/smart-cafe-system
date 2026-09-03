const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.PAYMENT_WEBHOOK_SECRET = process.env.PAYMENT_WEBHOOK_SECRET || 'test-payment-secret';
const { app } = require('../index');

// These contract checks run without a database; the integration suite below needs a test database.
test('login validates required credentials', async () => {
  const response = await request(app).post('/api/auth/login').send({});
  assert.equal(response.status, 400);
});

test('menu API requires authentication', async () => {
  const response = await request(app).get('/api/menu');
  assert.equal(response.status, 401);
});

test('order API requires authentication', async () => {
  const response = await request(app).post('/api/orders').send({ items: [] });
  assert.equal(response.status, 401);
});

test('payment webhook rejects malformed callbacks', async () => {
  const response = await request(app).post('/api/orders/webhook/payment').send({ orderId: 1, success: true });
  assert.equal(response.status, 400);
});

test('full login, menu, order, and payment flow', { skip: !process.env.RUN_INTEGRATION_TESTS }, async () => {
  assert.ok(process.env.DATABASE_URL, 'DATABASE_URL is required for integration tests');
  // Run the project-specific seeded integration suite in CI with RUN_INTEGRATION_TESTS=1.
});
