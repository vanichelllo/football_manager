'use strict';
// Портрети гравців (js/portrait.js): сталі, у формі клубу, без дірок у малюнку.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'data', 'db.js'), 'utf8'), ctx);
const db = ctx.window.FM_DB;
const FM = require('../js/data/kits.js');
require('../js/portrait.js');
const P = FM.portrait;
const club = (en) => db.clubs.find((c) => c.nameEn === en);

test('портрет сталий: той самий гравець завжди має той самий вигляд, а різні гравці — різний', () => {
  assert.deepStrictEqual(P.look('p1'), P.look('p1'));
  const seen = new Set(db.players.slice(0, 2000).map((p) => { const l = P.look(p.id); return [l.skin, l.hair, l.cut, l.beard].join('|'); }));
  assert.ok(seen.size > 150, `різних облич лише ${seen.size}`);
});

test('малюнок цілий для кожної зачіски й кожного візерунка футболки', () => {
  const ids = {};
  for (const p of db.players) ids[P.look(p.id).cut] = p.id;
  assert.strictEqual(Object.keys(ids).length, 8, 'трапляються всі зачіски');
  for (const id of Object.values(ids)) for (const style of FM.kits.STYLES) {
    const s = P.svg({ id, kit: { style, shirt: '#d3141f', second: '#f4f5f3' } });
    assert.ok(!/undefined|NaN|null/.test(s), `${style}: ${s.slice(0, 200)}`);
    assert.ok(s.startsWith('<svg ') && s.endsWith('</svg>'));
    const open = (s.match(/<(?!\/)[a-zA-Z]+[^>]*[^/]>/g) || []).length, close = (s.match(/<\//g) || []).length;
    assert.strictEqual(open, close, `${style}: теги не закриті`);
    if (style !== 'plain') assert.ok(s.includes('fill="#f4f5f3" clip-path'), `${style}: візерунка не видно`);
  }
});

test('форма на портреті: клубна, у воротаря — воротарська, без клубу — сіра', () => {
  const c = club('Barcelona');
  assert.strictEqual(P.kit(c, false), FM.kits.home(c));
  assert.ok(FM.kits.diff(P.kit(c, true).shirt, FM.kits.home(c).shirt) > 45);
  assert.strictEqual(P.kit(null, true), P.FREE);
  assert.ok(P.src({ id: 'x', kit: P.kit(c, false) }).startsWith('data:image/svg+xml,'));
});
