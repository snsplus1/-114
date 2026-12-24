// 소제목마다 넣는 카드뉴스 이미지. 글자와 그림을 직접 그리므로 글자가 깨지지 않고 요금이 들지 않는다.
import { family, toJpeg } from './image.js';
import { sections, OPINION, REFS, SUMMARY } from './compose.js';

const SIZE = 1080, PAD = 90;
// 24x24 선 그림. 소제목과 본문에 많이 나온 말에 맞춰 고른다.
const ICONS = [
  [/철도|지하철|노선|환승|GTX|[가-힣]역(?![가-힣])|개통|교통/g, 'M7 3h10a2 2 0 0 1 2 2v9a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V5a2 2 0 0 1 2-2zM5 10h14M12 3v7M8.5 13.5h.01M15.5 13.5h.01M8 17l-3 4M16 17l3 4'],
  [/대출|금리|세금|가격|시세|비용|투자|보증금|월세|취득세|억|만원/g, 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM7.5 9l2 6.5L12 9.5l2.5 6L16.5 9M6.5 12h11'],
  [/재건축|재개발|아파트|단지|건물|정비|오피스텔|빌라|상가|사무실|분양/g, 'M4 21V6l8-3v18M12 21V9l8 2v10M2 21h20M7 9h2M7 13h2M7 17h2M15 14h2M15 17.5h2'],
  [/계약|서류|등기|법|신고|허가|특약|조항|심의|고시/g, 'M6 3h9l4 4v14H6zM15 3v4h4M9 11h7M9 14.5h7M9 18h4'],
  [/일정|기간|언제|절차|단계|시기|예정|순서/g, 'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01'],
  [/효과|전망|영향|상승|하락|호재|수요|변화|비교/g, 'M4 4v16h16M7.5 15l4-4.5 3 2.5 5-6M15.5 7h4v4'],
  [/위치|입지|주변|지역|생활권|상권|거리|동네/g, 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 7a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5z'],
  [/입주|전세|임대|이사|열쇠|집주인|세입자|임차/g, 'M8 11a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM11 12l9-9M16 7l3 3M13.5 9.5l2 2'],
];
const CHECK = 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM7.5 12.5l3 3 6-6.5', ASK = 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM9.2 9.3a2.9 2.9 0 1 1 4.3 2.5c-1 .6-1.5 1-1.5 2.2M12 17.2h.01';
export function iconOf(head, text = '') {
  if (head === SUMMARY) return CHECK;
  const n = (t, re) => (t.match(re) || []).length;
  const [score, path] = ICONS.map(([re, p]) => [n(head, re) * 4 + Math.min(3, n(text, re)), p]).sort((a, b) => b[0] - a[0])[0];
  return score ? path : ASK;
}

// 카드에 적을 요점. 항목 이름이 있으면 그것을, 없으면 짧은 문장을 쓴다. 말을 중간에서 자르지 않는다.
export function points(head, text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean), items = lines.filter(l => /^###+\s/.test(l)).map(l => l.replace(/^#+\s+/, ''));
  if (items.length > 1) return items.filter(x => x.length <= 40).slice(0, 4);
  if (head === SUMMARY) return lines.map(l => l.replace(/^[✔✅\s]+/u, '')).filter(x => x.length <= 60).slice(0, 4);
  return lines.filter(l => !/^#/.test(l)).join(' ').split(/(?<=[가-힣][.!?])\s+/).map(x => x.trim()).filter(x => x.length >= 8 && x.length <= 70).slice(0, 2);
}

// 폭에 맞춰 띄어쓰기에서 줄을 나눈다. 정한 줄 수를 넘으면 글자를 줄인다.
function fit(x, text, width, px, maxLines, weight = 'bold', min = 28) {
  for (; ; px -= 4) {
    x.font = `${weight} ${px}px ${family()}`;
    const out = [];
    for (const w of text.split(/\s+/)) {
      const t = out.length ? `${out.at(-1)} ${w}` : w;
      if (out.length && x.measureText(t).width <= width) out[out.length - 1] = t; else out.push(w);
    }
    if (px <= min || (out.length <= maxLines && out.every(l => x.measureText(l).width <= width))) return { lines: out, px };
  }
}

const box = (x, l, t, w, h, r, fill) => { x.fillStyle = fill; x.beginPath(); x.roundRect(l, t, w, h, r); x.fill(); };
const icon = (x, path, l, t, k, color, w = 1.4) => { x.save(); x.translate(l, t); x.scale(k, k); x.strokeStyle = color; x.lineWidth = w; x.stroke(new Path2D(path)); x.restore(); };
const num = (x, t, l, y, px, color, align = 'left') => { x.save(); x.fillStyle = color; x.textAlign = align; x.font = `bold ${px}px ${family()}`; x.fillText(t, l, y); x.restore(); };

// 카드 디자인 10종. ink: 강조 색, text: 요점 글자 색, head: 소제목 글자 색
// frame은 배경을 그리고 글을 넣을 자리를 돌려준다. y: 소제목 첫 줄, ly: 요점 시작(없으면 소제목 바로 밑)
export const STYLES = [
  { name: '초록 기본', paper: '#f2f7f4', ink: '#0b6b3d', soft: '#d5e9de', frame(x, c, no, path) {
    x.fillStyle = c.soft; x.beginPath(); x.arc(870, 210, 120, 0, 7); x.fill(); icon(x, path, 798, 138, 6, c.ink); num(x, no, PAD, 240, 110, c.ink);
    return { y: 430 };
  } },
  { name: '파랑 상단 띠', paper: '#ffffff', ink: '#1f4e8c', soft: '#d6e2f3', frame(x, c, no, path) {
    x.fillStyle = c.ink; x.fillRect(0, 0, SIZE, 430); icon(x, path, 840, 60, 6.5, c.soft); num(x, no, PAD, 160, 80, c.soft);
    return { y: 280, head: '#ffffff', ly: 540, rule: false };
  } },
  { name: '주황 메모지', paper: '#f6dcc0', ink: '#b3540c', soft: '#f0dfcd', frame(x, c, no, path) {
    box(x, 60, 80, 960, 940, 10, '#fffdf8'); x.fillStyle = c.soft;
    for (let y = 250; y < 1000; y += 70) x.fillRect(60, y, 960, 2);
    x.save(); x.translate(540, 80); x.rotate(-0.04); x.fillStyle = 'rgba(214,140,70,.55)'; x.fillRect(-130, -34, 260, 68); x.restore();
    num(x, no, 110, 225, 84, c.ink); icon(x, path, 860, 130, 4.6, c.ink);
    return { x: 110, w: 860, y: 340, end: 970 };
  } },
  { name: '보라 액자', paper: '#5b3d87', ink: '#5b3d87', soft: '#e4daf0', frame(x, c, no, path) {
    box(x, 60, 60, 960, 960, 48, '#ffffff'); box(x, 440, 24, 200, 84, 42, c.soft); num(x, no, 540, 86, 54, c.ink, 'center'); icon(x, path, 468, 150, 6, c.ink);
    return { x: 120, w: 840, y: 400, end: 960, center: true };
  } },
  { name: '청록 세로 기둥', paper: '#f1f7f8', ink: '#0f6470', soft: '#cfe6e9', frame(x, c, no, path) {
    x.fillStyle = c.ink; x.fillRect(0, 0, 220, SIZE); num(x, no, 110, 190, 100, '#ffffff', 'center'); icon(x, path, 50, 900, 5, c.soft);
    return { x: 280, w: 720, y: 190, name: c.ink };
  } },
  { name: '검정 노랑', paper: '#17191d', ink: '#ffc93c', soft: '#33373f', head: '#ffffff', text: '#dfe3e8', frame(x, c, no, path) {
    num(x, no, PAD - 6, 270, 190, c.ink); icon(x, path, 810, 110, 7, c.ink); x.fillStyle = c.soft; x.fillRect(PAD, 320, 900, 3);
    return { y: 440 };
  } },
  { name: '분홍 말풍선', paper: '#fbe9ee', ink: '#b52d56', soft: '#f5ccd7', frame(x, c, no, path) {
    box(x, 60, 70, 960, 370, 44, '#ffffff'); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(160, 430); x.lineTo(160, 510); x.lineTo(260, 430); x.fill();
    num(x, `Q${+no}`, 110, 190, 84, c.ink); icon(x, path, 870, 100, 4.4, c.ink);
    return { x: 110, w: 860, y: 295, ly: 600, rule: false };
  } },
  { name: '회색 신문', paper: '#f4f3ef', ink: '#2b2b2b', soft: '#c9c6bd', frame(x, c, no, path) {
    x.fillStyle = c.ink; x.fillRect(PAD, 80, 900, 10); x.fillRect(PAD, 98, 900, 3); x.fillRect(PAD, 214, 900, 3); num(x, `NO. ${no}`, PAD, 176, 48, c.ink); icon(x, path, 905, 112, 3.6, c.ink);
    return { y: 340, center: true };
  } },
  { name: '남색 큰 숫자', paper: '#eef1f8', ink: '#24336b', soft: '#d9dff0', frame(x, c, no, path) {
    num(x, no, 1050, 1000, 640, c.soft, 'right'); icon(x, path, PAD - 10, 80, 6, c.ink);
    return { y: 350 };
  } },
  { name: '연두 체크 상자', paper: '#dcebc4', ink: '#4a7212', soft: '#c5dd9f', boxes: true, frame(x, c, no, path) {
    box(x, PAD, 80, 130, 130, 28, c.ink); num(x, no, PAD + 65, 170, 72, '#ffffff', 'center'); icon(x, path, 850, 80, 5.6, c.ink);
    return { y: 320, rule: false };
  } },
];

export async function makeCard({ no, head, text, name = '', style = 0, bg = null }) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), st = STYLES[style] || STYLES[0], { ink } = st;
  c.width = c.height = SIZE;
  x.fillStyle = st.paper; x.fillRect(0, 0, SIZE, SIZE);
  x.textBaseline = 'alphabetic'; x.lineCap = x.lineJoin = 'round';
  let f;
  if (bg) { // 위쪽에는 소제목에 맞춘 그림, 아래쪽에는 글
    const b = await createImageBitmap(bg), h = 460, k = Math.max(SIZE / b.width, h / b.height), sw = SIZE / k, sh = h / k;
    if (st.paper === ink) { x.fillStyle = st.soft; x.fillRect(0, 0, SIZE, SIZE); }
    x.drawImage(b, (b.width - sw) / 2, (b.height - sh) / 2, sw, sh, 0, 0, SIZE, h);
    x.fillStyle = ink; x.fillRect(0, h, SIZE, 12);
    f = { y: h + 112, px: 64 };
  } else f = st.frame(x, st, String(no).padStart(2, '0'), iconOf(head, text));
  const L = f.x ?? PAD, W = f.w ?? SIZE - PAD * 2, end = (f.end ?? SIZE - PAD) - (name ? 60 : 0), list = points(head, text), h = fit(x, head, W, f.px || 74, 2);
  let y = f.y;
  x.fillStyle = f.head || st.head || '#1c2420'; x.textAlign = f.center ? 'center' : 'left';
  for (const l of h.lines) { x.fillText(l, f.center ? L + W / 2 : L, y); y += h.px * 1.3; }
  x.textAlign = 'left';
  if (f.rule !== false) { x.fillStyle = ink; x.fillRect(f.center ? L + W / 2 - 45 : L, y - h.px * 0.55, 90, 8); y += Math.max(h.px * 0.55, 56); } else if (st.boxes) y += 40;
  y = Math.max(y, f.ly || 0);
  // 요점이 다 들어갈 때까지 글자 크기를 줄이고, 그래도 넘치면 뒤의 요점을 뺀다.
  const boxes = st.boxes, side = boxes ? 36 : 0, gap = boxes ? 1.5 : 0.6;
  let px = 52, rows;
  for (; ; px -= 2) {
    rows = list.map(t => fit(x, t, W - 60 - side * 2, px, 9, 'normal', px).lines);
    if (px <= 30 || rows.reduce((a, r) => a + r.length * px * 1.4 + px * gap, 0) <= end - y) break;
  }
  for (const r of rows) {
    const tall = r.length * px * 1.4;
    if (y + tall - px * 1.4 + (boxes ? px * 0.7 : 0) > end) break;
    if (boxes) box(x, L, y - px * 1.35, W, tall + px * 0.85, 22, '#ffffff');
    if (boxes) icon(x, 'M4 12.5l5 5L20 6.5', L + side - 6, y - px * 0.92, px / 22, ink, 3.2);
    else { x.fillStyle = ink; x.beginPath(); x.arc(L + 10, y - px * 0.35, 8, 0, 7); x.fill(); }
    x.fillStyle = st.text || '#333d38'; x.font = `normal ${px}px ${family()}`;
    for (const l of r) { x.fillText(l, L + 60 + side - (boxes ? 0 : 10), y); y += px * 1.4; }
    y += px * gap;
  }
  if (name) { x.fillStyle = f.name || ink; x.font = `bold 30px ${family()}`; x.textAlign = 'right'; x.fillText(name, L + W, (f.end ?? SIZE - PAD + 30) , W); }
  return toJpeg(c);
}

// 카드를 넣을 소제목. 직접 쓴 의견과 출처에는 넣지 않는다.
export const cardSections = body => sections(body).secs.filter(x => x.head && x.text && ![OPINION, REFS].includes(x.head) && !/ 소개$/.test(x.head)).slice(0, 8);
// 고른 디자인이 없으면 글 제목에 따라 하나를 고른다. 글 하나의 카드는 모두 같은 디자인이다.
export const cardStyle = (title, pick = -1) => (STYLES[pick] ? pick : [...title].reduce((a, ch) => (a * 31 + ch.codePointAt(0)) % 9973, 7) % STYLES.length);
export const sampleCard = (name, style = 0) => makeCard({ no: 1, head: '압구정 주변을 지나는 노선은', text: '### 고양신사선\n### 위례신사선\n### 신분당선 연장', name, style });
