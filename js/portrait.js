// Портрети гравців: малюнок у формі клубу (візерунок і кольори з js/data/kits.js), воротар — у воротарській.
// Зовнішності справжніх гравців у базі немає, тож гра її не вгадує: відтінки шкіри нейтральні, зачіска й борода випадкові,
// але сталі — і ті самі, що в постаті гравця у 3D-матчі (js/view3d-body.js бере їх звідси).
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const SKIN = ['#e6b893', '#d9a67e', '#c99369', '#b98057'];
  const HAIR = ['#1a1411', '#33231a', '#54371f', '#75552f', '#0e0e0e'];
  /** Вигляд гравця за id: cut — зачіска (3 — пишна, 4 — «їжак», 7 — лиса голова), beard — борода. */
  function look(id) {
    const h = hash(String(id));
    return { h, skin: SKIN[h % SKIN.length], hair: HAIR[(h >> 3) % HAIR.length], cut: (h >> 9) % 8, beard: (h >> 13) % 3 === 0 };
  }

  const shade = (c, k) => FM.kits.mix(c, k < 0 ? '#000000' : '#ffffff', Math.abs(k));
  const BODY = 'M5 96c1.4-13.6 8.4-20.2 21-23.4L38 69h20l12 3.6C82.6 75.8 89.6 82.4 91 96z';
  /** Візерунок футболки прямокутниками; обрізається по плечах. */
  function pattern(k) {
    const r = (x, y, w, h) => `<path d="M${x} ${y}h${w}v${h}h${-w}z"/>`;
    const list = {
      sleeves: () => '<path d="M0 60h24l-5 36H0zM72 60h24v36H77z"/>',
      stripes: () => [8, 25.5, 43, 60.5, 78].map((x) => r(x, 60, 10, 36)).join(''),
      hoops: () => [72, 86].map((y) => r(0, y, 96, 7)).join(''),
      halves: () => r(48, 60, 48, 36),
      quarters: () => r(48, 60, 48, 22) + r(0, 82, 48, 14),
      band: () => r(0, 82, 96, 9),
      pale: () => r(38, 60, 20, 36),
      sash: () => '<path d="M14 60h16l44 36H54z"/>',
      diag: () => '<path d="M0 60h96L30 96H0z"/>',
      cross: () => r(42, 60, 12, 36) + r(0, 82, 96, 9),
      check: () => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [0, 1, 2].map((j) => ((i + j) % 2 ? '' : r(i * 12, 62 + j * 12, 12, 12))).join('')).join(''),
    }[k.style];
    return list ? `<g fill="${k.second}" clip-path="url(#b)">${list()}</g>` : '';
  }
  // Зачіски: back — за головою, top — поверх неї
  const CUTS = [
    { top: 'M29.6 38.5C28 22.5 36.4 14.6 48 14.6S68 22.5 66.4 38.5c-1.3-5.6-2.7-9-5.2-11.4-4.7 2.2-19.6 2.6-26-.6-2.7 2.8-4.3 6.4-5.6 12z' },                  // коротка
    { top: 'M29.4 39C27 21 37 13 49.6 13.6 62 14.2 69 22.4 66.6 39c-1-6.2-2.4-9.6-4.6-12-7.6 1.6-16.4.2-22.6-4.6-3.4 4.6-7.6 8.4-10 16.6z' },                   // на бік
    { top: 'M29.8 37.5C28.4 21 35.6 11.4 50 11.2c11.6-.2 18.4 9.2 16.2 26.3-1.2-5.2-2.2-8.2-4.4-10.8-3.6-1.4-7-3.8-9.4-3.4-7.6 1-14.2.6-17.6 3-2.8 2.6-4 6-5 11.2z' }, // чуб угору
    { back: 'M48 6.4c-15.4 0-24.6 9.8-24.2 24 .2 7 2.6 12 6.4 15.2h35.6c3.8-3.2 6.2-8.2 6.4-15.2.4-14.2-8.8-24-24.2-24z', top: 'M30 38c-.6-10.4 6.2-16.2 18-16.2S66.6 27.6 66 38c2.8-9.6 1.4-23.4-18-23.4S27.2 28.4 30 38z' }, // пишна
    { top: 'M30.2 35.6C30 22 37.2 15.8 48 15.8S66 22 65.8 35.6c-1.2-4.4-2.8-7.4-5.2-9.4-6.2-2-19-2-25.2 0-2.4 2-4 5-5.2 9.4z', soft: 1 },                       // «їжак»
    { back: 'M48 11.6c-14 0-21.8 8.8-21.6 22.4.1 9.4 1.6 17.4 5.4 22.4h32.4c3.8-5 5.3-13 5.4-22.4.2-13.6-7.6-22.4-21.6-22.4z', top: 'M29.6 41C27.4 22 36 13.2 48 13.2S68.6 22 66.4 41c-1.8-8.8-6.2-14.6-16.6-17.4C40 26 32.2 31.4 29.6 41z' }, // довша
    { top: 'M29.6 39.5C28 23 36 14.4 48.4 14.4c12 0 19.6 8.4 18 25.1-.9-5.2-1.9-8-3.2-10.2-8.6 2.4-21.8 1.6-30-.4-1.7 2.6-2.8 5.6-3.6 10.6z' },                 // чубчик
    null,                                                                                                                                                        // лиса голова
  ];
  /** Малюнок як текст SVG. o: { id, kit, gk } */
  function svg(o) {
    const L = look(o.id), k = o.kit, cut = CUTS[L.cut], dark = FM.kits.mix(L.skin, '#7d4429', 0.34), line = FM.kits.mix(L.skin, '#4a2415', 0.6);
    const brow = L.cut === 7 ? '#33231a' : L.hair, wide = ((L.h >> 16) % 3) * 0.7, eye = 41.4 + ((L.h >> 18) % 3) * 0.5; // обличчя трохи різні
    const collar = FM.kits.diff(k.shirt, k.second) > 45 ? k.second : shade(k.shirt, FM.kits.lum(k.shirt) > 0.5 ? -0.25 : 0.35);
    const bg = [shade(FM.kits.look(k), -0.42), shade(FM.kits.look(k), -0.74)];
    const rx = 17.2 + wide;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><defs><clipPath id="b"><path d="${BODY}"/></clipPath><clipPath id="f"><path d="M${48 - rx} 36c0-12 6.6-19 ${rx}-19s${rx} 7 ${rx} 19c0 14.6-8.2 26.4-${rx} 26.4S${48 - rx} 50.6 ${48 - rx} 36z"/></clipPath>`
      + `<radialGradient id="g" cx=".5" cy=".34" r=".8"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient></defs>`
      + '<path fill="url(#g)" d="M0 0h96v96H0z"/>'
      + (cut && cut.back ? `<path fill="${shade(L.hair, 0.02)}" d="${cut.back}"/>` : '')
      + `<path fill="${dark}" d="M39.4 52h17.2v17.6c0 4.4-3.8 7.4-8.6 7.4s-8.6-3-8.6-7.4z"/>`                                                            // шия
      + `<path fill="${k.shirt}" d="${BODY}"/>${pattern(k)}`
      + `<path fill="${dark}" d="M38.6 66.6h18.8c.4 6.8-3.6 11-9.4 11s-9.8-4.2-9.4-11z"/><path fill="none" stroke="${collar}" stroke-width="3.2" d="M37 68.4c.2 7.4 4.6 11.4 11 11.4s10.8-4 11-11.4"/>`
      + `<path fill="#000" opacity=".13" clip-path="url(#b)" d="M62 60h34v36H70c1-14-1.600-26-8-36z"/>`                                               // тінь на плечі
      + `<g fill="${L.skin}"><ellipse cx="${48 - rx}" cy="42" rx="3.600" ry="5.200"/><ellipse cx="${48 + rx}" cy="42" rx="3.600" ry="5.200"/></g>`
      + `<path fill="${L.skin}" d="M${48 - rx} 36c0-12 6.600-19 ${rx}-19s${rx} 7 ${rx} 19c0 14.600-8.200 26.400-${rx} 26.400S${48 - rx} 50.600 ${48 - rx} 36z"/>`
      + `<g clip-path="url(#f)"><path fill="${dark}" opacity=".5" d="M55 14h16v50H48c8-8 11-24 7-50z"/>`
      + (L.beard ? `<path fill="${L.hair}" opacity=".86" d="M28 40c3 2 4 8.500 6.400 10.500 3-2.300 8-3.900 13.600-3.900s10.600 1.600 13.600 3.900C64 48.500 65 42 68 40v26H28zM42.600 53.200c1.400 1.700 3.200 2.300 5.400 2.300s4-.6 5.400-2.300c-1.500-1-3.300-1.500-5.400-1.500s-3.900.5-5.400 1.500z" fill-rule="evenodd"/>` : '')
      + '</g>'
      + `<g fill="#f3efe9"><ellipse cx="40.400" cy="${eye}" rx="3.100" ry="1.900"/><ellipse cx="55.600" cy="${eye}" rx="3.100" ry="1.900"/></g><g fill="#2a1d15"><circle cx="40.600" cy="${eye}" r="1.600"/><circle cx="55.400" cy="${eye}" r="1.600"/></g>`
      + `<g fill="none" stroke="${brow}" stroke-width="2" stroke-linecap="round" opacity=".9"><path d="M36.200 ${eye - 5}c2.200-1.500 5-1.700 7.600-.7"/><path d="M59.800 ${eye - 5}c-2.200-1.500-5-1.700-7.600-.7"/></g>`
      + `<path fill="none" stroke="${line}" stroke-width="1.500" stroke-linecap="round" opacity=".7" d="M48.600 ${eye + 1.6}l1.800 6.200c-.8 1-2.400 1.200-3.800.8"/>`
      + `<path fill="none" stroke="${L.beard ? FM.kits.mix(L.skin, '#6b3422', 0.6) : line}" stroke-width="1.700" stroke-linecap="round" opacity=".85" d="M43.400 54c2.800 1.500 6.400 1.500 9.200 0"/>`
      + (cut ? `<path fill="${L.hair}"${cut.soft ? ' opacity=".8"' : ''} d="${cut.top}"/>` : `<path fill="#fff" opacity=".16" d="M38 24c3-3.600 7.600-5 12-4.600-3.600 1.400-8 3.200-12 4.600z"/>`)
      + '</svg>';
  }
  const memo = new Map();
  /** Адреса картинки (data:): той самий гравець у тій самій формі малюється один раз. */
  function src(o) {
    const k = o.kit, key = [o.id, k.style, k.shirt, k.second].join('|');
    let s = memo.get(key);
    if (!s) {
      if (memo.size > 600) memo.clear();
      s = 'data:image/svg+xml,' + encodeURIComponent(svg(o));
      memo.set(key, s);
    }
    return s;
  }
  const FREE = { style: 'plain', shirt: '#98a19c', second: '#5b6a61' }; // без клубу — сіра футболка
  /** Форма для портрета: клуб або null, воротар — у воротарській. */
  function kit(club, gk) {
    if (!club || !club.id) return FREE;
    const h = FM.kits.home(club);
    return gk ? FM.kits.keepers([h, h])[0] : h;
  }
  FM.portrait = { look, svg, src, kit, FREE };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
