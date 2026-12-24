import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, migrate } from '../server/db.js';
import { createApp } from '../server/app.js';

test('leadsToday persists across server instances in IST', async () => {
  const db = openDb(':memory:');
  migrate(db);
  const now = new Date('2026-12-24T10:00:00+05:30');

  const app1 = createApp({ db, clock: () => now });
  const s1 = await new Promise((r) => { const s = app1.listen(0, () => r(s)); });
  await fetch(`http://127.0.0.1:${s1.address().port}/api/leads`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'A', email: 'a@mail.example', message: 'Hi' }),
  });
  await new Promise((r) => s1.close(r));

  const app2 = createApp({ db, clock: () => now });
  const s2 = await new Promise((r) => { const s = app2.listen(0, () => r(s)); });
  const res = await fetch(`http://127.0.0.1:${s2.address().port}/api/stats`).then((r) => r.json());
  assert.equal(res.leadsToday, 1);
  await new Promise((r) => s2.close(r));
});

