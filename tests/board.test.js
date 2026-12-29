'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/world.js');
require('../js/rng.js');
require('../js/match.js');
require('../js/season.js');
require('../js/market.js');
require('../js/board.js');

const byName = (W, en) => [...W.clubs.values()].find((c) => c.nameEn === en);
function career(en) {
  const W = FM.createWorld(db);
  const state = { clubId: byName(W, en).id, season: FM.season.create(W, 'bd') };
  FM.market.init(W, state);
  FM.board.initSeason(W, state);
  return { W, state };
}

test('цілі правління: найсильніший — титул (у другому дивізіоні — підвищення), найслабший — виживання', () => {
  const { W } = career('Arsenal');
  for (const l of db.leagues) {
    const ranked = W.clubsOf(l.id).map((c) => [c.id, W.clubLevel(c.id)]).sort((a, b) => b[1] - a[1]);
    const tier2 = l.tier === 2;
    assert.strictEqual(FM.board.target(W, ranked[0][0]).kind, tier2 ? 'promotion' : 'title', l.id);
    assert.strictEqual(FM.board.target(W, ranked[ranked.length - 1][0]).kind, tier2 ? 'midtable' : 'survive', l.id);
  }
});

test('фінанси за сезон: клуби без трансферів не банкрутують і не багатіють безмежно', () => {
  const { W, state } = career('Shakhtar Donetsk');
  const start = new Map([...W.clubs.values()].map((c) => [c.id, c.balance]));
  while (!FM.season.isOver(state.season)) {
    FM.season.playWeek(state.season, W, {});
    FM.board.weekly(W, state);
  }
  FM.board.endSeason(W, state);
  for (const c of W.clubs.values()) {
    const d = c.balance - start.get(c.id);
    const yearIncome = c.income0 * 52;
    assert.ok(d > -0.12 * yearIncome, `${c.nameEn}: ${d.toFixed(1)}`);
    assert.ok(d < 0.4 * yearIncome, `${c.nameEn}: +${d.toFixed(1)} при доході ${yearIncome.toFixed(1)}`);
  }
  const f = state.board.fin;
  assert.ok(f.tv > 0 && f.tickets > 0 && f.wages > 0 && f.prize > 0);
});

test('серія поразок — звільнення; репутація й пропозиції роботи', () => {
  const { W, state } = career('Arsenal');
  const S = state.season;
  let fired = false;
  S.week = Math.min(...FM.season.clubFixtures(S, state.clubId).map((f) => f.w));
  for (let w = 0; w < 18 && !fired; w++) {
    for (const f of FM.season.fixturesOfWeek(S, S.week)) f.s = f.h === state.clubId ? [0, 3] : f.a === state.clubId ? [3, 0] : [1, 1];
    S.week++;
    fired = FM.board.weekly(W, state).fired;
  }
  assert.ok(fired, `довіра ${state.board.conf}`);
  const offers = FM.board.jobOffers(W, state, 3);
  assert.ok(offers.length === 3 && !offers.includes(state.clubId));
  const lvl = W.clubLevel(state.clubId);
  assert.ok(offers.every((id) => W.clubLevel(id) <= lvl + 5), 'після провалу — не кращі клуби');
  FM.board.takeJob(W, state, offers[0]);
  assert.strictEqual(state.clubId, offers[0]);
  assert.ok(state.board.target && state.board.conf > 40);
});

test('вдалий сезон підвищує репутацію', () => {
  const { W, state } = career('Bournemouth');
  const S = state.season;
  for (const f of S.fixtures) f.s = f.h === state.clubId ? [3, 0] : f.a === state.clubId ? [0, 3] : [1, 1];
  S.week = FM.season.weeks(S);
  const rep0 = state.board.rep;
  const r = FM.board.endSeason(W, state);
  assert.strictEqual(r.pos, 1);
  assert.ok(!r.fired && state.board.rep > rep0 + 8);
});

test('призові за місце додаються до кубкових, а не затирають їх', () => {
  const { W, state } = career('Arsenal');
  while (!FM.season.isOver(state.season)) { FM.season.playWeek(state.season, W, {}); FM.board.weekly(W, state); }
  state.board.fin.prize = 7; // кубкові й єврокубкові за сезон
  const v = FM.board.endSeason(W, state);
  assert.ok(state.board.fin.prize > 7 && v.prize === state.board.fin.prize);
});

test('довіра: команда на останньому місці не набирає довіру нічиїми з сильнішими', () => {
  const { W, state } = career('Coventry City');
  const S = state.season, me = state.clubId, lg = W.club(me).league;
  const top3 = new Set(W.clubsOf(lg).filter((c) => c.id !== me).sort((a, b) => W.clubLevel(b.id) - W.clubLevel(a.id)).slice(0, 3).map((c) => c.id));
  state.board.conf = 60;
  while (!FM.season.isOver(S) && !state.board.fired) {
    for (const f of S.fixtures.filter((x) => x.w === S.week && (x.h === me || x.a === me))) {
      const opp = f.h === me ? f.a : f.h;
      f.s = top3.has(opp) ? [1, 1] : f.h === me ? [0, 2] : [2, 0];
    }
    FM.season.playOthers(S, W, {});
    FM.board.weekly(W, state);
    FM.season.advance(S, W, {});
  }
  const t = FM.season.table(S, W, lg);
  assert.strictEqual(t[t.length - 1].id, me, 'останнє місце');
  assert.ok(state.board.fired || state.board.conf < 30, `довіра ${state.board.conf}`);
});

test('виліт коштує дорого: довіра падає, репутація теж, без запасу довіри — звільнення', () => {
  for (const [conf, fired] of [[70, false], [40, true]]) {
    const { W, state } = career('Coventry City');
    const S = state.season, me = state.clubId;
    for (const f of S.fixtures) f.s = f.h === me ? [0, 1] : f.a === me ? [1, 0] : [1, 1];
    S.week = FM.season.weeks(S);
    state.board.conf = conf; state.board.target.pos = 19; // промахнулися на одне місце
    const rep = state.board.rep, v = FM.board.endSeason(W, state);
    FM.board.relegated(W, state, v);
    assert.strictEqual(!!v.fired, fired, `довіра ${conf} → ${state.board.conf}`);
    assert.ok(state.board.conf <= conf - 25 && state.board.rep <= rep - 10);
    assert.match(v.verdict, /вилетіла/);
  }
});

test('довіра тяжіє до місця в таблиці: у зоні вильоту високою не буває', () => {
  const { W, state } = career('Coventry City');
  const lg = W.club(state.clubId).league, n = W.clubsOf(lg).length;
  assert.ok(FM.board.trustAt(lg, 17, n, n) <= 20 && FM.board.trustAt(lg, 17, 17, n) === 60);
  assert.ok(FM.board.trustAt(lg, 10, 5, n) > 75 && FM.board.trustAt(lg, 5, 10, n) < 20);
});

test('репутація: середняком до сотні не дійти, трофеї піднімають далі', () => {
  const { W, state } = career('Karpaty Lviv');
  const b = state.board, start = b.rep, merit = b.lvl - 60;
  for (let i = 0; i < 300; i++) FM.board.addRep(state, 1); // місії, преса, «тренер місяця» — кілька сезонів
  assert.ok(b.rep <= Math.max(start, merit + 8) + 0.1, `${start} → ${b.rep}`);
  for (let i = 0; i < 10; i++) FM.board.addRep(state, 4, 'season');
  assert.ok(b.rep <= merit + 20.1);
  const before = b.rep;
  for (let i = 0; i < 6; i++) FM.board.addRep(state, 6, 'big');
  assert.ok(b.rep > before + 12, `після трофеїв ${before} → ${b.rep}`);
  assert.ok(FM.board.addRep(state, -5) === -5);
});
