import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { photoAI, withGemini } from './food-ai.js';

const PHOTO = { data: 'QUJD', mediaType: 'image/jpeg', note: 'cooked in ghee' };
const MEAL = { is_food: true, confidence: 'medium', note: 'Oil is a guess.', items: [{ name: 'Dal', portion: '1 bowl, about 180 g', kcal: 210, protein: 9, carbs: 30, fat: 5 }] };
const answer = (text, status = 'completed') => ({ status, steps: [{ type: 'thought', signature: 'x' }, { type: 'model_output', content: [{ type: 'text', text }] }] });
const replies = (body, status = 200) => async () => new Response(JSON.stringify(body), { status });
const fails = (body, status, code) => assert.rejects(withGemini(PHOTO, replies(body, status)), (e) => e.code === code);

const { log, env } = { log: console.error, env: { ...process.env } }; let logged;
beforeEach(() => { process.env.GEMINI_API_KEY = 'test-key'; delete process.env.GEMINI_MODEL; logged = ''; console.error = (...a) => { logged += a.join(' '); }; });
afterEach(() => { console.error = log; for (const k of ['GEMINI_API_KEY', 'GEMINI_MODEL']) if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; });

test('Gemini is used when its key is set, otherwise Claude', () => {
  assert.equal(photoAI(), 'google');
  process.env.GEMINI_API_KEY = ' '; assert.equal(photoAI(), 'anthropic');
  delete process.env.GEMINI_API_KEY; assert.equal(photoAI(), 'anthropic');
});
test('the photo goes to Google with the key in a header, and Google is asked not to store it', async () => {
  let sent;
  const out = await withGemini(PHOTO, async (url, o) => { sent = { url, ...o, body: JSON.parse(o.body) }; return new Response(JSON.stringify(answer(JSON.stringify(MEAL)))); });
  assert.deepEqual(out, MEAL);
  assert.equal(new URL(sent.url).host, 'generativelanguage.googleapis.com');
  assert.ok(!sent.url.includes('test-key')); assert.equal(sent.headers['x-goog-api-key'], 'test-key');
  assert.equal(sent.body.store, false); assert.equal(sent.body.model, 'gemini-3.5-flash-lite');
  assert.deepEqual(sent.body.input[0], { type: 'image', data: 'QUJD', mime_type: 'image/jpeg' });
  assert.match(sent.body.input[1].text, /cooked in ghee/); assert.ok(!sent.body.system_instruction.includes('ghee'));
  assert.deepEqual(sent.body.response_format.schema.required, ['is_food', 'confidence', 'note', 'items']);
});
test('a blocked, cut short or malformed answer is refused, and odd numbers are tidied', async () => {
  await fails(answer(JSON.stringify(MEAL), 'incomplete'), 200, 'no_result');
  await fails(answer('{"is_food": tr'), 200, 'no_result');
  await fails(answer('{"is_food": true}'), 200, 'no_result');
  await fails({ status: 'completed' }, 200, 'no_result');
  await fails({ error: { code: 'safety', message: '' } }, 400, 'no_result');
  const many = { ...MEAL, items: Array.from({ length: 14 }, () => ({ ...MEAL.items[0], fat: -3 })) };
  const out = await withGemini(PHOTO, replies(answer(JSON.stringify(many))));
  assert.equal(out.items.length, 10); assert.equal(out.items[0].fat, 0);
});
test('each Google error becomes a clear message, and the key never reaches the log', async () => {
  const error = (code, message = '') => ({ error: { code, message } });
  await fails(error('authentication', 'Key test-key is wrong'), 401, 'not_configured');
  await fails(error('invalid_request', 'API key not valid: test-key'), 400, 'not_configured');
  // The form Google really sent for a wrong key on 2027-01-01
  await fails([{ error: { code: 400, status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' } }], 400, 'not_configured');
  await fails([{ error: { code: 400, status: 'FAILED_PRECONDITION', message: 'Billing' } }], 400, 'no_credit');
  await fails(error('permission_denied'), 403, 'not_configured');
  await fails(error('payment_required'), 402, 'no_credit');
  await fails(error('failed_precondition'), 400, 'no_credit');
  await fails(error('rate_limit_exceeded'), 429, 'busy');
  await fails(error('quota_exceeded'), 429, 'busy');
  await fails(error('service_unavailable'), 503, 'busy');
  await fails(error('model_not_found'), 404, 'failed');
  await assert.rejects(withGemini(PHOTO, async () => { throw new TypeError('no internet'); }), (e) => e.code === 'offline');
  await assert.rejects(withGemini(PHOTO, async () => new Response('<html>', { status: 500 })), (e) => e.code === 'failed');
  assert.ok(logged && !logged.includes('test-key'));
});
