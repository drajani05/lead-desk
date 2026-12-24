import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('duplicate submission_id creates only one lead and sends one email', async () => {
  const t = await startTestServer();
  const payload = {
    name: 'Mobile User',
    email: 'mobile@mail.example',
    message: 'Slow network tap',
    submission_id: 'sub-uuid-001',
  };

  // Simulate two requests arriving at the same time with the same submission_id
  const [r1, r2] = await Promise.all([
    t.request('/api/leads', { method: 'POST', body: payload }),
    t.request('/api/leads', { method: 'POST', body: payload }),
  ]);

  assert.ok([200, 201].includes(r1.status));
  assert.ok([200, 201].includes(r2.status));
  assert.equal(r1.body.id, r2.body.id);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM leads').get().n, 1);
  assert.equal(t.db.prepare('SELECT COUNT(*) AS n FROM outbox').get().n, 1);
  await t.close();
});
