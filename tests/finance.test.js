'use strict';
// Спонсори (js/finance.js): пакети, багаторічні контракти, цілі, задоволення, продовження, виліт; ФФП минулого сезону.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/world.js');
for (const m of ['rng', 'match', 'season', 'data/names', 'data/countries', 'develop', 'market', 'board', 'morale', 'cups', 'club', 'nations', 'career', 'finance', 'money', 'events']) require(`../js/${m}.js`);
const byName = (W, en) => [...W.clubs.values()].find((c) => c.nameEn === en);
function fresh(en = 'Shakhtar Donetsk') {
  const W = FM.createWorld(db);
  const state = { clubId: byName(W, en).id, season: FM.season.create(W, 'fin') };
  FM.market.init(W, state); FM.board.initSeason(W, state); FM.club.init(W, state); FM.career.init(W, state);
  return { W, state };
}
const F = () => FM.finance;

test('пакети: футболка — 3 пропозиції, форма й рукав — по 2; бренди не повторюються', () => {
  const { W, state } = fresh();
  const all = F().ORDER.flatMap((s) => F().offers(W, state, s));
  assert.deepStrictEqual(F().ORDER.map((s) => F().offers(W, state, s).length), [3, 2, 2]);
  const shirt = F().offers(W, state, 'shirt');
  assert.strictEqual(new Set(shirt.map((o) => o.name)).size, 3);
  const fixed = shirt.find((o) => o.id === 'fixed');
  assert.ok(fixed.years === 3 && fixed.sign > 0 && fixed.rel > 0 && fixed.goal, 'довгий контракт з бонусом при підписанні, пунктом про виліт і ціллю');
  for (const o of all) assert.ok(o.perWeek > 0 && o.name && o.hint);
});

test('багаторічний контракт: бонус при підписанні, діє кілька сезонів, усі пакети платять щотижня', () => {
  const { W, state } = fresh();
  const c = W.club(state.clubId), b0 = c.balance;
  const d = F().choose(W, state, 'shirt', 'fixed');
  assert.ok(Math.abs(c.balance - b0 - d.sign) < 1e-6);
  assert.strictEqual(d.until, state.season.year + 2);
  F().choose(W, state, 'kit', 'royalty'); F().choose(W, state, 'sleeve', 'fixed');
  assert.strictEqual(F().all(state).length, 3);
  assert.ok(Math.abs(F().merchK(state) - 1.4) < 1e-9, 'роялті технічного спонсора: +40% атрибутики');
  const b1 = c.balance, k = FM.cal.weekK(state.season);
  const paid = F().week(W, state, false);
  const expect = F().all(state).reduce((s, x) => s + x.perWeek * k, 0);
  assert.ok(Math.abs(paid - expect) < 1e-3 && Math.abs(c.balance - b1 - paid) < 1e-3);
  state.season.year += 2;
  assert.ok(F().active(state, 'shirt'), 'третій сезон контракту');
  assert.ok(!F().active(state, 'sleeve'), 'рукав — на один сезон');
});

test('старе збереження: один спонсор на сезон стає пакетом «футболка»', () => {
  const { W, state } = fresh();
  state.sponsor = { id: 'mixed', name: 'Альта Мобайл', label: 'Змішаний', perWeek: 0.01, win: 0.004, trophy: 0.1, year: state.season.year, earned: 0.2 };
  const d = F().active(state, 'shirt');
  assert.ok(d && d.name === 'Альта Мобайл' && d.until === state.season.year && d.earned === 0.2);
  assert.strictEqual(state.sponsor, undefined);
  assert.strictEqual(F().shirtName(state), 'Альта Мобайл');
  assert.ok(F().week(W, state, true) > 0);
});

test('кінець контракту: задоволений спонсор продовжує з надбавкою, незадоволений іде', () => {
  const { W, state } = fresh();
  const shirt = F().choose(W, state, 'shirt', 'bonus'); // на 1 сезон
  const sleeve = F().choose(W, state, 'sleeve', 'fixed');
  shirt.sat = 90; sleeve.sat = 20;
  const news = F().seasonEnd(W, state, {});
  assert.ok(news.some((t) => t.includes(shirt.name) && t.includes('продовжити')));
  assert.ok(news.some((t) => t.includes(sleeve.name) && t.includes('не продовжує')));
  state.season.year++;
  assert.ok(!F().active(state, 'shirt'));
  const of = F().offers(W, state, 'shirt');
  assert.ok(of[0].renewal && of[0].name === shirt.name && of[0].raise > 1, 'продовження — перша пропозиція, з надбавкою');
  assert.ok(!F().offers(W, state, 'sleeve').some((o) => o.renewal));
  const d = F().choose(W, state, 'shirt', of[0].id);
  assert.ok(d.name === shirt.name && d.sat >= 55 && !state.spRenew.shirt);
});

test('виліт: пункт контракту зменшує виплати; провал сезону — дострокове розірвання', () => {
  const { W, state } = fresh();
  const d = F().choose(W, state, 'shirt', 'fixed');
  d.sat = 80;
  F().seasonEnd(W, state, { relegated: true });
  assert.ok(d.cut, 'виплати зменшено');
  state.season.year++;
  const k = FM.cal.weekK(state.season);
  assert.ok(Math.abs(F().week(W, state, false) - d.perWeek * (1 - d.rel) * k) < 1e-3);
  F().seasonEnd(W, state, { promoted: true });
  assert.ok(!d.cut, 'підвищення повертає виплати');
  // дуже незадоволений спонсор посеред контракту йде
  const { W: W2, state: s2 } = fresh();
  const d2 = F().choose(W2, s2, 'shirt', 'fixed');
  d2.sat = 5; d2.goal = { kind: 'pos', n: 0 }; // ціль провалено
  const news = F().seasonEnd(W2, s2, {});
  assert.ok(news.some((t) => t.includes('достроково')));
  s2.season.year++;
  assert.ok(!F().active(s2, 'shirt'));
});

test('ціль спонсора: прогрес, бонус за виконання', () => {
  const { W, state } = fresh();
  const d = F().choose(W, state, 'sleeve', 'goal');
  assert.ok(d.goal && d.goalBonus > 0);
  d.goal = { kind: 'fans', n: 10 }; // гарантовано виконана
  const pr = F().progress(W, state, d);
  assert.ok(pr.ok && pr.text.includes('фанатів'));
  const c = W.club(state.clubId), b0 = c.balance;
  const news = F().seasonEnd(W, state, {});
  assert.ok(news.some((t) => t.includes('виконано')));
  assert.ok(c.balance - b0 >= d.goalBonus - 1e-6);
});

test('ціна клубу: єврокубки й трофей піднімають пропозиції', () => {
  const { W, state } = fresh();
  const base = F().offers(W, state, 'shirt').find((o) => o.id === 'fixed');
  state.cups = { uel: { teams: [state.clubId] } };
  state.history = [{ year: state.season.year - 1, club: state.clubId, trophies: ['cup'] }];
  const cl = F().climate(W, state);
  assert.ok(cl.euro && cl.why.length >= 2);
  const rich = F().offers(W, state, 'shirt').find((o) => o.id === 'fixed');
  assert.ok(rich.perWeek / TIERK(rich) > base.perWeek / TIERK(base) * 1.2, `${base.perWeek} → ${rich.perWeek}`);
});
const TIERK = (o) => [0.9, 1, 1.12][o.tier];

test('ФФП: підсумок минулого сезону зберігається; події спонсорів працюють', () => {
  const { W, state } = fresh();
  state.board.fin = { tv: 10, tickets: 4, prize: 1, wages: 15, transfers: -12 };
  F().endSeason(W, state);
  assert.ok(state.ffpLast && !state.ffpLast.ok && state.ffpLast.ratio > F().LIMIT && state.ffpLast.fine > 0);
  state.board.fin = { tv: 0, tickets: 0, prize: 0, wages: 0, transfers: 0 };
  assert.strictEqual(F().income(state), 0);
  // скандал зі спонсором: розірвати контракт
  F().choose(W, state, 'shirt', 'fixed');
  const ev = FM.events.EVENTS.find((e) => e.id === 'sp_scandal');
  state.evPending = { id: ev.id, ask: 'x', ids: {}, opts: ev.opts.map(([l, h]) => [l, h]) };
  const txt = FM.events.answer(W, state, 0, (p) => p.name);
  assert.ok(txt.includes('розірвав') && !F().active(state, 'shirt'));
  assert.ok(!F().offers(W, state, 'shirt').some((o) => o.name === (state.spDropped[0] || {}).name), 'той самий бренд не пропонують знову');
  // спонсора вже немає — лист закривається без помилки
  state.evPending = { id: 'sp_shoot', ask: 'x', ids: {}, opts: [['a', 'b'], ['c', 'd']] };
  assert.ok(FM.events.answer(W, state, 0, (p) => p.name).includes('питання зняте'));
});

test('кінець сезону після підвищень і вильотів: ціль рахується за лігою сезону', () => {
  const { W, state } = fresh();
  const me = state.clubId, lg = W.club(me).league;
  const d = F().choose(W, state, 'shirt', 'fixed');
  d.goal = { kind: 'pos', n: 30 };
  for (const f of state.season.fixtures) if (f.l === lg) f.s = [1, 0];
  // інший клуб уже перейшов в іншу лігу (як після FM.season.promote)
  const other = W.clubsOf(lg).find((c) => c.id !== me);
  const otherLg = W.db.leagues.find((l) => l.id !== lg).id;
  const table = FM.season.table(state.season, W, lg); // до переходів
  other.league = otherLg;
  assert.throws(() => FM.season.table(state.season, W, lg), 'таблицю минулого сезону вже не порахувати');
  const news = F().seasonEnd(W, state, { table });
  assert.ok(news.some((t) => t.includes('виконано')));
});

test('передсезонне турне: варіанти за масштабом клубу, гроші, свіжість, спонсор; раз на сезон', () => {
  require('../js/tour.js');
  const { W, state } = fresh('Shakhtar Donetsk');
  state.season.week = 0;
  assert.ok(FM.tour.pending(W, state));
  const ids = FM.tour.offers(W, state).map((o) => o.id);
  assert.ok(ids.includes('camp') && ids.includes('home'));
  const tier = F().climate(W, state).tier;
  assert.strictEqual(ids.includes('usa'), tier >= 2);
  F().choose(W, state, 'shirt', 'fixed');
  const sat0 = F().active(state, 'shirt').sat;
  const c = W.club(state.clubId), b0 = c.balance, p = W.squad(state.clubId).find((x) => !x.loan);
  p.fitness = 90;
  const pick = ids.includes('asia') ? 'asia' : 'camp';
  const r = FM.tour.choose(W, state, pick);
  assert.ok(r.ok && r.fam > 0);
  if (pick === 'asia') {
    assert.ok(c.balance > b0 && p.fitness < 90 && F().active(state, 'shirt').sat > sat0);
  } else assert.ok(c.balance < b0 && p.fitness > 90);
  assert.ok(!FM.tour.pending(W, state), 'вдруге цього сезону не пропонують');
  assert.ok(!FM.tour.choose(W, state, 'nope').ok);
});
