// Постаті для 3D-виду матчу (js/view3d.js): будова тіла, хода, стійки й дії (удар, прийом, гра головою, кидок воротаря, підкат,
// вкидання, святкування). Кожна частина тіла — одна «пачка» (InstancedMesh) на всіх людей на полі, тож відеокарта малює
// двадцять пачок, а не сотні окремих деталей. Кольори форми — з js/data/kits.js, малюнок футболки — з js/view3d-art.js.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const MAX = 72; // гравці, заміни, судді, тренери й запасні разом
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };
  const turn = (a, b) => { let d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }; // різниця кутів
  const ease = (t) => t * t * (3 - 2 * t);
  const bump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)));

  // Зовнішності справжніх гравців у базі немає, тож гра її не вгадує: відтінки шкіри нейтральні, зачіски — випадкові, але сталі.
  const SKIN = ['#e6b893', '#d9a67e', '#c99369', '#b98057'];
  const HAIR = ['#1a1411', '#33231a', '#54371f', '#75552f', '#0e0e0e'];
  const BOOTS = ['#14161a', '#f1f1ec', '#e6f03a', '#e5463a', '#2f7de0', '#14161a', '#f39a2c'];
  /** Тривалість дій, секунди гри. */
  const DUR = { kick: 0.45, head: 0.7, dive: 1.7, catch: 1.0, slide: 1.1, block: 0.6, fall: 1.5, celebrate: 3.4, trap: 0.4, throw: 1.1 };

  /** Деталі тіла: тіла обертання за профілем [радіус, висота]. detail < 1 — менше граней для слабких пристроїв. */
  function geometry(THREE, detail) {
    const n = (k) => Math.max(6, Math.round(k * detail));
    const lathe = (pts, seg, sx = 1, sz = 1) => {
      const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0004), y)), n(seg));
      const p = g.attributes.position, uv = g.attributes.uv, y0 = pts[0][1], y1 = pts[pts.length - 1][1];
      for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - y0) / (y1 - y0));
      return g.scale(sx, 1, sz);
    };
    /** Змінити кулю: fn(x, y, z) → нові координати. */
    const shape = (g, fn) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i), p.getY(i), p.getZ(i))); g.computeVertexNormals(); return g; };
    return {
      torso: lathe([[0.168, -0.125], [0.176, -0.115], [0.172, -0.02], [0.163, 0.10], [0.169, 0.22], [0.187, 0.34], [0.196, 0.42], [0.184, 0.485], [0.130, 0.538], [0.066, 0.567]], 18, 1.17, 0.74),
      pelvis: lathe([[0, -0.13], [0.10, -0.125], [0.148, -0.07], [0.150, 0], [0.13, 0.05]], 14, 1.10, 0.74),
      shortLeg: lathe([[0.100, -0.268], [0.110, -0.262], [0.112, -0.22], [0.104, -0.10], [0.093, 0.02], [0, 0.06]], 12, 1, 1.06),
      thigh: lathe([[0, -0.475], [0.050, -0.445], [0.060, -0.38], [0.075, -0.22], [0.082, -0.10]], 10),
      shin: lathe([[0.036, -0.42], [0.040, -0.33], [0.055, -0.20], [0.059, -0.12], [0.053, -0.02], [0, 0.045]], 10, 1, 1.1),
      boot: shape(new THREE.SphereGeometry(0.07, n(10), n(8)), (x, y, z) => [x * 0.72, Math.max(-0.032, y * (z > 0 ? 0.62 : 0.95)), z * 1.95]),
      sleeve: lathe([[0.060, -0.205], [0.070, -0.20], [0.071, -0.16], [0.067, -0.06], [0.060, 0.01], [0, 0.062]], 10),
      upper: lathe([[0, -0.335], [0.036, -0.31], [0.041, -0.26], [0.048, -0.14]], 8),
      fore: lathe([[0, -0.285], [0.026, -0.265], [0.034, -0.14], [0.040, -0.06], [0.037, 0], [0, 0.038]], 8),
      hand: new THREE.SphereGeometry(0.046, n(8), n(6)).scale(0.72, 1.3, 0.6),
      neck: lathe([[0.060, -0.06], [0.050, 0.02], [0.052, 0.10]], 10),
      head: shape(new THREE.SphereGeometry(0.108, n(16), n(12)), (x, y, z) => { const low = Math.max(0, -y / 0.108), k = 1 - 0.24 * low; return [x * 0.87 * k, y * 1.17, z * (1 - 0.1 * low)]; }),
      ear: new THREE.SphereGeometry(0.022, 6, 5).scale(0.5, 1.2, 0.9),
      nose: new THREE.SphereGeometry(0.017, 6, 5).scale(0.8, 1.3, 1),
      hair: new THREE.SphereGeometry(0.113, n(16), n(8), 0, TAU, 0, Math.PI * 0.54).scale(0.9, 1.17, 1.02).rotateX(-0.36),
      beard: new THREE.SphereGeometry(0.108, n(12), 6, 0, TAU, Math.PI * 0.62, Math.PI * 0.38).scale(0.8, 1.14, 0.97),
    };
  }
  const PAIRS = new Set(['shortLeg', 'thigh', 'shin', 'boot', 'sleeve', 'upper', 'fore', 'hand', 'ear']); // таких деталей у людини по дві

  /**
   * THREE, scene — куди малювати. o: { detail, cell — пікселів на футболку, shadows — справжні тіні від сонця,
   * lamps — [[x, z, висота], …] джерела намальованих тіней, sun — лампа одна й дуже далеко (сонце) }.
   * state: { now, rate, ball: { x, y, z, holder }, holderTeam } — спільний із камерою стан сцени.
   */
  function create(THREE, scene, o, state) {
    const A = FM.art3d, { L } = A, B = state.ball;
    const geo = geometry(THREE, o.detail || 1);
    const colors = new Map(), color = (hex) => { if (!colors.has(hex)) colors.set(hex, new THREE.Color(hex)); return colors.get(hex); };
    const plainMat = new THREE.MeshLambertMaterial({ color: 0xffffff }), faceMat = new THREE.MeshLambertMaterial({ map: A.face(THREE) });

    // ---- атлас футболок: 8 × 8 клітинок; навколо кожної — поле, щоб здалеку сусідні форми не змішувались ----
    const CELL = o.cell || 128, PAD = CELL / 16, IN = CELL - 2 * PAD;
    const atlas = document.createElement('canvas'); atlas.width = atlas.height = CELL * 8;
    const ag = atlas.getContext('2d'), atlasT = new THREE.CanvasTexture(atlas); atlasT.encoding = THREE.sRGBEncoding; atlasT.anisotropy = 8;
    const cells = new Map(), aCell = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2);
    geo.torso.setAttribute('aCell', aCell);
    const shirtMat = new THREE.MeshLambertMaterial({ map: atlasT });
    shirtMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\nvUv = (aCell + ${(PAD / CELL).toFixed(4)} + vUv * ${(IN / CELL).toFixed(4)}) / 8.0;`);
    };
    function cellOf(look) {
      const { kit } = look, key = [kit.style, kit.shirt, kit.second, look.num ?? '', look.name || '', look.sponsor || ''].join('|');
      if (cells.has(key)) return cells.get(key);
      const i = cells.size % 64, x = (i % 8) * CELL, y = Math.floor(i / 8) * CELL;
      ag.save(); ag.beginPath(); ag.rect(x, y, CELL, CELL); ag.clip(); ag.fillStyle = kit.second; ag.fillRect(x, y, CELL, CELL);
      for (const dx of [-1, 1, 0]) A.shirt(ag, x + PAD + dx * IN, y + PAD, IN, look);
      ag.restore();
      cells.set(key, i); atlasT.needsUpdate = true;
      return i;
    }

    // ---- пачки однакових деталей ----
    const batches = new Map(), figs = [];
    function part(F, key, col, [x, y, z], parent, scale) {
      let b = batches.get(key);
      if (!b) {
        const m = new THREE.InstancedMesh(geo[key], key === 'torso' ? shirtMat : key === 'head' ? faceMat : plainMat, MAX * (PAIRS.has(key) ? 2 : 1));
        m.count = 0; m.castShadow = m.receiveShadow = !!o.shadows; m.frustumCulled = false;
        scene.add(m); batches.set(key, b = { m, nodes: [] });
      }
      const node = new THREE.Object3D(); node.position.set(x, y, z); if (scale) node.scale.set(...scale); parent.add(node);
      const i = b.nodes.length; b.nodes.push([node, F]);
      b.m.setColorAt(i, color(col)); b.m.instanceColor.needsUpdate = true; b.m.count = i + 1;
      return i;
    }
    /**
     * Людина: корінь (місце й поворот) → таз (шорти, ноги: стегно → коліно → гомілка й бутса) і корпус від поясу
     * (футболка, плечі → лікті, шия → голова). Корпус нахиляється й повертається окремо від ніг.
     * look: { kit: { style, shirt, second, shorts, socks }, num, name, sponsor, long — довгі рукави, glove — колір рукавиць }.
     */
    function make(id, look) {
      const { kit } = look, h = hash(String(id)), skin = SKIN[h % SKIN.length], hair = HAIR[(h >> 3) % HAIR.length];
      const g = new THREE.Group(); g.rotation.order = 'YXZ'; g.matrixWorldAutoUpdate = false;
      const F = { g };
      const joint = (parent, x, y, z, order) => { const j = new THREE.Group(); j.position.set(x, y, z); if (order) j.rotation.order = order; parent.add(j); return j; };
      const pelvis = joint(g, 0, 0.92, 0), spine = joint(g, 0, 0.98, 0, 'YXZ'), headG = joint(spine, 0, 0.625, 0, 'YXZ');
      part(F, 'pelvis', kit.shorts, [0, 0, 0], pelvis);
      const ti = part(F, 'torso', '#ffffff', [0, 0, 0], spine), ci = cellOf(look);
      aCell.setXY(ti, ci % 8, 7 - Math.floor(ci / 8)); aCell.needsUpdate = true;
      part(F, 'neck', skin, [0, 0.565, 0.005], spine);
      part(F, 'head', skin, [0, 0.115, 0.012], headG); part(F, 'nose', skin, [0, 0.10, 0.122], headG);
      for (const s of [-1, 1]) part(F, 'ear', skin, [s * 0.095, 0.108, 0.005], headG);
      const cut = (h >> 9) % 8; // зачіска: коротка, пишна, «їжак», густа, довша, лиса
      if (cut !== 7) part(F, 'hair', hair, [0, cut === 3 ? 0.135 : 0.122, cut === 3 ? -0.012 : -0.004], headG, [[1, 1, 1], [1, 1, 1], [1, 1, 1], [1.22, 1.2, 1.2], [1, 0.92, 1], [1.05, 1.1, 1.06], [1.02, 1, 1.02]][cut]);
      if ((h >> 13) % 3 === 0) part(F, 'beard', hair, [0, 0.113, 0.016], headG);
      const leg = (x) => {
        const hip = joint(pelvis, x, -0.07, 0, 'YXZ'), knee = joint(hip, 0, -0.42, 0);
        part(F, 'shortLeg', kit.shorts, [0, 0, 0], hip); part(F, 'thigh', skin, [0, 0, 0], hip);
        part(F, 'shin', kit.socks, [0, 0, 0], knee);
        part(F, 'boot', look.num != null ? BOOTS[(h >> 5) % BOOTS.length] : BOOTS[0], [0, -0.405, 0.055], knee);
        return { hip, knee };
      };
      const thick = look.long ? [1.25, 1, 1.25] : null, armCol = look.long ? kit.shirt : skin;
      const arm = (x) => {
        const sleeve = kit.style === 'sleeves' || (kit.style === 'halves' && x > 0) ? kit.second : kit.shirt;
        const sh = joint(spine, x, 0.448, 0, 'XZY'), el = joint(sh, 0, -0.3, 0, 'XZY');
        part(F, 'sleeve', sleeve, [0, 0, 0], sh); part(F, 'upper', armCol, [0, 0, 0], sh, thick);
        part(F, 'fore', armCol, [0, 0, 0], el, thick);
        part(F, 'hand', look.glove || skin, [0, -0.315, 0], el, look.glove ? [1.5, 1.35, 1.6] : null);
        return { sh, el };
      };
      Object.assign(F, { id, pelvis, spine, headG, lL: leg(-0.093), lR: leg(0.093), aL: arm(-0.222), aR: arm(0.222),
        x: null, z: null, tx: 0, tz: 0, phase: (h % 628) / 100, head: 0, speed: 0, acc: 0, turnRate: 0,
        still: 0, jock: 0, ready: 0, hash: h, foot: (h >> 6) % 4 === 0 ? 'L' : 'R', label: null });
      scene.add(g); figs.push(F);
      return F;
    }

    // ---- намальовані тіні: увечері — чотири від прожекторів, удень на слабких пристроях — одна від сонця ----
    const lampsN = o.lamps.length;
    const spotMat = new THREE.MeshBasicMaterial({ map: A.spot(THREE, [[0, 'rgba(0,0,0,1)'], [0.45, 'rgba(0,0,0,0.75)'], [1, 'rgba(0,0,0,0)']]), color: 0x000000, transparent: true,
      opacity: o.sun ? 0.5 : 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), spotMat, (MAX + 1) * lampsN);
    spots.frustumCulled = false; spots.count = 0; spots.renderOrder = 1; scene.add(spots);
    const mx = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    function shadowAt(n, x, y, z, tall, wide) {
      for (const [lx, lz, lh] of o.lamps) {
        const dx = o.sun ? -lx : x - lx, dz = o.sun ? -lz : z - lz, d = Math.hypot(dx, dz) || 1, len = Math.min(4.2, (tall * d) / lh), off = (y * d) / lh + len * 0.42;
        mx.compose(pos.set(x + (dx / d) * off, 0.03, z + (dz / d) * off), quat.setFromAxisAngle(up, Math.atan2(dx, dz)), size.set(wide, 1, len + wide * 0.9));
        spots.setMatrixAt(n++, mx);
      }
      return n;
    }
    /** Перенести пози всіх людей у пачки й намалювати тіні. Запасні на лаві не рухаються — їх рахуємо один раз. */
    function sync() {
      for (const F of figs) if (F.g.visible && !F.done) { F.g.updateMatrixWorld(true); if (F.seated) F.done = true; }
      for (const { m, nodes } of batches.values()) {
        const arr = m.instanceMatrix.array;
        for (let i = 0; i < nodes.length; i++) { if (nodes[i][1].g.visible) nodes[i][0].matrixWorld.toArray(arr, i * 16); else arr.fill(0, i * 16, i * 16 + 16); }
        m.instanceMatrix.needsUpdate = true;
      }
      if (o.shadows) { spots.count = 0; return; }
      let n = 0;
      for (const F of figs) if (F.g.visible && F.x != null) n = shadowAt(n, F.g.position.x, Math.max(0, F.g.position.y), F.g.position.z, 1.75, 0.62);
      spots.count = shadowAt(n, B.x, Math.max(0, B.y - 0.2), B.z, 0.2, 0.4);
      spots.instanceMatrix.needsUpdate = true;
    }
    /** Перейти зі справжніх тіней на намальовані (коли пристрій не встигає). */
    function flatShadows() { o.shadows = false; for (const { m } of batches.values()) m.castShadow = m.receiveShadow = false; }

    /**
     * Рух між кадрами: куди дивиться (на м'яч або туди, куди біжить), хода за швидкістю (стоїть, іде, підтюпцем, спринт;
     * задки й приставним кроком), нахили, погляд на м'яч, стійки (захисник проти гравця з м'ячем, воротар у готовності).
     */
    function animate(P, dt, k) {
      const nx = P.x + (P.tx - P.x) * k, nz = P.z + (P.tz - P.z) * k;
      const vx = (nx - P.x) / Math.max(dt, 1e-3), vz = (nz - P.z) / Math.max(dt, 1e-3);
      const sp = Math.hypot(vx, vz), moved = Math.hypot(nx - P.x, nz - P.z), before = P.speed;
      P.speed += (sp - P.speed) * Math.min(1, dt * 7);
      P.acc += ((P.speed - before) / Math.max(dt, 1e-3) - P.acc) * Math.min(1, dt * 4);
      if (sp > 0.35) { // кривизна шляху: наскільки швидко змінюється напрям бігу (для нахилу в поворот)
        const md = Math.atan2(vx, vz);
        P.turnRate += ((P.moveDir != null ? turn(md, P.moveDir) / Math.max(dt, 1e-3) : 0) - P.turnRate) * Math.min(1, dt * 5);
        P.moveDir = md;
      } else P.turnRate *= 0.9;
      const moveDir = P.moveDir ?? P.head;
      P.x = nx; P.z = nz;
      const v = P.speed, run = clamp((v - 2.2) / 4.8, 0, 1);
      const hasBall = P.id === B.holder, dB = Math.hypot(B.x - P.x, B.z - P.z), ballDir = Math.atan2(B.x - P.x, B.z - P.z);
      // куди дивиться тіло
      let want, rate = 6;
      if (P.lock != null) { want = P.lock; rate = 12; }
      else if (P.face != null) { want = P.face; rate = 3; }
      else if (hasBall) want = v > 0.5 ? moveDir : P.head;
      else if (v < 0.6) want = dB > 0.5 ? ballDir : P.head;
      else { // біжить: тримає м'яч у полі зору — задки, боком; на спринті — туди, куди біжить
        const maxOff = v < 2 ? Math.PI : v < 3.5 ? 1.9 : v < 5.2 ? 1.0 : 0.3;
        want = moveDir + clamp(turn(ballDir, moveDir), -maxOff, maxOff);
      }
      P.head += turn(want, P.head) * Math.min(1, dt * rate);
      // напрям руху відносно тіла: вперед / назад / боком
      const rel = turn(moveDir, P.head), fwd = Math.cos(rel), wF = Math.abs(fwd), wS = Math.abs(Math.sin(rel)), back = fwd < -0.3;
      // крок: фаза за пройденою відстанню (ноги не ковзають), довший і частіший на швидкості
      P.phase += (moved / (0.55 + v * 0.17)) * Math.PI;
      const amp = Math.min(0.9, v * 0.14) * (back ? 0.65 : 1) * clamp(v / 0.6, 0, 1);
      const s = Math.sin(P.phase), c = Math.cos(P.phase), dir = back ? -1 : 1;
      const { lL, lR, aL, aR, spine, headG, pelvis, g } = P;
      for (const j of [lL.hip, lR.hip, lL.knee, lR.knee, aL.sh, aR.sh, aL.el, aR.el, spine, headG, pelvis]) j.rotation.set(0, 0, 0);
      g.rotation.x = 0; g.rotation.z = 0;
      // ноги: мах уперед-назад, коліно згинається, коли нога йде вперед; на спринті — високе коліно й захльост гомілки.
      // Стегно далеко виноситься вперед, а назад відходить менше (без «шпагату»)
      const fs = wF + wS * 0.25, swing = (q) => (q > 0 ? q * 0.55 : q) * amp * fs;
      lL.hip.rotation.x = swing(s * dir); lR.hip.rotation.x = swing(-s * dir);
      lL.knee.rotation.x = 0.06 + Math.max(0, -c * dir) * amp * (0.9 + run * 1.1) + Math.max(0, s * dir) * run * 0.35;
      lR.knee.rotation.x = 0.06 + Math.max(0, c * dir) * amp * (0.9 + run * 1.1) + Math.max(0, -s * dir) * run * 0.35;
      if (wS > 0.5 && v < 4.5) { const spread = wS * Math.min(1, v * 0.25) * (0.5 + 0.5 * s); lL.hip.rotation.z = -0.32 * spread; lR.hip.rotation.z = 0.32 * spread; } // приставний крок
      // руки: протилежно ногам; лікті зігнуті сильніше на швидкості
      const armA = (0.12 + v * 0.11) * clamp(v / 0.6, 0, 1);
      aL.sh.rotation.x = -s * armA * dir; aR.sh.rotation.x = s * armA * dir;
      aL.sh.rotation.z = -0.08; aR.sh.rotation.z = 0.08;
      aL.el.rotation.x = aR.el.rotation.x = -(0.25 + run * 1.15);
      // корпус: нахил уперед на швидкості й під час розгону, назад — коли гальмує чи йде задки; плечі ходять проти таза
      spine.rotation.x = 0.03 + run * 0.2 + clamp(P.acc * 0.035, -0.18, 0.16) + (back ? -0.1 : 0);
      spine.rotation.y = -s * amp * 0.14 * wF; pelvis.rotation.y = s * amp * 0.1 * wF;
      g.rotation.z = clamp(-P.turnRate * v * 0.03, -0.25, 0.25) * clamp((v - 2) / 3, 0, 1); // нахил у поворот на бігу
      let y = Math.abs(s) * (0.012 + run * 0.055) * clamp(v / 0.6, 0, 1);
      // погляд: голова стежить за м'ячем; з м'ячем — під ноги; високий м'яч — угору
      if (P.face == null) {
        headG.rotation.y = clamp(turn(ballDir, P.head), -1.15, 1.15) - spine.rotation.y;
        headG.rotation.x = hasBall ? 0.38 : B.y > 2.6 && dB < 22 ? -0.4 : 0.06;
      }
      // стійки
      const near = state.holderTeam != null && P.k != null && P.k !== state.holderTeam && !hasBall && !P.gk && dB < 3.6 && v < 4.5;
      P.jock += ((near ? 1 : 0) - P.jock) * Math.min(1, dt * 5);
      const goalD = P.gk ? Math.abs(B.x - ((P.x < 0 ? -1 : 1) * L) / 2) : 99; // воротар завжди на своїй половині
      P.ready += ((P.gk && !hasBall && goalD < 30 ? Math.min(1, (30 - goalD) / 12) : 0) - P.ready) * Math.min(1, dt * 4);
      P.still = v < 0.4 ? P.still + dt : 0;
      if (P.jock > 0.02) { // захисник: присів, боком, руки трохи в сторони
        const j = P.jock;
        lL.knee.rotation.x += 0.45 * j; lR.knee.rotation.x += 0.45 * j; lL.hip.rotation.x -= 0.28 * j; lR.hip.rotation.x -= 0.28 * j;
        spine.rotation.x += 0.22 * j; aL.sh.rotation.z -= 0.35 * j; aR.sh.rotation.z += 0.35 * j; y -= 0.07 * j;
      }
      if (P.ready > 0.02) { // воротар у готовності: присів, руки вперед і в сторони
        const r = P.ready;
        lL.knee.rotation.x += 0.55 * r; lR.knee.rotation.x += 0.55 * r; lL.hip.rotation.x -= 0.32 * r; lR.hip.rotation.x -= 0.32 * r;
        lL.hip.rotation.z -= 0.1 * r; lR.hip.rotation.z += 0.1 * r;
        spine.rotation.x += 0.28 * r; aL.sh.rotation.x -= 0.55 * r; aR.sh.rotation.x -= 0.55 * r; aL.sh.rotation.z -= 0.5 * r; aR.sh.rotation.z += 0.5 * r;
        aL.el.rotation.x = aR.el.rotation.x = -0.45 * r; y -= 0.1 * r;
      }
      if (P.gk && hasBall) { aL.sh.rotation.x = aR.sh.rotation.x = -1.0; aL.el.rotation.x = aR.el.rotation.x = -1.0; aL.sh.rotation.z = 0.15; aR.sh.rotation.z = -0.15; } // м'яч у руках
      if (P.still > 3 && dB > 12 && !P.gk && P.face == null && P.hash % 3 === 0) { // пауза: руки на поясі
        aL.sh.rotation.set(0.2, -0.6, 0); aR.sh.rotation.set(0.2, 0.6, 0); aL.el.rotation.set(-0.4, 1.9, 0); aR.el.rotation.set(-0.4, -1.9, 0);
      } else if (v < 0.4) spine.rotation.z = 0.025 * Math.sin(state.now / 900 + P.hash); // переносить вагу з ноги на ногу
      g.position.set(P.x, y, P.z);
      if (P.act) pose(P);
      g.rotation.y = P.head;
    }

    /** Почати дію. a, b — параметри (бік кидка й висота, сила удару). */
    function act(P, type, a, b) {
      if (!P || !DUR[type]) return;
      P.act = { type, a, b, t0: state.now, dur: (DUR[type] / clamp(state.rate, 0.25, 4)) * (type === 'celebrate' ? 1.6 : 1) * 1000 };
      if (type === 'dive' || type === 'catch') P.lock = P.x < 0 ? Math.PI / 2 : -Math.PI / 2; // воротар дивиться в поле
    }
    // Кожна поза: (t — частка дії 0–1, C — { P, A, K робоча нога, S опорна, out/inn руки, m дзеркало для лівші }).
    const POSES = {
      kick(t, { A: a, K, S, out, inn, m, spine, g }) {
        const pw = a.b || 0.5;
        if (pw < 0.6) { // пас: внутрішня сторона стопи — нога розвернута, короткий замах
          K.hip.rotation.y = -0.75 * m * bump(t, 0.1, 1);
          K.hip.rotation.x = t < 0.4 ? ease(t / 0.4) * 0.55 : t < 0.6 ? 0.55 - ease((t - 0.4) / 0.2) * 1.15 : -0.6 * (1 - ease((t - 0.6) / 0.4));
          K.knee.rotation.x = 0.5 * bump(t, 0, 0.55);
          spine.rotation.x = 0.12; out.sh.rotation.z = -0.45 * m * bump(t, 0, 1);
          return;
        }
        const p2 = 0.75 + 0.25 * pw; // удар: великий замах, підйом, проводка; корпус над м'ячем, рука в сторону
        K.hip.rotation.x = t < 0.42 ? ease(t / 0.42) : t < 0.6 ? 1 - ease((t - 0.42) / 0.18) * (1 + 1.6 * p2) : -1.6 * p2 * (1 - ease((t - 0.6) / 0.4) * 0.8);
        K.knee.rotation.x = t < 0.42 ? ease(t / 0.42) * 1.55 : t < 0.6 ? 1.55 * (1 - ease((t - 0.42) / 0.18)) : 0.08;
        S.knee.rotation.x = 0.3 * bump(t, 0.3, 0.9); S.hip.rotation.x = -0.15 * bump(t, 0.3, 0.9);
        out.sh.rotation.z = -1.0 * m * bump(t, 0.1, 1); inn.sh.rotation.x = -0.6 * bump(t, 0.4, 1);
        spine.rotation.x = 0.18 - 0.3 * bump(t, 0.55, 1); spine.rotation.y = 0.35 * m * bump(t, 0.2, 0.7);
        if (pw >= 1) g.position.y += 0.12 * bump(t, 0.6, 0.95); // після сильного удару — підскок на опорній
      },
      trap(t, { P, K, m, spine }) { // прийом: нога назустріч м'ячу й «гасить» його
        K.hip.rotation.x = -0.45 * bump(t, 0, 1); K.knee.rotation.x = 0.55 * bump(t, 0, 1); K.hip.rotation.y = -0.4 * m * bump(t, 0, 1);
        spine.rotation.x = 0.15; P.headG.rotation.x = 0.45;
      },
      head(t, { P, spine, g }) { // стрибок, корпус назад — і кивок уперед
        const h = Math.sin(Math.PI * t);
        g.position.y = h * 0.6;
        spine.rotation.x = t < 0.45 ? -0.35 * ease(t / 0.45) : -0.35 + 0.8 * ease(Math.min(1, (t - 0.45) / 0.25));
        P.headG.rotation.x = t < 0.45 ? -0.3 : 0.25;
        P.aL.sh.rotation.z = -h; P.aR.sh.rotation.z = h; P.aL.sh.rotation.x = P.aR.sh.rotation.x = -0.6 * h;
        P.lL.knee.rotation.x = P.lR.knee.rotation.x = 0.7 * h;
      },
      dive(t, { P, A: a, spine, g }) { // кидок у бік удару: тіло в повітрі, руки витягнуті
        const u = ease(Math.min(1, t / 0.28));
        g.rotation.z = Math.sign(a.a || 1) * u * 1.35;
        g.position.y = t < 0.45 ? Math.sin(Math.PI * (t / 0.45)) * (0.35 + 0.35 * clamp(a.b / 2.2, 0, 1)) : 0.15;
        P.aL.sh.rotation.set(-2.9 * u, 0, 0); P.aR.sh.rotation.set(-2.9 * u, 0, 0); P.aL.el.rotation.set(0, 0, 0); P.aR.el.rotation.set(0, 0, 0);
        P.lL.knee.rotation.x = 0.4; P.lR.knee.rotation.x = 0.2; spine.rotation.set(0, 0, 0);
      },
      catch(t, { P, A: a, g }) { // ловить: руки вперед, присів
        const k = Math.sin(Math.PI * Math.min(1, t * 1.3));
        P.aL.sh.rotation.x = P.aR.sh.rotation.x = -(1.5 + clamp(a.b / 2.2, 0, 1) * 1.1) * k; P.aL.el.rotation.x = P.aR.el.rotation.x = -0.3 * k;
        P.lL.knee.rotation.x = P.lR.knee.rotation.x = 0.5 * k; P.lL.hip.rotation.x = P.lR.hip.rotation.x = -0.35 * k;
        g.position.y = -0.12 * k;
      },
      slide(t, { P, K, S, spine, g }) { // підкат: нахил назад, нога вперед
        const k = t < 0.7 ? ease(Math.min(1, t / 0.2)) : 1 - ease((t - 0.7) / 0.3);
        g.rotation.x = -1.05 * k; g.position.y = 0.05; K.hip.rotation.x = -1.4 * k; K.knee.rotation.x = 0.05; S.knee.rotation.x = 1.4 * k; S.hip.rotation.x = -0.3 * k;
        P.aL.sh.rotation.x = P.aR.sh.rotation.x = 0.6 * k; spine.rotation.x = 0.3 * k;
      },
      block(t, { P, spine }) { // блок корпусом: руки за спиною, розворот
        const k = Math.sin(Math.PI * t);
        P.aL.sh.rotation.x = P.aR.sh.rotation.x = 0.7 * k; spine.rotation.x = 0.25 * k; spine.rotation.y = 0.5 * k;
      },
      fall(t, { P, g }) { // падає після фолу й підводиться
        const k = t < 0.6 ? ease(Math.min(1, t / 0.25)) : 1 - ease((t - 0.6) / 0.4);
        g.rotation.x = 1.45 * k; g.position.y = 0.05; P.aL.sh.rotation.x = P.aR.sh.rotation.x = -1.6 * k;
      },
      throw(t, { P, spine }) { // вкидання: м'яч за голову, прогин — і кидок обома руками
        const back = t < 0.55 ? ease(t / 0.55) : 1 - ease(Math.min(1, (t - 0.55) / 0.15));
        const arms = t < 0.55 ? -2.6 - 0.5 * ease(t / 0.55) : -3.1 + 1.4 * ease(Math.min(1, (t - 0.55) / 0.2));
        P.aL.sh.rotation.set(arms, 0, 0.15); P.aR.sh.rotation.set(arms, 0, -0.15); P.aL.el.rotation.set(-1.2 * back, 0, 0); P.aR.el.rotation.set(-1.2 * back, 0, 0);
        spine.rotation.x = -0.3 * back + 0.25 * bump(t, 0.55, 1); P.headG.rotation.set(-0.15, 0, 0);
        P.lL.hip.rotation.x = -0.3; P.lR.hip.rotation.x = 0.25; P.lL.knee.rotation.x = 0.15; P.lR.knee.rotation.x = 0.35;
      },
      celebrate(t, { P, spine, g }) { // святкування: у кожного свій стиль
        const w = Math.sin(state.now / 90), kind = P.hash % 3, inn = ease(Math.min(1, t * 6));
        if (kind === 0) { // руки вгору, підстрибує
          P.aL.sh.rotation.set(-2.8 + w * 0.25, 0, 0); P.aR.sh.rotation.set(-2.8 - w * 0.25, 0, 0); P.aL.el.rotation.x = P.aR.el.rotation.x = 0;
          g.position.y = Math.abs(Math.sin(state.now / 160)) * 0.22;
        } else if (kind === 1) { // «літак»: руки в сторони, нахил
          P.aL.sh.rotation.set(0, 0, -1.45 * inn); P.aR.sh.rotation.set(0, 0, 1.45 * inn); P.aL.el.rotation.x = P.aR.el.rotation.x = 0;
          g.rotation.z = 0.3 * Math.sin(state.now / 400) * inn;
        } else { // ковзання на колінах, руки вгору й у сторони
          const k = ease(Math.min(1, t * 4));
          P.lL.hip.rotation.x = P.lR.hip.rotation.x = 0.15 * k; P.lL.knee.rotation.x = P.lR.knee.rotation.x = 1.55 * k;
          g.position.y = -0.4 * k; spine.rotation.x = -0.35 * k; P.headG.rotation.x = -0.4 * k;
          P.aL.sh.rotation.set(-2.3 * k, 0, -0.6 * k); P.aR.sh.rotation.set(-2.3 * k, 0, 0.6 * k); P.aL.el.rotation.x = P.aR.el.rotation.x = -0.2;
        }
      },
    };
    function pose(P) {
      const a = P.act, t = Math.max(0, (state.now - a.t0) / a.dur); // кадр екрана може початись трохи раніше за запуск дії — це ще не кінець
      if (t >= 1) { P.act = null; P.lock = null; return; }
      const left = P.foot === 'L'; // робоча нога б'є, опорна злегка зігнута; руки — для рівноваги (дзеркально для лівші)
      POSES[a.type](t, { P, A: a, K: left ? P.lL : P.lR, S: left ? P.lR : P.lL, m: left ? -1 : 1, out: left ? P.aR : P.aL, inn: left ? P.aL : P.aR, spine: P.spine, g: P.g });
    }
    /** Посадити на лаву: поза стала. */
    function sit(F, x, y, z, lean) {
      F.g.position.set(x, y, z); F.seated = true; F.spine.rotation.x = lean;
      F.lL.hip.rotation.x = F.lR.hip.rotation.x = -1.45; F.lL.knee.rotation.x = F.lR.knee.rotation.x = 1.4;
      F.aL.sh.rotation.x = F.aR.sh.rotation.x = -0.5; F.aL.el.rotation.x = F.aR.el.rotation.x = -0.7;
    }
    return { figs, make, sit, animate, act, sync, flatShadows };
  }

  FM.body3d = { create, DUR };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
