// 매물로 쓰는 정보성 글: 금액은 대략만 적고, 최근 3개월 실거래가를 표로 붙인다.
import { trades } from './usage.js';

const HOME = ['AP', 'JS', 'OP', 'RB', 'RC', 'AB', 'JB', 'OB', 'VL', 'DD', 'JW', 'OR'];
export const isHome = L => HOME.includes(L.offeringsGbn);
const won = n => { const e = Math.floor(n / 10000), r = n % 10000; return `${e ? `${e}억` : ''}${e && r ? ' ' : ''}${r ? `${r}만` : ''}원`; };
const floorTo = (n, u) => Math.max(u, Math.floor(n / u) * u), roundTo = (n, u) => Math.max(u, Math.round(n / u) * u);
// 만원 단위 금액. 집은 '14억원대', 집이 아니면 '24억원선'
const band = n => `${won(n >= 10000 ? floorTo(n, 10000) : n >= 1000 ? floorTo(n, 1000) : n >= 100 ? floorTo(n, 100) : floorTo(n, 10))}대`;
const line = n => `${won(n >= 100000 ? roundTo(n, 10000) : n >= 10000 ? roundTo(n, 5000) : n >= 1000 ? roundTo(n, 500) : roundTo(n, 50))}선`;
const rentBand = n => `${won(n >= 10 ? floorTo(n, 10) : Math.round(n))}대`, rentLine = n => `${won(n >= 100 ? roundTo(n, 10) : roundTo(n, 5))}선`;

// text: 글에 넣을 문장, short: 표에 넣을 값, map: 정확한 금액을 대신할 말
export function roughPrice(L) {
  const home = isHome(L), sale = +L.dealPrice || 0, dep = +L.deposit || 0, rent = +L.rent || 0, big = home ? band : line;
  const map = [[sale, big], [dep, big], [rent, home ? rentBand : rentLine]].filter(([n]) => n > 0).map(([n, f]) => [n, f(n)]);
  const ask = '자세한 금액은 따로 문의해 주세요.', lease = L.offerGbn === 'L', monthly = L.offerGbn === 'M' || L.offerGbn === 'T';
  const name = monthly ? '월세' : lease ? '전세' : '매매', main = monthly ? (home ? rentBand : rentLine)(rent) : big(lease ? dep : sale);
  const short = `${name} ${monthly && home && dep ? `보증금 ${band(dep)} / 월세 ${main}` : main}`.replace('월세 보증금', '보증금');
  const text = home ? `${monthly && dep ? `보증금은 ${band(dep)}, 월세는 ${main}` : `${name} 가격은 ${main}`}에 나와 있습니다. ${ask}` : `${name} 가격은 ${monthly ? '월세 ' : ''}${main} 정도 하고 있습니다. ${ask}`;
  return { text, short, map, pair: monthly ? [dep, rent] : null, key: main };
}

const MONEY = /\d[\d,.]*\s*억(?:\s*\d[\d,.]*\s*천?\s*(?:만\s*원?|원)?)?(?:\s*원)?|\d[\d,.]*\s*천\s*만\s*원?|\d[\d,.]*\s*만\s*원|\d{1,3}(?:,\d{3})+\s*원|\d{5,}\s*원/g;
const PAIR = /(?<![\d./-])(\d[\d,]*억?\s?\d*[\d,]*만?)\s*\/\s*(\d[\d,]*)(?:\s*만\s*원?)?(?![\d/.-])/g;
const num = t => parseFloat(String(t).replace(/,/g, '')) || 0;
// '1억 5,000만원', '3천만원', '35,000,000원'을 만원 단위로 바꾼다
export function manwon(t) {
  const x = t.replace(/\s/g, ''), e = x.match(/^([\d,.]+)억(.*)$/), small = y => (/천/.test(y) ? num(y) * 1000 : num(y));
  if (e) return Math.round(num(e[1]) * 10000 + small(e[2]));
  return Math.round(/만/.test(x) ? small(x) : num(x) / 10000);
}
// 글에 정확한 금액이 나오면 대략의 금액으로 바꾼다. 이미 '억원대', '만원선'이면 그대로 둔다.
export function hidePrice(text, price) {
  const pair = (m, a, b) => (price.pair && manwon(/억|만/.test(a) ? a : `${a}만`) === price.pair[0] && num(b) === price.pair[1] ? price.short : m);
  return (text || '').replace(PAIR, pair).replace(MONEY, (m, at, all) => {
    if (/^\s*(대|선|정도\s*대)/.test(all.slice(at + m.length))) return m;
    const hit = price.map.find(([n]) => n === manwon(m));
    return hit ? hit[1] + (/\s$/.test(m) ? ' ' : '') : m;
  });
}

// 글에 가격 문장이 빠졌으면 가격을 다루는 소제목 밑에, 없으면 마지막 소제목 앞에 넣는다.
export function addPrice(body, text) {
  const l = body.split('\n'), heads = l.flatMap((x, i) => (/^##\s/.test(x) ? [i] : [])), at = heads.find(i => /가격|금액|시세|비용/.test(l[i]));
  if (at !== undefined) l.splice(at + 1, 0, '', text); else l.splice(heads.at(-1) ?? l.length, 0, '## 가격은 어느 정도인가요', '', text, '');
  return l.join('\n');
}

// 정보성 글에 쓸 매물. 정확한 가격, 지번, 동, 매물번호와 매물설명 원문은 넣지 않는다.
export function infoItem(item) {
  const L = item.raw, price = roughPrice(L), region = [L.city, L.gu, L.dongArea].filter(Boolean).join(' ');
  const facts = item.facts.filter(f => !/^(네이버 매물번호|융자|임차권등기명령): /.test(f) && !/: 확인 필요$/.test(f)).map(f => (f.startsWith('가격: ') ? `가격: ${price.short} (자세한 금액은 문의)` : f.startsWith('소재지: ') && region ? `소재지: ${region}` : f));
  const note = (item.note || '').replace(PAIR, '').replace(MONEY, '');
  return { ...item, facts, note, price, strict: false, missing: [], notes: [], info: true };
}

// ── 실거래가 ──
const KINDS = { AP: 'apt', JS: 'apt', RB: 'apt', RC: 'apt', AB: 'apt', JB: 'apt', OP: 'offi', OB: 'offi', VL: 'rh', DD: 'sh', JW: 'sh', OR: 'sh', SJ: 'sh' };
const flat = t => String(t || '').replace(/\s|\(.*?\)|아파트|오피스텔|주상복합/g, '').toLowerCase();
const shortCity = c => (/^(경상|전라|충청)[남북]도$/.test(c) ? c[0] + c[2] : c.slice(0, 2));
let regions = null;
export async function regionCode(L) {
  if (/^\d{10}$/.test(L.cortarNo || '')) return String(L.cortarNo).slice(0, 5);
  regions ??= await (await fetch(chrome.runtime.getURL('land/regions.json'))).json();
  return findCode(regions, L);
}
export function findCode(list, { city = '', gu = '', dongArea = '' }) {
  const t = `${city} ${gu}`.trim().split(/\s+/), dong = dongArea.trim().split(/\s+/).at(-1);
  const gus = Object.entries(list).filter(([, [name]]) => { const n = name.split(' '); return shortCity(n[0]) === shortCity(t[0]) && n.slice(1).join('') === t.slice(1).join(''); });
  const hit = gus.length > 1 ? gus.filter(([, [, dongs]]) => Object.values(dongs).some(d => d.split(' ').at(-1) === dong)) : gus;
  return hit.length === 1 ? hit[0][0] : '';
}
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// 같은 단지의 거래가 있으면 그것만, 없으면 같은 동에서 면적이 비슷한 거래를 고른다.
export function pickDeals(list, L, kind, rent, now = new Date()) {
  const from = new Date(now); from.setMonth(from.getMonth() - 3);
  const monthly = L.offerGbn !== 'L', size = +L.exclusiveSpace || (kind === 'sh' || kind === 'nrg' ? +L.totalArea : 0) || 0, name = flat(L.complexName);
  const all = list.filter(x => x.d >= ymd(from) && x.d <= ymd(now) && (!rent || (monthly ? x.rent > 0 : !x.rent)));
  const near = (l, r) => (size ? l.filter(x => x.area && Math.abs(x.area - size) <= size * r) : l), last = l => [...l].sort((a, b) => (a.d < b.d ? 1 : -1)).slice(0, 10);
  const same = name.length > 1 ? all.filter(x => { const n = flat(x.name); return n.length > 1 && (n === name || (Math.min(n.length, name.length) > 2 && (n.includes(name) || name.includes(n)))); }) : [];
  if (same.length) { const l = near(same, .1); return { rows: last(l.length ? l : same), by: L.complexName, like: !!l.length && !!size }; }
  const l = near(all, .3);
  return { rows: last(l), by: L.dongArea, like: !!size };
}
const cell = t => String(t || '-').replace(/\s*\|\s*/g, ' ').trim();
const cut = n => (n ? `${Math.round(n * 100) / 100}㎡` : '-');
// 실거래가 표가 들어갈 글. 거래가 없으면 빈 글자를 준다.
export async function dealSection(item, log, now = new Date()) {
  const L = item.raw, kind = KINDS[L.offeringsGbn] || 'nrg', rent = L.offerGbn !== 'S';
  if (L.offeringsGbn === 'TJ') { log('토지 실거래가는 넣지 않습니다.'); return ''; }
  if (kind === 'nrg' && rent) { log('상가, 사무실의 월세와 전세는 나라에서 실거래가를 공개하지 않아 표를 넣지 않습니다.'); return ''; }
  const code = await regionCode(L);
  if (!code) { log('매물의 지역을 찾지 못해 실거래가 표를 넣지 않습니다.', 'warn'); return ''; }
  const { rows, by, like } = pickDeals(await trades({ kind, rent, code, dong: L.dongArea.trim().split(/\s+/).at(-1) }), L, kind, rent, now);
  if (!rows.length) { log('최근 3개월 안의 비슷한 실거래가가 없어 표를 넣지 않습니다.'); return ''; }
  const label = { apt: '단지', offi: '단지', rh: '건물', sh: '종류', nrg: '종류' }[kind], what = rent ? (L.offerGbn === 'L' ? '전세' : '월세') : '매매';
  const head = ['계약일', label, kind === 'sh' || kind === 'nrg' ? '면적' : '전용면적', '층', rent ? (what === '전세' ? '전세금' : '보증금 / 월세') : '거래금액'];
  const body = rows.map(x => [x.d.replace(/-/g, '.'), x.name || x.use, cut(x.area), x.floor ? `${x.floor}층` : '-', rent ? (what === '전세' ? won(x.deposit) : `${x.deposit ? won(x.deposit) : '없음'} / ${won(x.rent)}`) : won(x.price)]);
  log(`최근 3개월 ${by} ${what} 실거래가 ${rows.length}건을 표로 넣습니다.`, 'ok');
  return `## 최근 3개월 실거래가\n\n${by}에서 ${like ? '면적이 비슷한 ' : ''}${what} 거래를 최근 날짜순으로 정리했습니다.\n\n${[head, ...body].map(r => r.map(cell).join(' | ')).join('\n')}\n\n국토교통부 실거래가 공개자료를 ${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일에 확인했습니다. 신고 기한이 계약 후 30일이라 아직 나오지 않은 거래가 있을 수 있습니다.`;
}
