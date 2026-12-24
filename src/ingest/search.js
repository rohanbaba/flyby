// Finds airports as you type: by code, city, name or country.

// Busiest hubs, most important first. Breaks ties between large airports in
// one city, so "London" lists Heathrow before Luton.
const HUBS = `ATL DXB LHR HND DFW DEN IST ORD LAX CDG DEL AMS JFK FRA SIN ICN MAD CAN PVG BKK BOM HKG MIA SFO DOH
BCN MEX SEA MCO EWR LAS CLT PHX KUL IAH CGK NRT BOS FCO MUC LGW SYD YYZ MNL PEK SZX TPE GRU SGN AUH BLR JED RUH
MEL VIE ZRH CPH LIS OSL ARN DUB ATH MAN BRU HEL WAW PRG BUD ORY MXP KIX HAN DPS HYD MAA CCU CMB DAC KTM MLE JNB CPT
NBO CAI ADD LOS CMN BOG LIM SCL EZE GIG CUN YVR YUL AKL BNE PER LGA IAD MSP DTW PHL SLC SAN TPA AUS BNA HNL FLL PMI
AGP STN LTN EDI GVA NCE HAM BER DUS OTP SVO TLV AMM KWI BAH MCT PNQ GOI AMD COK`.split(/\s+/);
const HUB_RANK = new Map(HUBS.map((code, i) => [code, i]));

// What else people call a place: older names, names in other languages, and the
// codes that stand for all airports of a city.
const OTHER = {
  DEL: 'new delhi', BOM: 'bombay', CCU: 'calcutta', MAA: 'madras', BLR: 'bangalore', TRV: 'trivandrum', COK: 'cochin|ernakulam', CCJ: 'kozhikode',
  IXE: 'mangalore', PNQ: 'poona', BDQ: 'baroda', VNS: 'banaras|benares|kashi', TRZ: 'trichy', VTZ: 'vizag', MYQ: 'mysuru', IXU: 'chhatrapati sambhajinagar', IXD: 'prayagraj',
  SGN: 'saigon', RGN: 'rangoon', PEK: 'peking|bjs', PKX: 'peking|bjs', CAN: 'canton', DAC: 'dacca', KBP: 'kiev', IEV: 'kiev', IST: 'constantinople', NQZ: 'nur-sultan',
  JFK: 'nyc|new york city', LGA: 'nyc|new york city', EWR: 'nyc|new york city', ORD: 'chi', MDW: 'chi', IAD: 'washington dc|washington d.c.|was', DCA: 'washington dc|washington d.c.|was',
  LAX: 'la', SFO: 'sf', LAS: 'vegas', HNL: 'hawaii|oahu', OGG: 'hawaii|maui', KOA: 'hawaii|big island', LIH: 'hawaii|kauai',
  LHR: 'lon', LGW: 'lon', STN: 'lon', LTN: 'lon', LCY: 'lon', CDG: 'par', ORY: 'par', FCO: 'roma', CIA: 'roma', MXP: 'milano|mil', LIN: 'milano|mil', BGY: 'milano|mil',
  MUC: 'münchen', VIE: 'wien', PRG: 'praha', WAW: 'warszawa', CPH: 'københavn', GOT: 'göteborg', GVA: 'genève|genf', ZRH: 'zürich', LIS: 'lisboa', ATH: 'athina', BRU: 'bruxelles|brussel',
  VCE: 'venezia', NAP: 'napoli', TRN: 'torino', LED: 'saint petersburg|leningrad', SVO: 'mow|moskva', DME: 'mow|moskva', VKO: 'mow|moskva', OTP: 'bucuresti',
  HND: 'tyo', NRT: 'tyo', KIX: 'osa', ITM: 'osa', ICN: 'sel', GMP: 'sel', GRU: 'sao', CGH: 'sao', GIG: 'rio', SDU: 'rio', EZE: 'bue', AEP: 'bue', YYZ: 'yto', YUL: 'ymq', ARN: 'sto',
};

// "São Paulo" is found by typing "sao", and "Łódź" by "lodz".
const LETTERS = { ł: 'l', ø: 'o', ı: 'i', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ð: 'd', þ: 'th' };
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/[łøıđßæœðþ]/g, (c) => LETTERS[c]);

const indexes = new WeakMap();
function indexOf(airports) {
  if (!indexes.has(airports)) {
    indexes.set(airports, Object.entries(airports).map(([code, a]) => ({
      code, a, lc: code.toLowerCase(), icao: (a.icao || '').toLowerCase(), city: plain(a.city || ''), aka: [a.aka, ...(OTHER[code] || '').split('|')].filter(Boolean).map(plain), name: plain(a.name), country: plain(a.country || ''),
      // Bigger is better: hubs first, then large, medium and small airports.
      size: HUB_RANK.has(code) ? 5 - HUB_RANK.get(code) / HUBS.length : a.r || 0,
    })));
  }
  return indexes.get(airports);
}

// How many letters differ, with two swapped ones counting as one mistake.
function mistakes(a, b, most) {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let before = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] !== b[j - 1]));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    [before, last] = [last, row];
  }
  return last[b.length];
}

// For a typing mistake: cities spelled almost like it, marked as a guess.
function guess(airports, q, limit) {
  if (q.length < 4) return [];
  const most = q.length < 7 ? 1 : 2;
  return indexOf(airports).filter((e) => e.size >= 2)
    .map((e) => ({ code: e.code, airport: e.a, guess: true, off: Math.min(...[e.city, ...e.aka].map((x) => mistakes(q, x, most))), size: e.size }))
    .filter((e) => e.off <= most).sort((x, y) => x.off - y.off || y.size - x.size).slice(0, Math.min(limit, 3))
    .map(({ code, airport }) => ({ code, airport, guess: true }));
}

// Returns up to `limit` of { code, airport }, best match first. With `guess`
// it is only spelled alike: show it, but don't choose it for someone.
export function searchAirports(airports, query, limit = 6) {
  const q = plain(query).trim();
  if (!q) return [];
  const words = q.split(/[\s,]+/).filter(Boolean);
  let hits = [];
  for (const e of indexOf(airports)) {
    let score = 0;
    if (e.city === q && e.size >= 3) score = 101; // "goa" is Goa before it is Genoa's code
    else if (e.lc === q || (q.length === 4 && e.icao === q)) score = e.size ? 100 : 55; // a tiny airport's code never hides a big city
    else if (e.city === q || e.aka.includes(q)) score = 60;
    else if (e.city.startsWith(q) || e.aka.some((x) => x.startsWith(q))) score = 50;
    else if (e.name.startsWith(q)) score = 40;
    else {
      // Every word typed has to start a word somewhere: "london heath".
      const all = ` ${e.lc} ${e.city} ${e.aka.join(' ')} ${e.name} ${e.country}`.replace(/[-/().]/g, ' ');
      if (words.every((w) => all.includes(` ${w}`))) score = 30;
      else if (q.length === 2 && e.lc.startsWith(q)) score = 5;
    }
    // Size decides between similar matches, so a big city beats a tiny field.
    if (score) hits.push({ code: e.code, airport: e.a, size: e.size, exact: score >= 55 && e.lc === q, score: score + e.size * 8 });
  }
  if (!hits.length) return guess(airports, q, limit);
  // Heliports, air bases and closed fields only when nothing better fits.
  if (hits.some((h) => h.size >= 2)) hits = hits.filter((h) => h.size || h.exact);
  return hits.sort((x, y) => y.score - x.score || x.code.localeCompare(y.code)).slice(0, limit).map(({ code, airport }) => ({ code, airport }));
}
