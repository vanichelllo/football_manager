// Форми клубів і збірних: візерунок і кольори домашньої футболки, шорти, гетри. База (data/db.js) знає лише «голі» кольори
// без візерунка, тож смугасті команди виходили однотонними («Барселона» — темно-синя, «Інтер» — чорний).
// Рядок: '[стиль] футболка [другий колір] [/ шорти гетри]'. Стиль за замовчуванням — однотонна (другий колір — комір і манжети).
// Шорти й гетри не вказано — беруться з бази. Виїзна форма рахується сама, коли кольори команд схожі.
(function (root) {
  'use strict';
  const FM = (root.FM = root.FM || {});

  // стилі: plain — однотонна, sleeves — інші рукави, stripes — вертикальні смуги, hoops — горизонтальні, halves — дві половини,
  // quarters — чверті, band — смуга на грудях, pale — широка вертикальна смуга посередині, sash — навскоси, diag — діагональні половини,
  // cross — хрест, check — клітинка
  const STYLES = ['plain', 'sleeves', 'stripes', 'hoops', 'halves', 'quarters', 'band', 'pale', 'sash', 'diag', 'cross', 'check'];
  const PALETTE = {
    w: '#f4f5f3', k: '#17181b', r: '#d3141f', m: '#7b1532', c: '#7a1f3d', b: '#1d4fc0', n: '#17213f', s: '#7fbde6', az: '#1c9bd8',
    y: '#f7d61a', a: '#f2a71b', o: '#f26a1f', g: '#0b8a45', dg: '#0b4a33', p: '#5a2d8c', pk: '#f2a7c3', br: '#5a3b28', gr: '#a9b0b8', gn: '#a3123f',
  };
  const CLUBS = {
    // Англія
    'Arsenal': 'sleeves r w', 'Aston Villa': 'sleeves c s / w s', 'Bournemouth': 'stripes r k', 'Brentford': 'stripes r w', 'Brighton & Hove Albion': 'stripes b w', 'Chelsea': 'b w',
    'Coventry City': 's w', 'Crystal Palace': 'stripes b r / b b', 'Everton': 'b w', 'Fulham': 'w k', 'Hull City': 'stripes a k / k a', 'Ipswich Town': 'b w / w b', 'Leeds United': 'w a / w w',
    'Liverpool': 'r a', 'Manchester City': 's w', 'Manchester United': 'r w', 'Newcastle United': 'stripes k w', 'Nottingham Forest': 'r w', 'Sunderland': 'stripes r w', 'Tottenham Hotspur': 'w n / n w',
    'Birmingham City': 'b w', 'Blackburn Rovers': 'halves b w / w b', 'Bolton Wanderers': 'w n / n w', 'Bristol City': 'r w / w r', 'Burnley': 'sleeves c s / w c', 'Cardiff City': 'b w', 'Charlton Athletic': 'r w / w r',
    'Derby County': 'w k', 'Lincoln City': 'stripes r w', 'Norwich City': 'y g', 'Middlesbrough': 'r w', 'Millwall': 'n w', 'Portsmouth': 'b w', 'Preston North End': 'w n', 'Queens Park Rangers': 'hoops b w / w b',
    'Sheffield United': 'stripes r w', 'Southampton': 'stripes r w / k w', 'Stoke City': 'stripes r w', 'Swansea City': 'w k', 'Watford': 'y r', 'West Bromwich Albion': 'stripes n w', 'West Ham United': 'sleeves c s',
    'Wolverhampton Wanderers': 'a k', 'Wrexham': 'r w',
    // Іспанія
    'Alavés': 'stripes b w', 'Athletic Bilbao': 'stripes r w', 'Atlético Madrid': 'stripes r w', 'Barcelona': 'stripes b gn / n n', 'Celta Vigo': 's w / w s', 'Deportivo A Coruña': 'stripes b w / b b', 'Elche': 'band w g / w w',
    'Espanyol': 'stripes b w / b b', 'Getafe': 'b w', 'Levante': 'stripes b gn', 'Málaga': 'stripes s w', 'Osasuna': 'r n / n n', 'Racing Santander': 'w g', 'Rayo Vallecano': 'sash w r', 'Real Betis': 'stripes g w',
    'Real Madrid': 'w a', 'Real Sociedad': 'stripes b w', 'Sevilla': 'w r', 'Valencia': 'w k', 'Villarreal': 'y b', 'Almería': 'stripes r w', 'Burgos': 'w k', 'Cádiz': 'y b', 'Castellón': 'stripes k w',
    'Celta Fortuna': 's w / w s', 'Córdoba': 'stripes g w', 'Eibar': 'stripes b gn', 'Eldense': 'stripes b gn', 'Girona': 'stripes r w', 'Granada': 'hoops r w', 'Las Palmas': 'y b', 'Leganés': 'stripes b w', 'Mallorca': 'r k',
    'Oviedo': 'b w', 'Real Sociedad B': 'stripes b w', 'Sabadell': 'quarters b w', 'Sporting Gijón': 'stripes r w / b r', 'Tenerife': 'w b', 'Valladolid': 'stripes p w', 'Albacete': 'w k', 'Ceuta': 'w k',
    // Італія
    'Atalanta': 'stripes b k / k k', 'Bologna': 'stripes r n', 'Cagliari': 'halves r n', 'Como': 'b w', 'Fiorentina': 'p w', 'Frosinone': 'y b', 'Genoa': 'halves r n', 'Inter Milan': 'stripes b k', 'Juventus': 'stripes k w / w w',
    'Lazio': 's w', 'Lecce': 'stripes y r', 'AC Milan': 'stripes r k', 'Monza': 'r w', 'Napoli': 'az w / w az', 'Parma': 'cross w k', 'Roma': 'm a', 'Sassuolo': 'stripes g k', 'Torino': 'm w / w k', 'Udinese': 'stripes k w / k k',
    'Venezia': 'k o', 'Ascoli': 'stripes k w', 'Avellino': 'g w', 'Benevento': 'stripes y r', 'Carrarese': 'az y', 'Catanzaro': 'y r', 'Cesena': 'w k', 'Cremonese': 'stripes r gr / gr r', 'Empoli': 'az w', 'Hellas Verona': 'n y',
    'Juve Stabia': 'stripes y n / n n', 'Mantova': 'w r / w w', 'Modena': 'y n', 'Padova': 'w r', 'Palermo': 'pk k / k k', 'Pisa': 'stripes b k', 'Sampdoria': 'band b w', 'Südtirol': 'w r', 'Vicenza': 'stripes r w / w w', 'Virtus Entella': 's w',
    // Німеччина
    'FC Augsburg': 'w g', 'Union Berlin': 'r w', 'Werder Bremen': 'g w', 'Borussia Dortmund': 'y k', 'SV Elversberg': 'w k / k w', 'Eintracht Frankfurt': 'stripes k r', 'SC Freiburg': 'r k', 'Hamburger SV': 'w b', 'TSG Hoffenheim': 'b w',
    '1. FC Köln': 'w r', 'RB Leipzig': 'w r', 'Bayer Leverkusen': 'k r', 'Mainz 05': 'r w', 'Borussia Mönchengladbach': 'w g', 'Bayern Munich': 'r w', 'SC Paderborn': 'stripes b k', 'Schalke 04': 'b w / w b', 'VfB Stuttgart': 'band w r',
    'Hertha BSC': 'stripes b w', 'VfL Bochum': 'b w / b b', 'Darmstadt 98': 'b w', 'Greuther Fürth': 'hoops w g', '1. FC Heidenheim': 'r b', '1. FC Kaiserslautern': 'r w', 'Karlsruher SC': 'b w', 'Holstein Kiel': 'b w', '1. FC Magdeburg': 'b w',
    'VfL Osnabrück': 'p w', 'FC St. Pauli': 'br w / br br', 'VfL Wolfsburg': 'g w / g g',
    // Франція
    'Angers': 'stripes k w', 'Auxerre': 'w b', 'Brest': 'r w', 'Le Havre': 'sleeves s n', 'Le Mans': 'r a', 'Lens': 'stripes a r / r r', 'Lille': 'r n', 'Lorient': 'o k / k o', 'Lyon': 'w r', 'Marseille': 'w az', 'Monaco': 'diag r w',
    'Nice': 'stripes r k', 'Paris FC': 'n s', 'Paris Saint-Germain': 'pale n r / n n', 'Rennes': 'r k', 'Strasbourg': 'b w', 'Toulouse': 'p w', 'Troyes': 'b w / b b', 'Annecy': 'r w / w r', 'Boulogne': 'r k / k r', 'Clermont': 'r b / b r',
    'Dijon': 'r w', 'Dunkerque': 'b w / w b', 'Grenoble': 'b w / w b', 'Guingamp': 'r k', 'Laval': 'o k', 'Metz': 'm w / w m', 'Montpellier': 'n o', 'Nancy': 'w r', 'Nantes': 'y g', 'Pau': 'y n / n y', 'Red Star': 'w g', 'Reims': 'sleeves r w',
    'Rodez': 'r y', 'Saint-Étienne': 'g w / w g', 'Sochaux': 'y n / n y',
    // Україна
    'Bukovyna Chernivtsi': 'y k / k y', 'Chornomorets Odesa': 'stripes b k / k k', 'Dynamo Kyiv': 'w b', 'Karpaty Lviv': 'g w / w g', 'Kolos Kovalivka': 'w k / w w', 'Kryvbas Kryvyi Rih': 'r w', 'Kudrivka': 'b y', 'Livyi Bereh Kyiv': 'y b',
    'LNZ Cherkasy': 'p w', 'Kharkiv': 'm y', 'Obolon Kyiv': 'w g', 'Polissya Zhytomyr': 'g y / g g', 'Shakhtar Donetsk': 'o k / k o', 'Veres Rivne': 'r k / k r', 'Zorya Luhansk': 'w k / w w', 'Inhulets Petrove': 'y b', 'Metalist Kharkiv': 'y b / b y',
    'Prykarpattia-Blaho': 'g w', 'Viktoriya Sumy': 'b y', 'Nyva Ternopil': 'y g',
    // Португалія
    'Académico de Viseu': 'k w', 'Alverca': 'b r', 'Benfica': 'r w', 'Braga': 'sleeves r w', 'Casa Pia': 'k w', 'Estrela da Amadora': 'stripes r g', 'Famalicão': 'w b', 'Gil Vicente': 'r b', 'Marítimo': 'stripes g r', 'Moreirense': 'stripes g w',
    'Nacional': 'stripes k w', 'Porto': 'stripes b w', 'Rio Ave': 'stripes g w', 'Sporting CP': 'hoops g w', 'Vitória de Guimarães': 'w k',
    // Нідерланди
    'ADO Den Haag': 'y g', 'Ajax': 'pale w r', 'AZ': 'r w', 'Excelsior': 'stripes k r', 'Feyenoord': 'halves r w / k k', 'Go Ahead Eagles': 'r y', 'Groningen': 'stripes w g', 'Heerenveen': 'stripes b w', 'NEC': 'r k', 'PSV Eindhoven': 'stripes r w',
    'Sparta Rotterdam': 'stripes r w', 'Twente': 'r w', 'Utrecht': 'r w', 'PEC Zwolle': 'b w', 'Fortuna Sittard': 'y g / g y', 'Telstar': 'w b', 'Willem II': 'w r',
    // Туреччина
    'Alanyaspor': 'o g / g o', 'Amedspor': 'g r', 'Başakşehir': 'o n / n o', 'Çorum': 'r k / k r', 'Erzurumspor': 'stripes b w', 'Eyüpspor': 'stripes p y', 'Fenerbahçe': 'stripes y n / n n', 'Galatasaray': 'halves a r / w r', 'Gaziantep': 'stripes r k / k k',
    'Gençlerbirliği': 'stripes r k', 'Göztepe': 'stripes y r / k k', 'Kasımpaşa': 'w n', 'Kocaelispor': 'stripes g k / g g', 'Konyaspor': 'g w', 'Rizespor': 'stripes b g', 'Samsunspor': 'r w / w r', 'Trabzonspor': 'stripes m az',
    // Польща
    'Cracovia': 'stripes r w', 'GKS Katowice': 'y k', 'Górnik Zabrze': 'w b', 'Jagiellonia Białystok': 'stripes y r', 'Korona Kielce': 'y r', 'Lech Poznań': 'b w', 'Legia Warsaw': 'w g', 'Motor Lublin': 'y b', 'Piast Gliwice': 'b r',
    'Pogoń Szczecin': 'stripes n m', 'Radomiak Radom': 'g w', 'Śląsk Wrocław': 'g w', 'Widzew Łódź': 'r w', 'Wieczysta Kraków': 'y k', 'Wisła Kraków': 'r w', 'Wisła Płock': 'b w', 'Zagłębie Lubin': 'o k',
    // Бельгія
    'Anderlecht': 'p w', 'Beveren': 'y b / b y', 'Charleroi': 'stripes k w', 'Club Brugge': 'stripes b k', 'Genk': 'b w', 'Gent': 'b w', 'Kortrijk': 'r w', 'La Louvière': 'g w', 'Mechelen': 'stripes y r', 'OH Leuven': 'w k', 'Standard Liège': 'r w',
    'Union SG': 'y n', 'Zulte Waregem': 'r g',
    // Шотландія
    'Aberdeen': 'r w', 'Celtic': 'hoops g w', 'Dundee': 'n w', 'Dundee United': 'o k', 'Falkirk': 'n w / w r', 'Heart of Midlothian': 'm w', 'Hibernian': 'sleeves g w', 'Kilmarnock': 'stripes b w / w b', 'Motherwell': 'band a c', 'Rangers': 'b w',
    'St Johnstone': 'b w', 'St Mirren': 'stripes k w / k k',
    // Греція
    'AEK Athens': 'y k / k y', 'A.E. Kifisia': 'n w', 'Aris': 'y k', 'Asteras Tripolis': 'y b', 'Atromitos': 'w b', 'Iraklis': 'b w', 'OFI': 'k w', 'Olympiacos': 'stripes r w', 'Panathinaikos': 'g w', 'Panetolikos': 'y b', 'PAOK': 'stripes k w', 'Volos': 'r b',
    // Чехія
    'Bohemians 1905': 'g w', 'Hradec Králové': 'w k', 'Slovan Liberec': 'b w / b b', 'Mladá Boleslav': 'b w', 'Sigma Olomouc': 'b w', 'Pardubice': 'r w / w r', 'Viktoria Plzeň': 'b r', 'Slavia Prague': 'halves r w', 'Slovácko': 'b w / w b',
    'Sparta Prague': 'm w', 'Teplice': 'y b', 'Zbrojovka Brno': 'r w',
    // Данія
    'AGF': 'w n', 'Brøndby': 'y b / b y', 'Copenhagen': 'w b', 'Horsens': 'y k', 'Lyngby': 'b w', 'Midtjylland': 'k r', 'Nordsjælland': 'r y', 'OB': 'stripes b w / w w', 'Randers': 's w', 'Sønderjyske': 's w',
    // Австрія
    'Austria Lustenau': 'g w', 'Austria Wien': 'p w / w p', 'Grazer AK': 'r w', 'TSV Hartberg': 'b w', 'LASK': 'stripes k w', 'SK Rapid': 'g w', 'Red Bull Salzburg': 'w r', 'Sturm Graz': 'k w', 'WSG Tirol': 'g w', 'Wolfsberger': 'w k',
    // Швейцарія
    'Basel': 'halves r b', 'Grasshopper': 'halves b w', 'Lausanne-Sport': 'w b', 'Lugano': 'k w', 'Luzern': 'b w / w b', 'Servette': 'm w', 'St. Gallen': 'g w', 'Thun': 'r w', 'Vaduz': 'r w', 'Zürich': 'w b',
  };
  const NATIONS = {
    ARG: 'stripes s w / k w', BRA: 'y g / b w', GER: 'w k / k w', ENG: 'w n / n w', FRA: 'b w / w r', ESP: 'r y / b b', ITA: 'az w / w az', NED: 'o k / k o', POR: 'r g / g r', BEL: 'r k / r r', CRO: 'check w r / w b',
    UKR: 'y b / b y', POL: 'w r / r w', SCO: 'n w / w r', WAL: 'r w / r r', IRL: 'g w / w g', NIR: 'g w / w g', DEN: 'r w / w r', SWE: 'y b / b y', NOR: 'r n / w n', FIN: 'w b / b w', SUI: 'r w / w r', AUT: 'r w / w r',
    CZE: 'r w / w b', SVK: 'b w / b b', SRB: 'r w / r w', TUR: 'r w / w r', GRE: 'w b / w w', ROU: 'y b / b r', HUN: 'r w / w g', URU: 's k / k k', COL: 'y n / n r', CHI: 'r b / b w', PAR: 'stripes r w / b b', PER: 'sash w r / w w',
    ECU: 'y b / b r', MEX: 'g w / w r', USA: 'w n / n w', CAN: 'r w / r r', JPN: 'b w / b b', KOR: 'r k / k r', AUS: 'y g / g y', MAR: 'r g / g r', SEN: 'w g / w w', NGA: 'g w / g g', CIV: 'o g / w g', GHA: 'w k / w w', CMR: 'g r / r y',
    ALG: 'w g / w w', EGY: 'r w / k k', TUN: 'w r / w w', GEO: 'w r / w w', ALB: 'r k / k r', SVN: 'w b / w w', BIH: 'b w / b b', ISL: 'b w / b b', ISR: 'b w / w b', MKD: 'r y / r r', MNE: 'r a / r r',
  };

  const rgb = (h) => { h = String(h || '').replace('#', ''); if (h.length === 3) h = h.split('').map((c) => c + c).join(''); const n = parseInt(h, 16); return Number.isNaN(n) || h.length !== 6 ? null : [n >> 16, (n >> 8) & 255, n & 255]; };
  const hex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
  const lum = (h) => { const c = rgb(h); return c ? (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 : 0.5; };
  /** Різниця кольорів «на око» (0 — той самий, понад 100 — не сплутати). */
  const diff = (a, b) => {
    const x = rgb(a), y = rgb(b);
    if (!x || !y) return 0;
    const m = (x[0] + y[0]) / 2, d = [x[0] - y[0], x[1] - y[1], x[2] - y[2]];
    return Math.sqrt((2 + m / 256) * d[0] * d[0] + 4 * d[1] * d[1] + (2 + (255 - m) / 256) * d[2] * d[2]) / 3;
  };
  const mix = (a, b, k) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v * (1 - k) + y[i] * k)); };
  /** Колір тканини: чисті екранні кольори (#ff0000, #0000ff) на футболці кричать — беремо природніші. */
  function cloth(h) {
    const c = rgb(h);
    if (!c) return null;
    const [r, g, b] = c, max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (max < 40) return PALETTE.k;
    if (min > 244) return PALETTE.w;
    if (b > 150 && r < 60 && g < 60) return PALETTE.b;             // чистий синій → королівський синій
    if (r > 200 && g < 60 && b < 70) return PALETTE.r;             // чистий червоний
    if (r > 235 && g > 220 && b < 70) return PALETTE.y;            // чистий жовтий
    if (max > 245 && min < 12) return mix(h, '#808080', 0.12);
    return hex(c);
  }
  const COL = (t) => PALETTE[t] || null;
  function parse(text) {
    const [top, low] = text.split('/').map((x) => x.trim().split(/\s+/));
    const style = STYLES.includes(top[0]) ? top.shift() : 'plain';
    return { style, shirt: COL(top[0]), second: COL(top[1]) || COL('w'), shorts: low ? COL(low[0]) : null, socks: low ? COL(low[1]) : null };
  }
  /** Середній колір футболки — за ним видно, чи сплутаєш команди. */
  const SHARE = { plain: 0, sleeves: 0.15, stripes: 0.5, hoops: 0.5, halves: 0.5, quarters: 0.5, band: 0.2, pale: 0.3, sash: 0.2, diag: 0.5, cross: 0.25, check: 0.5 };
  const look = (k) => mix(k.shirt, k.second, SHARE[k.style]);
  /** Чи майже однакові дві форми: за середнім кольором і за головними кольорами. */
  const close = (a, b) => diff(look(a), look(b)) < 62 || (a.style === 'plain' || b.style === 'plain' ? diff(a.shirt, b.shirt) < 52 : diff(a.shirt, b.shirt) < 40 && diff(a.second, b.second) < 40);
  /** Кольори, яких на футболці багато: у смугастої — обидва, в однотонної — один. */
  const bulk = (k) => (SHARE[k.style] >= 0.45 ? [k.shirt, k.second] : [k.shirt]);
  /** Чи сплутаєш команди на полі: майже однакові або однотонна форма кольору чужих смуг (білі проти біло-синіх). */
  const clash = (a, b) => close(a, b) || ((bulk(a).length === 1 || bulk(b).length === 1) && bulk(a).some((x) => bulk(b).some((y) => diff(x, y) < 52)));

  let ids = null; // клуб з бази за id: назву клубу можна змінити, а форма лишається його
  const base = (c) => {
    if (!ids) { const db = root.FM_DB; if (!db) return null; ids = new Map(db.clubs.map((x) => [x.id, x])); }
    return ids.get(c.id) || null;
  };
  /** Чи змінив тренер кольори клубу сам («Редагування клубу») — тоді таблиця не діє. */
  function own(c) {
    if (c.kitOwn) return true;
    if (!c.edited) return false;
    const b = base(c), x = c.colors || [];
    return !b || b.colors[0] !== x[0] || (b.colors[1] || x[1]) !== x[1];
  }
  const memo = new Map();
  /** Домашня форма клубу чи збірної: { style, shirt, second, shorts, socks }. */
  function home(c) {
    const cols = c.colors || [], key = (c.id || c.nameEn) + '|' + cols.join() + '|' + (own(c) ? 1 : 0);
    if (memo.has(key)) return memo.get(key);
    const text = own(c) ? null : c.league == null && c.code && NATIONS[c.code] ? NATIONS[c.code] : CLUBS[(base(c) || c).nameEn];
    const none = cols[0] === '#cccccc' && cols[1] === '#333333'; // у базі кольорів немає
    const real = none ? [] : cols.map(cloth);
    let k;
    if (text) {
      k = parse(text);
      k.shorts = k.shorts || real[1] || k.shirt;
      k.socks = k.socks || real[2] || k.shorts;
    } else {
      const shirt = real[0] || COL('w');
      const second = real.find((x) => x && diff(x, shirt) > 60) || (lum(shirt) > 0.6 ? COL('n') : COL('w'));
      k = { style: 'plain', shirt, second, shorts: real[1] || (none ? COL('n') : shirt), socks: real[2] || shirt };
    }
    memo.set(key, k);
    return k;
  }
  /** Виїзна форма: інший колір клубу або білий чи темний — який не сплутати ні з домашньою, ні з формою суперника. */
  function away(c, rival) {
    const h = home(c), r = rival || h;
    const first = h.style === 'plain' && h.second === COL('a') ? [COL('w'), COL('n')] : [h.second, h.shorts]; // золотий — лише оздоблення
    const cand = [...first, COL('w'), COL('n'), COL('y'), COL('s'), COL('o')]
      .map((shirt) => ({ style: 'plain', shirt, second: diff(h.shirt, shirt) > 60 ? h.shirt : diff(h.second, shirt) > 60 ? h.second : lum(shirt) > 0.5 ? COL('n') : COL('w'), shorts: shirt, socks: shirt }));
    const far = (k) => diff(k.shirt, r.shirt) > 60 && (!SHARE[r.style] || diff(k.shirt, r.second) > 60); // не схожа на жоден колір суперника
    return cand.find((k) => !close(k, h) && !clash(k, r) && far(k)) || cand.find((k) => !clash(k, r)) || cand[2];
  }
  /** Форми двох команд на матч: гості перевдягаються, якщо кольори схожі. */
  function match(hc, ac) {
    const h = home(hc), a = home(ac);
    return [h, clash(h, a) ? away(ac, h) : a];
  }
  const KEEPERS = [['#c9d91f', '#1b1d20'], ['#1fb6d6', '#14202b'], ['#f08a24', '#1b1d20'], ['#e86aa6', '#1b1d20'], ['#8a939c', '#17181b'], ['#b69cf2', '#1c1630'], ['#6b3fa0', '#17181b']];
  /** Судді: чорна форма, а якщо в темному грає хтось із команд — жовта, блакитна або рожева. */
  const REFEREES = [['#1c1d20', '#f2d22e', '#141416'], ['#f2d22e', '#1c1d20', '#141416'], ['#7cc6ee', '#14213d', '#141416'], ['#ef7fae', '#1c1d20', '#141416']];
  function referee(kits) {
    const near = ([a]) => Math.min(...kits.flatMap((x) => [diff(a, look(x)), diff(a, x.shirt)]));
    const r = REFEREES.find((x) => near(x) > 80) || REFEREES.slice().sort((a, b) => near(b) - near(a))[0];
    return { style: 'plain', shirt: r[0], second: r[1], shorts: r[2], socks: r[2] };
  }
  /** Форма воротарів: якнайменше схожа на команди, на суддю й одна на одну; за рівних — перша в списку. */
  function keepers(kits) {
    const out = [], ref = referee(kits).shirt;
    const far = (a) => Math.min(diff(a, ref), ...kits.flatMap((x) => [diff(a, look(x)), diff(a, x.shirt)]), ...out.map((o) => diff(a, o.shirt)));
    for (let i = 0; i < 2; i++) {
      const best = Math.max(...KEEPERS.map(([a]) => Math.min(far(a), 90)));
      const k = KEEPERS.find(([a]) => Math.min(far(a), 90) === best);
      out.push({ style: 'plain', shirt: k[0], second: k[1], shorts: k[1], socks: k[1] });
    }
    return out;
  }
  /** Два кольори клубу для емблеми, смуг і тла: головний і помітно інший. */
  function pair(c) {
    if (own(c)) return [c.colors[0] || '#cccccc', c.colors[1] || c.colors[0] || '#333333'];
    const k = home(c);
    return [k.shirt, diff(k.shirt, k.second) > 45 ? k.second : lum(k.shirt) > 0.5 ? PALETTE.n : PALETTE.w];
  }
  FM.kits = { STYLES, PALETTE, CLUBS, NATIONS, parse, home, away, match, keepers, referee, pair, clash, look, diff, lum, cloth, mix };
  if (typeof module !== 'undefined' && module.exports) module.exports = FM;
})(typeof window !== 'undefined' ? window : globalThis);
