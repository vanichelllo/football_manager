// Емоції гри: що на кону перед матчем, ювілеї й перші голи, дострокове чемпіонство чи виліт, серії.
// Лише розрахунки (без DOM): показ — у js/app.js.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});

  const plural = (n, one, few, many) => {
    const k = Math.abs(n) % 100, d = k % 10;
    return k >= 11 && k <= 14 ? many : d === 1 ? one : d >= 2 && d <= 4 ? few : many;
  };
  const pts = (n) => `${n} ${plural(n, 'очко', 'очки', 'очок')}`;
  /** Скільки матчів ліги клубу ще не зіграно. */
  const remaining = (S, id) => S.fixtures.filter((f) => !f.s && (f.h === id || f.a === id)).length;
  /** Межі зон ліги: скільки вилітає, скільки підвищується напряму, місця в Лізі чемпіонів. */
  function zones(S, leagueId) {
    const z = (FM.season.ZONES || {})[leagueId] || {};
    return { rel: z.rel || 0, promo: z.po ? z.promo - 1 : z.promo || 0, ucl: z.ucl || 0 };
  }

  /**
   * Математика таблиці: champion — титул гарантовано, promoted — пряме підвищення гарантовано,
   * relegated — виліт неминучий. extra — гіпотетичні очки зараз (наприклад, +3 за перемогу в цьому турі).
   */
  function clinch(S, W, clubId, extra = null) {
    const lg = W.club(clubId).league, t = FM.season.table(S, W, lg).map((r) => ({ ...r, rem: remaining(S, r.id) }));
    if (extra) for (const [id, add, played] of extra) { const r = t.find((x) => x.id === id); if (r) { r.pts += add; r.rem -= played; } }
    const me = t.find((r) => r.id === clubId), others = t.filter((r) => r !== me), z = zones(S, lg), size = t.length;
    const maxOf = (r) => r.pts + 3 * r.rem;
    const champion = !!t.length && others.every((r) => maxOf(r) < me.pts);
    const below = others.filter((r) => maxOf(r) < me.pts).length; // ці вже не наздоженуть
    const promoted = z.promo > 0 && below >= size - z.promo;
    const above = others.filter((r) => r.pts > maxOf(me)).length; // ці вже недосяжні
    const relegated = z.rel > 0 && above >= size - z.rel;
    const safe = z.rel > 0 && below >= z.rel;
    return { champion, promoted, relegated, safe, rem: me.rem, table: t };
  }

  /** Серія клубу в лізі (від останнього матчу): { unbeaten, wins, losses, winless }. */
  function streak(S, clubId) {
    const res = S.fixtures.filter((f) => f.s && (f.h === clubId || f.a === clubId)).sort((a, b) => a.w - b.w || (a.mid ? 0 : 1) - (b.mid ? 0 : 1))
      .map((f) => { const [g1, g2] = f.h === clubId ? f.s : [f.s[1], f.s[0]]; return g1 > g2 ? 'W' : g1 < g2 ? 'L' : 'D'; });
    const run = (ok) => { let n = 0; for (let i = res.length - 1; i >= 0 && ok(res[i]); i--) n++; return n; };
    return { unbeaten: run((r) => r !== 'L'), wins: run((r) => r === 'W'), losses: run((r) => r === 'L'), winless: run((r) => r !== 'W'), played: res.length };
  }

  /** Ігри й голи гравця в чемпіонаті за клуб: минулі сезони (історія кар'єри) + поточний. */
  function clubTotals(S, p, clubId) {
    let apps = 0, goals = 0;
    for (const e of p.career || []) if (e[1] === clubId && e[0] !== S.year) { apps += e[2] || 0; goals += e[3] || 0; }
    const st = S.ps && S.ps[p.id];
    if (st && p.club === clubId) { apps += st[0] || 0; goals += st[1] || 0; }
    return { apps, goals };
  }
  const APPS_MS = [50, 100, 150, 200, 250, 300, 350, 400, 500];
  const GOALS_MS = [25, 50, 75, 100, 150, 200];

  /**
   * Що на кону в матчі клубу. ev — подія з календаря клубу: { kind: league|mid|cup|friendly, f?, pend?, opp, home }.
   * Повертає до 4 пунктів { icon, text, w } — найважливіші спершу. name(p) — ім'я гравця, club(c) — назва клубу.
   */
  function stakes(W, S, state, ev, name, club, known = () => true) {
    if (!ev || ev.kind === 'friendly') return [];
    const me = state.clubId, opp = ev.opp, out = [];
    const add = (w, icon, text) => out.push({ w, icon, text });
    const oppName = club(W.club(opp));
    if (ev.kind === 'league' || ev.kind === 'mid') {
      const lg = W.club(me).league, t = FM.season.table(S, W, lg), size = t.length, z = zones(S, lg);
      const pos = t.findIndex((r) => r.id === me) + 1, row = t[pos - 1], oPos = t.findIndex((r) => r.id === opp) + 1, oRow = t[oPos - 1];
      const rem = remaining(S, me);
      // дострокове чемпіонство: перемога (або навіть нічия) гарантує титул
      if (!clinch(S, W, me).champion) {
        if (clinch(S, W, me, [[me, 1, 1], [opp, 1, 1]]).champion) add(100, '🏆', 'Навіть нічия гарантує чемпіонство!');
        else if (clinch(S, W, me, [[me, 3, 1], [opp, 0, 1]]).champion) add(98, '🏆', 'Перемога — і ви чемпіони достроково!');
      }
      if (z.promo && !clinch(S, W, me).promoted && clinch(S, W, me, [[me, 3, 1], [opp, 0, 1]]).promoted) add(96, '⬆️', 'Перемога гарантує підвищення в класі!');
      if (z.rel && !clinch(S, W, me).safe && clinch(S, W, me, [[me, 3, 1], [opp, 0, 1]]).safe) add(90, '🛟', 'Перемога гарантує збереження прописки.');
      if (z.rel && clinch(S, W, me, [[me, 0, 1], [opp, 3, 1]]).relegated && !clinch(S, W, me).relegated) add(99, '⚠️', 'Поразка — і виліт стане неминучим.');
      if (rem <= 12 && row) {
        const lead = t[0], second = t[1];
        if (pos <= 3 && lead && second) {
          const gap = pos === 1 ? row.pts - second.pts : lead.pts - row.pts;
          if (gap <= 4 && oPos && oPos <= 3 && Math.abs(row.pts - oRow.pts) <= 4) add(85, '🔥', `Пряма гра за титул: ${pos}-е місце проти ${oPos}-го (${row.pts} : ${oRow.pts}).`);
          else if (gap <= 4) add(70, '🏁', pos === 1 ? `Гонка за титул: ви лідер, відрив — ${pts(gap)}, до фінішу ${rem} ${plural(rem, 'тур', 'тури', 'турів')}.` : `Гонка за титул: ${gap ? pts(gap) + ' до лідера' : 'рівно з лідером'}, до фінішу ${rem} ${plural(rem, 'тур', 'тури', 'турів')}.`);
        }
        if (z.rel) {
          const safeRow = t[size - z.rel - 1], gapSafe = safeRow ? row.pts - safeRow.pts : 0;
          const near = (p) => p > size - z.rel - 3;
          if (near(pos) && oPos && near(oPos)) add(84, '⚔️', `Шестиочковий матч за виживання: ${pos}-е проти ${oPos}-го.`);
          else if (near(pos)) add(68, '🛟', pos > size - z.rel ? `Зона вильоту: до безпечного місця — ${pts(Math.max(0, -gapSafe + 1))}.` : `Боротьба за виживання: над зоною вильоту лише ${pts(row.pts - (t[size - z.rel] || row).pts)}.`);
        }
        if (z.promo && pos <= z.promo + 2 && !(clinch(S, W, me).promoted)) add(66, '⬆️', pos <= z.promo ? `Ви в зоні підвищення (${pos}-е) — головне не випустити.` : `До зони підвищення — ${pts(t[z.promo - 1].pts - row.pts)}.`);
        if (z.ucl && Math.abs(pos - z.ucl) <= 1 && pos > 2) add(60, '⭐', pos <= z.ucl ? `Місце в Лізі чемпіонів (${pos}-е) під загрозою.` : `До зони Ліги чемпіонів — ${pts(t[z.ucl - 1].pts - row.pts)}.`);
      }
      // реванш за перше коло
      const prev = S.fixtures.find((f) => f.s && f !== ev.f && ((f.h === me && f.a === opp) || (f.h === opp && f.a === me)));
      if (prev) { const [g1, g2] = prev.h === me ? prev.s : [prev.s[1], prev.s[0]]; if (g1 < g2) add(g2 - g1 >= 2 ? 62 : 45, '😤', `Реванш: у першому колі — ${g1}:${g2}.`); }
      // останній матч сезону для ветеранів, які завершують кар'єру
      if (rem === 1) {
        const bye = (W.club(me).players || []).map((id) => W.player(id)).filter((p) => p && p.retiring === S.year);
        if (bye.length) add(80, '👋', `Прощальний матч: ${bye.map(name).join(', ')} ${bye.length > 1 ? 'завершують' : 'завершує'} кар'єру.`);
      }
    }
    if (ev.kind === 'cup' && ev.pend) {
      const p = ev.pend, r = p.round, nm = p.cup.name;
      if (r.size === 2) add(97, '🏆', `ФІНАЛ: ${nm}. Один матч до трофея!`);
      else if (r.size === 4) add(80, '🎟', `${nm}: півфінал — крок до фіналу.`);
      else if (r.size === 8) add(55, '🎟', `${nm}: чвертьфінал.`);
      if (p.leg === 1 && p.tie.legs[0]) {
        const L = p.tie.a === me ? p.tie.legs[0] : [p.tie.legs[0][1], p.tie.legs[0][0]], d = L[0] - L[1];
        add(88, '🧮', d > 0 ? `Перший матч — ${L.join(':')}. Перевага в ${d} ${plural(d, 'м’яч', 'м’ячі', 'м’ячів')}: не можна розслаблятися.`
          : d < 0 ? `Перший матч — ${L.join(':')}. Щоб пройти, потрібна перемога з різницею в ${-d} ${plural(-d, 'м’яч', 'м’ячі', 'м’ячів')} (а з різницею ${-d + 1} — без пенальті).`
            : `Перший матч — ${L.join(':')}. Усе вирішиться сьогодні.`);
      }
    }
    // серії
    const st = streak(S, me), os = streak(S, opp);
    if (st.wins >= 4) add(50, '📈', `${st.wins} ${plural(st.wins, 'перемога', 'перемоги', 'перемог')} поспіль у лізі.`);
    else if (st.unbeaten >= 6) add(48, '📈', `Серія без поразок у лізі: ${st.unbeaten} ${plural(st.unbeaten, 'матч', 'матчі', 'матчів')}.`);
    if (st.losses >= 3) add(75, '📉', `${st.losses} ${plural(st.losses, 'поразка', 'поразки', 'поразок')} поспіль — команді потрібна реакція.`);
    else if (st.winless >= 5) add(65, '📉', `${st.winless} ${plural(st.winless, 'матч', 'матчі', 'матчів')} без перемог.`);
    if (os.unbeaten >= 7) add(46, '🧱', `${oppName} не програє ${os.unbeaten} ${plural(os.unbeaten, 'матч', 'матчі', 'матчів')} поспіль.`);
    else if (os.losses >= 4) add(40, '🎯', `${oppName} програв ${os.losses} поспіль.`);
    // колишній клуб тренера
    if (state.coach && (state.coach.clubs || []).some((c) => c.id === opp && c.to != null)) add(58, '🔁', `Зустріч з колишнім клубом: ${oppName}.`);
    // ювілей на порозі
    for (const id of W.club(me).players || []) {
      const p = W.player(id); if (!p || p.injury || !known(p)) continue;
      const tt = clubTotals(S, p, me);
      if ((ev.kind === 'league' || ev.kind === 'mid') && APPS_MS.includes(tt.apps + 1) && tt.apps + 1 >= 100) add(35, '🎖', `${name(p)} може провести ${tt.apps + 1}-й матч у чемпіонаті за клуб.`);
      if (GOALS_MS.includes(tt.goals + 1) && tt.goals + 1 >= 50) add(34, '🎯', `${name(p)} — за гол до ${tt.goals + 1}-го за клуб.`);
    }
    return out.sort((a, b) => b.w - a.w).slice(0, 4);
  }

  /**
   * Ювілеї й особисті історії після матчу ліги (статистику вже записано): дебют, перший гол, хет-трик,
   * N-й матч і N-й гол за клуб. known(p) — чи відома вся історія гравця в клубі (інакше лише хет-трик і прощання).
   * Повертає [{ icon, text, pid }].
   */
  function milestones(W, S, clubId, m, myK, name, known = () => true) {
    const out = [];
    for (const r of m.ratings || []) {
      if (r.team !== myK || !r.player || r.player.club !== clubId) continue;
      const p = r.player, tt = clubTotals(S, p, clubId), g = r.goals || 0, kn = known(p);
      if (!kn) { /* історія до старту кар'єри невідома */ } else if (tt.apps === 1) out.push({ icon: p.youth ? '🎓' : '✨', pid: p.id, text: p.youth ? `Дебют вихованця академії: ${name(p)} вперше зіграв за основу.` : `${name(p)} дебютував за клуб у чемпіонаті.` });
      else if (kn && APPS_MS.includes(tt.apps)) out.push({ icon: '🎖', pid: p.id, text: `${name(p)} провів ${tt.apps}-й матч у чемпіонаті за клуб.` });
      if (g > 0) {
        const before = tt.goals - g;
        if (!kn) { /* див. вище */ } else if (before === 0) out.push({ icon: p.youth ? '🎓' : '⚽', pid: p.id, text: p.youth ? `Вихованець академії ${name(p)} забив перший гол за основу!` : `Перший гол за клуб: ${name(p)}.` });
        if (kn) for (const ms of GOALS_MS) if (before < ms && tt.goals >= ms) out.push({ icon: '🎯', pid: p.id, text: `${name(p)}: ${ms} голів за клуб!` });
        if (g >= 3) out.push({ icon: '🎩', pid: p.id, text: `Хет-трик: ${name(p)}${g > 3 ? ` — ${g} ${plural(g, 'гол', 'голи', 'голів')}` : ''}!` });
      }
      if (p.retiring === S.year && remaining(S, clubId) === 0) out.push({ icon: '👋', pid: p.id, text: g ? `${name(p)} забив у своєму останньому матчі — стадіон аплодує стоячи.` : `Прощальний матч: ${name(p)}. Стадіон аплодує стоячи.` });
    }
    return out;
  }

  /**
   * Ветерани оголошують завершення кар'єри (за кілька турів до фінішу): те саме правило, що й у кінці сезону
   * (js/develop.js), але рішення ухвалюють наперед, щоб матч став прощальним. Повертає тих, хто йде.
   */
  function announceRetirements(W, S, clubId, R) {
    const out = [];
    for (const id of W.club(clubId).players || []) {
      const p = W.player(id);
      if (!p || p.retiring === S.year || p.retireNo === S.year) continue;
      const age = (W.age(p) ?? 24) + 1;
      let prob = age >= 39 ? 1 : age >= 34 ? (age - 33) * 0.22 : 0;
      if (age >= 32 && p.ca < 90) prob += 0.2;
      if (prob <= 0) continue;
      if (R.chance(prob)) { p.retiring = S.year; out.push(p); } else p.retireNo = S.year;
    }
    return out;
  }

  FM.drama = { stakes, milestones, clinch, streak, clubTotals, remaining, announceRetirements, APPS_MS, GOALS_MS };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
