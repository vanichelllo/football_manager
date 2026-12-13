'use strict';
// Емоції гри (js/drama.js): дострокові рішення таблиці, що на кону, ювілеї, оголошення ветеранів.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/world.js');
for (const m of ['rng', 'match', 'season', 'data/names', 'data/countries', 'develop', 'market', 'morale', 'club', 'dressing', 'rivals', 'drama']) require(`../js/${m}.js`);
const W = FM.createWorld(db);
const club = (en) => [...W.clubs.values()].find((c) => c.nameEn === en);
const name = (p) => p.name, cname = (c) => c.name;

/** Сезон, де всі тури ліги, крім останніх keep, зіграно: me виграє все, решта — нічиї. */
function seasonWith(me, keep, res = 'win') {
  const S = FM.season.create(W, 'drama-' + me + keep + res);
  const lg = W.club(me).league, fx = S.fixtures.filter((f) => f.l === lg);
  const last = Math.max(...fx.map((f) => f.r));
  for (const f of fx) {
    if (f.r > last - keep) continue;
    const mine = f.h === me || f.a === me;
    f.s = !mine ? [1, 1] : res === 'win' ? (f.h === me ? [3, 0] : [0, 3]) : (f.h === me ? [0, 3] : [3, 0]);
  }
  return S;
}

test('чемпіонство достроково: рахує й тоді, коли лишилися тури', () => {
  const me = club('Shakhtar Donetsk').id;
  const S = seasonWith(me, 3);
  const c = FM.drama.clinch(S, W, me);
  assert.ok(c.champion, 'велика перевага — титул гарантовано');
  assert.strictEqual(c.rem, 3);
  const S2 = FM.season.create(W, 'drama-empty');
  assert.ok(!FM.drama.clinch(S2, W, me).champion, 'на старті сезону — ні');
});

test('виліт неминучий, коли клуб програв усе', () => {
  const me = club('Shakhtar Donetsk').id;
  const S = seasonWith(me, 2, 'loss');
  const c = FM.drama.clinch(S, W, me);
  assert.ok(c.relegated && !c.safe && !c.champion);
});

test('що на кону: реванш і серія поразок', () => {
  const me = club('Shakhtar Donetsk').id;
  const S = seasonWith(me, 6, 'loss');
  const f = S.fixtures.find((x) => !x.s && (x.h === me || x.a === me));
  const opp = f.h === me ? f.a : f.h;
  const state = { clubId: me, season: S, coach: { clubs: [] } };
  const st = FM.drama.stakes(W, S, state, { kind: 'league', f, opp, home: f.h === me, day: 6 }, name, cname);
  const txt = st.map((x) => x.text).join(' | ');
  assert.match(txt, /Реванш|поразок поспіль|виживання|Зона вильоту/);
  assert.ok(st.length <= 4);
});

test('що на кону: фінал кубка й другий матч з результатом першого', () => {
  const me = club('Shakhtar Donetsk').id, opp = club('Dynamo Kyiv').id;
  const S = FM.season.create(W, 'drama-cup');
  const state = { clubId: me, season: S, coach: { clubs: [] } };
  const fin = FM.drama.stakes(W, S, state, { kind: 'cup', opp, home: true, pend: { cup: { name: 'Кубок' }, round: { size: 2, weeks: [1] }, tie: { a: me, b: opp, legs: [] }, leg: 0 } }, name, cname);
  assert.match(fin[0].text, /ФІНАЛ/);
  const leg2 = FM.drama.stakes(W, S, state, { kind: 'cup', opp, home: false, pend: { cup: { name: 'Кубок' }, round: { size: 8, weeks: [1, 2] }, tie: { a: me, b: opp, legs: [[1, 3]] }, leg: 1 } }, name, cname);
  assert.ok(leg2.some((x) => /різницею в 2/.test(x.text)), leg2.map((x) => x.text).join(' | '));
});

test('ювілеї: 100-й матч, перший гол вихованця, хет-трик', () => {
  const me = club('Shakhtar Donetsk').id;
  const S = FM.season.create(W, 'drama-ms');
  const [a, b] = W.squad(me);
  const keepA = { career: a.career, youth: a.youth }, keepB = { career: b.career, youth: b.youth };
  try {
    a.career = [[S.year - 1, me, 99, 10, 0, 70]]; S.ps[a.id] = [1, 0, 0, 70, 0, 0];
    b.career = []; b.youth = true; S.ps[b.id] = [3, 3, 0, 80, 0, 0];
    const m = { ratings: [{ team: 0, player: a, goals: 0 }, { team: 0, player: b, goals: 3 }] };
    const out = FM.drama.milestones(W, S, me, m, 0, name).map((x) => x.text).join(' | ');
    assert.match(out, /100-й матч/);
    assert.match(out, /Вихованець академії .* перший гол/);
    assert.match(out, /Хет-трик/);
  } finally { Object.assign(a, keepA); Object.assign(b, keepB); }
});

test('ветерани оголошують про завершення кар’єри наперед (прощальний матч)', () => {
  const me = club('Shakhtar Donetsk').id;
  const S = FM.season.create(W, 'drama-ret');
  const p = W.squad(me).find((x) => x.born), keep = { born: p.born };
  const shift = 38 - W.age(p);
  p.born = String(Number(p.born.slice(0, 4)) - shift) + p.born.slice(4); // 38 років
  try {
    assert.ok(W.age(p) >= 37);
    const out = FM.drama.announceRetirements(W, S, me, FM.rng('r'));
    assert.ok(out.includes(p) && p.retiring === S.year);
  } finally { Object.assign(p, keep); delete p.retiring; delete p.retireNo; }
});
