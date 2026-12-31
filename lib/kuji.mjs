import { PRIZES, TOTAL, prizeForSlot } from './prizes.mjs';
import { RULES_VERSION } from './rules.mjs';
export function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store, max-age=0', 'X-Content-Type-Options': 'nosniff' } });
}
function winner(row) { return { name: row.name, envelope: row.envelope, grade: prizeForSlot(row.reward_slot).grade, createdAt: row.created_at }; }
export async function getState(db) {
  const { results } = await db.prepare('SELECT name, envelope, reward_slot, created_at FROM draws ORDER BY created_at DESC, envelope DESC').all();
  const winners = results.map(winner);
  return { total: TOTAL, remaining: TOTAL - results.length, winners, prizes: PRIZES.map(p => ({ ...p, remaining: p.count - winners.filter(w => w.grade === p.grade).length })) };
}
// Allocation and insertion are ONE SQLite statement: no read-then-write inventory race.
export const DRAW_SQL = `WITH slots(slot) AS (VALUES ${Array.from({ length: TOTAL }, (_, i) => `(${i + 1})`).join(',')})
 INSERT INTO draws (request_id, name, name_key, envelope, reward_slot)
 SELECT ?, ?, ?, ?, slot FROM slots WHERE slot NOT IN (SELECT reward_slot FROM draws)
 ORDER BY random() LIMIT 1 RETURNING name, name_key, request_id, envelope, reward_slot, created_at`;
export function normalizeName(input) {
  if (typeof input !== 'string') return null;
  const name = input.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if ([...name].length < 1 || [...name].length > 16 || /[\p{Cc}\p{Cf}<>]/u.test(name)) return null;
  return { name, key: name.replace(/\s/gu, '').toLocaleLowerCase('ko-KR') };
}
// Owner-configured, short-lived maintenance. No visitor-supplied reset inputs or reset endpoint.
export async function applyRequestedTestReset(db, configuration) {
  if (!configuration) return false;
  let reset;
  try { reset = JSON.parse(configuration); } catch { throw new Error('Invalid maintenance configuration'); }
  if (!Number.isFinite(reset.expiresAt) || reset.expiresAt <= Date.now()) return false;
  if (!Array.isArray(reset.requestIds) || reset.requestIds.length < 1 || reset.requestIds.length > 20 || reset.requestIds.some(id => typeof id !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id))) throw new Error('Invalid maintenance request IDs');
  const placeholders = reset.requestIds.map(() => '?').join(',');
  await db.prepare(`DELETE FROM draws WHERE request_id IN (${placeholders}) RETURNING request_id`).bind(...reset.requestIds).all();
  return true;
}
export async function getResult(db, requestId) {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) return json({ error: '참여 정보를 확인할 수 없습니다.' }, 400);
  const row = await db.prepare('SELECT * FROM draws WHERE request_id = ?').bind(requestId).first();
  return row ? json({ winner: winner(row) }) : json({ error: '아직 추첨된 결과가 없습니다.' }, 404);
}
async function readBody(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > 4096) { await reader.cancel(); return null; } chunks.push(value); }
  const body = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder().decode(body);
}
export async function draw(request, db) {
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: '이 사이트에서 직접 참여해 주세요.' }, 403);
  if (!request.headers.get('Content-Type')?.includes('application/json')) return json({ error: '잘못된 요청입니다.' }, 415);
  const raw = await readBody(request);
  if (raw === null) return json({ error: '입력 내용이 너무 깁니다.' }, 413);
  let body;
  try { body = JSON.parse(raw); } catch { return json({ error: '입력 내용을 확인해 주세요.' }, 400); }
  const person = normalizeName(body?.name);
  const { requestId, envelope } = body ?? {};
  if (!person) return json({ error: '이름은 1~16자로 입력해 주세요. 특수 제어문자는 사용할 수 없습니다.' }, 400);
  if (typeof requestId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId)) return json({ error: '참여 정보를 확인해 주세요.' }, 400);
  if (!Number.isInteger(envelope) || envelope < 1 || envelope > TOTAL) return json({ error: '봉투를 하나 골라 주세요.' }, 400);
  // Read from a primary session so replicas cannot make an idempotency check stale.
  const prior = await db.prepare('SELECT * FROM draws WHERE request_id = ?').bind(requestId).first();
  if (prior) return json({ winner: winner(prior), replay: true });
  if (body.acceptedRules !== RULES_VERSION) return json({ error: '작은 약속에 동의한 뒤 참여해 주세요.', code: 'AGREEMENT_REQUIRED' }, 403);
  try {
    const row = await db.prepare(DRAW_SQL).bind(requestId, person.name, person.key, envelope).first();
    if (row) return json({ winner: winner(row) }, 201);
    return json({ error: '모든 쿠지가 소진되었습니다.', code: 'SOLD_OUT' }, 409);
  } catch (error) {
    const prior = await db.prepare('SELECT * FROM draws WHERE request_id = ?').bind(requestId).first();
    if (prior) return json({ winner: winner(prior), replay: true });
    const sameName = await db.prepare('SELECT * FROM draws WHERE name_key = ?').bind(person.key).first();
    if (sameName) return json({ error: '이미 참여한 이름입니다. 동명이인은 이름 뒤에 구분할 글자를 붙여 주세요.', code: 'DUPLICATE_NAME' }, 409);
    const taken = await db.prepare('SELECT * FROM draws WHERE envelope = ?').bind(envelope).first();
    if (taken) return json({ error: '다른 친구가 먼저 고른 봉투예요. 남은 봉투를 골라 주세요.', code: 'ENVELOPE_TAKEN' }, 409);
    console.error('Draw database failure', error instanceof Error ? error.message : 'unknown');
    return json({ error: '잠시 연결이 원활하지 않습니다. 같은 정보로 다시 시도해 주세요.', code: 'RETRY' }, 503);
  }
}
