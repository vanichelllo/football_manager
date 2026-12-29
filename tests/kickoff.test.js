'use strict';
// Час початку матчу (js/calendar.js): його немає в базі, тож він випадає за днем тижня; увечері — прожектори.
const test = require('node:test');
const assert = require('node:assert');
const FM = require('../js/world.js');
require('../js/rng.js');
require('../js/calendar.js');

const days = (from, n) => Array.from({ length: n }, (_, i) => new Date(Date.UTC(...from) + i * 864e5).toISOString().slice(0, 10));
const hour = (t) => { const [h, m] = t.split(':').map(Number); return h + m / 60; };

test('той самий матч завжди має той самий час, а час годиться для дня тижня', () => {
  for (const d of days([2026, 6, 1], 365)) for (const seed of ['a-b', 'c-d']) {
    const k = FM.cal.kickoff(d, seed);
    assert.deepStrictEqual(FM.cal.kickoff(d + 'T18:30:00.000Z', seed), k, 'година в даті нічого не міняє');
    assert.match(k.time, /^\d{2}:\d{2}$/);
    const wd = new Date(d + 'T12:00:00Z').getUTCDay(), h = hour(k.time);
    if (wd === 0 || wd === 6) assert.ok(h >= 13 && h <= 20, `${d}: ${k.time}`);
    else assert.ok(h >= 18 && h <= 21, `${d}: ${k.time}`);
  }
});

test('прожектори: взимку ввечері темно, влітку о 18:00 ще світло, удень світло завжди', () => {
  const all = days([2026, 6, 1], 365).flatMap((d) => ['a-b', 'c-d', 'e-f'].map((s) => ({ d, m: +d.slice(5, 7), ...FM.cal.kickoff(d, s) })));
  assert.ok(all.filter((k) => hour(k.time) <= 15).every((k) => !k.night), 'о 13:00 і 15:00 — день');
  assert.ok(all.filter((k) => [11, 12, 1].includes(k.m) && hour(k.time) >= 17).every((k) => k.night), 'узимку ввечері — прожектори');
  assert.ok(all.filter((k) => [6, 7].includes(k.m) && hour(k.time) <= 19).every((k) => !k.night), 'улітку до 20-ї світло');
  const share = all.filter((k) => k.night).length / all.length;
  assert.ok(share > 0.35 && share < 0.8, `вечірніх матчів ${(100 * share).toFixed(0)}%`);
});
