import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, readReminders, reminderTimes } from '../src/reminders.js';

test('reminder times follow the settings', () => {
  assert.deepEqual(reminderTimes(DEFAULTS, [1]), []);
  const s = structuredClone(DEFAULTS); s.water = { on: true, from: '09:00', to: '14:59', every: 2 }; s.meals = { on: true, times: ['08:30', '13:00', '13:00'] }; s.workout.on = true;
  const t = reminderTimes(s, [5, 1]);
  assert.deepEqual(t.filter((x) => x.kind === 'water').map((x) => x.minute), [540, 660, 780]); assert.deepEqual(t.filter((x) => x.kind === 'meal').map((x) => x.minute), [510, 780]);
  assert.deepEqual(t.find((x) => x.kind === 'workout'), { kind: 'workout', minute: 1080, days: [1, 5] }); assert.equal(reminderTimes(s, []).some((x) => x.kind === 'workout'), false);
  assert.deepEqual(reminderTimes({ ...s, water: { on: true, from: '21:00', to: '09:00', every: 1 } }, []).filter((x) => x.kind === 'water'), []);
});
test('damaged reminder settings fall back to the defaults', () => {
  for (const x of [undefined, '', 'null', '{', '[]']) assert.deepEqual(readReminders(x), DEFAULTS);
  assert.deepEqual(readReminders(JSON.stringify({ water: { on: true, from: '25:00', every: 9 }, meals: { times: ['07:00'] } })), { water: { on: true, from: '09:00', to: '21:00', every: 2 }, meals: { on: false, times: ['07:00', '13:00', '20:00'] }, workout: { on: false, time: '18:00' } });
});
