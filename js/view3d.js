// 3D-вид матчу: те саме, що рахує детальний рушій (js/sim.js), — у перспективі, як телетрансляція.
// Стадіон за місткістю: яруси зі східцями, крісла й тисячі вболівальників (стрибають після голу), дах, ложі, щогли прожекторів,
// рекламні щити, лави запасних, тренери біля бровки. Вдень — сонце й тіні, увечері — прожектори й по чотири тіні в гравця.
// Гравці — js/view3d-body.js, малюнки (газон, форма, трибуни, небо) — js/view3d-art.js, кольори форми — js/data/kits.js.
// Камери: «Режисер» (після голу показує автора крупно), «Трансляція», «Бровка», «Згори», «З-за воріт»; повтор — з двох точок.
// Погода: дощ, сніг, хмари. Якість — низька, середня, висока або автоматична: якщо пристрій не встигає, картинка м'якшає сама.
// Three.js r149 (js/vendor/three.min.js, MIT).
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const L = 105, WD = 68, RAD = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function supported() {
    try {
      if (!root.THREE || !root.document) return false;
      const c = document.createElement('canvas');
      return !!(root.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch (_) { return false; }
  }
  /** Детермінований генератор (щоб стадіон виглядав однаково для того самого матчу). */
  function rngOf(seed) {
    let h = 2166136261;
    for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // px — найбільше пікселів екрана на піксель картинки, shadow — карта тіней, seat — крок між глядачами (м), grass — пікселів газону на метр
  const QUALITY = {
    low: { label: 'Низька', px: 1.5, shadow: 0, seat: 0.8, grass: 10, cell: 128, detail: 0.7 },
    mid: { label: 'Середня', px: 2, shadow: 1024, seat: 0.62, grass: 14, cell: 128, detail: 1 },
    high: { label: 'Висока', px: 2, shadow: 2048, seat: 0.55, grass: 18, cell: 256, detail: 1 },
  };
  /** Якість за пристроєм: мало пам'яті — низька, телефон чи планшет — середня, комп'ютер — висока. */
  function autoQuality() {
    try {
      const w = Math.min(root.screen.width, root.screen.height), mem = root.navigator.deviceMemory || 4;
      return mem <= 2 ? 'low' : w < 900 ? 'mid' : 'high';
    } catch (_) { return 'mid'; }
  }
  let tuned = null; // що довелося знизити автоматичній якості — наступний матч починає з цього

  // Рекламні щити: вигадані бренди (без справжніх компаній), спонсор клубу — частіше
  const BRANDS = [['КАВУН БАНК', '#1f8a4c', '#fff'], ['СТРУМОК • вода', '#1d6fd1', '#fff'], ['ВІТРИЛО АВТО', '#e8e8e8', '#14213d'], ['КЛЮЧ мобайл', '#ffcc00', '#111'],
    ['КОЛОСОК', '#c8752a', '#fff'], ['ЗЛАГОДА страхування', '#4b2a87', '#fff'], ['ПОЛЕТЕХ', '#111', '#3fe07a'], ['БУРШТИН', '#f2a51a', '#2b1a00'], ['СОКІЛ СПОРТ', '#d12f2f', '#fff']];
  const CAMERAS = [['director', 'Режисер'], ['tv', 'Трансляція'], ['side', 'Бровка'], ['top', 'Згори'], ['goal', 'З-за воріт']];
  const HERO_MS = 5200; // скільки триває крупний план автора голу
  const SEAT = 0.8; // глибина ряду

  /** Профіль трибуни (перетин): ступені ярусів. tiers: [{ rows, rise, gap, wall }]. Повертає форму й місця. */
  function standProfile(THREE, tiers) {
    const sh = new THREE.Shape(), seats = [];
    let u = 0, v = 1.1;
    sh.moveTo(0, 0); sh.lineTo(0, v);
    tiers.forEach((t, ti) => {
      if (ti) { u += t.gap; sh.lineTo(u, v); v += t.wall; sh.lineTo(u, v); }
      for (let i = 0; i < t.rows; i++) { seats.push([u + SEAT * 0.55, v, ti]); u += SEAT; sh.lineTo(u, v); v += t.rise; sh.lineTo(u, v); }
    });
    u += 0.4; sh.lineTo(u, v); sh.lineTo(u, 0); sh.lineTo(0, 0);
    return { shape: sh, seats, depth: u, top: v };
  }
  /** Яруси за місткістю: довгі трибуни й ті, що за воротами. */
  const TIERS = {
    big: { long: [{ rows: 18, rise: 0.42 }, { rows: 14, rise: 0.6, gap: 2.4, wall: 2.6 }], ends: [{ rows: 16, rise: 0.42 }, { rows: 10, rise: 0.6, gap: 2.4, wall: 2.6 }], mast: 42 },
    mid: { long: [{ rows: 16, rise: 0.42 }, { rows: 8, rise: 0.55, gap: 2.2, wall: 2.4 }], ends: [{ rows: 14, rise: 0.42 }], mast: 34 },
    small: { long: [{ rows: 10, rise: 0.4 }], ends: [{ rows: 6, rise: 0.38 }], mast: 26 },
  };

  /**
   * container — куди вставити полотно. opts: { kits — форми двох команд і keepers — воротарів (FM.kits), referee — форма суддів,
   *   info(id) → { k, num, gk }, name(id) → коротке ім'я, sponsor, capacity, fill (0–1), weather, night, seed, quality, camera, bench: [n0, n1] }.
   * Повертає { show, setCamera, setReplayCamera, replay, cue, celebrate, dispose, el }.
   */
  function create(container, opts) {
    const THREE = root.THREE, A = FM.art3d;
    const auto = !QUALITY[opts.quality], qk = auto ? autoQuality() : opts.quality, Q = { ...QUALITY[qk], ...(auto && tuned ? tuned : {}) };
    const R = rngOf(opts.seed || 'stadium');
    const weather = opts.weather || 'sun', night = !!opts.night, dull = weather === 'rain' || weather === 'snow' || weather === 'cloud';
    const [KH, KA] = opts.kits;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: qk === 'high' ? 'high-performance' : 'low-power' });
    let px = Math.min(Q.px, root.devicePixelRatio || 1);
    renderer.domElement.className = 'v3d-canvas';
    THREE.ColorManagement.legacyMode = false; // кольори рахуються в лінійному просторі
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = night || dull ? 0.74 : 0.62;
    container.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), trash = []; // trash — текстури, яких не видно через матеріали: прибрати наприкінці
    const keep = (t) => { trash.push(t); return t; };
    scene.fog = new THREE.Fog(night ? 0x182238 : dull ? 0xb4bcc4 : 0xbcd2e6, 150, 620);
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(520, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.52),
      new THREE.MeshBasicMaterial({ map: A.sky(THREE, R, night ? 'night' : dull ? 'dull' : 'day'), side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false })));
    const camera = new THREE.PerspectiveCamera(20, 16 / 9, 0.5, 700);
    const lambert = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });

    // ---- світло: небо й сонце (тіні від трибун, даху й гравців) або прожектори ----
    const size = TIERS[(opts.capacity || 20000) >= 35000 ? 'big' : (opts.capacity || 20000) >= 12000 ? 'mid' : 'small'];
    const covered = size !== TIERS.small, big = size === TIERS.big;
    scene.add(night ? new THREE.HemisphereLight(0xb4c8f0, 0x40583a, 0.5) : new THREE.HemisphereLight(0xc6dcff, 0x7f8a72, dull ? 1.7 : 1.05));
    const sun = new THREE.DirectionalLight(night ? 0xf1f5ff : 0xfff0d6, night ? 1.75 : dull ? 0.7 : 2.75);
    const sunAt = night ? [12, 80, 46] : [[-70, 58, -60], [60, 55, -65], [-25, 62, -80]][Math.floor(R() * 3)]; // за дальньою трибуною — тінь даху лягає на поле
    sun.position.set(...sunAt); scene.add(sun, sun.target);
    const shadows = !!Q.shadow && !night;
    if (shadows) {
      renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      sun.castShadow = true; sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
      Object.assign(sun.shadow.camera, { left: -95, right: 95, top: 80, bottom: -80, near: 1, far: 280 });
    }
    /** Додати деталь стадіону: at — місце, cast — чи кидає тінь. */
    const add = (geo, mat, at, { cast, parent = scene } = {}) => { const m = new THREE.Mesh(geo, mat); if (at) m.position.set(...at); m.castShadow = !!cast && shadows; m.receiveShadow = shadows; parent.add(m); return m; };
    const flat = (w, h, mat, x, y, z) => { const m = add(new THREE.PlaneGeometry(w, h), mat, [x, y, z]); m.rotation.x = -Math.PI / 2; return m; };

    // ---- поле й навколо ----
    const blades = keep(A.blades(THREE, R)), pitch = A.pitch(THREE, Q.grass, R, weather);
    pitch.anisotropy = renderer.capabilities.getMaxAnisotropy();
    flat(L + 2 * A.EDGE, WD + 2 * A.EDGE, A.grass(THREE, { map: pitch, detail: blades, night }), 0, 0, 0);
    flat(L + 80, WD + 80, A.grass(THREE, { color: weather === 'snow' ? 0xdfe6ea : 0x3f6a30, detail: blades, night }), 0, -0.03, 0);
    const far = add(new THREE.CircleGeometry(500, 40), lambert(weather === 'snow' ? 0xc9d2da : night ? 0x20262e : 0x6f7a6c), [0, -0.4, 0]); // земля за стадіоном
    far.rotation.x = -Math.PI / 2; far.receiveShadow = false;
    const path = lambert(night ? 0x2c3036 : 0x4b5057); // доріжка між щитами й трибунами
    for (const s of [-1, 1]) { flat(L + 40, 3.6, path, 0, -0.015, s * (WD / 2 + 6)); flat(3.6, WD + 16, path, s * (L / 2 + 7), -0.015, 0); }

    // ---- трибуни ----
    const concrete = lambert(night ? 0x4a5058 : 0x8a9097), stepMat = lambert(night ? 0x2b2f35 : 0x7d8288), roofMat = lambert(night ? 0x7a828c : 0xdfe3e8, { side: THREE.DoubleSide });
    const seatCol = A.lum(KH.shirt) < 0.75 ? KH.shirt : A.lum(KH.second) < 0.6 ? KH.second : '#2f4a7c'; // білі крісла зливаються з бетоном
    const boxT = A.boxes(THREE, R, night);
    const chairMat = new THREE.MeshLambertMaterial({ map: A.seats(THREE, A.lum(seatCol) < 0.13 ? '#2b313a' : seatCol, R), color: night ? 0x707070 : 0xffffff });
    const boxMat = new THREE.MeshLambertMaterial({ map: boxT, emissive: 0xffffff, emissiveMap: boxT, emissiveIntensity: night ? 0.75 : 0.22 });
    const stands = [];
    function buildStand(tiers, len, x, z, ry, roof) {
      const pr = standProfile(THREE, tiers), g = new THREE.Group();
      g.position.set(x, 0, z); g.rotation.y = ry; scene.add(g);
      add(new THREE.ExtrudeGeometry(pr.shape, { depth: len, bevelEnabled: false }), stepMat, null, { cast: true, parent: g });
      // крісла на стінках східців і ложі між ярусами: смуги прямокутників з однією текстурою
      const strip = () => ({ p: [], uv: [], ix: [] });
      const chairs = strip(), boxes = strip();
      const quad = (S, u, v0, v1, rep) => { const n = S.p.length / 3; S.p.push(u, v0, 0, u, v0, len, u, v1, len, u, v1, 0); S.uv.push(0, 0, rep, 0, rep, 1, 0, 1); S.ix.push(n, n + 1, n + 2, n, n + 2, n + 3); };
      pr.seats.forEach(([su, sv, ti], i) => {
        const nx = pr.seats[i + 1], wall = su - SEAT * 0.55 + SEAT;
        quad(chairs, wall - 0.012, sv, sv + tiers[ti].rise, len / 14);
        if (nx && nx[2] !== ti) quad(boxes, wall + tiers[nx[2]].gap - 0.02, nx[1] - tiers[nx[2]].wall, nx[1], len / 48);
      });
      for (const [S, mat] of [[chairs, chairMat], [boxes, boxMat]]) {
        if (!S.p.length) continue;
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(S.p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(S.uv, 2)); geo.setIndex(S.ix); geo.computeVertexNormals();
        add(geo, mat, null, { parent: g });
      }
      if (roof) {
        const o = { cast: true, parent: g }, w = pr.depth + 5, cx = pr.depth / 2 - 2.5;
        add(new THREE.BoxGeometry(w, 0.5, len + 1), roofMat, [cx, pr.top + 4.5, len / 2], o);
        for (let i = 0; i <= 6; i++) add(new THREE.BoxGeometry(0.4, pr.top + 4.5, 0.4), concrete, [pr.depth - 0.3, (pr.top + 4.5) / 2, (i * len) / 6], o);
        for (let i = 1; i < 12; i++) add(new THREE.BoxGeometry(w, 0.9, 0.18), concrete, [cx, pr.top + 3.9, (i * len) / 12], o); // ферми дають смугасту тінь
      }
      g.updateMatrixWorld(true);
      stands.push({ g, pr, len, end: Math.abs(Math.sin(ry)) < 0.5 });
    }
    const zL = WD / 2 + 7.5, xE = L / 2 + 8.5, lenL = L + 50; // довгі трибуни заходять за кути — без дірок
    buildStand(size.long, lenL, lenL / 2, zL, -Math.PI / 2, false); // ближня: над нею камера, тож без даху
    buildStand(size.long, lenL, -lenL / 2, -zL, Math.PI / 2, covered);
    buildStand(size.ends, 2 * zL, xE, -zL, 0, big);
    buildStand(size.ends, 2 * zL, -xE, zL, Math.PI, big);
    // щогли прожекторів у кутах
    const masts = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => [a * (L / 2 + 14), b * (WD / 2 + 14), size.mast]);
    const lampMat = new THREE.MeshBasicMaterial({ map: A.lamps(THREE), toneMapped: false, color: night ? 0xffffff : 0xb8bec6 }), headMat = lambert(0x9aa0a8);
    const glowMat = night ? new THREE.SpriteMaterial({ map: A.spot(THREE, [[0, 'rgba(255,255,255,1)'], [0.08, 'rgba(240,246,255,0.75)'], [0.25, 'rgba(190,212,255,0.22)'], [1, 'rgba(120,160,255,0)']]),
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, toneMapped: false, opacity: 0.85 }) : null;
    for (const [x, z, h] of masts) {
      add(new THREE.CylinderGeometry(0.35, 0.6, h, 6), concrete, [x, h / 2, z]);
      const head = add(new THREE.BoxGeometry(6.4, 4, 0.6), headMat, [x, h + 1, z]); head.lookAt(0, 0, 0);
      add(new THREE.PlaneGeometry(6, 3.6), lampMat, [0, 0, 0.32], { parent: head });
      if (glowMat) { const gl = new THREE.Sprite(glowMat); gl.scale.set(34, 34, 1); gl.position.set(x * 0.985, h + 1, z * 0.985); scene.add(gl); }
    }

    // ---- вболівальники: пласкі фігурки, повернуті до камери; позу й кольори кожного рахує відеокарта ----
    const crowd = (() => {
      const fill = clamp(opts.fill ?? 0.75, 0.05, 1);
      const pal = (...hexes) => hexes.map((h) => new THREE.Color(h));
      const dim = (c) => c.clone().multiplyScalar(0.55);
      const home = pal(KH.shirt, KH.shirt, KH.second), away = pal(KA.shirt, KA.shirt, KA.second, '#23262b', '#4a5260', '#c9c4ba');
      home.push(dim(home[0])); away.push(dim(away[0]));
      const plain = pal('#d9d6cf', '#23262b', '#2f3a4a', '#4a5260', '#7a6a58', '#8793a0', '#3c4c66', '#8c2f2f', '#5a5f3c', '#c9b48a', '#1c1f24', '#6b7480');
      const any = (list) => list[Math.floor(R() * list.length)];
      const list = [], v = new THREE.Vector3();
      for (const st of stands) {
        const guests = st === stands[2]; // гості — на одній із трибун за воротами
        for (const [u, h, ti] of st.pr.seats) for (let s = 0.5; s < st.len - 0.5; s += Q.seat * (st.end ? 1.05 : 1)) {
          if (s % 14 < 1.3) continue; // прохід зі сходами
          if (R() > fill * (1 - Math.abs(s / st.len - 0.5) * 0.5) * (ti ? 0.9 : 1)) continue; // у центрі людей більше
          v.set(u + (R() - 0.5) * 0.12, h, s + (R() - 0.5) * 0.15).applyMatrix4(st.g.matrixWorld);
          const aw = guests && s < st.len * 0.42, r = R();
          list.push({ x: v.x, y: v.y, z: v.z, ry: st.g.rotation.y, col: any(aw ? away : r < 0.45 ? home : plain), team: aw ? 1 : r < 0.75 ? 0 : 2, ph: R() });
        }
      }
      const n = Math.max(1, list.length), aVar = new Float32Array(n * 4), aFace = new Float32Array(n * 2), F = A.FAN, H = F.h + 2 * F.gap;
      const u = { uT: { value: 0 }, uCheer: { value: new THREE.Vector2(0, 0) }, uAtlas: { value: keep(A.fans(THREE)) }, uDim: { value: night ? 0.42 : 1 } };
      const mat = lambert(0xffffff, { alphaToCoverage: true });
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
          attribute vec4 aVar; attribute vec2 aFace; uniform float uT; uniform vec2 uCheer; varying vec2 vC; varying vec2 vTone;`)
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(aFace.x * 0.8, 0.75, aFace.y * 0.8));')
          .replace('#include <begin_vertex>', `
          float glad = uCheer.y * ((abs(aVar.w - uCheer.x) < 0.5 || (aVar.w > 1.5 && uCheer.x < 0.5)) ? 1.0 : 0.0);
          float ph = aVar.y * 6.2832;
          float rises = step(0.955, fract(aVar.y * 7.13 + floor(uT * 0.3 + aVar.y * 5.0) * 0.377)); // зрідка хтось підводиться
          float row = max(step(0.12, glad), rises);
          vC = vec2((aVar.x + 0.03 + uv.x * 0.94) / ${F.cols}.0, ((1.0 - row) * ${H}.0 + ${F.gap}.0 + uv.y * ${F.h}.0) / ${2 * H}.0);
          vTone = vec2(aVar.z, fract(aVar.y * 13.7));
          vec3 rt = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 transformed = rt * (position.x * 1.02 + sin(uT * 1.6 + ph) * 0.03 * position.y) + vec3(0.0, position.y + row * 0.12 + glad * abs(sin(uT * 8.0 + ph)) * 0.3, 0.0);`);
        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uAtlas; uniform float uDim; varying vec2 vC; varying vec2 vTone;')
          .replace('#include <color_fragment>', `
          vec4 tx = texture2D(uAtlas, vC);
          if (tx.a < 0.18) discard;
          vec3 mk = tx.rgb / tx.a;
          vec3 skinC = mix(vec3(0.72, 0.44, 0.30), vec3(0.13, 0.065, 0.035), vTone.x * vTone.x);
          vec3 hairC = mix(vec3(0.012, 0.009, 0.007), vec3(0.20, 0.11, 0.05), vTone.y * vTone.y);
          diffuseColor.rgb = (vColor * mk.r + skinC * mk.g + hairC * mk.b) * uDim;
          diffuseColor.a = smoothstep(0.18, 0.62, tx.a);`);
      };
      const geo = new THREE.PlaneGeometry(0.66, 0.99).translate(0, 0.44, 0), m = new THREE.InstancedMesh(geo, mat, n), M4 = new THREE.Matrix4();
      list.forEach((f, i) => {
        const sc = 0.94 + ((f.ph * 6.28) % 1) * 0.12;
        m.setMatrixAt(i, M4.makeScale(sc, sc, sc).setPosition(f.x, f.y + 0.08, f.z)); m.setColorAt(i, f.col);
        aVar.set([Math.floor(f.ph * 628) % F.cols, f.ph, R(), f.team], i * 4); aFace.set([-Math.cos(f.ry), Math.sin(f.ry)], i * 2);
      });
      geo.setAttribute('aVar', new THREE.InstancedBufferAttribute(aVar, 4)); geo.setAttribute('aFace', new THREE.InstancedBufferAttribute(aFace, 2));
      m.count = list.length; m.frustumCulled = false; m.receiveShadow = shadows; scene.add(m);
      return { u, count: list.length, cheer: null }; // cheer — { k, t0 }: чия трибуна святкує
    })();

    // ---- рекламні щити (на дальній бровці — розрив для лав запасних) ----
    const brands = BRANDS.slice();
    if (opts.sponsor) brands.unshift([String(opts.sponsor).toUpperCase(), KH.shirt, A.lum(KH.shirt) > 0.6 ? '#111' : '#fff']);
    const adT = keep(A.ads(THREE, brands)), boards = [];
    const board = (len, x, z, ry, rep, shift) => {
      const t = adT.clone(); t.repeat.set(rep, 1); t.offset.x = shift; t.needsUpdate = true; // копії ділять одне полотно
      const m = add(new THREE.PlaneGeometry(len, 0.9), new THREE.MeshBasicMaterial({ map: t, color: night ? 0xffffff : 0xe6e6e6 }), [x, 0.45, z]); m.rotation.y = ry;
      boards.push([t, shift]);
    };
    const gap = 34, side = (L + 10 - gap) / 2;
    board(side, -(gap + side) / 2, -(WD / 2 + 4), 0, 0.6, 0); board(side, (gap + side) / 2, -(WD / 2 + 4), 0, 0.6, 0.4);
    board(L + 10, 0, WD / 2 + 4, Math.PI, 1.6, 0.5);
    board(WD - 8, -(L / 2 + 5), 0, Math.PI / 2, 0.6, 0.2); board(WD - 8, L / 2 + 5, 0, -Math.PI / 2, 0.6, 0.7);
    let boardClock = 0;

    // ---- ворота із сіткою, що прогинається, і кутові прапорці ----
    const white = lambert(0xffffff), netMat = lambert(0xffffff, { map: A.net(THREE), transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false });
    const nets = [-1, 1].map((end) => {
      const gx = (end * L) / 2;
      for (const z of [-3.66, 3.66]) add(new THREE.CylinderGeometry(0.07, 0.07, 2.44, 8), white, [gx, 1.22, z], { cast: true });
      add(new THREE.CylinderGeometry(0.07, 0.07, 7.32, 8), white, [gx, 2.44, 0], { cast: true }).rotation.x = Math.PI / 2;
      const sag = (t) => Math.sin(Math.PI * t) * 0.1;
      /** Полотнище сітки: P(u, v) → точка; w, h — розміри в метрах. */
      const sheet = (P, w, h, nx, ny) => {
        const g = new THREE.PlaneGeometry(1, 1, nx, ny), p = g.attributes.position, uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) { const a = uv.getX(i), b = uv.getY(i); p.setXYZ(i, ...P(a, b)); uv.setXY(i, (a * w) / 0.14, (b * h) / 0.14); }
        g.computeVertexNormals();
        const m = add(g, netMat); m.renderOrder = 3; m.receiveShadow = false;
        return m;
      };
      sheet((a, b) => [gx + end * (0.05 + a * 1.55), 2.42 - a * 0.12 - sag(a) * (0.4 + 0.6 * Math.sin(Math.PI * b)), -3.66 + b * 7.32], 1.55, 7.32, 6, 20); // верх
      for (const z of [-3.66, 3.66]) sheet((a, b) => [gx + end * a * (1.6 + (1 - b) * 0.55), b * (2.42 - 0.12 * a), z], 1.9, 2.4, 6, 8); // боки
      const rear = sheet((a, b) => [gx + end * (1.6 + (1 - b) * 0.55 - sag(b) * 0.6), 2.3 * b, -3.66 + a * 7.32], 7.32, 2.35, 28, 12);
      return { end, rear, base: rear.geometry.attributes.position.array.slice(), shake: 0 };
    });
    const flagMat = lambert(0xf2d22e, { side: THREE.DoubleSide });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.03, 0.03, 1.5, 5), white, [(sx * L) / 2, 0.75, (sz * WD) / 2]);
      add(new THREE.PlaneGeometry(0.45, 0.32), flagMat, [(sx * L) / 2 + 0.22, 1.33, (sz * WD) / 2]);
    }

    // ---- люди на полі ----
    const B = { x: 0, z: 0, y: 0.22, tx: 0, tz: 0, ty: 0.22, holder: null, last: null, lastAt: 0 }; // м'яч: де він і хто з ним
    const state = { now: performance.now(), rate: 1, ball: B, holderTeam: null }; // rate — скільки ігрових секунд за секунду показу
    const body = FM.body3d.create(THREE, scene, { detail: Q.detail, cell: Q.cell, shadows, sun: !night, lamps: night ? masts : [[sunAt[0], sunAt[2], sunAt[1]]] }, state);
    const players = new Map();
    const sponsorOf = (k) => (k === 0 && opts.sponsor ? String(opts.sponsor).toUpperCase().slice(0, 9) : BRANDS[(k * 3 + 2) % BRANDS.length][0].split(' ')[0]);
    function makePlayer(id) {
      const inf = opts.info(id) || { k: 0, num: '', gk: false }, kit = inf.gk ? opts.keepers[inf.k] : opts.kits[inf.k];
      const P = body.make(id, { kit, num: inf.num, name: opts.name ? opts.name(id) : '', sponsor: inf.gk ? '' : sponsorOf(inf.k), long: inf.gk, glove: inf.gk ? '#f3f5f2' : null });
      Object.assign(P, { k: inf.k, gk: !!inf.gk, num: inf.num, col: kit.shirt });
      players.set(id, P);
      return P;
    }
    // судді: головний і два бокові з прапорцями; лави запасних і тренери — на дальній бровці
    const at = (F, x, z) => { F.x = F.tx = x; F.z = F.tz = z; return F; };
    const REF = opts.referee || { style: 'plain', shirt: '#1c1d20', second: '#f2d22e', shorts: '#141416', socks: '#141416' };
    const ref = at(body.make('ref', { kit: REF }), -4, 6), lines = [at(body.make('ar1', { kit: REF }), 10, -(WD / 2 + 0.8)), at(body.make('ar2', { kit: REF }), -10, WD / 2 + 0.8)];
    const stick = lambert(0xdddddd), flag = lambert(0xf2c12e);
    for (const a of lines) { add(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 4), stick, [0, -0.2, 0.05], { parent: a.aR.el }); add(new THREE.BoxGeometry(0.02, 0.28, 0.36), flag, [0, -0.4, 0.2], { parent: a.aR.el }); }
    const shelter = lambert(0xd8dde3, { transparent: true, opacity: 0.55, side: THREE.DoubleSide }), benchMat = lambert(0x33404f), z0 = -(WD / 2 + 5.2);
    const coaches = [0, 1].map((k) => {
      const cx = (k ? 1 : -1) * 9, bib = k ? '#f08a24' : '#e9d43a';
      add(new THREE.BoxGeometry(9, 0.12, 2.2), shelter, [cx, 2.2, z0 - 0.2]); add(new THREE.BoxGeometry(9, 2.2, 0.1), shelter, [cx, 1.1, z0 - 1.3]);
      for (const s of [-4.5, 4.5]) add(new THREE.BoxGeometry(0.1, 2.2, 2.2), shelter, [cx + s, 1.1, z0 - 0.2]);
      add(new THREE.BoxGeometry(8.4, 0.45, 0.6), benchMat, [cx, 0.22, z0 - 0.7]);
      for (let i = 0; i < Math.min(9, (opts.bench || [7, 7])[k] || 0); i++) {
        body.sit(body.make('sub' + k + i, { kit: { style: 'plain', shirt: bib, second: bib, shorts: '#232a34', socks: opts.kits[k].socks } }), cx - 3.6 + i * 0.9, -0.42, z0 - 0.62, 0.05 + (i % 3) * 0.12);
      }
      const c = at(body.make('coach' + k, { kit: { style: 'plain', shirt: k ? '#2b3140' : '#1f2329', second: '#e8e8e8', shorts: '#20252d', socks: '#20252d' }, long: true }), cx + (k ? -3 : 3), -(WD / 2 + 2.2));
      c.face = 0;
      return c;
    });
    const ball = add(new THREE.SphereGeometry(0.17, 18, 14), new THREE.MeshLambertMaterial({ map: A.ball(THREE), color: weather === 'snow' ? 0xff8a3a : 0xffffff }), null, { cast: true });
    const ring = add(new THREE.RingGeometry(0.52, 0.66, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
    ring.renderOrder = 2; ring.receiveShadow = false; // коло під гравцем з м'ячем

    // ---- дощ (похилі риски) або сніг (пластівці): об'єм навколо точки, куди дивиться камера; рух рахує відеокарта ----
    const precip = (() => {
      if (weather !== 'rain' && weather !== 'snow') return null;
      const snow = weather === 'snow', n = qk === 'low' ? 1100 : 2600, ends = snow ? [0] : [0, 1], pos = [], aEnd = [];
      for (let i = 0; i < n; i++) { const p = [R() * 90, R() * 36, R() * 90]; for (const e of ends) { pos.push(...p); aEnd.push(e, R()); } }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aEnd', new THREE.Float32BufferAttribute(aEnd, 2));
      const u = { uT: { value: 0 }, uMid: { value: new THREE.Vector3() }, uPx: { value: 400 } };
      const mat = new THREE.ShaderMaterial({
        uniforms: u, transparent: true, depthWrite: false,
        vertexShader: `uniform float uT, uPx; uniform vec3 uMid; attribute vec2 aEnd; varying float vA;
          void main() {
            vec3 v = ${snow ? 'vec3(0.7, -2.4, 0.3)' : 'vec3(2.6, -23.0, 0.8)'};
            vec3 box = vec3(90.0, 36.0, 90.0), lo = uMid - vec3(45.0, 0.0, 45.0);
            vec3 p = lo + mod(position + v * uT ${snow ? '+ vec3(sin(uT * 0.9 + position.y), 0.0, cos(uT * 0.7 + position.x)) * 0.6' : ''} - lo, box);
            p -= v * aEnd.x * 0.045;
            vA = aEnd.x;
            vec4 m = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * m;
            gl_PointSize = clamp(${snow ? '(0.10 + 0.10 * aEnd.y)' : '0.1'} * uPx * projectionMatrix[1][1] / -m.z, 1.5, 14.0);
          }`,
        fragmentShader: snow
          ? 'void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vec3(0.96, 0.98, 1.0), 0.9 * smoothstep(0.5, 0.25, d)); }'
          : `varying float vA; void main() { gl_FragColor = vec4(${night ? 'vec3(0.80, 0.87, 1.0)' : 'vec3(0.86, 0.90, 0.95)'}, 0.42 * (1.0 - 0.8 * vA)); }`,
      });
      const m = snow ? new THREE.Points(geo, mat) : new THREE.LineSegments(geo, mat);
      m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
      return u;
    })();

    // ---- камера ----
    let camMode = opts.camera || 'director', replayCam = 'director', cut = true;
    let rep = null; // повтор: { angle: 0 — з-за воріт, 1 — від бровки; end: 1 — праві ворота, -1 — ліві }
    let hero = null; // крупний план автора голу: { P, until }
    const cam = { x: 0, y: 30, z: 60, lx: 0, ly: 0, lz: 0, fov: 28 };
    /** Кут камери за висотою; у вузькому екрані ширший — щоб по ширині було не менше ніж hor градусів. */
    const fit = (fov, hor, max = 58) => Math.min(max, Math.max(fov, (2 * Math.atan(Math.tan((hor * RAD) / 2) / camera.aspect)) / RAD));
    // Плани: повертають [місце x, y, z, куди дивиться x, y, z, кут]
    const SHOTS = {
      tv() { // висока бокова камера з довгим об'єктивом, ближче біля воріт
        const near = Math.abs(B.x) > L / 2 - 24, bz = clamp(B.z, -WD / 2, WD / 2);
        return [clamp(B.x * 0.8, -L / 2 + 14, L / 2 - 14), 29.5, WD / 2 + 50, clamp(B.x, -L / 2 + 6, L / 2 - 6) * 0.95, 1.5, clamp(bz * 0.62 - 6, -30, 12), fit(18.5, 24) * (near ? 0.9 : 1)];
      },
      top() {
        if (camera.aspect < 0.95) return [-100, 78, 0, B.x * 0.08 - 14, 0, 0, fit(34, 40)]; // телефон сторч: поле вздовж екрана
        return [B.x * 0.6, 72, 30, B.x, 0, B.z * 0.5, fit(36, 52)];
      },
      side: () => [clamp(B.x, -L / 2 + 4, L / 2 - 4), 4.2, WD / 2 + 6.5, B.x, Math.min(B.y, 3) * 0.4, B.z * 0.8, fit(34, 44)],
      goal() { const e = B.x >= 0 ? 1 : -1; return [e * (L / 2 + 7), 6.5, B.z * 0.3, B.x, Math.min(B.y, 3) * 0.4, B.z, fit(48, 52)]; },
      goalHigh() { const e = rep ? rep.end : B.x >= 0 ? 1 : -1; return [e * (L / 2 + 7.5), 11, B.z * 0.3 + 7, e * (L / 2 - 16), 0.6, B.z * 0.6, fit(46, 50)]; },
      low() { // від бровки навпроти штрафного майданчика: камера внизу веде м'яч
        const x = rep.end * (L / 2 - 9), y = 2.4, z = WD / 2 + 3, d = Math.hypot(B.x - x, B.z - z);
        return [x, y, z, B.x, 1 + Math.min(B.y, 4) * 0.4, B.z, fit(clamp((2 * Math.atan(5 / d)) / RAD, 13, 40), 16)];
      },
      hero() { // крупно на автора голу: з поля, на тлі трибуни за воротами
        const { x, z, g } = hero.P, ex = x >= 0 ? 1 : -1, ez = z >= 0 ? 1 : -1;
        return [x - ex * 5.6, 1.55, clamp(z + ez * 3.6, -WD / 2 - 2.4, WD / 2 + 2.4), x, 1.25 + (g.position.y || 0) * 0.4, z - ez * 0.3, fit(33, 34, 48)];
      },
    };
    const shot = () => (rep ? (replayCam === 'director' ? (rep.angle ? 'low' : 'goalHigh') : replayCam) : hero ? 'hero' : camMode === 'director' ? 'tv' : camMode);
    /** Подія для «Режисера»: 'goal' — кілька секунд показати автора крупно (true, якщо так і буде); 'reset' — назад на поле. */
    function cue(kind, id) {
      const P = players.get(id);
      if (kind === 'goal' && camMode === 'director' && !rep && P && P.g.visible) { hero = { P, until: performance.now() + HERO_MS }; cut = true; return true; }
      if (kind === 'reset' && hero) endHero();
      return false;
    }
    /** Гол команди k: трибуни стрибають, сітка здригається. */
    function celebrate(k, end = k === 0 ? 1 : -1) { crowd.cheer = { k, t0: performance.now() }; const n = nets.find((x) => x.end === end); if (n) n.shake = 1; }
    function setCamera(mode) { camMode = mode; if (hero) endHero(); cut = true; }
    function setReplayCamera(mode) { replayCam = mode; }
    /** Повтор: view — { angle, end } або null, коли скінчився. */
    function replay(view) { if (hero) endHero(); rep = view || null; cut = true; seenActs = new WeakSet(); }

    /**
     * Кадри рушія: f — поточний, nf — наступний, frac — де ми між ними (0–1), msPerFrame — мілісекунд показу на кадр.
     * Між викликами позиції рівно інтерполюються в кожному кадрі екрана; дії (удар, стрибок) — на початку відрізка.
     */
    let F0 = null, F1 = null, named = null, fr0 = 0, frT = 0, spf = 0, idx1 = new Map(), seenActs = new WeakSet(), lastShow = 0;
    function show(f, nf, frac = 0, msPerFrame = 0) {
      if (!f) return;
      lastShow = state.now = performance.now();
      nf = nf || f;
      if (nf !== F1) { idx1 = new Map(); for (let i = 0; i < nf.pos.length; i += 4) idx1.set(nf.pos[i], i); }
      F0 = f; F1 = nf; fr0 = clamp(frac, 0, 1); frT = lastShow; spf = msPerFrame;
      state.rate = msPerFrame > 0 ? 500 / msPerFrame : 1;
      named = nf.who ?? null;
      const seen = new Set();
      for (let i = 0; i < f.pos.length; i += 4) { const id = f.pos[i], P = players.get(id) || makePlayer(id); P.g.visible = true; P.i0 = i; seen.add(id); }
      for (const [id, P] of players) if (!seen.has(id)) P.g.visible = false;
      if (nf.a && !seenActs.has(nf)) { seenActs.add(nf); for (const [id, type, a, b] of nf.a) body.act(players.get(id), type, a, b); }
      const h = fr0 > 0.5 ? nf.h : f.h;
      if (h !== B.holder) {
        if (B.holder) { B.last = B.holder; B.lastAt = lastShow; }
        B.holder = h;
        const P = h != null && players.get(h);
        state.holderTeam = P ? P.k : null;
        if (P && !P.act && !P.gk) body.act(P, 'trap', 0, 0); // прийом: нога назустріч м'ячу
      }
    }
    /** Позиції в момент між кадрами: гравці — по прямій, м'яч — за проміжними точками удару (якщо є). */
    function place(now) {
      if (!F0) return;
      const fr = spf > 0 ? clamp(fr0 + (now - frT) / spf, 0, 1) : fr0;
      const wx = (p) => (p / 100) * L - L / 2, wz = (p) => (p / 100) * WD - WD / 2;
      for (const [id, P] of players) {
        if (!P.g.visible || P.i0 == null || F0.pos[P.i0] !== id) continue;
        const x0 = wx(F0.pos[P.i0 + 1]), z0p = wz(F0.pos[P.i0 + 2]), j = idx1.get(id);
        let x1 = x0, z1 = z0p;
        if (j != null) { x1 = wx(F1.pos[j + 1]); z1 = wz(F1.pos[j + 2]); }
        if (Math.hypot(x1 - x0, z1 - z0p) > 12) { x1 = x0; z1 = z0p; } // перестановка (розіграш з центру) — без ковзання
        P.tx = x0 + (x1 - x0) * fr; P.tz = z0p + (z1 - z0p) * fr;
        if (P.x == null || Math.hypot(P.tx - P.x, P.tz - P.z) > 18) { P.x = P.tx; P.z = P.tz; }
      }
      const pts = [[F0.bx, F0.by, F0.bz || 0]];
      if (F1.bs) for (let i = 0; i < F1.bs.length; i += 3) pts.push([F1.bs[i], F1.bs[i + 1], F1.bs[i + 2]]);
      pts.push([F1.bx, F1.by, F1.bz || 0]);
      const seg = fr * (pts.length - 1), si = Math.min(pts.length - 2, Math.floor(seg)), sk = seg - si, a = pts[si], b = pts[si + 1];
      const jump = Math.hypot(b[0] - a[0], b[1] - a[1]) > 45; // м'яч перенесли (новий розіграш)
      B.tx = wx(jump ? b[0] : a[0] + (b[0] - a[0]) * sk); B.tz = wz(jump ? b[1] : a[1] + (b[1] - a[1]) * sk); B.ty = 0.22 + a[2] + (b[2] - a[2]) * sk;
      if (Math.hypot(B.tx - B.x, B.tz - B.z) > 30) { B.x = B.tx; B.z = B.tz; }
    }
    /** Крупний план автора голу: він повертається до камери, найближчі партнери збігаються йому за спину (щоб не затуляли). */
    function gather(dt, k) {
      const H = hero.P, [cx, , cz] = SHOTS.hero(), back = Math.atan2(cx - H.x, cz - H.z) + Math.PI;
      const far = (P) => Math.hypot(P.x - H.x, P.z - H.z);
      H.face = H.speed < 1.5 ? back + Math.PI : null;
      hero.mates = hero.mates || [...players.values()].filter((P) => P !== H && P.k === H.k && !P.gk && P.g.visible && P.x != null && far(P) < 45).sort((a, b) => far(a) - far(b)).slice(0, 6);
      hero.mates.forEach((P, i) => {
        const a = back + (i % 2 ? 1 : -1) * (0.62 + (i >> 1) * 0.5), r = 1.05 + (i % 3) * 0.28;
        const dx = H.x + Math.sin(a) * r - P.x, dz = H.z + Math.cos(a) * r - P.z, d = Math.hypot(dx, dz) || 1, step = Math.min(1, (7 * dt) / k / d);
        P.tx = P.x + dx * step; P.tz = P.z + dz * step;
        P.face = d < 2 ? Math.atan2(H.x - P.x, H.z - P.z) + (i % 2 ? 0.5 : -0.5) : null;
        if (d < 1.2 && !P.act) body.act(P, 'celebrate', 0, 1);
      });
    }
    /** Крупний план скінчився: усі знову там, де їх веде рушій. */
    function endHero() {
      for (const P of [hero.P, ...(hero.mates || [])]) { P.face = null; P.x = null; }
      hero = null; cut = true;
    }
    /** М'яч у гравця: котиться перед ногами (на швидкості — далі, з поштовхами), у воротаря — в руках, при вкиданні — над головою. */
    function carry(now) {
      const P = B.holder != null ? players.get(B.holder) : null;
      if (!P || !P.g.visible || P.x == null || B.ty >= 0.6) return;
      const fx = Math.sin(P.head), fz = Math.cos(P.head), thr = P.act && P.act.type === 'throw' ? (now - P.act.t0) / P.act.dur : -1;
      if (thr >= 0 && thr < 0.68) { B.tx = P.x - fx * 0.12; B.tz = P.z - fz * 0.12; B.ty = 2.15 - 0.25 * Math.sin(Math.PI * Math.min(1, thr / 0.55)); return; }
      if (P.gk && !(P.act && P.act.type === 'kick')) { B.tx = P.x + fx * 0.32; B.tz = P.z + fz * 0.32; B.ty = 1.12; return; }
      const md = P.speed > 0.5 ? P.moveDir ?? P.head : P.head, d = 0.38 + Math.min(1.3, P.speed * 0.12) * (0.45 + 0.55 * Math.abs(Math.sin(P.phase * 0.5)));
      B.tx = P.x + Math.sin(md) * d; B.tz = P.z + Math.cos(md) * d; B.ty = 0.22;
    }
    /** Ім'я над гравцем: однакового розміру на екрані, хоч де б він був. */
    function tag(P, id, on) {
      if (on && !P.label && opts.name) {
        P.label = new THREE.Sprite(new THREE.SpriteMaterial({ map: A.label(THREE, opts.name(id) || '', P.num, P.col), depthTest: false, transparent: true, toneMapped: false, fog: false }));
        P.label.renderOrder = 10; P.g.add(P.label);
      }
      if (!P.label) return;
      P.label.visible = on;
      if (!on) return;
      const H = container.clientHeight || 400, h = ((H < 340 ? 21 : 26) / H) * 2 * Math.tan((camera.fov * RAD) / 2) * camera.position.distanceTo(P.g.position);
      P.label.scale.set(h * 5.333, h, 1); P.label.position.y = 2.05 + h * 0.6;
    }

    let hidden = false;
    function resize() {
      const w = container.clientWidth, h = container.clientHeight;
      hidden = !w || !h; // вкладку закрито — не малюємо
      if (hidden) return;
      renderer.setPixelRatio(px); renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    const ro = root.ResizeObserver ? new ResizeObserver(() => { resize(); cut = true; }) : null;
    if (ro) ro.observe(container);
    resize();

    // ---- автоматична якість: якщо два заміри поспіль менше 26 кадрів за секунду — чіткість на крок нижча, потім без карти тіней ----
    const meter = { t0: 0, n: 0, slow: 0 };
    function measure(now, gapMs) {
      if (!auto) return;
      if (gapMs > 250 || document.hidden) { meter.t0 = now; meter.n = 0; return; }
      meter.n++;
      if (now - meter.t0 < 2000) return;
      const fps = (meter.n * 1000) / (now - meter.t0);
      meter.t0 = now; meter.n = 0; meter.slow = fps < 26 ? meter.slow + 1 : 0;
      if (meter.slow < 2) return;
      meter.slow = 0;
      if (px > 1.01) { px = Math.max(1, px * 0.78); resize(); }
      else if (sun.castShadow) { sun.castShadow = false; body.flatShadows(); }
      tuned = { px, shadow: sun.castShadow || night ? Q.shadow : 0 };
    }

    let last = performance.now(), alive = true, raf = 0, idle = 0;
    function frame(now) {
      if (!alive) return;
      if (!renderer.domElement.isConnected) { dispose(); return; }
      raf = root.requestAnimationFrame(frame);
      const still = now - lastShow > 2000 && !crowd.cheer && !hero; // пауза — малюємо рідко, щоб берегти батарею
      if (hidden || (still && idle++ % 12 !== 0)) { last = now; meter.t0 = 0; return; }
      const gapMs = now - last, dt = clamp(gapMs / 1000, 0, 0.1); last = now; state.now = now;
      if (!still) measure(now, gapMs);
      if (hero && now > hero.until) endHero();
      place(now);
      const k = 1 - Math.exp(-dt * 22); // позиції вже плавні (інтерполяція) — лише згладити дрібні ривки
      if (hero && dt > 0) gather(dt, k);
      for (const [id, P] of players) {
        if (!P.g.visible || P.x == null) continue;
        body.animate(P, dt, k);
        tag(P, id, !hero && (id === B.holder || id === named || (id === B.last && now - B.lastAt < 1800)));
      }
      // судді: головний — по діагоналі від м'яча, бокові — уздовж своїх половин бровки; тренери ходять біля лави
      ref.tx = clamp(B.x - 7, -L / 2 + 6, L / 2 - 6); ref.tz = clamp(B.z * 0.55 + 9, -WD / 2 + 3, WD / 2 - 3);
      lines[0].tx = clamp(B.x > -8 ? B.x + 3 : 6, 2, L / 2 - 1); lines[1].tx = clamp(B.x < 8 ? B.x - 3 : -6, -L / 2 + 1, -2);
      for (const o of [ref, ...lines]) body.animate(o, dt, k * 0.55);
      coaches.forEach((c, i) => { c.tx = clamp(B.x * 0.08 + (i ? 6 : -6), -12, 12); c.face = Math.atan2(B.x - c.x, B.z - c.z); body.animate(c, dt, k * 0.3); });
      // м'яч котиться й обертається; крупним планом — справжнього розміру, здалеку трохи більший, щоб не губився
      carry(now);
      const bk = 1 - Math.exp(-dt * 40), ox = B.x, oz = B.z, mode = shot(), close = mode === 'hero' || mode === 'low' || mode === 'side';
      B.x += (B.tx - B.x) * bk; B.z += (B.tz - B.z) * bk; B.y += (B.ty - B.y) * bk;
      ball.scale.setScalar(close ? 0.68 : 1); ball.position.set(B.x, B.y - (close ? 0.1 : 0.05), B.z);
      ball.rotation.x += (B.z - oz) / 0.22; ball.rotation.z -= (B.x - ox) / 0.22;
      const H = B.holder != null ? players.get(B.holder) : null;
      ring.visible = !close && !!(H && H.g.visible && H.x != null);
      if (ring.visible) ring.position.set(H.g.position.x, 0.035, H.g.position.z);
      // щити: кожні 8 с стрічка зсувається на одну панель
      boardClock += dt;
      for (const [t, shift] of boards) t.offset.x = shift + (Math.floor(boardClock / 8) + Math.min(1, (boardClock % 8) / 0.6)) / brands.length;
      // сітка: прогин там, куди влетів м'яч
      for (const n of nets) {
        if (n.shake <= 0) continue;
        n.shake = Math.max(0, n.shake - dt * 0.8);
        const p = n.rear.geometry.attributes.position, a = n.shake * n.shake;
        for (let i = 0; i < p.count; i++) {
          const y = n.base[i * 3 + 1], z = n.base[i * 3 + 2], d2 = (y - clamp(B.y, 0.4, 2)) ** 2 + (z - clamp(B.z, -3, 3)) ** 2;
          p.setX(i, n.base[i * 3] + n.end * a * (0.75 * Math.exp(-d2 / 1.1) + 0.05 * Math.sin(now / 45 + z * 2)));
        }
        p.needsUpdate = true;
      }
      crowd.u.uT.value = (now / 1000) % 1000;
      if (crowd.cheer) { const t = (now - crowd.cheer.t0) / 1000; crowd.u.uCheer.value.set(crowd.cheer.k, t < 4.5 ? Math.min(1, 4.5 - t) : 0); if (t >= 4.5) crowd.cheer = null; }
      if (precip) { precip.uT.value = (now / 1000) % 3600; precip.uMid.value.set(cam.lx, 0, cam.lz); precip.uPx.value = renderer.domElement.height / 2; }
      // камера: плавно до потрібного плану, на зміні плану — одразу
      const [tx, ty, tz, lx, ly, lz, fov] = (SHOTS[mode] || SHOTS.tv)(), ck = cut ? 1 : 1 - Math.exp(-dt * (mode === 'hero' || mode === 'low' ? 7 : 2.6));
      cut = false;
      cam.x += (tx - cam.x) * ck; cam.y += (ty - cam.y) * ck; cam.z += (tz - cam.z) * ck;
      cam.lx += (lx - cam.lx) * ck; cam.ly += (ly - cam.ly) * ck; cam.lz += (lz - cam.lz) * ck; cam.fov += (fov - cam.fov) * ck;
      camera.position.set(cam.x, cam.y, cam.z);
      if (Math.abs(camera.fov - cam.fov) > 0.01) { camera.fov = cam.fov; camera.updateProjectionMatrix(); }
      camera.lookAt(cam.lx, cam.ly, cam.lz);
      body.sync();
      renderer.render(scene, camera);
    }
    raf = root.requestAnimationFrame(frame);

    function dispose() {
      if (!alive) return;
      alive = false;
      root.cancelAnimationFrame(raf);
      if (ro) ro.disconnect();
      scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
      for (const t of trash) t.dispose();
      sun.shadow.dispose();
      renderer.dispose(); renderer.forceContextLoss();
      renderer.domElement.remove();
    }
    return { show, setCamera, setReplayCamera, replay, cue, celebrate, dispose, el: renderer.domElement, quality: qk, fans: crowd.count,
      get camera() { return camMode; }, get info() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, px, shot: shot() }; } };
  }

  FM.view3d = { supported, create, BRANDS, QUALITY, CAMERAS, HERO_MS, autoQuality };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
