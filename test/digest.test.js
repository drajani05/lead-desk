import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

test('digest includes late-night IST leads when server TZ is UTC', async () => {
  const prevTz = process.env.TZ;
  process.env.TZ = 'UTC';
  try {
    const runAt = new Date('2026-12-24T09:00:00+05:30');
    const t = await startTestServer({ clock: () => runAt });
    const lateNightUtc = new Date('2026-12-23T00:30:00.000+05:30').toISOString();
    t.db
      .prepare('INSERT INTO leads (name, email, message, team, created_at) VALUES (?, ?, ?, ?, ?)')
      .run('Night Lead', 'night@mail.example', 'Late enquiry', 'sales', lateNightUtc);

    const res = await t.request('/api/internal/digest', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(res.body.count, 1);
    assert.equal(res.body.leads[0].email, 'night@mail.example');
    await t.close();
  } finally {
    process.env.TZ = prevTz;
  }
});
