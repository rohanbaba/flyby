// Finds airports as you type: by code, city, name or country.

// Busiest hubs, most important first. Breaks ties between large airports in
// one city, so "London" lists Heathrow before Luton.
const HUBS = `ATL DXB LHR HND DFW DEN IST ORD LAX CDG DEL AMS JFK FRA SIN ICN MAD CAN PVG BKK BOM HKG MIA SFO DOH
BCN MEX SEA MCO EWR LAS CLT PHX KUL IAH CGK NRT BOS FCO MUC LGW SYD YYZ MNL PEK SZX TPE GRU SGN AUH BLR JED RUH
MEL VIE ZRH CPH LIS OSL ARN DUB ATH MAN BRU HEL WAW PRG BUD ORY MXP KIX HAN DPS HYD MAA CCU CMB DAC KTM MLE JNB CPT
NBO CAI ADD LOS CMN BOG LIM SCL EZE GIG CUN YVR YUL AKL BNE PER LGA IAD MSP DTW PHL SLC SAN TPA AUS BNA HNL FLL PMI
AGP STN LTN EDI GVA NCE HAM BER DUS OTP SVO TLV AMM KWI BAH MCT PNQ GOI AMD COK`.split(/\s+/);
const HUB_RANK = new Map(HUBS.map((code, i) => [code, i]));

// "São Paulo" is found by typing "sao", and "Łódź" by "lodz".
const LETTERS = { ł: 'l', ø: 'o', ı: 'i', đ: 'd', ß: 'ss', æ: 'ae', œ: 'oe', ð: 'd', þ: 'th' };
const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[łøıđßæœðþ]/g, (c) => LETTERS[c]);

const indexes = new WeakMap();
function indexOf(airports) {
  if (!indexes.has(airports)) {
    indexes.set(airports, Object.entries(airports).map(([code, a]) => ({
      code, a, lc: code.toLowerCase(), icao: (a.icao || '').toLowerCase(), city: plain(a.city || ''), aka: plain(a.aka || ''), name: plain(a.name), country: plain(a.country || ''),
      // Bigger is better: hubs first, then large, medium and small airports.
      size: HUB_RANK.has(code) ? 5 - HUB_RANK.get(code) / HUBS.length : a.r || 0,
    })));
  }
  return indexes.get(airports);
}

// Returns up to `limit` of { code, airport }, best match first.
export function searchAirports(airports, query, limit = 6) {
  const q = plain(query).trim();
  if (!q) return [];
  const words = q.split(/[\s,]+/).filter(Boolean);
  const hits = [];
  for (const e of indexOf(airports)) {
    let score = 0;
    if (e.city === q && e.size >= 3) score = 101; // "goa" is Goa before it is Genoa's code
    else if (e.lc === q || (q.length === 4 && e.icao === q)) score = e.size ? 100 : 55; // a tiny airport's code never hides a big city
    else if (e.city === q || e.aka === q) score = 60;
    else if (e.city.startsWith(q) || (e.aka && e.aka.startsWith(q))) score = 50;
    else if (e.name.startsWith(q)) score = 40;
    else {
      // Every word typed has to start a word somewhere: "london heath".
      const all = ` ${e.lc} ${e.city} ${e.aka} ${e.name} ${e.country}`.replace(/[-/().]/g, ' ');
      if (words.every((w) => all.includes(` ${w}`))) score = 30;
      else if (q.length === 2 && e.lc.startsWith(q)) score = 5;
    }
    // Size decides between similar matches, so a big city beats a tiny field.
    if (score) hits.push({ code: e.code, airport: e.a, score: score + e.size * 8 });
  }
  return hits.sort((x, y) => y.score - x.score || x.code.localeCompare(y.code)).slice(0, limit).map(({ code, airport }) => ({ code, airport }));
}
