'use strict';
// Форми клубів (js/data/kits.js): таблиця не розходиться з базою, а дві команди на полі не сплутати.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/data/kits.js');
const K = FM.kits;
const club = (en) => db.clubs.find((c) => c.nameEn === en);

test('таблиця форм: кожен клуб є в базі, стилі й кольори відомі, кольори візерунка різні', () => {
  const names = new Set(db.clubs.map((c) => c.nameEn));
  assert.deepStrictEqual(Object.keys(K.CLUBS).filter((n) => !names.has(n)), []);
  for (const [n, row] of [...Object.entries(K.CLUBS), ...Object.entries(K.NATIONS)]) {
    const words = row.replace('/', ' ').split(/\s+/).filter((w) => !K.STYLES.includes(w));
    assert.ok(words.every((w) => K.PALETTE[w]), `${n}: невідомий колір у «${row}»`);
    assert.ok([2, 4].includes(words.length), `${n}: «${row}»`);
    const k = K.parse(row);
    assert.ok(K.diff(k.shirt, k.second) > 45, `${n}: кольори футболки зливаються`);
  }
});

test('форма є в кожного клубу: усі п’ять полів — справжні кольори', () => {
  for (const c of db.clubs) {
    const k = K.home(c);
    assert.ok(K.STYLES.includes(k.style), c.nameEn);
    for (const f of ['shirt', 'second', 'shorts', 'socks']) assert.match(String(k[f]), /^#[0-9a-f]{6}$/, `${c.nameEn}: ${f}`);
    const [a, b] = K.pair(c);
    assert.ok(K.diff(a, b) > 45, `${c.nameEn}: два кольори емблеми однакові (${a}, ${b})`);
  }
  assert.strictEqual(K.home(club('Barcelona')).style, 'stripes');
  assert.strictEqual(K.home(club('Celtic')).style, 'hoops');
});

test('у жодному матчі ліги команди й воротарі не зливаються', () => {
  let change = 0, all = 0;
  for (const l of db.leagues) {
    const cs = db.clubs.filter((c) => c.league === l.id);
    for (const h of cs) for (const a of cs) {
      if (h === a) continue;
      const [x, y] = K.match(h, a);
      assert.strictEqual(x, K.home(h), 'господарі завжди у своїй формі');
      assert.ok(!K.clash(x, y), `${h.nameEn} – ${a.nameEn}`);
      all++; if (y !== K.home(a)) change++;
      const gk = K.keepers([x, y]);
      assert.ok(K.diff(gk[0].shirt, gk[1].shirt) > 45, `${h.nameEn} – ${a.nameEn}: воротарі однакові`);
      for (const g of gk) for (const k of [x, y]) assert.ok(K.diff(g.shirt, k.shirt) > 40, `${h.nameEn} – ${a.nameEn}: воротар ${g.shirt} як ${k.shirt}`);
    }
  }
  assert.ok(change / all < 0.35, `гості перевдягаються надто часто: ${(100 * change / all).toFixed(0)}%`);
});

test('смугаста форма не зустрічається з однотонною кольору її смуг, а суддю видно серед обох команд і воротарів', () => {
  // раніше біле «Динамо» виходило проти біло-синіх «Квінз Парк Рейнджерс»
  const [x, y] = K.match(club('Queens Park Rangers'), club('Dynamo Kyiv'));
  assert.ok(K.diff(y.shirt, x.shirt) > 52 && K.diff(y.shirt, x.second) > 52, `гості у ${y.shirt} проти ${x.shirt}/${x.second}`);
  for (const l of db.leagues) {
    const cs = db.clubs.filter((c) => c.league === l.id);
    for (const h of cs) for (const a of cs) {
      if (h === a) continue;
      const ks = K.match(h, a), gk = K.keepers(ks), ref = K.referee(ks);
      for (const k of ks) assert.ok(K.diff(ref.shirt, k.shirt) > 60, `${h.nameEn} – ${a.nameEn}: суддя ${ref.shirt} як гравець ${k.shirt}`);
      for (const k of gk) assert.ok(K.diff(ref.shirt, k.shirt) > 40, `${h.nameEn} – ${a.nameEn}: суддя ${ref.shirt} як воротар ${k.shirt}`);
    }
  }
});

test('свої кольори клубу важливіші за таблицю, а зміна назви форму не міняє', () => {
  const b = club('Barcelona');
  assert.strictEqual(K.home({ ...b, colors: ['#00ff00', '#000000'], kitOwn: true }).style, 'plain');
  assert.deepStrictEqual([...K.pair({ ...b, colors: ['#00ff00', '#000000'], kitOwn: true })], ['#00ff00', '#000000']);
  globalThis.FM_DB = db;
  assert.strictEqual(K.home({ ...b, nameEn: 'Барса', name: 'Барса', edited: true }).style, 'stripes');
  delete globalThis.FM_DB;
});
