// Фінанси клубів і правління: доходи (телеправа, спонсори, квитки, призові), витрати (зарплати),
// фонд зарплат, очікування на сезон, довіра, звільнення, репутація тренера, пропозиції роботи.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const r2 = (x) => Math.round(x * 100) / 100;
  const r4 = (x) => Math.round(x * 10000) / 10000; // малі клуби: тижневі суми — тисячі євро
  const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));

  // ---------------- Репутація тренера ----------------
  // Шкала відповідає рівню клубів: клуб рівня L довірять тренерові з репутацією близько L − 60.
  // Чим гучніший успіх, тим вище над своїм клубом він піднімає: small — преса, місії, «тренер місяця»;
  // season — виконана ціль сезону; big — трофеї. Середняком сотню репутації не набрати.
  const REP_ROOM = { small: 8, season: 20, big: 45 };
  const merit = (b) => clamp((b.lvl ?? 100) - 60, 10, 100);
  /** Змінити репутацію. Повертає, наскільки вона справді змінилася. */
  function addRep(state, d, kind = 'small') {
    const b = state.board;
    if (!b) return 0;
    const was = b.rep || 0;
    if (d > 0) d *= clamp((merit(b) + REP_ROOM[kind] - was) / 15, kind === 'big' ? 0.15 : 0, 1);
    b.rep = Math.round(clamp(was + d) * 10) / 10;
    return Math.round((b.rep - was) * 10) / 10;
  }

  /** Базовий тижневий дохід клубу (млн €): зарплати на старті × 1,12 — клуб трохи в плюсі, якщо не роздувати витрати. */
  function initClubs(W) {
    for (const c of W.clubs.values()) {
      if (c.income0 != null) continue;
      const bill = FM.market.wageBill(W, c.id);
      c.income0 = r4(Math.max(0.005, (bill * 1.12) / 1000));
      c.wageBudget = Math.round(bill * 1.06);
    }
  }

  const TARGETS = {
    title: { label: 'Виграти чемпіонат' },
    ucl: { label: 'Потрапити в Лігу чемпіонів' },
    europe: { label: 'Потрапити в єврокубки' },
    tophalf: { label: 'Фінішувати у верхній половині' },
    survive: { label: 'Зберегти місце в лізі' },
    promotion: { label: 'Вийти до вищої ліги' },
    midtable: { label: 'Не опинитися внизу таблиці' },
  };

  /** Ціль на сезон за силою складу: { kind, pos } — pos — найгірше місце, з яким ціль виконано. */
  function target(W, clubId) {
    const c = W.club(clubId);
    const ranked = W.clubsOf(c.league).map((x) => ({ id: x.id, lvl: W.clubLevel(x.id) })).sort((a, b) => b.lvl - a.lvl);
    const r = ranked.findIndex((x) => x.id === clubId) + 1;
    const n = ranked.length;
    const Z = FM.season.ZONES[c.league] || {};
    if (Z.promo) { // другий дивізіон: підвищення
      if (r <= Z.promo + 1) return { kind: 'promotion', pos: Z.promo, rank: r };
      if (r <= Math.ceil(n / 2) + 1) return { kind: 'tophalf', pos: Math.ceil(n / 2), rank: r };
      return { kind: 'midtable', pos: n - 3, rank: r };
    }
    const z = [Z.ucl || 1, Z.uel || 3, Z.rel || 3];
    if (r === 1) return { kind: 'title', pos: 1, rank: r };
    if (r <= z[0]) return { kind: 'ucl', pos: z[0], rank: r };
    if (r <= z[1] + 1) return { kind: 'europe', pos: z[1], rank: r };
    if (r <= Math.ceil(n / 2) + 1) return { kind: 'tophalf', pos: Math.ceil(n / 2), rank: r };
    return { kind: 'survive', pos: n - (z[2] || 3), rank: r };
  }

  function initSeason(W, state) {
    initClubs(W);
    const b = (state.board = state.board || { conf: 60, rep: null, seasons: 0 });
    if (b.rep == null) b.rep = Math.round(Math.min(80, Math.max(20, (W.clubLevel(state.clubId) - 60))));
    b.target = target(W, state.clubId);
    b.lvl = Math.round(W.clubLevel(state.clubId)); // рівень клубу — міра для репутації
    b.fin = { tv: 0, tickets: 0, prize: 0, wages: 0, transfers: 0 };
    b.balance0 = W.club(state.clubId).balance;
    b.fired = false;
  }

  /** Місце клубу в таблиці. */
  function position(W, S, clubId) {
    const t = FM.season.table(S, W, W.club(clubId).league);
    return { pos: t.findIndex((r) => r.id === clubId) + 1, row: t.find((r) => r.id === clubId), n: t.length, table: t };
  }

  /**
   * Тиждень: фінанси всіх клубів, довіра правління до людини. Викликати після закриття туру (S.week уже +1).
   * Повертає { fired } — якщо правління звільнило тренера.
   */
  function weekly(W, state) {
    const S = state.season;
    const w = S.week - 1;
    const fx = FM.season.fixturesOfWeek(S, w);
    const home = new Set(fx.map((f) => f.h));
    const posCache = {};
    const b = state.board;
    const k = FM.cal ? FM.cal.weekK(S) : 1;
    for (const c of W.clubs.values()) {
      if (FM.duo && FM.duo.skip(state, c.id)) continue; // гра на двох: клуб другого тренера рахується в його проході
      const t = posCache[c.league] || (posCache[c.league] = FM.season.table(S, W, c.league));
      const pos = t.findIndex((r) => r.id === c.id) + 1;
      const rel = t.length > 1 ? 1 - (pos - 1) / (t.length - 1) : 0.5; // 1 — лідер
      const fixed = c.income0 * 0.7 * k; // k — сезон із 48 тижнів платить за рік стільки ж, скільки старий із 38
      const tickets = home.has(c.id) ? c.income0 * 0.6 * (0.8 + 0.35 * rel) * (FM.club ? FM.club.ticketFactor(W, c.id, rel) : 1) * (c.id === state.clubId && FM.money ? 1 - FM.money.stShare(state) : 1) : 0; // удома — подвійна частка матчдею; місця абонементників уже оплачено
      const wages = (FM.market.wageBill(W, c.id) / 1000 + (c.id === state.clubId && FM.club ? FM.club.staffBill(state) / 1000 : 0)) * k;
      c.balance = r4(c.balance + fixed + tickets - wages);
      if (c.id === state.clubId) {
        b.fin.tv = r4(b.fin.tv + fixed); b.fin.tickets = r4(b.fin.tickets + tickets); b.fin.wages = r4(b.fin.wages + wages);
      }
    }
    // бонуси за голи (пункт контракту)
    if (!(FM.duo && FM.duo.second)) for (const f of fx) for (const [, pid] of f.sc || []) {
      const p = W.player(pid);
      if (p && p.goalBonus && p.club) W.club(p.club).balance = r2(W.club(p.club).balance - p.goalBonus / 1000);
    }
    if (b.lvl == null) b.lvl = Math.round(W.clubLevel(state.clubId)); // старе збереження
    trustWeek(W, S, b, state.clubId, fx);
    if (W.club(state.clubId).balance < 0) b.conf = Math.max(0, b.conf - 1);
    // довгий контракт — правління терплячіше
    if (S.week >= FM.cal.at(S, 10) && b.conf < (b.contract && b.contract > S.year + 1 ? 10 : 15) && !b.fired) { b.fired = true; addRep(state, -5); return { fired: true, reason: 'Правління втратило довіру через погані результати.' }; }
    return { fired: false };
  }

  /** До чого тяжіє довіра, якщо команда йде на цьому місці: на рівні цілі — близько 60, у зоні вильоту — зовсім мало. */
  function trustAt(league, T, pos, n) {
    const Z = FM.season.ZONES[league] || {};
    const v = pos > T ? 58 - (pos - T) * 9 : 60 + (T - pos) * 4;
    return clamp(!Z.promo && pos > n - (Z.rel || 0) ? Math.min(v, 20) : v, 5, 95);
  }
  /** Тиждень довіри: кожен матч важить, а таблиця щотижня повертає довіру до справжнього стану справ. */
  function trustWeek(W, S, b, clubId, fx) {
    const mine = fx.filter((f) => (f.h === clubId || f.a === clubId) && f.s); // два тури за тиждень — обидва рахуються
    for (const m of mine) {
      const [g1, g2] = m.h === clubId ? m.s : [m.s[1], m.s[0]];
      const diff = W.clubLevel(m.h === clubId ? m.a : m.h) - W.clubLevel(clubId); // > 0 — суперник сильніший
      b.conf += g1 > g2 ? 2.2 + Math.max(0, diff) * 0.05 : g1 === g2 ? 0.3 + diff * 0.04 : Math.min(-0.8, -2.2 + Math.max(0, diff) * 0.06); // поразка коштує завжди
    }
    if (mine.length && S.week >= FM.cal.at(S, 6)) {
      const { pos, n } = position(W, S, clubId);
      b.conf += (trustAt(W.club(clubId).league, b.target.pos, pos, n) - b.conf) * 0.08;
    }
    b.conf = Math.round(clamp(b.conf) * 10) / 10;
  }

  /** Кінець сезону: призові, оцінка правління, репутація. Повертає { fired, verdict, prize }. */
  function endSeason(W, state) {
    const S = state.season, b = state.board;
    // призові всім клубам
    for (const l of W.db.leagues) {
      const t = FM.season.table(S, W, l.id);
      t.forEach((row, i) => {
        const c = W.club(row.id);
        const prize = r4(c.income0 * 52 * 0.15 * (1 - i / (t.length - 1)));
        if (!(FM.duo && FM.duo.second)) c.balance = r4(c.balance + prize); // за другого тренера — лише запис, гроші вже нараховано
        if (c.id === state.clubId) b.fin.prize = r4((b.fin.prize || 0) + prize); // додати до кубкових і єврокубкових, а не затерти
      });
    }
    return judge(W, state);
  }

  /** Оцінка сезону: ціль, довіра, репутація. Повертає { fired, verdict, prize, pos }. */
  function judge(W, state) {
    const b = state.board, T = b.target.pos;
    const { pos } = position(W, state.season, state.clubId);
    let verdict, fired = false;
    if (pos <= T - 2 || (pos === 1 && T === 1)) { verdict = 'Блискуче: ціль перевиконано.'; b.conf += 15; addRep(state, 8, 'season'); }
    else if (pos <= T) { verdict = 'Ціль виконано.'; b.conf += 8; addRep(state, 4, 'season'); }
    else if (pos <= T + 2) { verdict = 'Ціль не виконано, але правління дає ще шанс.'; b.conf -= 15; addRep(state, -3); }
    else { verdict = 'Ціль провалено.'; b.conf -= 30; addRep(state, -7); }
    if (pos === 1) addRep(state, 6, 'big');
    const top = merit(b) + REP_ROOM.season;
    if (b.rep > top) b.rep = Math.round((b.rep - (b.rep - top) * 0.15) * 10) / 10; // стара слава блякне, якщо її не підтверджувати
    if (b.conf < 20) { fired = true; verdict += ' Правління вирішило звільнити тренера.'; addRep(state, -5); }
    b.conf = Math.round(clamp(b.conf) * 10) / 10;
    b.seasons++;
    b.last = { pos, target: T, verdict };
    return { fired, verdict, prize: b.fin.prize, pos };
  }

  /** Виліт: найгірше, що може статися з клубом. Доповнює вердикт сезону; довіру, якої не вистачило, — звільненням. */
  function relegated(W, state, v) {
    const b = state.board, patient = b.contract && b.contract > state.season.year + 1; // довгий контракт — правління терплячіше
    b.conf = Math.max(0, Math.round((b.conf - 12) * 10) / 10);
    addRep(state, -8);
    v.verdict += ' Команда вилетіла до нижчого дивізіону — це удар по клубу.';
    if (!v.fired && b.conf < (patient ? 12 : 20)) { v.fired = true; v.verdict += ' Правління вирішило звільнити тренера.'; addRep(state, -5); }
    else if (!v.fired) v.verdict += ' Правління лишає вас, але чекає негайного повернення.';
    b.last = { ...b.last, verdict: v.verdict, relegated: true };
    return v;
  }

  /** Пропозиції роботи: клуби, рівень яких відповідає репутації тренера. */
  function jobOffers(W, state, n = 3, seed = '') {
    const R = FM.rng(`jobs-${state.season.seed}-${state.season.week}-${seed}`);
    const rep = state.board ? state.board.rep : 40;
    const maxLvl = Math.min(60 + rep * 1.05, FM.career && state.coach ? FM.career.maxLevel(state) : 999); // репутація 50 → клуби до ~112, 90 → до ~155; не вище ліцензії
    const cands = [...W.clubs.values()].filter((c) => c.id !== state.clubId && W.clubLevel(c.id) <= maxLvl && W.clubLevel(c.id) >= maxLvl - 45);
    const out = [];
    while (out.length < n && cands.length) out.push(cands.splice(R.int(cands.length), 1)[0].id);
    return out.sort((a, b) => W.clubLevel(b) - W.clubLevel(a));
  }

  /** Очолити інший клуб. */
  function takeJob(W, state, clubId) {
    if (FM.career) FM.career.onJob(W, state, clubId);
    state.clubId = clubId;
    state.tactics = null;
    if (state.training) state.training.individual = {};
    state.offers = [];
    const conf = 55;
    initSeason(W, state);
    state.board.conf = conf;
    FM.market.news(state, `Ви очолили ${W.club(clubId).name}. Ціль правління: ${TARGETS[state.board.target.kind].label.toLowerCase()}.`);
  }

  FM.board = { initClubs, initSeason, target, position, weekly, trustWeek, trustAt, endSeason, judge, relegated, addRep, jobOffers, takeJob, TARGETS };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
