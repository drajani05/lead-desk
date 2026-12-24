import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('manager only sees leads belonging to their own team', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 2, role: 'manager', team: 'sales' });

  await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Sales Lead', email: 's@mail.example', message: 'Hi', team: 'sales' },
  });
  await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Accounts Lead', email: 'a@mail.example', message: 'Bill', team: 'accounts' },
  });

  const res = await t.request('/api/leads', { userId: 2 });
  assert.equal(res.status, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].team, 'sales');
  await t.close();
});
