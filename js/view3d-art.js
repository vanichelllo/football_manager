// Малюнки для 3D-виду матчу (js/view3d.js): газон зі смугами, форма з візерунком, номером і прізвищем, вболівальники,
// крісла й ложі, небо, щити, підписи. Усе малюється на полотні на початку матчу — картинок з мережі немає.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const L = 105, WD = 68, EDGE = 4; // поле в метрах і трава за лініями
  const FONT = '"Barlow Condensed", "Arial Narrow", sans-serif';
  const TAU = Math.PI * 2;

  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); return [c, c.getContext('2d')]; };
  /** Текстура з полотна. data — це не колір, а дані (маска, фактура); repeat — повторюється. */
  function texture(THREE, c, { data, repeat, aniso = 8 } = {}) {
    const t = new THREE.CanvasTexture(c);
    if (!data) t.encoding = THREE.sRGBEncoding;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso;
    return t;
  }
  const lum = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return 0.5; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  /** Прямокутник із заокругленими кутами (у старих браузерах — звичайний). */
  function rounded(g, x, y, w, h, r) { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); }

  // ---------------- Газон ----------------
  // Смуги скошеного газону: по 5,5 м у штрафних майданчиках (їхні краї збігаються з розміткою) і по 6 м між ними.
  const BANDS = [0, 5.5, 11, 16.5, ...Array.from({ length: 12 }, (_, i) => 22.5 + i * 6), 94, 99.5, 105];
  /** Поле: смуги, м'які плями, витоптані місця, розмітка в масштабі. S — пікселів на метр. */
  function pitch(THREE, S, R, weather) {
    const cw = Math.round((L + 2 * EDGE) * S), ch = Math.round((WD + 2 * EDGE) * S), o = EDGE * S;
    const [c, g] = canvas(cw, ch);
    const [dark, light] = weather === 'rain' ? ['#3f6a33', '#447037'] : weather === 'snow' ? ['#5c8354', '#668d5e'] : ['#4a7a33', '#518438'];
    g.fillStyle = dark; g.fillRect(0, 0, cw, ch);
    const soft = 0.18 * S; // смуги переходять одна в одну м'яко, без зубців
    for (let i = 0; i < BANDS.length - 1; i += 2) {
      const a = o + BANDS[i] * S, b = o + BANDS[i + 1] * S, gr = g.createLinearGradient(a - soft, 0, b + soft, 0), k = (2 * soft) / (b - a + 2 * soft);
      const clear = light + '00';
      gr.addColorStop(0, clear); gr.addColorStop(k, light); gr.addColorStop(1 - k, light); gr.addColorStop(1, clear);
      g.fillStyle = gr; g.fillRect(a - soft, 0, b - a + 2 * soft, ch);
    }
    // великі м'які плями: трава ніде не буває однакова
    for (let i = 0; i < 170; i++) {
      const x = R() * cw, y = R() * ch, r = (3 + R() * 11) * S, gr = g.createRadialGradient(x, y, 0, x, y, r), d = R();
      const col = d < 0.4 ? '30,60,20' : d < 0.75 ? '150,180,90' : '165,150,80', a = 0.03 + R() * 0.05;
      gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // сніг: поле розчистили, та він знову лягає клаптями
    if (weather === 'snow') for (let i = 0; i < 420; i++) {
      const x = R() * cw, y = R() * ch, r = (0.8 + R() * 4) * S, gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, `rgba(238,244,250,${0.1 + R() * 0.16})`); gr.addColorStop(1, 'rgba(238,244,250,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    // витоптано біля воріт і в центрі
    const worn = (mx, my, rx, ry, n) => {
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, q = Math.sqrt(R()) * R();
        g.fillStyle = `rgba(${128 + R() * 26 | 0},${134 + R() * 22 | 0},${74 + R() * 20 | 0},${0.05 + R() * 0.1})`;
        g.fillRect(o + (mx + Math.cos(a) * rx * q) * S, o + (my + Math.sin(a) * ry * q) * S, 1 + R() * 3, 1 + R() * 3);
      }
    };
    worn(3, WD / 2, 6, 8, 2600); worn(L - 3, WD / 2, 6, 8, 2600); worn(L / 2, WD / 2, 7, 6, 1500);
    // розмітка
    const X = (m) => o + m * S, Y = (m) => o + m * S;
    g.strokeStyle = 'rgba(248,250,244,0.9)'; g.fillStyle = 'rgba(248,250,244,0.92)'; g.lineWidth = Math.max(1.6, S * 0.13);
    const arc = (x, y, r, a0, a1) => { g.beginPath(); g.arc(X(x), Y(y), r * S, a0, a1); g.stroke(); };
    const spot = (x, y) => { g.beginPath(); g.arc(X(x), Y(y), Math.max(1.6, S * 0.14), 0, TAU); g.fill(); };
    g.strokeRect(X(0), Y(0), L * S, WD * S);
    g.beginPath(); g.moveTo(X(L / 2), Y(0)); g.lineTo(X(L / 2), Y(WD)); g.stroke();
    arc(L / 2, WD / 2, 9.15, 0, TAU); spot(L / 2, WD / 2);
    const half = Math.acos(5.5 / 9.15);
    for (const far of [false, true]) {
      g.strokeRect(X(far ? L - 16.5 : 0), Y(WD / 2 - 20.16), 16.5 * S, 40.32 * S);
      g.strokeRect(X(far ? L - 5.5 : 0), Y(WD / 2 - 9.16), 5.5 * S, 18.32 * S);
      const px = far ? L - 11 : 11; spot(px, WD / 2);
      if (far) arc(px, WD / 2, 9.15, Math.PI - half, Math.PI + half); else arc(px, WD / 2, 9.15, -half, half);
    }
    for (const [x, y, a] of [[0, 0, 0], [L, 0, Math.PI / 2], [L, WD, Math.PI], [0, WD, -Math.PI / 2]]) arc(x, y, 1, a, a + Math.PI / 2);
    return texture(THREE, c, { aniso: 16 });
  }
  /** Дрібна трава: плитка 256×256, яку шейдер повторює кожні кілька метрів. */
  function blades(THREE, R) {
    const n = 256, [c, g] = canvas(n, n);
    g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 5200; i++) {
      const x = R() * n, y = R() * n, len = 3 + R() * 7, a = -Math.PI / 2 + (R() - 0.5) * 1.5, v = (R() < 0.5 ? 60 + R() * 50 : 150 + R() * 80) | 0;
      g.strokeStyle = `rgba(${v},${v},${v},0.42)`; g.lineWidth = 0.8 + R();
      for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(x + ox + Math.cos(a) * len, y + oy + Math.sin(a) * len); g.stroke(); }
    }
    return texture(THREE, c, { data: true, repeat: true });
  }
  /**
   * Трава: дрібна фактура, а смуги світлішають чи темнішають залежно від того, звідки дивишся (як на справжньому полі).
   * map — текстура поля; без неї — однотонна трава навколо. night — під прожекторами: центр поля світліший за краї.
   */
  function grass(THREE, { map, color, detail, night }) {
    const m = new THREE.MeshLambertMaterial(map ? { map } : { color });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.dMap = { value: detail };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGW;\nuniform sampler2D dMap;')
        .replace('#include <map_fragment>', `#include <map_fragment>
        float d1 = texture2D(dMap, vGW.xz * 0.55).r, d2 = texture2D(dMap, vGW.zx * 0.13 + 0.37).r;
        diffuseColor.rgb *= 0.40 + 0.70 * d1 + 0.50 * d2;
        ${map ? `float gm = vGW.x + 52.5 + (d1 - 0.5) * 0.12;
        float gi = gm < 16.5 ? gm / 5.5 : gm < 88.5 ? 3.0 + (gm - 16.5) / 6.0 : 15.0 + (gm - 88.5) / 5.5;
        float gf = fract(gi * 0.5), stripe = smoothstep(0.0, 0.03, gf) - smoothstep(0.5, 0.53, gf);
        diffuseColor.rgb *= 1.0 + (stripe * 2.0 - 1.0) * 0.12 * normalize(cameraPosition - vGW).z;` : ''}
        ${night ? 'diffuseColor.rgb *= mix(1.12, 0.62, smoothstep(14.0, 66.0, length(vGW.xz * vec2(0.86, 1.25))));' : ''}`);
    };
    return m;
  }

  // ---------------- Форма ----------------
  /**
   * Візерунок футболки на розгортці: x = 0 і x = s — середина грудей, s/2 — середина спини, s/4 і 3s/4 — боки.
   * Дві половини йдуть навколо тіла; хрест, перев'язь і смуга — і спереду, і ззаду.
   */
  const PATTERN = {
    plain() {}, sleeves() {},
    stripes(g, s) { const w = s / 14; for (let i = 1; i < 14; i += 2) g.fillRect((i - 0.5) * w, 0, w, s); },
    hoops(g, s) { for (let i = 1; i < 8; i += 2) g.fillRect(0, (i * s) / 8, s, s / 8); },
    halves(g, s) { g.fillRect(0, 0, s / 2, s); },
    quarters(g, s) { g.fillRect(0, 0, s / 2, s * 0.48); g.fillRect(s / 2, s * 0.48, s / 2, s * 0.52); },
    band(g, s) { g.fillRect(0, s * 0.36, s, s * 0.17); },
    pale(g, s) { for (const x of [0, 0.5, 1]) g.fillRect((x - 0.085) * s, 0, 0.17 * s, s); },
    sash(g, s) { g.lineWidth = s * 0.1; for (const x of [0, 0.5, 1]) { g.beginPath(); g.moveTo((x - 0.25) * s, s); g.lineTo((x + 0.25) * s, 0); g.stroke(); } },
    diag(g, s) { for (const x of [0, 0.5, 1]) { g.beginPath(); g.moveTo((x - 0.25) * s, s); g.lineTo((x + 0.25) * s, 0); g.lineTo((x + 0.25) * s, s); g.fill(); } },
    cross(g, s) { for (const x of [0, 1]) g.fillRect((x - 0.045) * s, 0, 0.09 * s, s); g.fillRect(0, s * 0.32, s, s * 0.13); },
    check(g, s) { const n = 12, w = s / n; for (let i = 0; i < n; i++) for (let j = i % 2; j < n; j += 2) g.fillRect(i * w, j * w, w, w); },
  };
  const BUSY = new Set(['stripes', 'hoops', 'check', 'quarters', 'halves', 'diag', 'sash', 'pale']); // номер — на однотонному полі
  /**
   * Клітинка атласу футболок: візерунок, складки, комір, номер та ім'я на спині, спонсор і маленький номер спереду.
   * kit — { style, shirt, second }; num, name, sponsor — підписи (без номера — тренувальна чи суддівська форма).
   */
  function shirt(g, x0, y0, s, { kit, num, name, sponsor }) {
    const mark = num != null && num !== '';
    g.save(); g.beginPath(); g.rect(x0, y0, s, s); g.clip(); g.translate(x0, y0);
    g.fillStyle = kit.shirt; g.fillRect(0, 0, s, s);
    g.fillStyle = g.strokeStyle = kit.second; (PATTERN[kit.style] || PATTERN.plain)(g, s);
    const busy = BUSY.has(kit.style);
    if (busy && mark) { g.fillStyle = kit.shirt; rounded(g, s * 0.355, s * 0.2, s * 0.29, s * 0.52, s * 0.03); g.fill(); }
    // темніші боки — корпус круглий
    const sh = g.createLinearGradient(0, 0, s, 0);
    for (const [p, a] of [[0, 0], [0.16, 0.02], [0.25, 0.22], [0.34, 0.02], [0.5, 0], [0.66, 0.02], [0.75, 0.22], [0.84, 0.02], [1, 0]]) sh.addColorStop(p, `rgba(0,0,0,${a})`);
    g.fillStyle = sh; g.fillRect(0, 0, s, s);
    g.fillStyle = kit.second; g.fillRect(0, 0, s, s * 0.055); g.fillRect(0, s * 0.965, s, s * 0.035); // комір і низ
    if (mark) {
      const light = lum(kit.shirt) > 0.6, n = String(num).slice(0, 2);
      const ink = light ? (lum(kit.second) < 0.5 ? kit.second : '#15181d') : '#ffffff';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = ink;
      g.font = `800 ${s * 0.36}px ${FONT}`; g.fillText(n, s * 0.5, s * 0.52, s * 0.28);
      if (name) { g.font = `700 ${s * 0.095}px ${FONT}`; g.fillText(name.toUpperCase(), s * 0.5, s * 0.265, s * (busy ? 0.27 : 0.33)); }
      const front = lum(kit.shirt) * 0.5 + lum(kit.second) * 0.5; // спереду напис лежить просто на візерунку
      if (busy) { g.fillStyle = front > 0.55 ? '#15181d' : '#ffffff'; g.lineWidth = s * 0.02; g.lineJoin = 'round'; g.strokeStyle = front > 0.55 ? 'rgba(255,255,255,0.75)' : 'rgba(10,12,20,0.6)'; }
      const put = (text, x, y, max) => { if (busy) g.strokeText(text, x, y, max); g.fillText(text, x, y, max); };
      for (const cx of [0, s]) {
        if (sponsor) { g.font = `800 ${s * 0.085}px ${FONT}`; put(sponsor, cx, s * 0.5, s * 0.3); }
        g.font = `800 ${s * 0.1}px ${FONT}`; put(n, cx + s * 0.09, s * 0.31, s * 0.1);
        g.fillRect(cx - s * 0.12, s * 0.275, s * 0.05, s * 0.065); // емблема
      }
    }
    g.restore();
  }
  /** Обличчя: очі, брови, рот (на кулі голови — спереду). */
  function face(THREE) {
    const [c, g] = canvas(256, 128);
    const oval = (x, y, rx, ry, fill, rot = 0) => { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, TAU); g.fill(); };
    g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128);
    for (const s of [-1, 1]) {
      const x = 64 + s * 12.5;
      oval(x, 60, 7, 4.5, 'rgba(70,45,35,0.35)'); oval(x, 60.5, 5, 2.6, '#fff'); oval(x, 60.5, 2.3, 2.3, '#1d1512');
      oval(64 + s * 13, 54, 7, 1.5, 'rgba(40,26,18,0.75)', s * 0.1);
    }
    oval(64, 82, 8, 1.8, 'rgba(120,50,45,0.6)');
    return texture(THREE, c);
  }
  /** Підпис над гравцем: номер і прізвище на темній плашці зі смугою в колір команди. */
  function label(THREE, text, num, col) {
    const [c, g] = canvas(512, 96), s = (num !== '' && num != null ? num + '  ' : '') + text;
    g.font = `700 52px ${FONT}`; g.textBaseline = 'middle';
    const w = Math.min(500, g.measureText(s).width + 56), x = (512 - w) / 2;
    g.fillStyle = 'rgba(12,16,22,0.78)'; rounded(g, x, 8, w, 76, 14); g.fill();
    g.fillStyle = col || '#fff'; rounded(g, x, 8, 14, 76, [14, 0, 0, 14]); g.fill();
    g.fillStyle = '#fff'; g.fillText(s, x + 32, 48, w - 44);
    return texture(THREE, c);
  }
  /** М'яч: білий з темними латками. */
  function ball(THREE) {
    const [c, g] = canvas(64, 32);
    g.fillStyle = '#f4f4f4'; g.fillRect(0, 0, 64, 32);
    g.fillStyle = '#222';
    for (const [x, y] of [[8, 8], [24, 22], [40, 8], [56, 22], [16, 28], [48, 2]]) { g.beginPath(); g.arc(x, y, 4, 0, TAU); g.fill(); }
    return texture(THREE, c);
  }

  // ---------------- Стадіон ----------------
  /** Стрічка рекламних щитів: кожен бренд — [напис, тло, колір напису]. */
  function ads(THREE, brands) {
    const [c, g] = canvas(2048, 64), w = c.width / brands.length;
    g.font = `bold 34px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    brands.forEach(([text, bg, fg], i) => {
      g.fillStyle = bg; g.fillRect(i * w, 0, w, 64);
      g.fillStyle = fg; g.fillText(text, i * w + w / 2, 34, w - 20);
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(i * w + w - 3, 0, 3, 64);
    });
    return texture(THREE, c, { repeat: true });
  }
  const FAN = { cols: 8, w: 64, h: 96, gap: 12 }; // клітинка вболівальника й прозорий проміжок між рядами
  /**
   * Атлас уболівальників: 8 людей × 2 пози (сидить / радіє). Це не кольори, а маска: R — одяг, G — шкіра, B — волосся й штани;
   * самі кольори дає шейдер — окремі для кожного глядача.
   */
  function fans(THREE) {
    const { w, h, gap } = FAN, [c, g] = canvas(w * FAN.cols, (h + 2 * gap) * 2);
    const rgb = (r, gg, b) => `rgb(${r * 255 | 0},${gg * 255 | 0},${b * 255 | 0})`;
    const oval = (x, y, rx, ry, a0 = 0, a1 = 7) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, a0, a1); g.fill(); };
    for (let row = 0; row < 2; row++) for (let i = 0; i < FAN.cols; i++) {
      g.save(); g.translate(i * w, row * (h + 2 * gap) + gap); g.beginPath(); g.rect(0, 0, w, h); g.clip();
      const cx = 32 + (i % 3 - 1), up = row === 1, hy = up ? 34 : 24, wide = 13 + ((i * 5) % 4);
      g.fillStyle = rgb(0, 0, 0.55); rounded(g, cx - 15, 76, 13, 24, 4); g.fill(); rounded(g, cx + 2, 76, 13, 24, 4); g.fill(); // ноги
      const gr = g.createLinearGradient(cx - wide, 0, cx + wide, 0); // корпус із тінню з боків
      gr.addColorStop(0, rgb(0.55, 0, 0)); gr.addColorStop(0.35, rgb(1, 0, 0)); gr.addColorStop(0.7, rgb(0.95, 0, 0)); gr.addColorStop(1, rgb(0.5, 0, 0));
      g.fillStyle = gr; g.beginPath(); g.moveTo(cx - 5, hy + 14); g.quadraticCurveTo(cx - wide, hy + 16, cx - wide, hy + 26); g.lineTo(cx - wide + 2, 84);
      g.lineTo(cx + wide - 2, 84); g.lineTo(cx + wide, hy + 26); g.quadraticCurveTo(cx + wide, hy + 16, cx + 5, hy + 14); g.fill();
      if (i % 4 === 1) { g.fillStyle = rgb(0.35, 0, 0.1); g.fillRect(cx - 1, hy + 18, 2, 84 - hy - 18); } // куртка на блискавці
      g.lineCap = 'round';
      const arm = (side, ex, ey, hx, hand) => {
        const line = (col, width, x0, y0, x1, y1) => { g.strokeStyle = col; g.lineWidth = width; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
        line(rgb(0.78, 0, 0), 7, cx + side * (wide - 1), hy + 22, ex, ey);
        line(i % 3 ? rgb(0.7, 0, 0) : rgb(0, 0.85, 0), 6, ex, ey, hx, hand);
        g.fillStyle = rgb(0, 0.95, 0); oval(hx, hand, 3.6, 3.6);
      };
      if (up) { const k = i % 4; arm(-1, cx - wide - 5, hy + 8 - k, cx - wide - 3 + k * 2, 8 + k * 3); arm(1, cx + wide + 5, hy + 8 - k, cx + wide + 3 - k * 2, 8 + ((k + 2) % 4) * 3); } // руки вгору
      else if (i % 3 === 0) { arm(-1, cx - wide - 2, 62, cx - 4, 70); arm(1, cx + wide + 2, 62, cx + 5, 68); } // руки складені
      else { arm(-1, cx - wide - 2, 62, cx - 10, 78); arm(1, cx + wide + 2, 62, cx + 10, 78); }
      if (up && i % 4 === 2) { // шарф над головою
        g.fillStyle = rgb(1, 0, 0); g.fillRect(6, 5, 52, 9);
        g.fillStyle = rgb(0.45, 0.3, 0.3); for (let q = 0; q < 5; q++) g.fillRect(10 + q * 11, 5, 4, 9);
      } else if (i % 4 === 3) { g.fillStyle = rgb(1, 0, 0); rounded(g, cx - 9, hy + 11, 18, 6, 3); g.fill(); g.fillRect(cx + 1, hy + 14, 6, 22); } // шарф на шиї
      g.fillStyle = rgb(0, 0.75, 0); g.fillRect(cx - 4, hy + 7, 8, 8); // шия й голова
      const fg = g.createRadialGradient(cx - 2, hy - 1, 2, cx, hy, 13); fg.addColorStop(0, rgb(0, 1, 0)); fg.addColorStop(1, rgb(0, 0.72, 0));
      g.fillStyle = fg; oval(cx, hy, 9.5, 11.5);
      g.fillStyle = rgb(0, 0.3, 0.3); g.fillRect(cx - 5, hy - 1, 3, 2); g.fillRect(cx + 2, hy - 1, 3, 2); oval(cx, hy + 5.5, up ? 3 : 2.5, up ? 2.6 : 0.9);
      g.fillStyle = i === 5 ? rgb(0.9, 0, 0) : rgb(0, 0, 1);
      if (i === 5) { oval(cx, hy - 5, 10.5, 8, Math.PI, 0); g.fillRect(cx - 12, hy - 6, 24, 3); } // кепка
      else if (i === 2 || i === 6) { oval(cx, hy - 3, 11.5, 11, Math.PI, 0); g.fillRect(cx - 11.5, hy - 4, 4, 20); g.fillRect(cx + 7.5, hy - 4, 4, 20); } // довге волосся
      else if (i !== 7) { oval(cx, hy - 4, 10.2, 8.5, Math.PI, 0); g.fillRect(cx - 10.2, hy - 5, 2.5, 6); g.fillRect(cx + 7.7, hy - 5, 2.5, 6); }
      g.restore();
    }
    const t = texture(THREE, c, { data: true, aniso: 4 });
    t.premultiplyAlpha = true;
    return t;
  }
  /** Ряд крісел (14 м із проходом) — на вертикальні стінки східців. */
  function seats(THREE, hex, R) {
    const [c, g] = canvas(1024, 32), m = 1024 / 14, hsl = {};
    new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace);
    g.fillStyle = '#2b2f34'; g.fillRect(0, 0, 1024, 32);
    g.fillStyle = '#8d9196'; g.fillRect(0, 0, 1.3 * m, 32); g.fillStyle = '#d8b23a'; g.fillRect(0, 0, 1.3 * m, 4); // східці проходу
    for (let x = 1.35; x < 13.95; x += 0.5) {
      g.fillStyle = `hsl(${hsl.h * 360},${hsl.s * 88}%,${Math.min(82, hsl.l * 88 + (R() - 0.5) * 7)}%)`; rounded(g, x * m, 3, 0.43 * m, 30, 5); g.fill();
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x * m, 24, 0.43 * m, 8);
    }
    return texture(THREE, c, { repeat: true });
  }
  /** Стінка між ярусами: ложі зі світлом у вікнах і людьми. */
  function boxes(THREE, R, night) {
    const [c, g] = canvas(1024, 64);
    g.fillStyle = '#3d434b'; g.fillRect(0, 0, 1024, 64);
    for (let i = 0; i < 16; i++) {
      const lit = R() < (night ? 0.8 : 0.4), gr = g.createLinearGradient(0, 10, 0, 50);
      gr.addColorStop(0, lit ? '#ffe9b8' : '#6f8291'); gr.addColorStop(1, lit ? '#c98f4a' : '#35424d');
      g.fillStyle = gr; g.fillRect(i * 64 + 4, 10, 56, 38);
      g.fillStyle = 'rgba(20,24,30,0.75)';
      for (let q = 0; q < 3; q++) if (R() < 0.7) { const x = i * 64 + 12 + q * 17 + R() * 5; g.beginPath(); g.arc(x, 30, 4, 0, TAU); g.fill(); g.fillRect(x - 5, 34, 10, 14); }
    }
    g.fillStyle = '#23272d'; g.fillRect(0, 50, 1024, 14);
    return texture(THREE, c, { repeat: true });
  }
  /** Сітка воріт: одна клітинка. */
  function net(THREE) {
    const [c, g] = canvas(64, 64);
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64);
    return texture(THREE, c, { data: true, repeat: true });
  }
  /** Щит із лампами прожектора. */
  function lamps(THREE) {
    const [c, g] = canvas(128, 80);
    g.fillStyle = '#20242a'; g.fillRect(0, 0, 128, 80); g.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(12 + i * 21, 11 + j * 19, 7.5, 0, TAU); g.fill(); }
    return texture(THREE, c, { data: true });
  }
  /** М'яка кругла пляма (тіні, світіння): stops — [[відстань від центра 0–1, колір], …]. */
  function spot(THREE, stops) {
    const [c, g] = canvas(128, 128), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [p, col] of stops) gr.addColorStop(p, col);
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    return texture(THREE, c, { data: true });
  }
  const SKIES = { night: ['#04070f', '#0a1226', '#1d2b4a', '#33435f'], day: ['#3f7fc4', '#6fa6dc', '#a9cbe9', '#d7e5ee'], dull: ['#8e99a5', '#a3adb7', '#bac2c9', '#c9cfd3'] };
  /** Небо на куполі: день із хмарами, похмуро або ніч із зорями. */
  function sky(THREE, R, kind) {
    const [c, g] = canvas(1024, 256), gr = g.createLinearGradient(0, 0, 0, 256);
    SKIES[kind].forEach((s, i) => gr.addColorStop([0, 0.45, 0.85, 1][i], s));
    g.fillStyle = gr; g.fillRect(0, 0, 1024, 256);
    if (kind === 'day') for (let i = 0; i < 26; i++) {
      const x = R() * 1024, y = 110 + R() * 110, w = 40 + R() * 110;
      for (let q = 0; q < 14; q++) {
        const px = x + (R() - 0.5) * w, py = y + (R() - 0.5) * w * 0.16, r = 8 + R() * w * 0.2, cg = g.createRadialGradient(px, py, 0, px, py, r);
        cg.addColorStop(0, 'rgba(255,255,255,0.20)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = cg; g.fillRect(px - r, py - r, 2 * r, 2 * r);
      }
    }
    if (kind === 'night') for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.15 + R() * 0.5})`; g.fillRect(R() * 1024, R() * 150, 1, 1); }
    return texture(THREE, c);
  }

  FM.art3d = { L, WD, EDGE, FAN, lum, pitch, blades, grass, shirt, face, label, ball, ads, fans, seats, boxes, net, lamps, spot, sky };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
