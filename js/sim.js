// Детальний рушій матчу: 22 гравці й м'ячна полі 105×68 м, крок 0,5 с.
// Кожен гравець рухається за схемою й ситуацією; гравець з м'ячем оцінює варіанти (пас кожному партнерові,
// пас на хід, навіс, ведення, удар) і обирає один — з помилками, що залежать від «рішень».
// Пас можна перехопити (хто з суперників устигне до лінії передачі раніше за м'яч), удар оцінюється
// моделлю xG від відстані, кута й тиску. Голи, удари, володіння, передачі — наслідок гри, а не формули.
// Стандарти, картки, текст трансляції, оцінки — спільні з класичним рушієм (js/match.js), він і викликає цей модуль.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const L = 105, WD = 68, DT = 0.5, TPM = 60 / DT, G = 3.66;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const sig = (z) => 1 / (1 + Math.exp(-z));
  const POSS = 0.012; // цінність володіння м'ячем (у тих самих одиницях, що й threat)
  // удари: GKS — як часто воротар, що вийшов назустріч, накриває м'яч у ногах; QT / QTO — найменший xG, з яким б'ють
  // у штрафному / здалеку; SV / SVO — наскільки привабливий удар зі штрафного / здалеку проти збереження м'яча;
  // FFX — вага майстерності (завершення проти воротаря) у реалізації
  // Ментальність (−3 «утримання» … +3 «ва-банк») — справжній вибір, а не «завжди атакуй»:
  // KM_P — наскільки лінії зсуваються вперед в атаці, KM_S — нападник вище в обороні,
  // KM_R — після втрати м'яча смілива команда повертається повільніше, KM_Q — відкрита гра:
  // суперник пішов уперед — твої удари небезпечніші, «автобус» — у штрафному тісно,
  // KM_U — скільки людей підтягується в атаку з глибини.
  // Підсумок (рівні команди): ментальності дають ±однакові очки, різниться кількість голів;
  // аутсайдерові вигідно закриватися, фаворитові — атакувати.
  const KM_P = 0.6, KM_S = 0.5, KM_R = 0.06, KM_Q = 0.12, KM_U = 0.16;
  const GKS = 0.35, QT = 0.045, QTO = 0.012, SV = 0.9, SVO = 2.1, FFX = 2.5;
  const SENS = 0.24; // наскільки різниця в атрибутах впливає на кожну дію (решту робить кількість дій за матч)
  const dbg = (k, n = 1) => { if (FM.simStats) FM.simStats[k] = (FM.simStats[k] || 0) + n; }; // калібрування

  // Глибина ролі в блоці (0 — лінія захисту, 1 — нападники)
  const DEPTH = { CB: 0, FB: 0.04, DM: 0.27, CM: 0.45, AM: 0.66, W: 0.7, ST: 0.93 };
  const WIDE = { FB: 0.07, W: 0.1 };
  const RUN = { ST: 0.022, W: 0.045, AM: 0.03 }; // як часто відкриваються ривком за спину
  // Наскільки далеко від осі поля стоять двоє (троє) гравців однієї ролі
  const SPREAD = { CB: [0.14, 0.26], DM: [0.13, 0.22], CM: [0.2, 0.28], AM: [0.16, 0.24], ST: [0.1, 0.2] };

  /** Цінність м'яча в точці (u — метри від своїх воріт, v — від лівої бровки): шанс, що атака закінчиться голом. */
  function threat(u, v) {
    const d = Math.hypot(L - u, (v - WD / 2) * 1.25);
    return 0.4 * Math.exp(-d / 8) + 0.03 * Math.exp(-d / 28) + 0.0005;
  }
  /** Модель xG: відстань і кут на ворота (без урахування тиску й майстерності). */
  function xg0(u, v) {
    const dx = Math.max(0.5, L - u), dy = v - WD / 2;
    const ang = Math.abs(Math.atan2(dy + G, dx) - Math.atan2(dy - G, dx));
    return sig(-1.2 + 1.7 * ang - 0.105 * Math.hypot(dx, dy));
  }

  /**
   * ctx: { sides, R, home: множник господарів, mul(x) — форма гравця (свіжість, настрій, тактика…), team(t) — тактичні множники,
   *   shoot(t, o, x, assist, kind, q, pos), corner(t, o), freekick(t, o), penalty(t, o, x), foul(t, x, o, y) → { red }, offside(t, x), note(t, text), setSec(s) }
   */
  function create(ctx) {
    const { sides, R } = ctx;
    // атрибут з урахуванням форми гравця (свіжість, настрій, позиція, тактика), стиснутий до середнього
    const at = (x, k, fb) => { const raw = x.p.attrs[k] ?? (x._xa && x._xa[k] != null ? x._xa[k] : fb != null ? fb : 10); return 10 + (raw * (x._m ?? 1) - 10) * SENS; };
    const XA = ['acc', 'ant', 'cmp', 'fir', 'jum', 'cnt', 'fla', 'vis', 'agg']; // похідні атрибути (js/attrs.js), рахуються раз на хвилину
    const [H, A] = sides;
    // перетворення координат: команда k бачить поле зі своїх воріт (u вздовж, v поперек)
    const X = (k, u) => (k === 0 ? u : L - u), Y = (k, v) => (k === 0 ? v : WD - v);
    const live = (t) => t.onPitch.filter((x) => !x.out);
    const note = (t, key, who) => (ctx.note ? ctx.note(t, key, who) : false);
    const ball = { x: L / 2, y: WD / 2, hold: null, team: 0, fl: null, dead: 0, restart: null };
    // Видимий м'яч (для 2D/3D): висота й анімації ударів, навісів, сейвів — гра від цього не залежить
    const vis = { x: L / 2, y: WD / 2, z: 0, q: [], rest: false };
    function animBall(x1, y1, dur, h, z1 = 0) {
      const last = vis.q[vis.q.length - 1];
      const a = { x0: last ? last.x1 : vis.x, y0: last ? last.y1 : vis.y, z0: last ? last.z1 : vis.z, x1, y1, z1, t0: last ? last.t1 : clock, h };
      a.t1 = a.t0 + dur;
      vis.q.push(a);
    }
    function updVis() {
      while (vis.q.length && clock >= vis.q[0].t1) { const a = vis.q.shift(); visHist.push(a); if (visHist.length > 4) visHist.shift(); vis.x = a.x1; vis.y = a.y1; vis.z = a.z1; vis.rest = ball.dead > 0; }
      if (vis.q.length) {
        const a = vis.q[0];
        if (clock < a.t0) return;
        const k = (clock - a.t0) / (a.t1 - a.t0);
        vis.x = a.x0 + (a.x1 - a.x0) * k; vis.y = a.y0 + (a.y1 - a.y0) * k; vis.z = a.z0 + (a.z1 - a.z0) * k + 4 * a.h * k * (1 - k);
        return;
      }
      if (vis.rest && ball.dead > 0) return; // м'яч лежить там, де зупинився (у сітці, у воротаря), доки гру не відновлять
      vis.rest = false;
      vis.x = ball.x; vis.y = ball.y;
      const f = ball.fl;
      if (f && (f.kind === 'long' || f.res === 'loose' && f.kind !== 'pass')) { const k = clamp((clock - f.t0) / (f.t1 - f.t0), 0, 1), d = Math.hypot(f.tx - f.x0, f.ty - f.y0); vis.z = 4 * Math.min(9, d * 0.16) * k * (1 - k); }
      else vis.z = 0;
    }
    const visHist = []; // завершені анімації м'яча (для проміжних точок кадру)
    /** Де видимий м'яч у момент tq (між кадрами) — для точної дуги удару; null — рухається рівно. */
    function visAt(tq) {
      for (const a of visHist.concat(vis.q)) if (tq >= a.t0 && tq <= a.t1) { const k = (tq - a.t0) / (a.t1 - a.t0 || 1); return [a.x0 + (a.x1 - a.x0) * k, a.y0 + (a.y1 - a.y0) * k, a.z0 + (a.z1 - a.z0) * k + 4 * a.h * k * (1 - k)]; }
      return null;
    }
    let acts = []; // дії цього такту для 3D: [id, вид, бік, сила/висота]
    const act2 = (x, type, a = 0, b = 0) => { if (x && x.p) acts.push([x.p.id, type, Math.round(a * 100) / 100, Math.round(b * 100) / 100]); };
    const sched = []; // відкладені дії: воротар стрибає, коли м'яч долітає; удар головою після навісу
    const later = (dt, fn) => sched.push({ at: clock + Math.max(0, dt), fn });
    let celeb = null; // святкування гола: автор біжить до кутового прапорця, партнери — за ним
    let pendingReplay = null;
    let clock = 0; // секунд від початку матчу
    let frames = [], replay = [], recent = [];
    const replays = [];
    let lastPass = null; // { t: команда, from, to, at, kind }
    const possT = [0, 0];
    let kicked = false;

    // ---------- схема: «якірні» точки гравців ----------
    // anc: a — глибина в атаці, d — в обороні (0 — лінія захисту, 1 — нападники), b — ширина (0 — ліва бровка, 1 — права),
    // wb — вінгбек, step — один із трьох центральних, що виходить назустріч м'ячу, late — півзахисник, що підключається до штрафного
    function anchors(t) {
      const L1 = live(t), byRole = new Map(), num = (r) => L1.filter((x) => x.slot.role === r).length;
      const back3 = num('CB') >= 3, five = back3 && String(t.formation || '').startsWith('5-'), dm = num('DM') > 0, wide = num('W') > 0;
      const flat = !dm && !back3 && num('CM') <= 2; // 4-4-2: в обороні чотири півзахисники в лінію
      for (const x of L1) {
        const r = x.slot.role;
        if (r === 'GK') { x.anc = { a: -1, d: -1, b: 0.5 }; continue; }
        const wb = r === 'FB' && back3; // вінгбеки в схемі з трьома центральними: в атаці — півзахисники, в обороні — у лінії захисту
        const a = wb ? (five ? 0.34 : 0.42) : DEPTH[r] ?? 0.45;
        const d = wb ? 0.05 : r === 'W' ? (flat ? 0.48 : 0.58) : a;
        x.anc = { a, d, b: 0.5, wb };
        if (x.slot.side) { const w = WIDE[r] ?? 0.12; x.anc.b = x.slot.side === 'L' ? w : 1 - w; continue; }
        if (!byRole.has(r)) byRole.set(r, []);
        byRole.get(r).push(x);
      }
      for (const [r, xs] of byRole) {
        const n = xs.length;
        if (n > 1) {
          let s = (SPREAD[r] || [0.18, 0.28])[Math.min(n, 3) - 2];
          if (r === 'CM' && n === 2 && !dm) s = 0.14; // без опорного центральні півзахисники тримаються ближче один до одного
          xs.forEach((x, i) => { x.anc.b = 0.5 - s + (2 * s * i) / (n - 1); });
        }
        if (r === 'CB' && n > 2) xs.forEach((x) => { x.anc.step = true; });
        // другий нападник в обороні опускається до півзахисту (якщо позаду троє центральних — менше)
        if (r === 'ST' && n > 1) xs.slice(1).forEach((x) => { x.anc.d = back3 ? 0.84 : 0.72; x.anc.a = back3 ? 0.92 : 0.88; });
        // хто з центральних півзахисників підключається до штрафного: один, а в схемі без вінгерів — обидва
        if (r === 'CM' && n > 1) xs.sort((p, q) => late(q) - late(p)).slice(0, wide || !dm ? 1 : 2).forEach((x) => { x.anc.late = true; });
        if (r === 'DM' && n > 1) xs.reduce((m, x) => (late(x) > late(m) ? x : m)).anc.a += 0.12; // з двох опорних один іде вперед
      }
      for (const x of L1) if (x.px == null) { const p = base(t, x, false, L / 2, WD / 2); x.px = p[0]; x.py = p[1]; }
    }
    /** Наскільки гравець схильний іти з глибини в штрафний. */
    const late = (x) => (x.p.attrs.fin || 8) + (x.p.attrs.otb || 8) + (x.slot.variant === 'b2b' || x.slot.instr === 'attack' || x.slot.duty === 'A' ? 12 : 0) - (x.slot.instr === 'defend' || x.slot.duty === 'D' ? 12 : 0);
    const vmax = (x) => (7.1 + ((at(x, 'pac') * 0.65 + at(x, 'acc', x.p.attrs.pac) * 0.35) - 10) * 0.17) * (0.8 + 0.2 * (x.cond ?? 100) / 100);
    const U = (t, x) => (t.k === 0 ? x.px : L - x.px), V = (t, x) => (t.k === 0 ? x.py : WD - x.py);
    const ballU = (k) => (k === 0 ? ball.x : L - ball.x), ballV = (k) => (k === 0 ? ball.y : WD - ball.y);

    /** Лінія офсайду для атаки команди t (у її координатах): передостанній гравець суперника, не ближче за центр. */
    function offLine(t) {
      const o = sides[1 - t.k];
      const us = live(o).map((x) => L - U(o, x)).sort((a, b) => b - a); // у координатах t
      return Math.max(L / 2, us[1] ?? L / 2, ballU(t.k));
    }

    // роль, обов'язок, інструкції гравця — кешуються, доки слот той самий (рахуються в гарячих циклах)
    const slotC = (x) => {
      if (x._sc !== x.slot) { x._sc = x.slot; x._vmC = (FM.VARIANTS && FM.VARIANTS[x.slot.role] && FM.VARIANTS[x.slot.role][x.slot.variant]) || {}; x._dC = FM.dutyOf ? FM.dutyOf(x.slot) : 'S'; x._piC = x.slot.pi || {}; }
      return x;
    };
    const VAR = (x) => slotC(x)._vmC, DUTY = (x) => slotC(x)._dC, PI = (x) => slotC(x)._piC;
    const TI = (t) => t.ti || {};
    const FLUID = (t) => (t.fluid === 'fluid' ? 1 : t.fluid === 'rigid' ? -1 : 0);
    /** Де гравець має бути зараз (у метрах поля): схема + м'яч + фаза + роль. */
    function base(t, x, attack, bu, bv) {
      const ment = t.mentality, press = t.pressing;
      const r = x.slot.role, v8 = x.slot.variant, ins = x.slot.instr;
      if (r === 'GK') {
        const sweep = v8 === 'sweeper' ? 5 : 0;
        if (attack) return [X(t.k, clamp(bu * 0.22 + 2 + sweep, 4, 22 + sweep)), Y(t.k, WD / 2 + (bv - WD / 2) * 0.22)];
        const dG = Math.hypot(bu, bv - WD / 2);
        if (dG > 32) return [X(t.k, clamp(bu * 0.09 + 2 + sweep * 0.5, 2, 12 + sweep)), Y(t.k, WD / 2 + (bv - WD / 2) * 0.22)];
        // м'яч близько: стати на лінії «м'яч — центр воріт», скоротити кут
        let d = clamp(1 + dG * 0.1, 1, 4.2);
        const h = ball.hold;
        if (h && !ball.dead && dG < 20 && sides[1 - t.k].onPitch.includes(h)) { // один на один: між нападником і воротами нікого
          const between = live(t).some((y) => y.slot.role !== 'GK' && U(t, y) < bu && Math.abs(V(t, y) - bv) < 5 && Math.hypot(y.px - h.px, y.py - h.py) < dG);
          if (!between) d = clamp(dG * 0.42, 1.5, 5 + at(x, 'one', x.p.attrs.pos) * 0.15);
        }
        const ang = Math.atan2(bv - WD / 2, Math.max(0.5, bu));
        return [X(t.k, Math.max(0.4, d * Math.cos(ang))), Y(t.k, WD / 2 + d * Math.sin(ang))];
      }
      let a = attack ? x.anc.a : x.anc.d, b = x.anc.b;
      const vm = VAR(x), duty = DUTY(x), pi = PI(x), ti = TI(t), fl = FLUID(t);
      const dsh = (d) => (d === 'A' ? 0.06 : d === 'D' ? -0.06 : 0);
      const dutyShift = x.slot.duty && FM.dutyOf ? dsh(duty) - dsh(FM.dutyOf({ role: r })) : 0; // лише якщо тренер змінив обов'язок
      if (attack) {
        a += dutyShift + (vm.deep || 0) + (r === 'CB' || r === 'FB' ? fl * 0.03 : 0); // плинна структура — захисники частіше підключаються
        if (vm.cut || pi.wide < 0) b = b < 0.5 ? Math.max(b, 0.26) : Math.min(b, 0.74);
        if (vm.wideK || pi.wide > 0) b = b < 0.5 ? Math.min(b, 0.05) : Math.max(b, 0.95);
        if (vm.roam) b += Math.sin(clock / 11 + String(x.p.id).length) * 0.08;
        if (r === 'FB' && (v8 === 'wb' || ins === 'attack')) a += 0.2;
        if (r === 'FB' && v8 === 'inv') { a += 0.18; b = b < 0.5 ? 0.33 : 0.67; }
        if (r === 'W' && v8 === 'inside') b = b < 0.5 ? 0.24 : 0.76;
        if (r === 'CM' && v8 === 'b2b') a += 0.07;
        if (r === 'AM' && v8 === 'shadow') a += 0.12;
        if (r === 'ST' && v8 === 'false9') a -= 0.14;
        if (ins === 'attack' || ins === 'free') a += 0.08;
        if (ins === 'defend') a -= 0.07;
        // м'яч на чужій половині: крайні захисники піднімаються до півзахисту, центральні півзахисники — ближче до штрафного
        const prog = clamp((bu - 45) / 35, 0, 1);
        const fin = clamp((bu - 60) / 22, 0, 1); // м'яч у чужій третині
        const near = clamp((bv / WD - 0.5) * (b - 0.5) * 6, 0, 1); // м'яч на фланзі гравця
        const up = Math.max(0.3, 1 + KM_U * ment); // смілива команда підтягує вперед більше людей, обережна — менше
        if (r === 'FB' && ins !== 'defend' && v8 !== 'inv') a += up * (duty === 'D' ? 0.04 : x.anc.wb ? 0.3 : 0.16 + 0.16 * near) * prog;
        if (r === 'CM') a += up * (0.24 * prog + (x.anc.late ? 0.28 * fin : 0));
        if (r === 'DM') a += up * 0.06 * prog;
        if (r === 'AM') a += 0.05 * prog;
        // вінгер з дальнього боку замикає дальню стійку, з ближнього — заходить у півпростір, щойно м'яч іде в центр
        if (r === 'W' && fin > 0 && !vm.wideK && !(pi.wide > 0)) {
          b += (0.5 - b) * fin * (0.62 - 0.4 * near);
          a += 0.16 * fin * (1 - near);
        }
        // лінія захисту йде за атакою: м'яч біля чужого штрафного — центральні захисники біля центру поля
        const back = clamp(bu * 0.62 + 2 + 1.5 * KM_P * ment + 3 * (ti.line || 0), 12, 64);
        const len = 46 + KM_P * ment;
        let u = back + a * len;
        const w = 60 + 2 * t.passing + 6 * (ti.width || 0);
        let v = 4 + b * w + (bv - WD / 2) * 0.12;
        if (ins === 'free') v += Math.sin(clock / 9 + x.p.id.length) * 8;
        return [X(t.k, u), Y(t.k, clamp(v, 1.5, WD - 1.5))];
      }
      if (ins === 'defend') a -= 0.05;
      if (ins === 'attack') a += 0.04;
      a += dutyShift * 0.5 + (vm.deep || 0) * 0.5;
      // троє центральних: той, чия зона з м'ячем, виходить на крок уперед, двоє страхують
      if (x.anc.step) a += 0.22 * clamp(1 - Math.abs(bv / WD - b) * 4, 0, 1) * clamp((bu - 18) / 12, 0, 1);
      const back = clamp(bu * 0.5 - 2 + (2.5 * press + 1 * ment + 4 * (ti.line || 0) + (ti.offside ? 2 : 0)) * clamp((bu - 15) / 25, 0, 1), 5, 47); // лінія захисту: не падає у воротарський, доки м'яч далеко
      // м'яч біля своїх воріт — блок стискається: півзахисники падають до захисників, усі за м'ячем
      const len = (31 + 1 * ment + 1.2 * press) * clamp(0.6 + (bu - 22) * 0.016, 0.6, 1);
      let u = back + a * len + (r === 'ST' ? 6 + KM_S * ment : 0); // нападники лишаються вище — для контратаки (в обережній — допомагають позаду)
      const vc = WD / 2 + (bv - WD / 2) * 0.45;
      const v = vc + (b - 0.5) * (42 + 1.5 * press); // низький блок — компактніший
      return [X(t.k, u), Y(t.k, clamp(v, 1.5, WD - 1.5))];
    }

    // ---------- рух ----------
    function moveTo(x, tx, ty, sp) {
      const dx = tx - x.px, dy = ty - x.py, d = Math.hypot(dx, dy), s = sp * DT;
      if (d <= s) { x.px = tx; x.py = ty; } else { x.px += (dx / d) * s; x.py += (dy / d) * s; }
    }
    function moveAll() {
      const att = ball.team, bu = (k) => ballU(k), bv = (k) => ballV(k);
      for (const t of sides) {
        const attack = t.k === att && !ball.dead;
        const L1 = live(t);
        // пресинг: хто біжить на м'яч
        let pressers = [];
        const shoutP = ctx.team(t).press || 1;
        if (!attack && !ball.dead) {
          const myU = bu(t.k); // м'яч у моїх координатах
          const n = t.pressing > 0 ? (myU < 78 ? 1 : 0) + (myU < 48 ? 1 : 0) : t.pressing < 0 ? (myU < 50 ? 1 : 0) : (myU < 70 ? 1 : 0) + (myU < 38 ? 1 : 0);
          pressers = L1.filter((x) => x.slot.role !== 'GK').sort((p, q) => dist(p, ball) - dist(q, ball)).slice(0, Math.max(n, 1) + (shoutP > 1 ? 1 : 0));
          if (n === 0) pressers = pressers.filter((x) => dist(x, ball) < 9); // низький блок: лише якщо м'яч поруч
          // «Тиснути сильніше» / роль-пресингер — виходять назустріч з більшої відстані; «не тиснути» — ніколи
          for (const x of L1) { const pi = PI(x); if (pressers.length < 3 && !pressers.includes(x) && x.slot.role !== 'GK' && (pi.press > 0 || VAR(x).press) && dist(x, ball) < 14) pressers.push(x); }
          pressers = pressers.filter((x) => !(PI(x).press < 0) || dist(x, ball) < 3);
          // воротар суперника з м'ячем: «не давати розіграш» — нападники тиснуть на нього
          if (TI(t).preventGK && ball.hold && ball.hold.slot.role === 'GK') for (const x of L1) if (x.slot.role === 'ST' && !pressers.includes(x)) pressers.push(x);
          // хто поруч у своїй зоні — виходить назустріч (до трьох)
          for (const x of L1) if (pressers.length < 3 && x.slot.role !== 'GK' && !pressers.includes(x) && dist(x, ball) < 8 + (myU < 35 ? 4 : 0)) pressers.push(x); // (високий пресинг — ширше коло)
        }
        const cap = attack ? offLine(t) : null;
        // куди біжить м'яч (гравець веде — на крок уперед): туди й тиснуть
        const h = ball.hold, lead = h && h.carry ? Math.min(1, DT * 2 * vmax(h) * 0.78 / (Math.hypot(h.carry.tx - h.px, h.carry.ty - h.py) || 1)) : 0;
        const pbx = h && h.carry ? h.px + (h.carry.tx - h.px) * lead : ball.x, pby = h && h.carry ? h.py + (h.carry.ty - h.py) * lead : ball.y;
        // ті, хто між м'ячем і воротами поруч, стають на шляху (не бігають за спиною)
        const blockers = new Set();
        if (!attack && !ball.dead && h) {
          const gx = X(t.k, 0), gy = WD / 2;
          const cand = L1.filter((x) => x.slot.role !== 'GK' && !pressers.includes(x) && dist(x, ball) < 13 && Math.hypot(x.px - gx, x.py - gy) < Math.hypot(ball.x - gx, ball.y - gy));
          const pressGoalSide = pressers.some((p) => dist(p, ball) < 3);
          cand.sort((p, q) => dist(p, ball) - dist(q, ball)).slice(0, pressGoalSide ? 1 : 2).forEach((x) => blockers.add(x));
        }
        // опіка: у своїй третині захисники й півзахисники тримаються ближче до суперників у своїй зоні (між ним і воротами)
        const marks = new Map();
        if (!attack && !ball.dead && bu(t.k) < 80) {
          const deep = bu(t.k) < 45; // далі від своїх воріт щільно опікають лише нападників, і лише центральні захисники
          const opp = live(sides[1 - t.k]).filter((y) => y.slot.role !== 'GK' && y !== ball.hold && (deep || y.slot.role === 'ST' || y.slot.role === 'AM'));
          const taken = new Set();
          for (const x of L1) {
            if (x.slot.role === 'GK' || pressers.includes(x) || (!deep && x.slot.role !== 'CB' && x.slot.role !== 'DM')) continue;
            const [zx, zy] = base(t, x, false, bu(t.k), bv(t.k));
            let best = null, bd = deep ? 13 : 10;
            for (const y of opp) { if (taken.has(y)) continue; const d = Math.hypot(y.px - zx, y.py - zy); if (d < bd) { bd = d; best = y; } }
            if (best) { taken.add(best); marks.set(x, best); }
          }
        }
        const plan = ball.dead > 0 && ball.restart && ball.restart.sp ? ball.restart.sp.plan : null;
        const rTaker = ball.dead > 0 && ball.restart && ball.restart.t === t && !ball.restart.sp && !(celeb && clock < celeb.until) ? restartTaker(t, ball.restart.kind) : null;
        const cel = celeb && ball.dead > 0 && clock >= celeb.from && clock < celeb.until ? celeb : null;
        for (const x of L1) {
          if (ball.hold === x) continue;
          if (x.dive && x.dive.until > clock) { moveTo(x, x.dive.tx, x.dive.ty, 6.5); continue; }
          if (plan && plan.has(x)) { const [px2, py2] = plan.get(x); moveTo(x, px2, py2, vmax(x) * 0.8); continue; }
          if (cel && cel.k === t.k && x.slot.role !== 'GK') {
            if (x === cel.x) { moveTo(x, cel.cx, cel.cy, vmax(x) * 0.85); continue; }
            if (Math.hypot(x.px - cel.x.px, x.py - cel.x.py) < 32) { moveTo(x, cel.x.px - (cel.x.px - x.px) * 0.08, cel.x.py - (cel.x.py - x.py) * 0.08, vmax(x) * 0.7); continue; }
          }
          if (ball.fl && (ball.fl.to === x || ball.fl.inter === x) && !ball.dead) { moveTo(x, ball.fl.tx, ball.fl.ty, vmax(x)); continue; }
          if (rTaker === x) { moveTo(x, ball.x, ball.y, vmax(x) * 0.7); continue; } // іде до м'яча, щоб ввести його в гру
          if (ball.loose && !ball.dead && ball.loose.cands.includes(x)) { moveTo(x, ball.x, ball.y, vmax(x)); continue; }
          if (pressers.includes(x)) { // закрити гравця: стати на відстані витягнутої ноги з боку своїх воріт
            const gx = X(t.k, 0), gy = WD / 2, dd = Math.hypot(gx - pbx, gy - pby) || 1;
            const i = pressers.indexOf(x);
            const hold = clamp((bu(t.k) < 36 ? 1.2 : 1.8) - 0.15 * t.pressing - (PI(x).press > 0 || shoutP > 1 ? 0.6 : 0), 1.1, 3.2); // біля своїх воріт — упритул, далі — стримує
            let px = pbx + ((gx - pbx) / dd) * Math.min(hold, dd), py = pby + ((gy - pby) / dd) * Math.min(hold, dd);
            if (i > 0) { // другий і третій не стають в ту саму точку: закривають сусідні напрямки передачі
              // зміщення вбік — у той бік, де гравець уже є (однаково для обох команд, хоч би куди вони атакували)
              const ux = (gx - pbx) / dd, sd = (x.py < pby ? -1 : 1) * (ux < 0 ? -1 : 1) * (i === 1 ? 1 : 1.6), kk = Math.min(3.2, dd);
              px = pbx + ((gx - pbx) / dd) * kk - ((gy - pby) / dd) * sd * 2.4; py = pby + ((gy - pby) / dd) * kk + ((gx - pbx) / dd) * sd * 2.4;
            }
            moveTo(x, clamp(px, 0.5, L - 0.5), clamp(py, 0.5, WD - 0.5), vmax(x) * (0.85 + 0.015 * at(x, 'wor'))); continue;
          }
          if (blockers.has(x)) {
            // страхує: на кілька метрів ближче до воріт (якщо партнер уже тисне — глибше, щоб підстрахувати, коли того обіграють)
            const covering = pressers.some((p) => dist(p, ball) < 3);
            const gx = X(t.k, 0), gy = WD / 2, dd = Math.hypot(gx - pbx, gy - pby) || 1, k2 = Math.min(dd - 1, covering ? 4.5 : 2.2 + (blockers.size > 1 ? 1.5 : 0) * [...blockers].indexOf(x));
            moveTo(x, pbx + ((gx - pbx) / dd) * k2, pby + ((gy - pby) / dd) * k2, vmax(x) * 0.95); continue;
          }
          let [tx, ty] = base(t, x, attack || (plan && t.k === ball.team), bu(t.k), bv(t.k));
          const mk = marks.get(x);
          if (mk) { // стати між суперником і своїми воротами
            const gx = X(t.k, 0), gy = WD / 2, dd = Math.hypot(gx - mk.px, gy - mk.py) || 1;
            const w = clamp(0.45 + at(x, 'pos') * 0.02, 0.5, 0.85);
            tx = tx * (1 - w) + (mk.px + ((gx - mk.px) / dd) * 1.6) * w; ty = ty * (1 - w) + (mk.py + ((gy - mk.py) / dd) * 1.6) * w;
          }
          // рух без м'яча: ривки за спину захисникам
          if (attack && x.run && x.run.until > clock) { tx = X(t.k, Math.min(L - 6, U(t, x) + 7)); ty = Y(t.k, V(t, x) + x.run.dv); }
          else if (attack && !x.run && x.slot.role !== 'GK' && R.chance(runP(t, x))) x.run = { until: clock + 3 + R.next() * 2, dv: runSide(t, x) };
          else if (x.run && x.run.until <= clock) x.run = null;
          if (attack && x.slot.role !== 'GK' && !(x.run && x.run.until > clock)) { // відкритися: відійти від найближчого опікуна, щоб можна було дати пас
            const n = nearestOpp(t, tx, ty);
            if (n.y && n.d < 5) { const k3 = (5 - n.d) * (0.5 + 0.04 * at(x, 'otb')); tx += ((tx - n.y.px) / (n.d || 1)) * k3 * 0.6; ty += ((ty - n.y.py) / (n.d || 1)) * k3; }
          }
          let lim = null;
          if (attack && x.slot.role !== 'GK') { // не стояти в офсайді (неуважні іноді на мить забігають)
            if (!(x.offSl > clock - 3)) x.offSl = R.chance(at(x, 'otb') < 9 ? 0.03 : 0.01) ? clock : -1e9;
            lim = cap - 1 + (x.offSl > clock - 3 ? 1.6 : 0);
            const u = U(t, { px: tx, py: ty });
            if (u > lim) tx = X(t.k, lim);
          }
          // далеко від свого місця — біжить щодуху (повернення в оборону, підключення до атаки), поруч — підтюпцем
          const far = Math.hypot(tx - x.px, ty - x.py);
          const behind = !attack && !ball.dead && (t.k === 0 ? x.px > ball.x + 2 : x.px < ball.x - 2); // опинився перед м'ячем, коли суперник атакує
          let urgent = ball.dead ? 0.75 : attack ? (far > 10 ? 0.9 : far > 4 ? 0.78 : 0.65) : far > 8 || behind ? 0.97 : 0.85;
          if (!attack && behind) urgent *= (0.9 + 0.01 * at(x, 'wor')) * (1 - KM_R * Math.max(0, t.mentality)); // працездатність; у сміливій ментальності — «застрягли» попереду
          // гравець не смикається за кожним рухом м'яча: місце, куди він іде, зміщується плавно
          tx = clamp(tx, 0.5, L - 0.5); ty = clamp(ty, 0.5, WD - 0.5);
          if (x.tg && !ball.dead) { x.tg[0] += (tx - x.tg[0]) * 0.5; x.tg[1] += (ty - x.tg[1]) * 0.5; } else x.tg = [tx, ty];
          // темп від відстані: поруч — пішки, кілька метрів — підтюпцем, далеко — бігом; повернення в оборону — щодуху
          if (lim != null && U(t, { px: x.tg[0] }) > lim) x.tg[0] = X(t.k, lim); // лінія офсайду рухається — тримаємось за нею
          const offside = lim != null && U(t, x) > cap; // опинився в офсайді — швидко назад
          const gap = Math.hypot(x.tg[0] - x.px, x.tg[1] - x.py), fwd = attack && U(t, { px: x.tg[0] }) > U(t, x) + 3; // підтягується вперед в атаку
          const pace = behind || offside || (x.run && x.run.until > clock) ? 99 : fwd ? 3 + gap * 1.2 : 0.7 + gap * 0.45;
          moveTo(x, x.tg[0], x.tg[1], Math.min(vmax(x) * urgent, pace));
        }
      }
    }
    const dist = (x, b) => Math.hypot(x.px - b.x, x.py - b.y);
    /** Напрямок ривка поперек поля: вінгер іде по діагоналі до воріт, решта — майже прямо. */
    function runSide(t, x) {
      const v = V(t, x), wide = VAR(x).wideK || PI(x).wide > 0;
      if (x.slot.role === 'W' && !wide) return (v < WD / 2 ? 1 : -1) * (4 + R.next() * 8);
      return (R.next() - 0.5) * 8;
    }
    /** Імовірність ривка за такт: нападники й атакувальний обов'язок — частіше; плинність, роль і інструкція «вперед» — теж. */
    function runP(t, x) {
      const duty = DUTY(x), vm = VAR(x), pi = PI(x);
      const base = RUN[x.slot.role] || (x.anc.late && ballU(t.k) > 55 ? 0.03 : x.slot.duty === 'A' ? 0.018 : 0);
      if (!base && !(x.slot.instr === 'attack')) return 0;
      const dk = !x.slot.duty ? 1 : duty === 'A' ? 1.25 : duty === 'D' ? 0.4 : 0.85; // обов'язок, змінений тренером
      return (base || 0.012) * (at(x, 'otb') / 10) * (1 + 0.05 * t.mentality) * dk * (vm.runs || 1)
        * (1 + 0.25 * FLUID(t)) * (TI(t).discipline > 0 ? 1.15 : TI(t).discipline < 0 ? 0.85 : 1);
    }

    // ---------- рішення гравця з м'ячем ----------
    function nearestOpp(t, px, py) {
      let best = null, bd = 1e9;
      for (const y of live(sides[1 - t.k])) { const d = Math.hypot(y.px - px, y.py - py); if (d < bd) { bd = d; best = y; } }
      return { y: best, d: bd };
    }
    /** Імовірність перехоплення передачі з (fx,fy) у (tx,ty) зі швидкістю sp: хто встигне до лінії раніше за м'яч. */
    function interceptRisk(t, fx, fy, tx, ty, sp, aerial, tailK = 0.5) {
      const dx = tx - fx, dy = ty - fy, len2 = dx * dx + dy * dy || 1, len = Math.sqrt(len2), pr = 0.05 * sides[1 - t.k].pressing;
      let keep = 1; const cands = [];
      for (const y of live(sides[1 - t.k])) {
        let s = ((y.px - fx) * dx + (y.py - fy) * dy) / len2;
        if (s < 0.06) continue;
        const tail = s > 0.9;
        s = Math.min(1, s);
        const cx = fx + dx * s, cy = fy + dy * s, h = Math.hypot(y.px - cx, y.py - cy);
        if (aerial && !tail && y.slot.role !== 'GK') continue; // довгу перехоплюють лише там, де вона приземлиться
        const tb = (s * len) / sp;
        const react = 0.45 + pr - (at(y, 'pos') + at(y, 'ant', y.p.attrs.dec) - 20) * 0.008; // передбачення; у низькому блоці всі на своїх місцях
        const ty2 = Math.max(0, h - (y.slot.role === 'GK' ? 2.2 : 1.2)) / vmax(y) + react;
        let r = sig(4.5 * (tb - ty2) - 1.4) * (tail ? tailK : 0.75);
        if (y.slot.role === 'GK' && !(Math.abs(cy - WD / 2) < 20 && (t.k === 0 ? cx > L - 17 : cx < 17))) r = 0; // воротар — лише у своєму штрафному
        if (r > 0.02) { keep *= 1 - r; cands.push({ y, r, s, cx, cy }); }
      }
      return { p: 1 - keep, cands };
    }
    /** Сила гравця в боротьбі за верховий м'яч. */
    const duelAir = (q) => at(q, 'hea') * 0.6 + at(q, 'jum', q.p.attrs.hea) * 0.4 + at(q, 'str') * 0.3;
    function decide(t, x) {
      const o = sides[1 - t.k], tm = ctx.team(t), k = t.k;
      const u0 = U(t, x), v0 = V(t, x);
      const pasE = at(x, 'pas') * (tm.ctrl || 1), decE = at(x, 'dec');
      const nr = nearestOpp(t, x.px, x.py);
      const held = (x.slot.role === 'ST' || x.slot.role === 'AM') && nr.d < 2.2 && u0 > 60; // захисник на спині
      const opts = [];
      const ti = TI(t), pi = PI(x), vm = VAR(x);
      const lossCost = (u, v) => 0.7 * threat(L - u, WD - v) * (ti.possession ? 1.4 : 1) * (vm.safe ? 1.3 : 1);
      // цінність самого володіння: втрачений м'яч — це ще й утрачена атака (гра на утримання цінує м'яч більше)
      const KP = POSS * (ti.possession ? 1.4 : 1) * (vm.safe ? 1.2 : 1) * (t.passing < 0 ? 1 : t.passing > 0 ? 0.85 : 1);
      const counterOn = ti.counter && pst && pst.k === t.k && clock - pst.c < 7; // щойно відібрали — швидко вперед
      // передачі
      for (const y of live(t)) {
        if (y === x) continue;
        if (y.slot.role === 'GK' && !(u0 < 30 && nr.d < 6)) continue;
        const through = y.run && y.run.until > clock && U(t, y) > u0 - 5;
        let tu = U(t, y), tv = V(t, y);
        if (through) { // пас на хід — у простір перед штрафним або в нього, а не на лінію воріт; лише туди, куди одержувач устигне
          const want = Math.min(L - 9, tu + 5 + at(y, 'pac') * 0.25), ft = Math.hypot(want - u0, tv - v0) / 20 + 0.1;
          tu = Math.max(tu, Math.min(want, tu + vmax(y) * ft * 0.9));
        }
        if (through) tv = clamp(tv + y.run.dv * 0.5, 2, WD - 2);
        const d = Math.hypot(tu - u0, tv - v0);
        if (d < 5 || d > 62) continue;
        const aerial = d > 34 || (t.passing > 0 && d > 26 && R.chance(0.5));
        const sp = aerial ? 21 : clamp(11 + d * 0.28 + pasE * 0.15, 12, 23);
        const tx = X(k, tu), ty = Y(k, tv);
        const ir = interceptRisk(t, x.px, x.py, tx, ty, sp, aerial, through ? 0.75 : 0.5);
        const pInt = Math.min(0.97, ir.p * (1.25 - 0.025 * pasE) * (1 + 0.1 * t.passing)); // команда, що звикла до короткого пасу, рідше помиляється
        const nq = nearestOpp(t, tx, ty), near = nq.d, inBox = tu > L - 17 && Math.abs(tv - WD / 2) < 20;
        let pCtl = 0.995 - (d * 0.0012 + d * d * 0.0002) * (21 - pasE) / 10 - (through ? 0.08 : 0) - (near < 2 ? 0.28 : near < 4 ? 0.05 : 0) + (at(y, 'fir', y.p.attrs.tec) - 10) * 0.005; // перший дотик
        if (near < 3.5 && (inBox || aerial)) { // опікун поруч: у штрафному й у повітрі за м'яч треба боротися
          const w = inBox ? 0.4 : 0, air = aerial ? 0.35 + 0.02 * (duelAir(nq.y) - duelAir(y)) : 0;
          pCtl -= Math.max(w + 0.02 * (at(nq.y, 'tac') - at(y, 'str')), air) * (near < 2 ? 1 : 0.6);
        } else if (aerial) pCtl -= 0.06;
        if (ctx.rain && !aerial && d < 25) pCtl -= 0.02;
        pCtl = clamp(pCtl, 0.2, 0.99);
        const pS = (1 - pInt) * pCtl;
        let val = pS * (threat(tu, tv) + KP) - (1 - pS) * lossCost((u0 + tu) / 2, (v0 + tv) / 2);
        if (t.passing > 0 && d > 24 && tu > u0 + 8) val *= 1.08;
        if (t.passing < 0 && d < 20) val *= 1.12;
        if (through) val *= 1.1 * (vm.assist || 1);
        else if (held && d < 22 && near > 2.5) val *= 1.3; // спиною до воріт під опікою — скинути м'яч партнерові, що біжить обличчям
        if (U(t, y) > offLine(t) + 0.3 && U(t, y) > L / 2) val *= R.chance(0.35 + at(x, 'vis', x.p.attrs.pas) * 0.04) ? 0.08 : 1; // партнер в офсайді — пас йому здебільшого не дають
        if (ti.focus === 'flanks' && Math.abs(tv - WD / 2) > 18) val *= 1.15;
        if (ti.focus === 'middle' && Math.abs(tv - WD / 2) < 12) val *= 1.15;
        if (ti.possession && d > 30) val *= 0.8;
        if (counterOn && tu > u0 + 10) val *= 1.35;
        if (ti.tempo > 0 && tu > u0 + 6) val *= 1.08;
        if (x.slot.role === 'GK' && ti.playOut) val *= d < 32 ? 1.35 : 0.6; // гра від воротаря — короткий розіграш
        opts.push({ kind: through ? 'through' : aerial ? 'long' : 'pass', y, tx, ty, d, sp, pInt, ir, pCtl, val, pS });
      }
      // ведення м'яча
      {
        const goalDir = Math.atan2(WD / 2 - v0, L - u0);
        let best = null;
        for (const da of [0, -0.6, 0.6, -1.2, 1.2]) {
          const ang = goalDir + da, tu = clamp(u0 + Math.cos(ang) * 7, 1, L - 1), tv = clamp(v0 + Math.sin(ang) * 7, 1, WD - 1);
          const n2 = nearestOpp(t, X(k, tu), Y(k, tv));
          const contest = Math.min(nr.d, n2.d);
          const y = n2.d < nr.d ? n2.y : nr.y;
          // хто з суперників устигне перекрити шлях (повільний «пас самому собі»)
          const ir = interceptRisk(t, x.px, x.py, X(k, tu), Y(k, tv), vmax(x) * 0.78, false);
          let dare = false;
          const beatOf = (y) => sig(0.2 * (at(x, 'dri') + at(x, 'pac') * 0.3 - (at(y, 'tac') + at(y, 'pac') * 0.3)) - 0.1);
          let pS = 1 - ir.p * 0.5;
          for (const c of ir.cands) pS *= 1 - c.r * (1 - beatOf(c.y)) * 0.9;
          // хто стоїть попереду на шляху (до 4 м) — його доведеться обводити
          for (const z of live(o)) {
            const zu = U(o, z), zv = V(o, z), zu2 = L - zu, zv2 = WD - zv; // у координатах t
            const ahead = (zu2 - u0) * Math.cos(ang) + (zv2 - v0) * Math.sin(ang), side = Math.abs(-(zu2 - u0) * Math.sin(ang) + (zv2 - v0) * Math.cos(ang));
            if (z.slot.role === 'GK') { // воротар виходить назустріч і накриває м'яч у ногах
              if (ahead > 0 && ahead < 8 && side < 4) pS *= 1 - GKS * sig(0.25 * (at(z, 'one', z.p.attrs.pos) - at(x, 'dri'))) * (ahead < 4 ? 1 : 0.6);
              continue;
            }
            if (ahead > -0.5 && ahead < 5 && side < 2.5) { pS *= 1 - (1 - beatOf(z)) * (ahead < 3 ? 0.72 : 0.4); if (ahead < 3) dare = true; }
          }
          if (x.p.traits && x.p.traits.includes('dribbler')) pS = Math.min(0.98, pS + 0.05);
          pS = clamp(pS, 0.2, 0.98);
          const val2 = 0.85 * pS * (threat(tu, tv) + KP) - (1 - pS) * lossCost(u0, v0);
          const dk = (pi.dribble > 0 ? 1.3 : pi.dribble < 0 ? 0.65 : 1) * (ti.discipline > 0 ? 1.1 : ti.discipline < 0 ? 0.9 : 1) * (vm.safe ? 0.7 : 1);
          if (!best || val2 * dk > best.val) best = { kind: 'carry', tx: X(k, tu), ty: Y(k, tv), pS, val: val2 * dk, contest, dare };
        }
        opts.push(best);
      }
      // удар
      if (u0 > L - 34) {
        const lonE = at(x, 'lon', x.p.attrs.fin), dGoal = Math.hypot(L - u0, v0 - WD / 2);
        const q = shotQ(t, x, u0, v0, nr.d, false);
        const qd = q / ctx.qk; // рішення — за справжнім xG (калібрування реалізації ctx.qk впливає лише на результат удару)
        let val = qd * (1 + 0.03 * t.mentality) * (ctx.team(t).rate || 1) * (pi.shoot > 0 ? 1.4 : pi.shoot < 0 ? 0.55 : 1);
        if (dGoal > 18) val *= ti.shootSight ? 1.35 : ti.workBox ? 0.6 : 1; // «бити при нагоді» / «вводити м'яч у штрафний»
        if (dGoal > 22) val *= 0.55 + lonE / 30 * (x.p.traits && x.p.traits.includes('shootsLong') ? 1.4 : 1);
        const vm = (FM.VARIANTS[x.slot.role] && FM.VARIANTS[x.slot.role][x.slot.variant]) || null;
        if (vm && vm.shoot) val *= vm.shoot;
        const longShot = x.p.traits && x.p.traits.includes('shootsLong');
        const qt = dGoal > 17 ? QTO : QT; // здалеку б'ють і з меншим шансом — так у справжньому футболі
        if (qd > qt || (qd > qt / 2 && R.chance(longShot ? 0.5 : 0.2))) opts.push({ kind: 'shot', q, val: val * (dGoal > 16 ? SVO * (nr.d > 2.5 ? 1.5 : held ? 0.55 : 0.8) : SV) }); // є час прицілитися — б'ють сміливіше
      }
      // навіс
      if (u0 > L - 33 && (v0 < 17 || v0 > WD - 17)) {
        const box = live(t).filter((y) => y !== x && U(t, y) > L - 20 && Math.abs(V(t, y) - WD / 2) < 12);
        if (box.length) {
          const croE = at(x, 'cro');
          const pS = clamp(0.25 + croE * 0.022 - (nr.d < 2 ? 0.1 : 0), 0.1, 0.7);
          const best = box.sort((a, b) => (at(b, 'hea') + at(b, 'otb') * 0.5) - (at(a, 'hea') + at(a, 'otb') * 0.5))[0];
          const vm = (FM.VARIANTS[x.slot.role] && FM.VARIANTS[x.slot.role][x.slot.variant]) || null;
          const ck = (pi.cross > 0 ? 1.5 : pi.cross < 0 ? 0.45 : 1) * (ti.crossMore ? 1.4 : 1) * (ti.focus === 'flanks' ? 1.15 : 1);
          opts.push({ kind: 'cross', y: best, val: pS * 0.17 * (at(best, 'hea') / 12) * (vm && vm.assist ? vm.assist : 1) * (1 + 0.08 * t.passing) * ck, pS });
        }
      }
      // винос під тиском біля своїх воріт
      if (u0 < 22 && nr.d < 2.5) opts.push({ kind: 'clear', val: threat(55, WD / 2) * 0.8 });
      // вибір: найкращий варіант найчастіше; погані рішення — більше випадковості
      let vmaxv = -1e9; for (const p of opts) if (p.val > vmaxv) vmaxv = p.val;
      const tau = (0.07 + 0.011 * (20 - clamp(decE, 1, 20))) * Math.max(Math.abs(vmaxv), 0.003);
      return R.weighted(opts, (p) => Math.exp((p.val - vmaxv) / tau));
    }
    /** xG удару з урахуванням тиску, майстерності нападника й воротаря. */
    function shotQ(t, x, u, v, press, header) {
      const o = sides[1 - t.k], gk = live(o).find((y) => y.slot.role === 'GK');
      const far = Math.hypot(L - u, v - WD / 2) > 20;
      const skill = (far ? at(x, 'lon', x.p.attrs.fin) * 0.6 + at(x, 'fin') * 0.4 : at(x, 'fin')) * 0.7 + at(x, 'cmp', x.p.attrs.dec) * 0.3; // холоднокровність
      const gq = gk ? at(gk, 'ref') * 0.4 + at(gk, 'one') * 0.3 + at(gk, 'pos') * 0.3 : 7;
      const ff = Math.pow(clamp(skill / gq, 0.55, 1.6), FFX);
      let pm = 0.5 + 0.5 * clamp(press / 4, 0, 1);
      if (!header) { // захисники на лінії удару (між м'ячем і воротами) закривають кут
        const gx = L, gy = WD / 2, dx = gx - u, dy = gy - v, ll = Math.hypot(dx, dy) || 1;
        let n = 0;
        for (const y of live(o)) {
          if (y.slot.role === 'GK') continue;
          const yu = L - U(o, y), yv = WD - V(o, y), s2 = ((yu - u) * dx + (yv - v) * dy) / (ll * ll);
          if (s2 <= 0.02 || s2 >= 1) continue;
          const off = Math.abs(-(yu - u) * dy + (yv - v) * dx) / ll; // відстань до лінії удару
          if (off < 1.2 + s2 * 2.5) n++;
        }
        pm *= Math.pow(0.8, Math.min(4, n));
      }
      const hq = header ? 0.55 * clamp(at(x, 'hea') / 11, 0.7, 1.3) : 1;
      // відкрита гра: суперник пішов уперед — позаду простір, удари небезпечніші; «автобус» — у штрафному тісно
      const om = 1 + KM_Q * o.mentality;
      return clamp(xg0(u, v) * ff * pm * hq * om * ctx.qk, 0.004, 0.95);
    }

    // ---------- події з м'ячем ----------
    let pst = null;
    function give(x, t) {
      if (!pst || pst.k !== t.k) { pst = { k: t.k, c: clock, u: U(t, x) }; dbg('poss'); dbg(U(t, x) < 35 ? 'possOwn3' : U(t, x) < 70 ? 'possMid3' : 'possAtt3'); }
      ball.hold = x; ball.team = t.k; ball.fl = null; ball.loose = null; x._beat = 0;
      ball.x = x.px; ball.y = x.py;
      const tempo = TI(t).tempo || 0, ck = TI(t).counter && pst && pst.k === t.k && clock - pst.c < 6 ? 0.7 : 1;
      x.decAt = clock + Math.max(DT, (2 + (14 - at(x, 'tec', x.p.attrs.dri)) * 0.04 + R.next() * 2.6) * (tempo > 0 ? 0.72 : tempo < 0 ? 1.35 : 1) * ck);
    }
    function deadBall(kind, t, px, py, delay) {
      if (TI(t).timeWaste && clock > 70 * 60 && t.stats.goals > sides[1 - t.k].stats.goals) delay *= 1.6; // затягування часу
      ball.hold = null; ball.fl = null; ball.loose = null; ball.dead = delay; ball.team = t.k;
      ball.x = px; ball.y = py; ball.restart = { kind, t };
    }
    function restart() {
      const { kind, t, sp } = ball.restart;
      if (kind === 'sp') return takeSp(t, sp);
      if (kind === 'wait') { ball.restart = null; ball.dead = 0; return; } // м'яч у повітрі після подачі — далі вирішить відкладена дія
      ball.restart = null; ball.dead = 0;
      const x = restartTaker(t, kind);
      x.px = ball.x; x.py = ball.y;
      give(x, t);
      if (kind === 'throw') { act2(x, 'throw', 0, 0); x.decAt = Math.max(x.decAt, clock + 1); } // вкидання з-за бокової: замах — і кидок
    }
    /** Хто вводить м'яч: від воріт — воротар, з центру — найближчий до центру, інакше — найближчий до м'яча. */
    function restartTaker(t, kind) {
      const L1 = live(t);
      let x;
      if (kind === 'gk') x = L1.find((y) => y.slot.role === 'GK');
      else if (kind === 'kick') x = L1.filter((y) => y.slot.role !== 'GK').sort((a, b) => Math.hypot(a.px - L / 2, a.py - WD / 2) - Math.hypot(b.px - L / 2, b.py - WD / 2))[0];
      else x = L1.filter((y) => y.slot.role !== 'GK').sort((a, b) => dist(a, ball) - dist(b, ball))[0];
      return x || L1[0];
    }
    const perf = (t, x) => t.perf.get(x.p.id);
    function startPass(t, x, op) {
      const pf = perf(t, x); pf.passes = (pf.passes || 0) + 1;
      act2(x, 'kick', 0, op.kind === 'long' ? 0.8 : 0.4);
      // результат відомий одразу, м'яч летить потрібний час
      let res = 'ok', to = op.y, tx = op.tx, ty = op.ty, inter = null;
      if (R.chance(op.pInt)) {
        res = 'int';
        inter = R.weighted(op.ir.cands, (c) => c.r);
        tx = inter.cx; ty = inter.cy;
      } else if (!R.chance(op.pCtl)) {
        res = 'loose';
        const err = 1.5 + op.d * 0.07 * (21 - at(x, 'pas')) / 10;
        tx += (R.next() - 0.5) * 2 * err; ty += (R.next() - 0.5) * 2 * err;
      }
      const d = Math.hypot(tx - x.px, ty - x.py);
      ball.hold = null; ball.fl = { from: x, to, tx, ty, t0: clock, t1: clock + d / op.sp + 0.1, x0: x.px, y0: x.py, res, inter: inter && inter.y, team: t, kind: op.kind };
      lastPass = { team: t.k, from: x, to, at: clock, kind: op.kind };
    }
    function land() {
      const f = ball.fl; ball.fl = null;
      const t = f.team, o = sides[1 - t.k];
      ball.x = f.tx; ball.y = f.ty;
      if (ball.x < 0 || ball.x > L || ball.y < 0 || ball.y > WD) return out(t);
      if (f.res === 'ok') {
        // офсайд: одержувач був за лінією в момент передачі
        if (f.offside) { ctx.offside(t, f.to); return deadBall('fk', o, f.to.px, f.to.py, 6); }
        if (Math.hypot(f.to.px - f.tx, f.to.py - f.ty) > 2.5) return loose(); // не встиг до м'яча — той нічий
        perf(t, f.from).passOk = (perf(t, f.from).passOk || 0) + 1;
        f.to.px = f.tx; f.to.py = f.ty;
        if (f.kind === 'through' && U(t, f.to) > L - 40) note(t, 'thr', { a: f.from, p: f.to });
        else if (Math.abs(f.ty - f.y0) > 30 && Math.hypot(f.tx - f.x0, f.ty - f.y0) > 35 && R.chance(0.5)) note(t, 'switchPlay', { a: f.from, p: f.to });
        return give(f.to, t);
      }
      dbg('land_' + f.res);
      if (f.res === 'int') {
        const y = f.inter;
        if (Math.hypot(y.px - f.tx, y.py - f.ty) > 2.5) return loose(); // лише зачепив або не встиг — м'яч відскочив
        perf(o, y).interceptions = (perf(o, y).interceptions || 0) + 1;
        if (f.kind === 'through' && U(o, y) < 40) note(o, 'thrInt', { d: y });
        y.px = f.tx; y.py = f.ty;
        return give(y, o);
      }
      loose();
    }
    /** М'яч нічий: хто першим добіжить. */
    function loose() {
      if ((ball.y < 2.5 || ball.y > WD - 2.5) && R.chance(0.6)) { // біля бровки м'яч найчастіше виходить в аут
        const last = sides[ball.team]; ball.y = ball.y < WD / 2 ? 0.5 : WD - 0.5;
        return deadBall('throw', sides[1 - last.k], ball.x, ball.y, 4 + R.int(5));
      }
      const all = [...live(H), ...live(A)].map((x) => ({ x, tt: Math.hypot(x.px - ball.x, x.py - ball.y) / vmax(x) + R.next() * 0.6 }));
      all.sort((a, b) => a.tt - b.tt);
      const w = all[0];
      ball.hold = null; ball.loose = { cands: all.slice(0, 4).map((c) => c.x), win: w.x, at: clock + Math.max(DT, w.tt) };
    }
    function out(t) {
      dbg('out');
      const o = sides[1 - t.k];
      const bu = ballU(t.k);
      ball.x = clamp(ball.x, 0, L); ball.y = clamp(ball.y, 0, WD);
      if (bu >= L) return deadBall('gk', o, X(o.k, 5.5), WD / 2, 8 + R.int(6)); // за лінією воріт суперника — від воріт
      if (bu <= 0) return spDead('corner', o, { side: ball.y < WD / 2 ? 0 : 1 }); // власна лінія воріт — кутовий суперника
      return deadBall('throw', o, ball.x, ball.y < 1 ? 0.5 : WD - 0.5, 4 + R.int(5)); // аут
    }
    function shoot(t, x, op, kind, assist) {
      const o = sides[1 - t.k];
      const u = U(t, x), v = V(t, x);
      const pos = { x: Math.round((u / L) * 100), y: Math.round((v / WD) * 100) };
      const g0 = ctx.shoot(t, o, x, assist, kind, op.q, pos);
      const res = g0 && typeof g0 === 'object' ? g0 : { goal: !!g0, out: g0 ? 'goal' : 'saved' };
      ball.hold = null; x.carry = null;
      act2(x, kind === 'header' ? 'head' : 'kick', 0, 1);
      const end = shotAnim(t, x, res.out === 'var' ? 'goal' : res.out, kind === 'header', res.follow, null, res);
      return afterShot(t, x, res, end);
    }
    /** Що після удару: гол — святкування й розіграш з центру; кутовий; відскок (м'яч живий); воротар з м'ячем; від воріт. */
    function afterShot(t, x, res, end) {
      const o = sides[1 - t.k];
      if (res.goal) { recordReplay(); celebrate(t, x, end.t); return deadBall('kick', o, L / 2, WD / 2, end.t - clock + 26 + R.int(10)); }
      const f = res.follow;
      // VAR скасував гол: м'яч у сітці, гравці святкують, перевірка — і штрафний на користь оборони
      if (f === 'var' || res.out === 'var') { celebrate(t, x, end.t); return deadBall('gk', o, X(o.k, 11), WD / 2, end.t - clock + 40 + R.int(15)); }
      if (f === 'corner') return spDead('corner', t, { side: end.py < WD / 2 ? 0 : 1, delay: end.t - clock + 8 + R.int(5) });
      if (f === 'parry' || f === 'loose') { // м'яч живий: хто перший до відскоку
        ball.dead = 0; ball.restart = null; ball.hold = null;
        ball.fl = { from: x, to: null, tx: clamp(end.px, 0.5, L - 0.5), ty: clamp(end.py, 0.5, WD - 0.5), t0: clock, t1: Math.max(clock + DT, end.t), x0: ball.x, y0: ball.y, res: 'loose', team: t, kind: 'shot' };
        return true;
      }
      if (f === 'catch' && end.gk) return deadBall('gk', o, end.px, end.py, end.t - clock + 2.5 + R.int(4));
      return deadBall('gk', o, X(o.k, 5.5), WD / 2, end.t - clock + 7 + R.int(6));
    }
    function celebrate(t, x, at) {
      const cx = X(t.k, L - 1.5), cy = x.py < WD / 2 ? 2 : WD - 2;
      celeb = { k: t.k, x, cx, cy, from: at, until: at + 9 };
      later(at - clock + 0.5, () => act2(x, 'celebrate', 0, 1));
    }
    /**
     * Видимий політ удару й реакція воротаря. from — звідки б'ють (за замовчуванням — з місця гравця).
     * Повертає { t — коли м'яч зупиниться, px, py — де, gk — воротар, якщо м'яч у нього }.
     */
    function shotAnim(t, x, out, header, follow, from, info = {}) {
      const o = sides[1 - t.k], gx = X(t.k, L), dir = t.k === 0 ? 1 : -1;
      const sx = from ? from[0] : x.px, sy = from ? from[1] : x.py;
      const dist = Math.hypot(gx - sx, WD / 2 - sy), dur = Math.max(0.3, dist / (header ? 15 : dist > 20 ? 27 : 23));
      const side = R.next() < 0.5 ? -1 : 1;
      const gk = live(o).find((y) => y.slot.role === 'GK');
      const gkY = gk ? gk.py : WD / 2, gkX = gk ? gk.px : X(o.k, 1);
      vis.q = []; vis.x = sx; vis.y = sy; vis.z = header ? 2.1 : 0.15;
      const arc = header ? 0.15 : dist > 18 ? 0.8 : 0.3;
      const dive = (ty, tz, frac, short) => { // воротар кидається, коли м'яч на підльоті
        if (!gk) return;
        const reach = short ? gkY + (ty - gkY) * 0.65 : ty;
        later(dur * frac, () => { act2(gk, Math.abs(ty - gkY) > 1.2 || tz > 1.9 ? 'dive' : 'catch', (ty - gkY) * (o.k === 0 ? 1 : -1), tz); gk.dive = { tx: gkX, ty: clamp(reach, WD / 2 - G - 0.5, WD / 2 + G + 0.5), until: clock + 1.6 }; });
      };
      if (out === 'goal') {
        const ay = WD / 2 + side * (1.3 + R.next() * 2.1), az = 0.25 + R.next() * 1.9;
        animBall(gx + dir * 0.9, ay, dur, arc, az); animBall(gx + dir * 1.8, ay + side * 0.2, 0.35, 0.05, 0);
        dive(ay, az, 0.45, true);
        return { t: clock + dur + 0.35, px: gx + dir * 1.8, py: ay };
      }
      if (out === 'saved') {
        const ay = clamp(gkY + side * (0.3 + R.next() * 2.4), WD / 2 - G + 0.3, WD / 2 + G - 0.3), az = 0.3 + R.next() * 1.8;
        const sxp = gkX + dir * 0.2;
        animBall(sxp, ay, dur * 0.92, arc, az);
        dive(ay, az, 0.3, false);
        if (follow === 'parry') { const px = X(o.k, 6 + R.next() * 7), py = clamp(ay + (ay < WD / 2 ? -1 : 1) * (3 + R.next() * 9), WD / 2 - 16, WD / 2 + 16); animBall(px, py, 0.6, 0.5, 0); return { t: clock + dur * 0.92 + 0.6, px, py }; }
        if (follow === 'corner') { const py = ay + (ay < WD / 2 ? -1 : 1) * (6 + R.next() * 6); animBall(gx + dir * 2.5, py, 0.55, 1.2, 0); return { t: clock + dur * 0.92 + 0.55, px: gx, py }; }
        animBall(gkX, ay, 0.25, 0.05, 1.0); // у руках
        return { t: clock + dur * 0.92 + 0.25, px: gkX, py: ay, gk };
      }
      if (out === 'post') {
        const py = info.bar ? WD / 2 + side * R.next() * 2.5 : WD / 2 + side * G, az = info.bar ? 2.44 : 0.6 + R.next() * 1.6;
        animBall(gx, py, dur, arc, az);
        dive(py, az, 0.5, true);
        const rx = X(t.k, L - 5 - R.next() * 7), ry = clamp(py + side * (R.next() * 6) - side * 3, 2, WD - 2);
        animBall(rx, ry, 0.6, 0.6, 0);
        return { t: clock + dur + 0.6, px: rx, py: ry };
      }
      if (out === 'blocked') { // захисник на лінії удару — підкат або блок корпусом
        const bl = live(o).filter((y) => y.slot.role !== 'GK').sort((a, b) => Math.hypot(a.px - sx, a.py - sy) - Math.hypot(b.px - sx, b.py - sy))[0];
        const bx = bl ? clamp(bl.px, Math.min(sx, gx), Math.max(sx, gx)) : sx + dir * 2, by = bl ? bl.py : sy;
        if (bl) { act2(bl, Math.hypot(bl.px - sx, bl.py - sy) > 2 ? 'slide' : 'block', 0, 1); bl.px = sx + (bx - sx) * 0.9 + dir * 1.2; bl.py = sy + (by - sy) * 0.9; }
        animBall(sx + dir * 1.8, sy + (by - sy) * 0.3, 0.2, 0.15, 0.4);
        if (follow === 'corner') { const py = sy < WD / 2 ? 0.5 + R.next() * 8 : WD - 0.5 - R.next() * 8; animBall(gx + dir * 2, py, 0.9, 2, 0); return { t: clock + 1.1, px: gx, py }; }
        const rx = clamp(sx + dir * (2 + R.next() * 6), 1, L - 1), ry = clamp(sy + (R.next() - 0.5) * 14, 1, WD - 1);
        animBall(rx, ry, 0.55, 0.6, 0);
        return { t: clock + 0.75, px: rx, py: ry };
      }
      // повз ворота або над поперечиною
      const over = info.over != null ? info.over : R.chance(0.35);
      const py = over ? WD / 2 + side * R.next() * (G - 0.5) : WD / 2 + side * (G + 0.6 + R.next() * 4), az = over ? 2.7 + R.next() * 1.5 : 0.4 + R.next() * 2.2;
      animBall(gx + dir * 3, py, dur, arc + (over ? 0.5 : 0.3), az); animBall(gx + dir * 8, py + side * 1.5, 0.6, 0.3, 0);
      if (Math.abs(py - gkY) < 4.5 && R.chance(0.6)) dive(py, az, 0.5, true);
      return { t: clock + dur + 0.6, px: gx + dir * 8, py };
    }
    // ---------- стандарти на полі: кутовий, штрафний (стінка), пенальті ----------
    const airOf = (x) => x.p.attrs.hea + x.p.attrs.str / 2;
    /** Поставити стандарт: м'яч мертвий, гравці займають позиції (план), виконання — коли час вийде. */
    function spDead(kind, t, o2 = {}) {
      const o = sides[1 - t.k], sp = t.setp || {};
      const tk = ctx.taker ? ctx.taker(t, kind === 'corner' ? 'corner' : kind === 'fk' ? 'fk' : 'pen') : null;
      const plan = new Map(), P = (x, u, v, k = t.k) => { if (x && !plan.has(x)) plan.set(x, [X(k, clamp(u, 0.3, L - 0.3)), Y(k, clamp(v, 0.3, WD - 0.3))]); };
      const At = live(t).filter((x) => x.slot.role !== 'GK'), Df = live(o).filter((x) => x.slot.role !== 'GK');
      const gkO = live(o).find((x) => x.slot.role === 'GK');
      let bu, bv, delay;
      if (kind === 'corner') {
        const sd = o2.side ?? (ball.y < WD / 2 ? 0 : 1);
        bu = L - 0.3; bv = (t.k === 0 ? sd : 1 - sd) ? WD - 0.3 : 0.3; delay = o2.delay ?? 9 + R.int(5);
        const nr = bv > WD / 2 ? 1 : -1; // ближня стійка — з боку кутового
        P(tk, L - 0.4, bv + nr * 0.6);
        const box = At.filter((x) => x !== tk && (sp.cbUp !== false || x.slot.role !== 'CB')).sort((a, b) => airOf(b) - airOf(a)).slice(0, 5);
        const spots = [[L - 5.5, WD / 2 + nr * 3], [L - 10.5, WD / 2 - nr * 1], [L - 6.5, WD / 2 - nr * 4], [L - 4, WD / 2], [L - 9, WD / 2 + nr * 6]];
        box.forEach((x, i) => P(x, spots[i][0] + (R.next() - 0.5), spots[i][1] + (R.next() - 0.5)));
        At.filter((x) => !plan.has(x)).slice(0, 2).forEach((x, i) => P(x, L - 19, WD / 2 + (i ? 7 : -7)));
        // оборона: воротар на лінії, біля ближньої стійки, опіка кожного в штрафному
        if (gkO) plan.set(gkO, [X(t.k, L - 0.7), Y(t.k, WD / 2 + nr * 0.6)]);
        const order = Df.slice().sort((a, b) => airOf(b) - airOf(a));
        const near = order.pop(); if (near) plan.set(near, [X(t.k, L - 0.6), Y(t.k, WD / 2 + nr * 3.6)]);
        box.forEach((x) => { const d = order.shift(); if (d) { const [ax, ay] = plan.get(x); plan.set(d, [ax + (t.k === 0 ? 0.9 : -0.9), ay + (WD / 2 - ay) * 0.08]); } });
        order.slice(0, 2).forEach((d, i) => plan.set(d, [X(t.k, L - 17), Y(t.k, WD / 2 + (i ? 5 : -5))]));
      } else if (kind === 'fk') {
        bu = U(t, o2.at || { px: ball.x, py: ball.y }); bv = V(t, o2.at || { px: ball.x, py: ball.y }); delay = 11 + R.int(5);
        const d = Math.hypot(L - bu, WD / 2 - bv), ux = (L - bu) / d, uy = (WD / 2 - bv) / d;
        P(tk, bu - ux * 1.6, bv - uy * 1.6);
        const n = d < 20 ? 4 : d < 26 ? 3 : 2;
        const wall = Df.slice().sort((a, b) => (['CB', 'FB'].includes(a.slot.role) ? 1 : 0) - (['CB', 'FB'].includes(b.slot.role) ? 1 : 0)).slice(0, n);
        const cx = bu + ux * 9.15, cy = bv + uy * 9.15 + (bv < WD / 2 ? -0.5 : 0.5);
        wall.forEach((x, i) => { const off = (i - (n - 1) / 2) * 0.65; plan.set(x, [X(t.k, cx - uy * off), Y(t.k, cy + ux * off)]); });
        if (gkO) plan.set(gkO, [X(t.k, L - 0.7), Y(t.k, WD / 2 + (bv < WD / 2 ? 1.2 : -1.2))]);
        const box = At.filter((x) => x !== tk).sort((a, b) => airOf(b) - airOf(a)).slice(0, 4);
        box.forEach((x, i) => P(x, L - 15 - R.next(), WD / 2 + (i - 1.5) * 5));
        Df.filter((x) => !plan.has(x)).slice(0, 4).forEach((x, i) => plan.set(x, [X(t.k, L - 13.5), Y(t.k, WD / 2 + (i - 1.5) * 5 + 0.8)]));
      } else { // пенальті: усі за межами штрафного, виконавець біля точки, воротар на лінії
        bu = L - 11; bv = WD / 2; delay = 13 + R.int(4);
        P(tk, L - 13, WD / 2);
        if (gkO) plan.set(gkO, [X(t.k, L - 0.2), Y(t.k, WD / 2)]);
        [...At.filter((x) => x !== tk), ...Df].sort((a, b) => Math.abs(a.py - WD / 2) - Math.abs(b.py - WD / 2)).forEach((x, i) => { // уздовж лінії штрафного й за дугою
          const v = WD / 2 + (i % 2 ? 1 : -1) * (4 + Math.floor(i / 2) * 2.5);
          P(x, L - 17.8 - (Math.abs(v - WD / 2) < 9.5 ? 3 : 0) - (i % 3) * 0.6, clamp(v, 6, WD - 6));
        });
      }
      deadBall('sp', t, X(t.k, bu), Y(t.k, bv), delay);
      ball.restart.sp = { kind, plan, victim: o2.victim || null, taker: tk };
      return true;
    }
    /** Виконати стандарт: результат вирішує спільна логіка (js/match.js) у момент удару — коментар збігається з картинкою. */
    function takeSp(t, sp) {
      const o = sides[1 - t.k], bx = ball.x, by = ball.y;
      ball.restart = null; ball.dead = 0;
      if (sp.kind === 'pen') {
        const g = ctx.penalty(t, o, sp.victim && !sp.victim.out ? sp.victim : sp.taker);
        const info = ctx.lastShot ? ctx.lastShot() : null;
        const tk = (info && info.shooter) || sp.taker;
        if (!tk) return deadBall('gk', o, X(o.k, 5.5), WD / 2, 6);
        tk.px = bx - (t.k === 0 ? 1.2 : -1.2); tk.py = by;
        act2(tk, 'kick', 0, 1);
        const out = info ? info.out : g === t.k ? 'goal' : 'saved';
        const end = shotAnim(t, tk, out, false, info && info.follow, [bx, by], info || {});
        return afterShot(t, tk, { goal: g === t.k, out, follow: info && info.follow }, end);
      }
      const g = sp.kind === 'fk' ? ctx.freekick(t, o) : ctx.corner(t, o);
      const info = ctx.lastShot ? ctx.lastShot() : null;
      if (sp.kind === 'fk' && info && info.kind === 'freekick') { // прямий удар через стінку
        const tk = info.shooter; tk.px = bx - (t.k === 0 ? 0.8 : -0.8); tk.py = by;
        act2(tk, 'kick', 0, 1);
        const end = shotAnim(t, tk, info.out, false, info.follow, [bx, by], info);
        return afterShot(t, tk, { goal: g === t.k, out: info.out, follow: info.follow }, end);
      }
      if (sp.kind === 'fk' && !info) { const tk = sp.taker || live(t)[1]; tk.px = bx; tk.py = by; return give(tk, t); } // розіграли коротко
      // навіс (кутовий або штрафний): м'яч летить у штрафний, там — удар головою або винос
      const tk = (info && info.assister) || sp.taker;
      act2(tk, 'kick', 0, 0.8);
      vis.q = []; vis.x = bx; vis.y = by; vis.z = 0;
      const hd = info && info.shooter && t.onPitch.includes(info.shooter) ? info.shooter : null;
      const keep = sp; // гравці тримають позиції, поки м'яч у повітрі
      if (hd && !hd.out) {
        const land = Math.hypot(hd.px - X(t.k, L), hd.py - WD / 2) < 22 ? [hd.px, hd.py] : [X(t.k, L - 8), WD / 2 + (R.next() - 0.5) * 8];
        hd.px = land[0]; hd.py = land[1];
        animBall(land[0], land[1], 1.1, 5, 2.1);
        deadBall('wait', t, bx, by, 1.6); ball.restart.sp = keep;
        later(1.0, () => {
          const head = info.kind === 'header' || info.kind === 'corner';
          act2(hd, head ? 'head' : 'kick', 0, 1);
          const end = shotAnim(t, hd, info.out, head, info.follow, [land[0], land[1]], info);
          afterShot(t, hd, { goal: g === t.k, out: info.out, follow: info.follow }, end);
        });
        return true;
      }
      // ніхто не пробив: захисник вибиває головою
      const spot = [X(t.k, L - 7 - R.next() * 4), WD / 2 + (R.next() - 0.5) * 10];
      const d = live(o).filter((y) => y.slot.role !== 'GK').sort((a, b) => Math.hypot(a.px - spot[0], a.py - spot[1]) - Math.hypot(b.px - spot[0], b.py - spot[1]))[0];
      if (d) { d.px = spot[0] + (t.k === 0 ? 0.6 : -0.6); d.py = spot[1]; later(1.0, () => act2(d, 'head', 0, 1)); note(t, 'crossClear', { a: tk, d }); }
      animBall(spot[0], spot[1], 1.1, 5, 2.1);
      const cx = X(t.k, L - 26 - R.next() * 12), cy = clamp(spot[1] + (R.next() - 0.5) * 30, 3, WD - 3);
      animBall(cx, cy, 1.2, 3, 0);
      ball.hold = null; ball.fl = { from: tk, to: null, tx: cx, ty: cy, t0: clock, t1: clock + 2.3, x0: bx, y0: by, res: 'loose', team: o, kind: 'long' };
      return true;
    }
    function assistOf(t, x) { return lastPass && lastPass.team === t.k && lastPass.to === x && clock - lastPass.at < 6 && lastPass.from !== x ? lastPass.from : null; }
    function act(t, x) {
      if (pst && pst.k === t.k) {
        const age = clock - pst.c, u = U(t, x);
        if (!pst.noted && age < 9 && pst.u < 50 && u > 68) { pst.noted = true; note(t, 'counter', {}); }
        else if (age > 14 && u > 70 && R.chance(0.3)) note(t, 'pressure', {});
      }
      // груба помилка під тиском біля своїх воріт: м'яч — суперникові
      const nr0 = U(t, x) < 30 ? nearestOpp(t, x.px, x.py) : null;
      if (nr0 && nr0.d < 2.5 && R.chance(0.012 * (1 + (12 - (at(x, 'dec') + at(x, 'cnt', x.p.attrs.dec)) / 2) / 5) * (clock > 75 * 60 ? 1.25 : 1))) { // концентрація, утома наприкінці
        const o2 = sides[1 - t.k];
        note(o2, 'howler', { p: x }, true);
        nr0.y.px = x.px; nr0.y.py = x.py; give(nr0.y, o2); return;
      }
      const op = decide(t, x);
      if (x.slot.role === 'GK' && op.kind === 'long' && R.chance(0.12)) note(t, 'keeperLong', { gk: x });
      dbg('opt_' + op.kind);
      if (op.kind === 'shot') {
        dbg('shotDist', Math.hypot(L - U(t, x), V(t, x) - WD / 2));
      }
      const o = sides[1 - t.k];
      if (op.kind === 'shot') {
        const as = assistOf(t, x);
        const kind = as && lastPass.kind === 'through' ? 'through' : as && U(t, x) > L - 16 ? 'through' : 'solo';
        return shoot(t, x, op, kind, kind === 'solo' ? null : as);
      }
      if (op.kind === 'carry') {
        x.carry = { tx: op.tx, ty: op.ty, pS: op.pS, dare: op.dare }; // dare — свідомо йде на захисника
        x.decAt = clock + 1 + R.next();
        return;
      }
      if (op.kind === 'clear') {
        perf(t, x).passes = (perf(t, x).passes || 0) + 1;
        act2(x, 'kick', 0, 1);
        ball.hold = null;
        const tx = X(t.k, 50 + R.next() * 20), ty = clamp(x.py + (R.next() - 0.5) * 40, 2, WD - 2);
        ball.fl = { from: x, to: null, tx, ty, t0: clock, t1: clock + 2, x0: x.px, y0: x.py, res: 'loose', team: t, kind: 'long' };
        return;
      }
      if (op.kind === 'cross') {
        const pf = perf(t, x); pf.passes = (pf.passes || 0) + 1;
        const target = op.y, defs = live(o).filter((d) => d.slot.role !== 'GK' && Math.hypot(d.px - target.px, d.py - target.py) < 5);
        vis.x = x.px; vis.y = x.py; vis.q = []; animBall(target.px, target.py, 0.9, 5.5, 2.1); act2(x, 'kick', 0, 0.7); // навіс по дузі
        const gk = live(o).find((d) => d.slot.role === 'GK');
        const claim = gk ? 0.12 + (at(gk, 'aer') - 10) * 0.012 : 0;
        const claimed = R.chance(claim);
        if (!R.chance(op.pS / 0.7) || claimed) { // воротар забрав або подача невдала
          if (claimed && gk) note(t, 'crossFail', { a: x, gk });
          if (R.chance(0.1)) return spDead('corner', t, { side: target.py < WD / 2 ? 0 : 1, delay: 8 + R.int(4) });
          ball.x = target.px; ball.y = target.py; return deadBall('gk', o, X(o.k, 6), WD / 2, 5);
        }
        // боротьба в повітрі
        const air = (q) => at(q, 'hea') * 0.65 + at(q, 'jum', q.p.attrs.hea) * 0.35 + at(q, 'str') * 0.3 + at(q, 'bra') * 0.2; // гра головою й стрибок
        const atk = air(target);
        const def = defs.reduce((m, d) => Math.max(m, air(d)), 0);
        const win = sig(0.22 * (atk - def) + (defs.length ? -0.55 - 0.25 * (defs.length - 1) : 1.2)); // у штрафному захисники першими на м'ячі частіше
        if (R.chance(win)) {
          perf(t, x).passOk = (perf(t, x).passOk || 0) + 1;
          const q = shotQ(t, target, U(t, target), V(t, target), defs.length ? 1.5 : 4, true);
          return shoot(t, target, { q }, 'header', x);
        }
        if (defs[0]) note(t, 'crossClear', { a: x, d: defs[0] });
        if (R.chance(0.14)) return spDead('corner', t, { side: target.py < WD / 2 ? 0 : 1, delay: 8 + R.int(4) });
        ball.x = X(t.k, L - 22); ball.y = WD / 2 + (R.next() - 0.5) * 30; ball.hold = null; return loose();
      }
      // передача: офсайд перевіряємо в момент удару по м'ячу
      const trap = TI(sides[1 - t.k]).offside;
      const offside = U(t, op.y) > offLine(t) + (trap ? -0.6 : 0.3) && U(t, op.y) > L / 2;
      startPass(t, x, op);
      ball.fl.offside = offside && (op.kind !== 'pass' || R.chance(0.6));
    }

    // ---------- відбір і фоли ----------
    function duel(t, x) {
      const o = sides[1 - t.k];
      const L1 = live(o).filter((y) => y.slot.role !== 'GK' && Math.hypot(y.px - x.px, y.py - x.py) < 2.1);
      if (!L1.length) return false;
      const gxo = X(t.k, L); // ворота, які атакує t
      const ready = L1.filter((z) => !(z.cool > clock));
      // захисник між м'ячем і воротами — обов'язкова боротьба; той, хто наздоганяє, — іноді
      const y = ready.find((z) => Math.abs(z.px - gxo) < Math.abs(x.px - gxo)) || ready[0];
      if (!y) return false;
      const tm = ctx.team(o);
      const facing = Math.abs(y.px - gxo) < Math.abs(x.px - gxo);
      if (!facing && !R.chance(0.1)) return false;
      const hard0 = o.oppi && o.oppi.tackle === 'hard' ? 1 : o.oppi && o.oppi.tackle === 'soft' ? -1 : 0;
      // захисник не кидається у відбір щоразу, коли поруч: здебільшого стримує, перекриває шлях і чекає помилки
      const uD = U(t, x), danger = uD > L - 26 && Math.abs(V(t, x) - WD / 2) < 24; // біля своїх воріт захисники рішучіші
      const nReady = ready.filter((z) => Math.hypot(z.px - x.px, z.py - x.py) < 2.1).length;
      const pTry = clamp(0.035 * (1 + (at(y, 'agg', y.p.attrs.tac) - 10) * 0.06) * (hard0 > 0 ? 1.35 : hard0 < 0 ? 0.7 : 1) * ((PI(y).tackle || 0) > 0 ? 1.3 : (PI(y).tackle || 0) < 0 ? 0.7 : 1)
        * (y.p.traits && y.p.traits.includes('tackler') ? 1.2 : 1) * (danger ? 1.8 : uD < 35 ? 0.12 : uD < 62 ? 0.4 : 1) /* поки суперник далеко від воріт, його здебільшого стримують */ * (x.carry ? 1.25 : 1), 0.004, 0.3);
      const pAny = 1 - Math.pow(1 - pTry, Math.min(3, nReady)); // кілька суперників поруч — хтось та й піде у відбір
      // гравець веде м'яч прямо на захисника — це спроба обведення, боротьби не уникнути
      const dy0 = Math.hypot(y.px - x.px, y.py - x.py), dc0 = x.carry ? Math.hypot(x.carry.tx - x.px, x.carry.ty - x.py) || 1 : 1;
      const takeOn = x.carry && dy0 < 1.7 && ((x.carry.tx - x.px) * (y.px - x.px) + (x.carry.ty - x.py) * (y.py - x.py)) / (dc0 * (dy0 || 1)) > 0.6;
      if (!takeOn && !R.chance(pAny)) return false;
      y.cool = clock + 3.5;
      dbg('duel');
      const tacE = (at(y, 'tac') + at(y, 'str') * 0.25 + at(y, 'pos') * 0.2) * (tm.def || 1);
      const driE = at(x, 'dri') + at(x, 'str') * 0.25 + at(x, 'tec', x.p.attrs.dri) * 0.2;
      const hard = o.oppi && o.oppi.tackle === 'hard' ? 1 : o.oppi && o.oppi.tackle === 'soft' ? -1 : 0;
      const cover = live(o).filter((z) => z !== y && z.slot.role !== 'GK' && Math.hypot(z.px - x.px, z.py - x.py) < 7).length; // підстраховка партнерів
      const piT = PI(y).tackle || 0;
      // кожен наступний обіграний поспіль дається важче: команда вже підтягнулась, гравець втрачає швидкість і рівновагу
      const pWin = clamp(0.52 + 0.028 * (tacE - driE) + 0.05 * hard + 0.09 * Math.min(3, cover) + 0.035 * piT + 0.08 * Math.min(3, x._beat || 0) - (x.carry ? 0 : 0.1), 0.15, 0.92); // хто стоїть з м'ячем і прикриває його корпусом — у того відібрати важче
      const won = R.chance(pWin);
      if (won && R.chance(0.15)) act2(y, 'slide', 0, 1);
      const pf = perf(o, y);
      const foulP = 0.36 * (piT > 0 ? 1.4 : piT < 0 ? 0.6 : 1) * (TI(o).discipline > 0 ? 1.15 : TI(o).discipline < 0 ? 0.85 : 1) * (hard > 0 ? 1.45 : hard < 0 ? 0.65 : 1) * (tm.cards || 1) * (ctx.derby ? 1.25 : 1)
        * (((FM.VARIANTS[y.slot.role] || {})[y.slot.variant] || {}).cards || 1) * (y.p.traits && y.p.traits.includes('tackler') ? 1.25 : 1) * (won ? 0.6 : 1.5) * (y.yellow ? 0.35 : 1);
      const uA = U(t, x), inBox = uA > L - 16.5 && Math.abs(V(t, x) - WD / 2) < 20.16;
      if (R.chance(foulP * (inBox ? 0.045 : uA > L - 30 ? 0.6 : 1))) { // біля своїх воріт захисники обережніші
        dbg('foul');
        act2(y, 'slide', 0, 1); act2(x, 'fall', 0, 1);
        ctx.foul(o, y, t, x);
        if (x.out) return true;
        const u = U(t, x), v = V(t, x);
        if (u > L - 16.5 && Math.abs(v - WD / 2) < 20.16) {
          if (!R.chance(Math.min(1, 0.55 + 0.4 * (ctx.refK ? ctx.refK() : 1)))) { give(x, t); return true; } // арбітр не побачив — гра триває
          return spDead('pen', t, { victim: x });
        }
        if (Math.hypot(L - u, v - WD / 2) < 27 && R.chance(0.4)) return spDead('fk', t, { at: { px: x.px, py: x.py } }); // штрафний у зоні удару — зі стінкою
        deadBall('fk', t, x.px, x.py, 6 + R.int(5));
        return true;
      }
      pf.tackles = (pf.tackles || 0) + (won ? 1 : 0);
      pf.duels = (pf.duels || 0) + 1; perf(t, x).duels = (perf(t, x).duels || 0) + 1;
      if (won) {
        const r = R.next();
        if (r < 0.14) return deadBall('throw', t, x.px, x.py < WD / 2 ? 0.5 : WD - 0.5, 4 + R.int(5)), true; // вибив у аут
        if (r < 0.26) { ball.hold = null; ball.x = clamp(x.px + (R.next() - 0.5) * 10, 1, L - 1); ball.y = clamp(x.py + (R.next() - 0.5) * 10, 1, WD - 1); loose(); return true; }
        if (U(o, y) < 38) note(o, 'tackle', { d: y, p: x });
        give(y, o); return true;
      }
      if (!x.carry) return false; // встояв з м'ячем, прикрив корпусом — це ще не обведення
      perf(t, x).dribbles = (perf(t, x).dribbles || 0) + 1;
      x._beat = (x._beat || 0) + 1; dbg('beat' + Math.min(3, x._beat));
      if (U(t, x) > 62) note(t, 'beat', { p: x, d: y });
      y.cool = clock + 3; // обіграний захисник не одразу оговтається
      // обіграв: короткий ривок уперед
      const fwd = t.k === 0 ? 2.5 : -2.5; x.px = clamp(x.px + fwd, 0.5, L - 0.5);
      return false;
    }
    /** Після стандарту (його розігрує класичний рушій): g — хто забив (k) або null. Гол — розіграш з центру, інакше — від воріт. */
    function after(g, t, o) {
      if (g != null) { recordReplay(); const c = sides[1 - g]; deadBall('kick', c, L / 2, WD / 2, 25 + R.int(10)); }
      else deadBall('gk', o, X(o.k, 5.5), WD / 2, 8);
      return true;
    }

    // ---------- такт ----------
    function tick() {
      clock += DT;
      ctx.setSec(Math.floor(clock % 60));
      acts = [];
      for (let i = 0; i < sched.length;) { if (sched[i].at <= clock + 1e-6) { const job = sched.splice(i, 1)[0]; job.fn(); } else i++; }
      if (celeb && clock > celeb.until) celeb = null;
      if (ball.restart && ball.restart.kind === 'wait' && !ball.dead) ball.restart = null;
      if (ball.dead > 0) {
        dbg('deadT', DT);
        ball.dead -= DT; moveAll();
        if (ball.dead <= 0 && ball.restart) restart();
        return;
      }
      if (ball.restart && ball.restart.kind === 'wait') return moveAll(); // чекаємо удару після навісу
      if (ball.fl) {
        const f = ball.fl, k = clamp((clock - f.t0) / (f.t1 - f.t0), 0, 1);
        ball.x = f.x0 + (f.tx - f.x0) * k; ball.y = f.y0 + (f.ty - f.y0) * k;
        possT[f.team.k]++;
        moveAll();
        if (clock >= f.t1) land();
        return;
      }
      if (ball.loose) {
        moveAll();
        if (clock >= ball.loose.at) {
          const w = ball.loose.win; const t = sides.find((s) => s.onPitch.includes(w)); if (w.out) return loose();
          if (dist(w, ball) > 2 && clock < ball.loose.at + 3) return; // ще біжить до м'яча
          if (dist(w, ball) > 2) return loose(); // хтось інший устиг ближче — перерахувати
          w.px = ball.x; w.py = ball.y; give(w, t);
        }
        return;
      }
      const x = ball.hold;
      if (!x || x.out) { loose(); return; }
      const t = sides[ball.team];
      possT[t.k]++;
      moveAll();
      // ведення
      if (x.carry) {
        const gx = X(sides[1 - t.k].k, 0); // ворота суперника
        const wall = live(sides[1 - t.k]).some((y) => y.slot.role !== 'GK' && Math.hypot(y.px - x.px, y.py - x.py) < 1.6 && Math.abs(y.px - gx) < Math.abs(x.px - gx));
        moveTo(x, x.carry.tx, x.carry.ty, vmax(x) * (wall ? 0.25 : 0.78));
        if (Math.hypot(x.px - x.carry.tx, x.py - x.carry.ty) < 0.5) x.carry = null;
      }
      ball.x = x.px; ball.y = x.py;
      // захисник вийшов назустріч: гравець бачить це й переоцінює (пас, а не вбігати в нього), якщо не йшов на обведення свідомо
      if (x.carry && !x.carry.dare && nearestOpp(t, x.px, x.py).d < 3) { x.carry = null; x.decAt = Math.min(x.decAt, clock); }
      if (duel(t, x)) return;
      if (x.decAt > clock + 1.2 && nearestOpp(t, x.px, x.py).d < 2) x.decAt = clock + 1.2; // під тиском — рішення швидше
      if (clock >= x.decAt) { x.carry = null; act(t, x); }
    }

    function snap() {
      const pos = [];
      for (const t of sides) for (const x of live(t)) pos.push(x.p.id, Math.round(x.px / L * 1000) / 10, Math.round(x.py / WD * 1000) / 10, t.k);
      const f = { c: clock, bx: Math.round(vis.x / L * 1000) / 10, by: Math.round(vis.y / WD * 1000) / 10, bz: Math.round(vis.z * 10) / 10, h: ball.hold && !vis.q.length ? ball.hold.p.id : null, pos };
      if (acts.length) f.a = acts;
      // м'яч летить (удар, навіс, сейв): проміжні точки між кадрами — для точної дуги
      const bs = [];
      for (let i = 1; i <= 4; i++) { const p = visAt(clock - DT + (DT * i) / 5); if (!p) { bs.length = 0; break; } bs.push(Math.round(p[0] / L * 1000) / 10, Math.round(p[1] / WD * 1000) / 10, Math.round(p[2] * 10) / 10); }
      if (bs.length) f.bs = bs;
      return f;
    }
    function recordReplay() { pendingReplay = clock + 2; }

    /**
     * Одна хвилина гри. period — номер тайму (0, 1; 2, 3 — додатковий час), якщо з цієї хвилини тайм починається:
     * тоді розстановка й удар з центру. Компенсований час (45+1, 90+1) — це не новий тайм. Повертає частку володіння господарів.
     */
    function minute(m, period = m === 1 ? 0 : null) {
      for (const t of sides) { anchors(t); for (const x of live(t)) { x._m = ctx.mul(x); if (FM.attrs && !x._xa) { x._xa = {}; for (const k of XA) x._xa[k] = FM.attrs.attr(x.p, k); } } }
      if (period != null) {
        const t = period % 2 === 0 ? H : A;
        for (const s of sides) for (const x of live(s)) { const p = base(s, x, false, L / 2, WD / 2); x.px = s.k === 0 ? Math.min(p[0], L / 2 - 1) : Math.max(p[0], L / 2 + 1); x.py = p[1]; x.run = null; x.carry = null; }
        ball.x = L / 2; ball.y = WD / 2; deadBall('kick', t, L / 2, WD / 2, 0.5);
        clock = Math.max(clock, [0, 45, 90, 105][period] * 60);
        kicked = true;
      }
      frames = [];
      possT[0] = possT[1] = 0;
      for (let i = 0; i < TPM; i++) {
        tick();
        updVis();
        const f = snap();
        frames.push(f); recent.push(f); if (recent.length > 40) recent.shift();
        if (pendingReplay != null && clock >= pendingReplay) { replays.push(recent.slice(-30)); pendingReplay = null; }
      }
      const tot = possT[0] + possT[1];
      return tot ? possT[0] / tot : 0.5;
    }
    /**
     * Кадри удару серії пенальті (7 с гри): розбіг, удар, кидок воротаря, м'яч у сітці чи відбитий; решта — двома рядами на середній лінії.
     * Усі б'ють в одні ворота. out — 'goal' | 'saved' | 'post' | 'wide'. У кадрі who — хто б'є (підпис над гравцем).
     */
    const PEN = { N: 14, HIT: 2.77, FLY: 0.55 }; // кадрів, секунда удару, скільки летить м'яч
    function penFrames(x, gk, out) {
      const sx = L - 11, sy = WD / 2, side = R.chance(0.5) ? -1 : 1, row = [0, 0];
      for (const t of sides) for (const y of live(t)) if (y !== x && y !== gk) { y.px = L / 2; y.py = sy + (t.k ? 1 : -1) * (3 + row[t.k]++ * 2.9); }
      const tz = out === 'post' ? 0.5 + R.next() * 1.4 : out === 'wide' ? 0.8 + R.next() * 2.4 : 0.25 + R.next() * 1.6;
      const ty = sy + side * (out === 'wide' ? G + 0.6 + R.next() * 1.6 : out === 'post' ? G : out === 'saved' ? 1.3 + R.next() * 1.6 : 1.7 + R.next() * 1.6);
      const read = out === 'saved' || R.chance(0.4); // воротар угадав кут?
      const gy = sy + (read ? 1 : -1) * side * Math.max(0.4, Math.abs(ty - sy) - (out === 'saved' ? 0.7 : 1.4)), bounce = 3 + R.next() * 5;
      /** Де м'яч через s секунд після удару: [уздовж, упоперек, висота]. */
      const way = (s) => {
        if (s <= 0) return [sx, sy, 0];
        const end = out === 'saved' ? L - 0.9 : out === 'goal' ? L + 1.3 : L, k = s / PEN.FLY;
        if (k <= 1) return [sx + (end - sx) * k, sy + (ty - sy) * k, tz * k + 0.9 * k * (1 - k)];
        const q = Math.min(1, (s - PEN.FLY) / 0.7), drop = tz * (1 - q * q);
        if (out === 'goal') return [end + 0.4 * q, ty, drop];
        if (out === 'wide') return [end + 5 * q, ty + side * 1.6 * q, drop];
        return [end - bounce * q, ty + side * (out === 'saved' ? 3 : -2) * q, drop + 1.6 * q * (1 - q)]; // відбив воротар або стійка
      };
      const pc = (p) => [Math.round(p[0] / L * 1000) / 10, Math.round(p[1] / WD * 1000) / 10, Math.round(p[2] * 10) / 10];
      frames = []; vis.q = []; visHist.length = 0; ball.hold = null;
      for (let i = 0; i < PEN.N; i++) {
        const at = i * DT, s = at - PEN.HIT, run = clamp((at - 1.3) / (PEN.HIT - 1.3), 0, 1), w = way(s);
        x.px = sx - 3.6 + 3.2 * run; x.py = sy - 1.1 * (1 - run);
        if (s > 1.2 && out === 'goal') { x.px -= (s - 1.2) * 2.4; x.py += side * (s - 1.2) * 1.5; } // забив — біжить до своїх
        if (gk) { gk.px = L - 0.5; gk.py = s < 0.2 ? sy + (i % 2 ? 0.35 : -0.35) * (i < 5 ? 1 : 0) : gy; }
        [vis.x, vis.y, vis.z] = w; ball.x = w[0]; ball.y = w[1];
        acts = [];
        if (i === 6) act2(x, 'kick', 0, 1);
        if (i === 7 && gk) act2(gk, 'dive', sy - gy, tz);
        if (i === 9 && out === 'goal') act2(x, 'celebrate', 0, 1);
        const f = snap();
        f.who = x.p.id;
        if (s > 0) { f.bs = []; for (let j = 1; j <= 4; j++) f.bs.push(...pc(way(s - DT + (DT * j) / 5))); }
        frames.push(f);
      }
    }
    return {
      minute, penFrames,
      get penAt() { return PEN.HIT + PEN.FLY; }, // секунда кадрів серії, коли все вирішилося
      get frames() { return frames; },
      replays,
      get clock() { return clock; },
      get kicked() { return kicked; },
      DT,
    };
  }

  FM.sim = { create, threat, xg0, DT, PITCH: [L, WD] };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
