'use strict';
// Склад на матч: ваш склад, найсильніший, помірна й активна ротація (FM.rotateIds і season.sideFor).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/world.js');
for (const m of ['rng', 'match', 'season', 'data/names', 'data/countries', 'develop', 'market', 'morale', 'club', 'dressing', 'rivals']) require(`../js/${m}.js`);
const W = FM.createWorld(db);
const club = (en) => [...W.clubs.values()].find((c) => c.nameEn === en);

const setup = () => {
  const ps = W.squad(club('Dynamo Kyiv').id).map((p) => ({ ...p, fitness: 100 }));
  const tac = { formation: '4-3-3', ids: FM.pickLineup(ps, '4-3-3').xi.map((x) => x.player.id) };
  return { ps, tac, byId: new Map(ps.map((p) => [p.id, p])) };
};

test('мій склад: без змін', () => {
  const { ps, tac } = setup();
  ps.find((p) => p.id === tac.ids[5]).fitness = 60;
  assert.deepStrictEqual(FM.rotateIds(ps, '4-3-3', tac, 'fixed'), tac.ids);
});

test('помірна ротація: утомлений відпочиває, свіжі лишаються', () => {
  const { ps, tac } = setup();
  const tired = ps.find((p) => p.id === tac.ids[6]); tired.fitness = 74;
  const ids = FM.rotateIds(ps, '4-3-3', tac, 'rotate');
  assert.ok(!ids.includes(tired.id), 'утомлений не в основі');
  assert.strictEqual(new Set(ids).size, 11);
  assert.strictEqual(ids.filter((id, i) => id !== tac.ids[i]).length, 1, 'змінено лише одну позицію');
  // свіжість 85% — для помірної ротації ще нормально
  tired.fitness = 85;
  assert.deepStrictEqual(FM.rotateIds(ps, '4-3-3', tac, 'rotate'), tac.ids);
});

test('активна ротація: проти слабшого суперника відпочивають троє лідерів', () => {
  const { ps, tac, byId } = setup();
  const leaders = tac.ids.map((id) => byId.get(id)).filter((p) => p.roles[0] !== 'GK').sort((a, b) => b.ca - a.ca).slice(0, 3);
  const easy = FM.rotateIds(ps, '4-3-3', tac, 'heavy', { easy: true });
  for (const p of leaders) assert.ok(!easy.includes(p.id), 'лідер відпочиває');
  assert.deepStrictEqual(FM.rotateIds(ps, '4-3-3', tac, 'heavy', { easy: false }), tac.ids, 'з рівним суперником — ваш склад');
});

test('найсильніший: виснажений не грає, воротар — воротар', () => {
  const { ps, tac, byId } = setup();
  const star = byId.get(tac.ids[9]); star.fitness = 55;
  const ids = FM.rotateIds(ps, '4-3-3', tac, 'best');
  assert.ok(!ids.includes(star.id));
  assert.strictEqual(byId.get(ids[0]).roles[0], 'GK');
});

test('season.sideFor: політика ротації тренера-людини діє в матчі', () => {
  const S = FM.season.create(W, 'rot');
  const id = club('Dynamo Kyiv').id;
  const ps = W.squad(id);
  const tactics = { formation: '4-3-3', ids: FM.pickLineup(ps, '4-3-3').xi.map((x) => x.player.id), mentality: 'balanced', pressing: 'normal', passing: 'mixed' };
  const tired = W.player(tactics.ids[7]), f0 = tired.fitness;
  tired.fitness = 70;
  try {
    const xi = (rotation) => FM.season.sideFor(S, W, id, { clubId: id, tactics: { ...tactics, rotation } }, null, true).lineup.xi.map((x) => x.player.id);
    assert.ok(xi('fixed').includes(tired.id), 'мій склад — грає');
    assert.ok(!xi('rotate').includes(tired.id), 'ротація — відпочиває');
  } finally { tired.fitness = f0; }
});
