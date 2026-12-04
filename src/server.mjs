import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const page = readFileSync(new URL('./index.html', import.meta.url));
const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const actors = new Map([
  ['Bearer demo-operator', { id: 'operator-01', role: 'operator' }],
  ['Bearer demo-reviewer', { id: 'reviewer-01', role: 'reviewer' }],
]);

export function openDatabase() {
  const db = new DatabaseSync(':memory:');
  db.exec(schema);
  return db;
}

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

async function readJson(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw httpError(415, 'Expected JSON');
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 4096) {
      req.resume();
      throw httpError(413, 'Payload exceeds 4 KiB');
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw httpError(400, 'Invalid JSON');
  }
}

export function buildServer({ db = openDatabase(), clock = () => new Date(), log = () => {} } = {}) {
  const changeStudy = (id, actor, action, meaning, write) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      write();
      db.prepare('INSERT INTO audit_events (study_id, actor, action, meaning, timestamp) VALUES (?, ?, ?, ?, ?)')
        .run(id, actor.id, action, meaning, clock().toISOString());
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  const study = id => db.prepare('SELECT * FROM studies WHERE id = ?').get(id);
  const server = createServer(async (req, res) => {
    const requestId = randomUUID();
    const started = performance.now();
    res.setHeader('x-request-id', requestId);
    res.setHeader('cache-control', 'no-store');
    res.on('finish', () => log({ requestId, method: req.method, status: res.statusCode, ms: Math.round(performance.now() - started) }));
    const json = (status, value) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const path = req.url;
    try {
      if (req.method === 'GET' && path === '/health') return json(200, { status: 'ok' });
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        return res.end(page);
      }
      const actor = actors.get(req.headers.authorization);
      if (!actor) throw httpError(401, 'Demo authorization required');
      if (req.method === 'POST' && path === '/api/studies') {
        if (actor.role !== 'operator') throw httpError(403, 'Operator required');
        const body = await readJson(req);
        if (typeof body?.id !== 'string' || !/^SIM-[0-9]{4}$/.test(body.id) ||
            typeof body.digest !== 'string' || !/^[0-9a-f]{64}$/.test(body.digest)) {
          throw httpError(422, 'Use a synthetic study ID and a lowercase SHA-256 digest');
        }
        const current = study(body.id);
        if (current?.digest === body.digest) return json(200, current);
        if (current) throw httpError(409, 'Study ID already belongs to another digest');
        changeStudy(body.id, actor, 'RECEIVED', 'Synthetic capture received', () => {
          db.prepare("INSERT INTO studies VALUES (?, 'RECEIVED', ?)").run(body.id, body.digest);
        });
        return json(201, study(body.id));
      }
      const match = /^\/api\/studies\/(SIM-[0-9]{4})(?:\/(review|approve|audit))?$/.exec(path ?? '');
      if (!match) throw httpError(404, 'Route missing');
      const [, id, action] = match;
      if (action && actor.role !== 'reviewer') throw httpError(403, 'Reviewer required');
      const current = study(id);
      if (!current) throw httpError(404, 'Study missing');
      if (req.method === 'GET' && !action) return json(200, current);
      if (req.method === 'GET' && action === 'audit') {
        return json(200, db.prepare('SELECT actor, action, meaning, timestamp FROM audit_events WHERE study_id = ? ORDER BY id').all(id));
      }
      if (req.method !== 'POST' || !['review', 'approve'].includes(action)) throw httpError(404, 'Route missing');

      const body = await readJson(req);
      const approving = action === 'approve';
      if (approving && body?.confirm !== true) throw httpError(422, 'Explicit approval confirmation required');
      const expected = approving ? 'IN_REVIEW' : 'RECEIVED';
      const status = approving ? 'APPROVED' : 'IN_REVIEW';
      changeStudy(id, actor, status, approving ? 'Approved synthetic evidence for the demo' : 'Started review', () => {
        const result = db.prepare('UPDATE studies SET status = ? WHERE id = ? AND status = ?').run(status, id, expected);
        if (result.changes !== 1) throw httpError(409, 'Invalid study transition');
      });
      return json(200, study(id));
    } catch (error) {
      json(error.status ?? 500, { error: error.status ? error.message : 'Unable to save study change' });
    }
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildServer({ log: event => console.log(JSON.stringify(event)) })
    .listen(Number(process.env.PORT ?? 3100), '127.0.0.1');
}
