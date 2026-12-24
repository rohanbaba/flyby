// Small RFC 4180 CSV parser: handles quotes, escaped quotes, separators and
// newlines inside quoted fields, CRLF line endings and a UTF-8 BOM.
// The separator is detected from the header line: comma, semicolon (Excel in
// much of Europe) or tab.

// A file's bytes as text. Excel also saves UTF-16 and old Windows encodings.
export function decodeText(bytes) {
  const [a, b] = new Uint8Array(bytes.buffer ?? bytes, bytes.byteOffset ?? 0, Math.min(2, bytes.byteLength));
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

function detectSeparator(text) {
  const firstLine = text.slice(0, text.search(/\r|\n|$/));
  const count = (ch) => firstLine.split(ch).length - 1;
  const best = [',', ';', '\t'].map((ch) => [ch, count(ch)]).sort((a, b) => b[1] - a[1])[0];
  return best[1] > 0 ? best[0] : ',';
}

// Returns rows of fields. Each row also carries .line: the file line it
// starts on (1-based), so skipped rows can be reported accurately.
export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const sep = detectSeparator(text);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    row.push(field);
    field = '';
    if (row.length > 1 || row[0].trim() !== '') {
      row.line = rowLine;
      rows.push(row);
    }
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        if (c === '\n') line++;
        field += c;
      }
    } else if (c === '"' && field.trim() === '') {
      // A quote only opens a quoted field at its start; elsewhere (like
      // 5" in a notes column) it is an ordinary character.
      field = '';
      inQuotes = true;
    } else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
      line++;
      rowLine = line;
    } else field += c;
  }
  if (field !== '' || row.length) endRow();
  return rows;
}

// Parse into objects keyed by header. Each object has a hidden __line.
export function parseCsvObjects(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const keys = header.map((h) => h.trim());
  return rows.map((r) => {
    const o = Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()]));
    Object.defineProperty(o, '__line', { value: r.line, enumerable: false });
    return o;
  });
}
