// Airline names and codes. Flighty exports airlines as ICAO codes (IGO, ASA)
// and flight numbers without a prefix (5099). This table turns them into a
// readable name (IndiGo) and the IATA code used on tickets (6E5099).
// Hand written: ICAO code, IATA code, name.
const TABLE = `
AAL AA American Airlines|DAL DL Delta|UAL UA United|SWA WN Southwest|ASA AS Alaska Airlines
JBU B6 JetBlue|NKS NK Spirit|FFT F9 Frontier|HAL HA Hawaiian Airlines|AAY G4 Allegiant
SCX SY Sun Country|MXY MX Breeze Airways|VXP XP Avelo|SKW OO SkyWest|RPA YX Republic Airways
ENY MQ Envoy|QXE QX Horizon Air|EDV 9E Endeavor Air|JIA OH PSA Airlines|PDT PT Piedmont
ASH YV Mesa Airlines|GJS G7 GoJet
ACA AC Air Canada|ROU RV Air Canada Rouge|JZA QK Jazz|WJA WS WestJet|POE PD Porter
TSC TS Air Transat|FLE F8 Flair
AMX AM Aeromexico|VOI Y4 Volaris|VIV VB Viva Aerobus|LAN LA LATAM|TAM JJ LATAM Brasil
AVA AV Avianca|CMP CM Copa Airlines|GLO G3 Gol|AZU AD Azul|ARG AR Aerolineas Argentinas|JAT JA JetSMART
BAW BA British Airways|VIR VS Virgin Atlantic|EZY U2 easyJet|RYR FR Ryanair|AFR AF Air France
KLM KL KLM|DLH LH Lufthansa|SWR LX Swiss|AUA OS Austrian|BEL SN Brussels Airlines|EWG EW Eurowings
CFG DE Condor|IBE IB Iberia|VLG VY Vueling|AEA UX Air Europa|TAP TP TAP Air Portugal|ITY AZ ITA Airways
SAS SK SAS|FIN AY Finnair|NAX DY Norwegian|ICE FI Icelandair|EIN EI Aer Lingus|LOT LO LOT Polish
THY TK Turkish Airlines|PGT PC Pegasus|WZZ W6 Wizz Air|AEE A3 Aegean|CSA OK Czech Airlines
TRA HV Transavia|EXS LS Jet2|TOM BY TUI|LOG LM Loganair
UAE EK Emirates|QTR QR Qatar Airways|ETD EY Etihad|SVA SV Saudia|GFA GF Gulf Air|OMA WY Oman Air
FDB FZ flydubai|ABY G9 Air Arabia|KAC KU Kuwait Airways|RJA RJ Royal Jordanian|MEA ME Middle East Airlines
ELY LY El Al|MSR MS EgyptAir|KNE XY flynas|RAM AT Royal Air Maroc
ETH ET Ethiopian|KQA KQ Kenya Airways|SAA SA South African|RWD WB RwandAir
AIC AI Air India|IGO 6E IndiGo|AKJ QP Akasa Air|SEJ SG SpiceJet|AXB IX Air India Express
VTI UK Vistara|GOW G8 Go First|LLR 9I Alliance Air
SIA SQ Singapore Airlines|TGW TR Scoot|CPA CX Cathay Pacific|HKE UO HK Express|CRK HX Hong Kong Airlines
JAL JL Japan Airlines|ANA NH ANA|APJ MM Peach|KAL KE Korean Air|AAR OZ Asiana|JNA LJ Jin Air
JJA 7C Jeju Air|TWB TW T'way Air|CAL CI China Airlines|EVA BR EVA Air|SJX JX Starlux
CCA CA Air China|CES MU China Eastern|CSN CZ China Southern|CHH HU Hainan Airlines|CXA MF Xiamen Air
CSH FM Shanghai Airlines|CSZ ZH Shenzhen Airlines|CQH 9C Spring Airlines
THA TG Thai Airways|AIQ FD Thai AirAsia|BKP PG Bangkok Airways|TLM SL Thai Lion Air
MAS MH Malaysia Airlines|AXM AK AirAsia|GIA GA Garuda Indonesia|LNI JT Lion Air|BTK ID Batik Air
PAL PR Philippine Airlines|CEB 5J Cebu Pacific|HVN VN Vietnam Airlines|VJC VJ VietJet
ALK UL SriLankan|BBC BG Biman|PIA PK PIA|RBA BI Royal Brunei|UZB HY Uzbekistan Airways|KZR KC Air Astana
QFA QF Qantas|JST JQ Jetstar|VOZ VA Virgin Australia|ANZ NZ Air New Zealand|FJI FJ Fiji Airways|RXA ZL Rex
`;

const BY_ICAO = new Map();
const BY_IATA = new Map();
for (const entry of TABLE.split(/[|\n]/).map((s) => s.trim()).filter(Boolean)) {
  const [icao, iata, ...name] = entry.split(' ');
  const a = { icao, iata, name: name.join(' ') };
  BY_ICAO.set(icao, a);
  if (!BY_IATA.has(iata)) BY_IATA.set(iata, a);
}

// raw: whatever the file has in its airline column (a name, an ICAO or an
// IATA code). flight: the flight number column, with or without a prefix.
// Returns { name, code, flight } where code is the IATA code when known.
export function resolveAirline(raw = '', flight = '') {
  const key = raw.trim().toUpperCase();
  let num = flight.replace(/[\s-]+/g, '').toUpperCase(); // "EK 501" -> EK501
  let hit = BY_ICAO.get(key) || (key.length === 2 ? BY_IATA.get(key) : null);
  // No airline given: the flight number says which one (EK501 is Emirates).
  if (!key) hit = BY_IATA.get(num.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])\d/)?.[1]) || null;
  const name = hit ? hit.name : raw.trim();
  // Otherwise take the code from the flight number (EK501), else a short raw code.
  const prefix = num.match(/^([A-Z][A-Z0-9]|[0-9][A-Z])\d/)?.[1];
  const code = hit ? hit.iata : prefix || (key.length <= 3 ? key : '');
  // A bare number gets the airline's code in front, as printed on tickets.
  if (/^\d+$/.test(num) && code) num = `${code}${num}`;
  return { name, code, flight: num };
}
