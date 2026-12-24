const pad = n => String(n).padStart(2, '0');
export const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function parseTime(s) {
  const m = String(s || '').trim().match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})[ T]+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const n = m.slice(1).map(Number), d = new Date(n[0], n[1] - 1, n[2], n[3], n[4]);
  return d.getMonth() === n[1] - 1 && d.getDate() === n[2] && n[3] < 24 && n[4] < 60 ? d : null;
}
export function roundUp10(d) {
  const r = new Date(d);
  r.setSeconds(0, 0);
  r.setMinutes(Math.ceil(r.getMinutes() / 10) * 10);
  return r;
}

// 네이버 예약은 10분 단위. 1일 건수를 정하면 다음 날 같은 시작 시각부터 이어서 배치한다.
export function schedule(count, start, interval, daily) {
  const step = Math.max(10, Math.ceil(interval / 10) * 10), base = roundUp10(start);
  if (daily > 0 && (daily - 1) * step >= 1440) throw new Error('간격과 1일 건수가 하루를 넘습니다. 간격을 줄이거나 건수를 줄여 주세요.');
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(base);
    if (daily > 0) d.setDate(d.getDate() + Math.floor(i / daily));
    d.setMinutes(d.getMinutes() + (daily > 0 ? i % daily : i) * step);
    return d;
  });
}

// 이미 예약한 시각들과 간격만큼 떨어진 가장 빠른 시각. booked는 밀리초 목록
export function freeTime(start, interval, booked) {
  const gap = Math.max(10, Math.ceil(interval / 10) * 10) * 60000;
  for (let d = roundUp10(start); ;) {
    const near = booked.filter(b => Math.abs(b - d) < gap);
    if (!near.length) return d;
    d = roundUp10(new Date(Math.max(...near) + gap));
  }
}
// 글마다 간격을 지키며 빈 시각을 차례로 고른다.
export function placeTimes(count, start, interval, booked) {
  const used = [...booked], out = [];
  for (let i = 0; i < count; i++) { const d = freeTime(out.at(-1) || start, interval, used); used.push(+d); out.push(d); }
  return out;
}

async function inflate(bytes) {
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = {};
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('xlsx 파일이 아닙니다.');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), o = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl));
    if (/sharedStrings\.xml$|worksheets\/[^/]+\.xml$/.test(name)) {
      const at = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), raw = u8.slice(at, at + size);
      files[name] = new TextDecoder().decode(method ? await inflate(raw) : raw);
    }
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return files;
}
const txt = el => [...el.getElementsByTagName('t')].filter(t => t.parentNode.nodeName !== 'rPh').map(t => t.textContent).join('');

async function readXlsx(buf) {
  const f = await unzip(buf), xml = s => new DOMParser().parseFromString(s, 'text/xml');
  const ss = Object.keys(f).find(k => k.endsWith('sharedStrings.xml'));
  const shared = ss ? [...xml(f[ss]).getElementsByTagName('si')].map(txt) : [];
  const sheet = Object.keys(f).filter(k => k.includes('worksheets/')).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))[0];
  if (!sheet) throw new Error('시트를 찾지 못했습니다.');
  return [...xml(f[sheet]).getElementsByTagName('row')].map(r => {
    const row = [];
    for (const c of r.getElementsByTagName('c')) {
      const col = [...(c.getAttribute('r') || 'A1').replace(/\d/g, '')].reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
      const type = c.getAttribute('t'), val = c.getElementsByTagName('v')[0]?.textContent ?? '';
      row[col] = type === 's' ? shared[+val] : type === 'inlineStr' ? txt(c) : val;
    }
    return Array.from(row, v => v ?? '');
  });
}
export function parseCsv(t) {
  const rows = [[]];
  let cur = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cur += c; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { rows.at(-1).push(cur); cur = ''; }
    else if (c === '\n') { rows.at(-1).push(cur.replace(/\r$/, '')); cur = ''; rows.push([]); }
    else cur += c;
  }
  rows.at(-1).push(cur);
  return rows;
}

// 열 순서: 키워드, 메모, 예약시간. 첫 줄이 제목 줄이면 건너뛴다.
export async function readSheet(file) {
  const buf = await file.arrayBuffer();
  let rows;
  if (/\.xlsx$/i.test(file.name)) rows = await readXlsx(buf);
  else if (/\.csv$/i.test(file.name)) {
    let t;
    try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('euc-kr').decode(buf); }
    rows = parseCsv(t);
  } else throw new Error('.xlsx 또는 .csv 파일만 읽을 수 있습니다.');
  if (/키워드|keyword/i.test(rows[0]?.[0] || '')) rows.shift();
  return rows.filter(r => String(r[0] || '').trim()).map(r => {
    const raw = String(r[2] ?? '').trim();
    let d = parseTime(raw);
    if (/^\d{5}(\.\d+)?$/.test(raw)) { // 엑셀 날짜 서식은 일련번호로 저장된다.
      const u = new Date(Math.round((+raw - 25569) * 1440) * 60000);
      d = new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes());
    }
    return { keyword: String(r[0]).trim(), memo: String(r[1] ?? '').trim(), time: d ? fmt(d) : raw, status: '대기' };
  });
}
