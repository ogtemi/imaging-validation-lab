import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { buildServer, openDatabase } from '../src/server.mjs';

const fixture = { id: 'SIM-1001', digest: 'a'.repeat(64) };
const study = '/api/studies/' + fixture.id;

async function setup(t) {
  const db = openDatabase();
  const events = [];
  const server = buildServer({ db, clock: () => new Date('2030-01-01T12:00:00Z'), log: event => events.push(event) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    db.close();
  });
  const call = (path, role, body) => {
    const headers = role ? { authorization: 'Bearer demo-' + role } : {};
    const options = body === undefined ? { headers } : {
      method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify(body)
    };
    return fetch('http://127.0.0.1:' + server.address().port + path, options);
  };
  return { db, events, call, capture: () => call('/api/studies', 'operator', fixture) };
}

test('IMG-01 retries reconcile to one study and one receipt', async t => {
  const { db, call, capture } = await setup(t);
  const responses = await Promise.all([capture(), capture()]);
  assert.deepEqual(responses.map(res => res.status).sort(), [200, 201]);
  assert.equal((await call('/api/studies', 'operator', {...fixture, digest:'b'.repeat(64)})).status, 409);
  assert.equal((await call('/api/studies', 'operator', {...fixture, digest:'invalid'})).status, 422);
  assert.equal(db.prepare('SELECT count(*) AS n FROM studies').get().n, 1);
  assert.equal(db.prepare('SELECT count(*) AS n FROM audit_events').get().n, 1);
});

test('IMG-02 approval requires the reviewer, the correct state and explicit confirmation', async t => {
  const { capture, call } = await setup(t);
  await capture();
  assert.equal((await call(study + '/approve', undefined, {confirm:true})).status, 401);
  assert.equal((await call(study + '/approve', 'operator', {confirm:true})).status, 403);
  assert.equal((await call(study + '/approve', 'reviewer', {confirm:true})).status, 409);
  assert.equal((await call(study + '/review', 'reviewer', {})).status, 200);
  assert.equal((await call(study + '/approve', 'reviewer', {confirm:false})).status, 422);
  const outcomes = await Promise.all([
    call(study + '/approve', 'reviewer', {confirm:true}),
    call(study + '/approve', 'reviewer', {confirm:true})
  ]);
  assert.deepEqual(outcomes.map(res => res.status).sort(), [200, 409]);
});

test('IMG-03 audit captures actor, action, meaning, timestamp and prevents edits', async t => {
  const { capture, call, db, events } = await setup(t);
  await capture();
  await call(study + '/review', 'reviewer', {});
  await call(study + '/approve', 'reviewer', {confirm:true});
  const res = await call(study + '/audit', 'reviewer');
  const rows = await res.json();
  assert.deepEqual(rows.map(row => row.action), ['RECEIVED', 'IN_REVIEW', 'APPROVED']);
  assert.deepEqual(rows.at(-1), {
    actor: 'reviewer-01', action: 'APPROVED', meaning: 'Approved synthetic evidence for the demo',
    timestamp: '2030-01-01T12:00:00.000Z'
  });
  assert.ok(events.some(event => event.requestId === res.headers.get('x-request-id')));
  assert.equal((await call(study + '/audit', 'operator')).status, 403);
  assert.throws(() => db.exec('DELETE FROM audit_events'), /append-only/);
  assert.throws(() => db.exec("UPDATE audit_events SET actor = 'altered'"), /append-only/);
});

test('IMG-04 audit storage failure rolls back status and permits recovery', async t => {
  const { capture, call, db } = await setup(t);
  await capture();
  await call(study + '/review', 'reviewer', {});
  db.exec(`CREATE TRIGGER fail_insert BEFORE INSERT ON audit_events
    BEGIN SELECT RAISE(ABORT, 'Injected audit failure'); END;`);
  assert.equal((await call(study + '/approve', 'reviewer', {confirm:true})).status, 500);
  assert.equal((await (await call(study, 'reviewer')).json()).status, 'IN_REVIEW');
  assert.equal(db.prepare('SELECT count(*) AS n FROM audit_events').get().n, 2);
  db.exec('DROP TRIGGER fail_insert');
  assert.equal((await call(study + '/approve', 'reviewer', {confirm:true})).status, 200);
});

test('IMG-06 handles 30 overlapping reads within the demo latency budget', async t => {
  const { capture, call } = await setup(t);
  assert.equal((await capture()).status, 201);
  const timings = await Promise.all(Array.from({length:30}, async () => {
    const start = performance.now();
    const result = await call(study, 'reviewer');
    assert.equal(result.status, 200);
    assert.equal((await result.json()).status, 'RECEIVED');
    return performance.now() - start;
  }));
  timings.sort((a, b) => a - b);
  const p95 = timings[Math.ceil(timings.length * .95) - 1];
  t.diagnostic('Local p95 ' + p95.toFixed(1) + ' ms for 30 reads');
  assert.ok(p95 < 2000);
});
