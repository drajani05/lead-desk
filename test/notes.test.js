import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, addUser } from './helpers.js';

test('legacy notes with NULL content still display body text', async () => {
  const t = await startTestServer();
  addUser(t.db, { id: 1, role: 'admin', team: 'sales' });
  const leadRes = await t.request('/api/leads', {
    method: 'POST',
    body: { name: 'Lead', email: 'l@mail.example', message: 'Hi' },
  });

  // Simulate a note created before migration 003 (body set, content NULL)
  t.db
    .prepare('INSERT INTO notes (lead_id, author_id, body, content) VALUES (?, ?, ?, NULL)')
    .run(leadRes.body.id, 1, 'Important legacy note');

  const detail = await t.request(`/api/leads/${leadRes.body.id}`, { userId: 1 });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.notes.length, 1);
  assert.equal(detail.body.notes[0].text, 'Important legacy note');
  await t.close();
});
