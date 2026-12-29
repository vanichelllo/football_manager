// Розширення 7: спонсори й фінансовий фейр-плей (ФФП).
// Спонсорство — кілька пакетів (футболка, технічний спонсор, рукав), контракти на кілька сезонів,
// цілі спонсора, його задоволення, продовження з підвищенням або відхід, пункт про виліт.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));
  // вигадані бренди (без справжніх торгових марок): [назва, масштаб: 0 — місцевий, 1 — національний, 2 — міжнародний]
  const BRAND_DATA = [['Атлас Банк', 2], ['Нова Енергія', 1], ['Сокіл Телеком', 1], ['Вітрило Авіа', 2], ['Магістраль Логістик', 1], ['Зерно Агро', 0], ['Кварц Технології', 2], ['Оберіг Страхування', 1],
    ['Альта Мобайл', 2], ['Меркурій Авто', 1], ['Полісся Ліс', 0], ['Хвиля Напої', 0], ['Сузір’я Медіа', 1], ['Граніт Буд', 0], ['Ліра Фарма', 1], ['Борей Енерго', 2]];
  const BRANDS = BRAND_DATA.map((b) => b[0]);
  const KIT_BRANDS = [['Стріла Спорт', 2], ['Аргон Атлетик', 2], ['Вершина', 1], ['Кремінь Спорт', 1], ['Ластівка', 0], ['Темп', 0]];
  const TIER_UK = ['місцевий бренд', 'національний бренд', 'міжнародний бренд'];
  const TIER_K = [0.9, 1, 1.12]; // міжнародні платять більше, але вимогливіші

  const SLOTS = {
    shirt: { label: 'Головний спонсор', where: 'логотип на футболці' },
    kit: { label: 'Технічний спонсор', where: 'постачальник форми, частка з продажу атрибутики' },
    sleeve: { label: 'Спонсор на рукаві', where: 'рукав і тренувальна форма' },
  };
  const ORDER = ['shirt', 'kit', 'sleeve'];

  /** Усі контракти клубу { shirt, kit, sleeve }. Старе збереження (один спонсор на сезон) переводиться в пакет «футболка». */
  function deals(state) {
    if (!state.deals) {
      state.deals = {};
      const s = state.sponsor;
      if (s && s.year != null) state.deals.shirt = { ...s, slot: 'shirt', type: s.id, tier: 1, years: 1, from: s.year, until: s.year, sat: 60 };
    }
    if (state.sponsor) delete state.sponsor;
    return state.deals;
  }
  /** Чинний контракт пакета в цьому сезоні (або null). */
  function active(state, slot) {
    const d = deals(state)[slot], y = state.season.year;
    return d && d.from <= y && d.until >= y ? d : null;
  }
  const all = (state) => ORDER.map((s) => active(state, s)).filter(Boolean);
  /** Назва на футболці (для 3D). */
  const shirtName = (state) => { const d = state && state.season ? active(state, 'shirt') : null; return d ? d.name : null; };

  // ---------------- Ринкова вартість клубу для спонсорів ----------------
  function climate(W, state) {
    const S = state.season, c = W.club(state.clubId);
    const rep = state.board && state.board.rep != null ? state.board.rep : 50;
    const mood = FM.club && FM.club.fans ? FM.club.fans(W, c.id).mood : 60;
    const euro = ['ucl', 'uel', 'uecl'].some((id) => state.cups && state.cups[id] && (state.cups[id].teams || []).includes(c.id));
    const last = (state.history || []).filter((h) => h.club === c.id && h.year === S.year - 1).pop();
    const trophies = last && last.trophies ? last.trophies.length : 0;
    const lvl = W.clubLevel(c.id);
    const tier = Math.min(2, (lvl >= 135 ? 2 : lvl >= 100 ? 1 : 0) + (euro ? 1 : 0));
    const k = (0.9 + rep / 250) * (0.9 + mood / 500) * (euro ? 1.15 : 1) * (trophies ? 1.1 : 1);
    const why = [];
    if (euro) why.push('єврокубки (+15%)');
    if (trophies) why.push('трофей минулого сезону (+10%)');
    if (mood >= 70) why.push('популярність серед фанатів');
    else if (mood < 40) why.push('невдоволені фанати знижують ціну');
    if (rep >= 70) why.push('ваша репутація');
    return { k, tier, euro, mood, rep, why };
  }

  // ---------------- Цілі спонсора ----------------
  function expect(W, state) {
    const S = state.season, me = state.clubId, lg = W.club(me).league;
    const size = W.clubsOf(lg).length;
    const t = FM.board && FM.board.target ? FM.board.target(W, me) : null;
    const rank = t ? t.rank : Math.ceil(size / 2);
    const games = S.fixtures.filter((f) => f.l === lg && (f.h === me || f.a === me)).length || (size - 1) * 2;
    return { size, rank, games, q: (rank - 1) / Math.max(1, size - 1) };
  }
  function makeGoal(W, state, R, tier, kinds) {
    const e = expect(W, state), strict = [0.88, 1, 1.1][tier];
    const kind = R.pick(kinds);
    if (kind === 'pos') return { kind, n: clamp(Math.round(e.rank + 3 - tier * 1.5), 1, e.size) };
    if (kind === 'wins') return { kind, n: Math.max(3, Math.round(e.games * (0.52 - 0.34 * e.q) * strict * 0.92)) };
    if (kind === 'goals') return { kind, n: Math.max(15, Math.round(e.games * (1.7 - 0.65 * e.q) * strict * 0.92)) };
    if (kind === 'youth') return { kind, n: [8, 12, 16][tier] };
    return { kind: 'fans', n: [58, 63, 68][tier] };
  }
  function goalText(g) {
    if (!g) return '';
    if (g.kind === 'pos') return g.n === 1 ? 'стати чемпіоном' : `фініш у топ-${g.n} ліги`;
    if (g.kind === 'wins') return `щонайменше ${g.n} ${FM.plural(g.n, 'перемогу', 'перемоги', 'перемог')} у лізі`;
    if (g.kind === 'goals') return `щонайменше ${FM.count(g.n, 'goal')} у лізі`;
    if (g.kind === 'youth') return `гравці до 21 року — ${g.n}+ матчів у лізі`;
    return `настрій фанатів ${g.n}+ наприкінці сезону`;
  }
  /** Як іде виконання цілі контракту: { now, n, ok, text, status }. tbl — таблиця сезону, порахована до підвищень і вильотів. */
  function progress(W, state, d, tbl) {
    const g = d && d.goal;
    if (!g) return null;
    const S = state.season, me = state.clubId;
    const t = tbl || FM.season.table(S, W, W.club(me).league), i = t.findIndex((r) => r.id === me), row = t[i] || { w: 0, gf: 0 };
    let now, ok;
    if (g.kind === 'pos') { now = i + 1; ok = now <= g.n; }
    else if (g.kind === 'wins') { now = row.w; ok = now >= g.n; }
    else if (g.kind === 'goals') { now = row.gf; ok = now >= g.n; }
    else if (g.kind === 'youth') {
      now = W.squad(me).filter((p) => (W.age(p) ?? 30) <= 21).reduce((s, p) => s + ((S.ps && S.ps[p.id] && S.ps[p.id][0]) || 0), 0);
      ok = now >= g.n;
    } else { now = Math.round(FM.club.fans(W, me).mood); ok = now >= g.n; }
    const status = g.kind === 'pos' ? `зараз ${now}-е місце` : `${now} з ${g.n}`;
    return { now, n: g.n, ok, text: goalText(g), status };
  }
  const satLabel = (s) => (s >= 75 ? 'у захваті' : s >= 55 ? 'задоволений' : s >= 35 ? 'стриманий' : 'незадоволений');

  // ---------------- Пропозиції ----------------
  /** Пропозиції для пакета (за замовчуванням — футболка). Суми — частка базового доходу клубу. */
  function offers(W, state, slot = 'shirt') {
    const S = state.season, c = W.club(state.clubId), R = FM.rng(`spons-${S.seed}-${S.year}-${state.clubId}-${slot}`);
    const cl = climate(W, state), base = (c.income0 || 0.1) * cl.k;
    const dropped = new Set((state.spDropped || []).filter((x) => x.y === S.year).map((x) => x.name));
    const pool = (slot === 'kit' ? KIT_BRANDS : BRAND_DATA).filter(([n, t]) => t <= cl.tier && !dropped.has(n) && !ORDER.some((s) => s !== slot && active(state, s) && active(state, s).name === n));
    const pick = (want) => {
      const best = pool.filter((b) => b[1] === want);
      const from = best.length ? best : pool.length ? pool.slice() : BRAND_DATA.slice();
      const b = from[R.int(from.length)];
      const j = pool.indexOf(b); if (j >= 0) pool.splice(j, 1);
      return { name: b[0], tier: b[1] };
    };
    const mk = (id, b, o) => {
      const tk = TIER_K[b.tier], m = (x) => (x ? r4(base * x * tk) : 0);
      return { slot, id, type: id, name: b.name, tier: b.tier, label: o.label, years: o.years, perWeek: m(o.week), win: m(o.win), trophy: m(o.trophy), euro: m(o.euro),
        goalBonus: m(o.goalBonus), sign: o.sign ? r4(base * o.week * tk * o.sign) : 0, merch: o.merch || 0, rel: o.rel || 0, goal: o.goal || null, hint: o.hint };
    };
    let list;
    if (slot === 'kit') {
      list = [
        mk('money', pick(cl.tier), { label: 'Фіксований', years: 3, week: 0.05, merch: 0.05, sign: 4, hint: 'Більше гарантованих грошей і бонус при підписанні; з продажу форми — лише +5%.' }),
        mk('royalty', pick(Math.max(0, cl.tier - 1)), { label: 'Роялті', years: 4, week: 0.025, merch: 0.4, hint: 'Менше щотижня, але +40% до доходу від атрибутики. Вигідно, коли фанати купують форму.' }),
      ];
    } else if (slot === 'sleeve') {
      const b2 = pick(Math.max(0, cl.tier - 1));
      list = [
        mk('fixed', pick(Math.max(0, cl.tier - 1)), { label: 'Стабільний', years: 1, week: 0.035, hint: 'Невелика гарантована сума на один сезон.' }),
        mk('goal', b2, { label: 'З ціллю', years: 1, week: 0.02, goalBonus: 1, goal: makeGoal(W, state, R, b2.tier, ['youth', 'fans']), hint: 'Менше щотижня, але великий бонус, якщо виконаєте ціль спонсора.' }),
      ];
    } else {
      const bF = pick(cl.tier), bB = pick(cl.tier), bM = pick(Math.max(0, cl.tier - 1));
      list = [
        mk('fixed', bF, { label: 'Стабільний', years: 3, week: 0.2, sign: 6, rel: 0.4, goal: makeGoal(W, state, R, bF.tier, ['pos', 'fans']),
          hint: 'Довгий контракт: гарантована сума й бонус при підписанні. Якщо клуб вилетить — виплати впадуть на 40%.' }),
        mk('bonus', bB, { label: 'Бонусний', years: 1, week: 0.1, win: 0.3, trophy: 8, euro: 4, goalBonus: 2, goal: makeGoal(W, state, R, bB.tier, ['pos', 'wins', 'goals']),
          hint: 'Один сезон. Менше щотижня, але бонуси за кожну перемогу, трофей, єврокубки й ціль.' }),
        mk('mixed', bM, { label: 'Змішаний', years: 2, week: 0.16, win: 0.12, trophy: 3, euro: 2, goalBonus: 1.5, rel: 0.25, goal: makeGoal(W, state, R, bM.tier, ['wins', 'goals', 'youth']),
          hint: 'Два сезони, посередині між гарантією й бонусами. Виліт — мінус 25%.' }),
      ];
    }
    // нинішній партнер хоче продовжити — його пропозиція перша, з надбавкою
    const rn = (state.spRenew || {})[slot];
    if (rn && rn.y === S.year) {
      const same = list.find((o) => o.type === rn.type) || list[0];
      const o = mk(same.type, { name: rn.name, tier: rn.tier }, { label: same.label, years: same.years, week: 0, hint: same.hint });
      for (const f of ['perWeek', 'win', 'trophy', 'euro', 'goalBonus']) o[f] = r4(same[f] / TIER_K[same.tier] * TIER_K[rn.tier] * rn.raise);
      Object.assign(o, { merch: same.merch, rel: same.rel, goal: same.goal ? makeGoal(W, state, R, rn.tier, [same.goal.kind]) : null, sign: 0, renewal: true, raise: rn.raise, sat: rn.sat,
        hint: `Продовження з нинішнім партнером: ${rn.raise > 1 ? `+${Math.round((rn.raise - 1) * 100)}% до умов` : 'на тих самих умовах'}, без бонусу при підписанні.` });
      list = [o, ...list.filter((x) => x !== same && x.name !== rn.name)];
    }
    for (const o of list) o.tierText = TIER_UK[o.tier];
    return list;
  }

  function pay(W, state, d, amount) {
    if (!(amount > 0)) return 0;
    const c = W.club(state.clubId);
    c.balance = r4(c.balance + amount); d.earned = r4((d.earned || 0) + amount);
    if (state.board && state.board.fin) state.board.fin.sponsor = r4((state.board.fin.sponsor || 0) + amount);
    return amount;
  }
  /** Підписати пропозицію id для пакета slot (choose(W, state, id) — пакет «футболка»). */
  function choose(W, state, slot, id) {
    if (id === undefined) { id = slot; slot = 'shirt'; }
    const o = offers(W, state, slot).find((x) => x.id === id);
    if (!o) return null;
    const y = state.season.year;
    const d = { ...o, from: y, until: y + o.years - 1, sat: o.renewal ? clamp(Math.max(55, o.sat || 60)) : 60, earned: 0 };
    delete d.hint; delete d.tierText;
    deals(state)[slot] = d;
    if (state.spRenew) delete state.spRenew[slot];
    pay(W, state, d, o.sign);
    return d;
  }
  /** Асистент підписує вільні пакети сам (продовження — якщо є, інакше найнадійніший варіант). */
  function autoSign(W, state) {
    const out = [];
    for (const slot of ORDER) {
      if (active(state, slot)) continue;
      const of = offers(W, state, slot), o = of.find((x) => x.renewal) || of[0];
      const d = choose(W, state, slot, o.id);
      if (d) out.push(d);
    }
    return out;
  }
  /** Змінити задоволення спонсора пакета. */
  function mood(state, slot, delta) {
    const d = active(state, slot);
    if (d) d.sat = clamp((d.sat ?? 60) + delta);
    return d;
  }
  /** Розірвати контракт пакета (скандал тощо). */
  function drop(state, slot) {
    const d = active(state, slot);
    if (!d) return null;
    delete deals(state)[slot];
    state.spDropped = (state.spDropped || []).filter((x) => x.y >= state.season.year).concat([{ y: state.season.year, name: d.name }]);
    return d;
  }
  /** Множник доходу від атрибутики (технічний спонсор з роялті). */
  const merchK = (state) => 1 + all(state).reduce((s, d) => s + (d.merch || 0), 0);

  /** Тиждень: виплати всіх спонсорів (за перемогу — бонус). won — чи виграв клуб матч цього тижня. */
  function week(W, state, won) {
    const k = FM.cal ? FM.cal.weekK(state.season) : 1;
    let total = 0;
    for (const d of all(state)) {
      total += pay(W, state, d, r4(d.perWeek * (d.cut ? 1 - d.rel : 1) * k + (won ? d.win || 0 : 0)));
      if (won) d.sat = clamp((d.sat ?? 60) + 0.3);
    }
    return r4(total);
  }
  /** Трофеї — бонуси спонсорів. */
  function trophy(W, state, n) {
    let total = 0;
    if (!n) return 0;
    for (const d of all(state)) if (d.trophy) { total += pay(W, state, d, r4(d.trophy * n)); d.sat = clamp((d.sat ?? 60) + 12 * n); }
    return r4(total);
  }

  /**
   * Підсумок сезону для спонсорів: бонуси за трофеї, єврокубки й ціль; задоволення;
   * пункт про виліт; кінець контракту — продовження з надбавкою або відхід. Повертає новини.
   * info: { trophies, euro, promoted, relegated, table — таблиця ліги клубу до підвищень і вильотів }
   */
  function seasonEnd(W, state, info = {}) {
    const S = state.season, M = FM.market.fmtM, out = [];
    const fansMood = FM.club && FM.club.fans ? FM.club.fans(W, state.clubId).mood : 60;
    state.spRenew = {};
    for (const slot of ORDER) {
      const d = active(state, slot);
      if (!d) continue;
      const parts = [];
      d.sat = 60 + ((d.sat ?? 60) - 60) * 0.5; // минулі заслуги забуваються: стабільно виконана ціль тримає ~83, провал — ~33
      if (info.trophies && d.trophy) { const x = pay(W, state, d, r4(d.trophy * info.trophies)); d.sat = clamp(d.sat + 12 * info.trophies); if (x) parts.push(`бонус за трофеї ${M(x)}`); }
      if (info.euro && d.euro) { pay(W, state, d, d.euro); d.sat = clamp(d.sat + 8); parts.push(`бонус за єврокубки ${M(d.euro)}`); }
      const pr = progress(W, state, d, info.table);
      if (pr) {
        if (pr.ok) { pay(W, state, d, d.goalBonus); d.sat = clamp(d.sat + 10); parts.push(`ціль «${pr.text}» виконано${d.goalBonus ? ` — бонус ${M(d.goalBonus)}` : ''}`); }
        else { d.sat = clamp(d.sat - 15); parts.push(`ціль «${pr.text}» не виконано (${pr.status})`); }
      }
      d.sat = clamp(d.sat + (fansMood - 60) / 8);
      if (info.relegated) {
        d.sat = clamp(d.sat - 25);
        if (d.rel && d.until > S.year && !d.cut) { d.cut = true; parts.push(`через виліт виплати зменшено на ${Math.round(d.rel * 100)}%`); }
      }
      if (info.promoted) { d.sat = clamp(d.sat + 15); if (d.cut) { d.cut = false; parts.push('після підвищення виплати повернуто'); } }
      const who = `${SLOTS[slot].label} ${d.name}`;
      if (parts.length) out.push(`${who}: ${parts.join('; ')}.`);
      if (d.until <= S.year) {
        delete deals(state)[slot];
        if (d.sat >= 50) {
          const raise = r4(1 + clamp((d.sat - 50) / 250, 0, 0.2) + (info.promoted ? 0.1 : 0));
          state.spRenew[slot] = { y: S.year + 1, name: d.name, tier: d.tier, type: d.type, raise, sat: d.sat };
          out.push(`${who} хоче продовжити контракт${raise > 1 ? ` з надбавкою ${Math.round((raise - 1) * 100)}%` : ''}. Пропозиція — у розділі «Правління».`);
        } else out.push(`${who} не продовжує контракт: спонсор ${satLabel(d.sat)} співпрацею. Пакет вільний — шукайте нового партнера.`);
      } else if (d.sat < 25) {
        delete deals(state)[slot];
        out.push(`${who} скористався правом достроково розірвати контракт: сезон його розчарував. Пакет вільний.`);
      }
    }
    return out;
  }

  // ---------------- Фінансовий фейр-плей ----------------
  const income = (state) => {
    const f = (state.board && state.board.fin) || {};
    return (f.tv || 0) + (f.tickets || 0) + (f.prize || 0) + (f.sponsor || 0) + (f.merch || 0) + Math.max(0, f.transfers || 0);
  };
  /** Частка витрат від доходу: (зарплати + третина чистих витрат на трансфери) / (усі доходи). */
  function ratio(state) {
    const f = (state.board && state.board.fin) || {};
    const inc = income(state);
    const spend = (f.wages || 0) + Math.max(0, -(f.transfers || 0)) / 3;
    return inc > 0 ? spend / inc : 0;
  }
  const LIMIT = 1.1, WARN = 0.95; // звичайний клуб без трансферів — ~0,75–0,85
  /** Підсумок сезону: штраф і заборона трансферів, якщо витрати перевищили межу. */
  function endSeason(W, state) {
    const r = ratio(state), c = W.club(state.clubId);
    state.ffpLast = { year: state.season.year, ratio: r4(r), ok: r <= LIMIT };
    if (r <= WARN) return { ok: true, ratio: r, text: `ФФП: витрати — ${Math.round(r * 100)}% доходів. Усе гаразд.` };
    if (r <= LIMIT) return { ok: true, ratio: r, text: `ФФП: витрати — ${Math.round(r * 100)}% доходів. Близько до межі (${Math.round(LIMIT * 100)}%), обережніше з зарплатами.` };
    const f = state.board.fin, fine = r4(((f.tv || 0) + (f.tickets || 0)) * 0.05);
    c.balance = r4(c.balance - fine);
    state.embargo = state.season.year + 1; // заборона купівлі в літнє вікно нового сезону
    state.ffpLast.fine = fine;
    return { ok: false, ratio: r, fine, text: `ФФП порушено: витрати — ${Math.round(r * 100)}% доходів (межа ${Math.round(LIMIT * 100)}%). Штраф ${FM.market.fmtM(fine)} і заборона купувати гравців у літнє вікно.` };
  }
  /** Тиждень, до якого діє заборона (відкриття зимового вікна). */
  const embargoUntil = (state) => (FM.market ? FM.market.windows(state.season)[1][0] : 10);
  /** Чи діє заборона трансферів (лише літнє вікно сезону після порушення). */
  const embargoed = (state) => state.embargo === state.season.year && state.season.week < embargoUntil(state);

  FM.finance = { BRANDS, KIT_BRANDS, SLOTS, ORDER, TIER_UK, deals, active, all, shirtName, climate, offers, choose, autoSign, mood, drop, merchK, week, trophy, seasonEnd,
    progress, goalText, satLabel, income, ratio, LIMIT, WARN, endSeason, embargoed, embargoUntil };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
