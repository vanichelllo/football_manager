// Передсезонне турне: збір у горах, турне Азією чи США або літо вдома.
// Рішення раз на сезон, у передсезонні: гроші й фанати проти свіжості й зіграності.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});
  const r2 = (x) => Math.round(x * 100) / 100;
  const clamp = (x, a = 0, b = 100) => Math.max(a, Math.min(b, x));

  // money / cost — у тижнях базового доходу клубу; fit — зміна свіжості; mor — настрій; fam — зіграність схеми;
  // fans — настрій уболівальників; sat — задоволення головного спонсора; tier — найменший масштаб клубу (як у спонсорів)
  const OPTIONS = {
    camp: { label: 'Збір у горах', icon: '⛰️', cost: 1.5, money: 0, fit: 6, mor: 3, fam: 12, fans: 0, sat: 0, tier: 0,
      hint: 'Два тижні важкої роботи далеко від міста: краща форма й зіграність, але збір коштує грошей.' },
    asia: { label: 'Турне Азією', icon: '🌏', cost: 0, money: 8, fit: -8, mor: 2, fam: 4, fans: 3, sat: 10, tier: 1,
      hint: 'Товариські матчі на повних стадіонах: гроші й нові фанати, задоволений спонсор, але переліти й спека виснажують.' },
    usa: { label: 'Турне США', icon: '🗽', cost: 0, money: 14, fit: -10, mor: 3, fam: 3, fans: 4, sat: 14, tier: 2,
      hint: 'Найбільші гроші й увага, але найдовші переліти. Запрошують лише великі клуби.' },
    home: { label: 'Літо вдома', icon: '🏟️', cost: 0, money: 0, fit: 2, mor: 1, fam: 6, fans: 1, sat: 0, tier: 0,
      hint: 'Звичайна підготовка на своїй базі й товариські з сусідами. Без ризику й без грошей.' },
  };

  const k = (W, state) => Math.max(0.02, W.club(state.clubId).income0 || 0.05);
  /** Чи можна ще обрати турне цього сезону (передсезоння, не обрано). */
  function pending(W, state) {
    const S = state.season, me = W.club(state.clubId);
    const lg = S.cal && S.cal.leagues ? S.cal.leagues[me.league] : null;
    const first = lg ? lg.start : 6;
    return !(state.tour && state.tour.y === S.year) && S.week < Math.max(1, first - 2);
  }
  /** Доступні варіанти з сумами. */
  function offers(W, state) {
    const tier = FM.finance && FM.finance.climate ? FM.finance.climate(W, state).tier : 1;
    return Object.entries(OPTIONS).filter(([, o]) => o.tier <= tier).map(([id, o]) => ({ id, ...o, moneyM: r2(o.money * k(W, state)), costM: r2(o.cost * k(W, state)) }));
  }
  /** Обрати турне: застосувати наслідки. Повертає { ok, text, fam } (fam — на скільки зросте зіграність схеми). */
  function choose(W, state, id) {
    const o = offers(W, state).find((x) => x.id === id);
    if (!o) return { ok: false, text: 'Таке турне клубові не пропонують.' };
    const c = W.club(state.clubId), fin = state.board && state.board.fin;
    if (o.costM > 0 && c.balance < o.costM) return { ok: false, text: `Не вистачає грошей на збір: потрібно ${FM.market.fmtM(o.costM)}.` };
    c.balance = r2(c.balance + o.moneyM - o.costM);
    if (fin) {
      if (o.moneyM) fin.sponsor = r2((fin.sponsor || 0) + o.moneyM); // комерційний дохід
      if (o.costM) fin.other = r2((fin.other || 0) - o.costM);
    }
    for (const p of W.squad(state.clubId)) {
      if (p.loan) continue;
      p.fitness = clamp((p.fitness ?? 100) + o.fit, 55, 100);
      p.morale = clamp((p.morale ?? 60) + o.mor);
    }
    if (FM.club && FM.club.fans && o.fans) { const f = FM.club.fans(W, c.id); f.mood = clamp(f.mood + o.fans); }
    if (o.sat && FM.finance) FM.finance.mood(state, 'shirt', o.sat);
    state.tour = { y: state.season.year, id };
    const M = FM.market.fmtM;
    const text = id === 'camp' ? `${o.icon} Команда поїхала на збір у гори (${M(o.costM)}). Тренери задоволені роботою, гравці — ні дуже, але форма росте.`
      : id === 'home' ? `${o.icon} Літо вдома: спокійна підготовка на своїй базі.`
        : `${o.icon} ${o.label}: повні стадіони, автограф-сесії й ${M(o.moneyM)} до клубної каси. Гравці втомлені перельотами.`;
    return { ok: true, text, fam: o.fam };
  }

  FM.tour = { OPTIONS, pending, offers, choose };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
