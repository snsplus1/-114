// 문단과 줄 나누기, 정보 글의 목차·내 생각·참고 자료 붙이기, 원문과의 비교
const TAGS = /^#[^\s#]+(\s+#[^\s#]+)*$/;

// ── 문단과 줄 ──
// 문장 단위로 묶어 한 문단이 para자에 가장 가깝게 한다. 문장 중간에서는 문단을 나누지 않는다.
export function splitParas(text, para = 80) {
  const out = [];
  let cur = '';
  for (const t of text.replace(/\s+/g, ' ').trim().split(/(?<=[가-힣A-Za-z)][.!?][”"’')]?)\s+/)) {
    const next = cur ? `${cur} ${t}` : t;
    if (cur && Math.abs(next.length - para) > Math.abs(cur.length - para)) { out.push(cur); cur = t; } else cur = next;
  }
  if (cur) out.push(cur);
  return out;
}
// 띄어쓰기에서만 줄을 바꿔 한 줄이 min~max자가 되게 한다. 마지막 줄은 짧아도 된다.
export function wrapLine(text, min = 20, max = 30) {
  const w = text.split(/\s+/).filter(Boolean), n = w.length, best = Array(n + 1).fill(Infinity), next = Array(n + 1).fill(n);
  best[n] = 0;
  for (let i = n - 1; i >= 0; i--) {
    let len = -1;
    for (let j = i; j < n; j++) {
      len += w[j].length + 1;
      if (len > max && j > i) break;
      let c = 0;
      if (j < n - 1) {
        if (len < min) c += (min - len) ** 2 * 4;
        c += (max - len) * 0.2;
        if (/[,.!?]$/.test(w[j])) c -= 3; // 쉼표나 문장 끝에서 바꾸면 읽기 좋다
        if (w[j].length === 1) c += 8; // '그', '이', '수'로 줄이 끝나지 않게
      } else if (len < min / 2) c += (min / 2 - len) * 2;
      if (c + best[j + 1] < best[i]) { best[i] = c + best[j + 1]; next[i] = j + 1; }
    }
  }
  const out = [];
  for (let i = 0; i < n; i = next[i]) out.push(w.slice(i, next[i]).join(' '));
  return out;
}

// ── 글의 부분 ──
export const OPINION = '저의 생각은 이렇습니다', SUMMARY = '한 번 더 정리', REFS = '참고 자료';
const isSummary = h => /^(한 번 더 정리|핵심 정리|마무리 정리|요약|정리)/.test(h), isOpinion = h => /^중개사(?:의|가 본)?\s*(?:의견|현장)|^(?:저의|제|나의|내) 생각/.test(h), isRefs = h => /^(참고 자료|참고 법령|출처|참고 문헌)/.test(h);
export function sections(body) {
  const secs = [{ head: '', lines: [] }], tags = [];
  for (const l of body.split('\n')) {
    const h = l.match(/^#{1,2}\s+(\S.*)$/);
    if (TAGS.test(l.trim())) tags.push(l.trim());
    else if (h) secs.push({ head: h[1].trim(), lines: [] });
    else secs.at(-1).lines.push(l);
  }
  return { secs: secs.map(x => ({ head: x.head, text: x.lines.join('\n').trim() })), tags: tags.join(' ') };
}
const flat = t => t.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
// 자료에 실제로 적힌 출처만 남긴다. 낱말의 절반 이상이 자료에 있어야 한다.
const grounded = (line, src) => { const w = line.match(/[\p{L}\p{N}]{2,}/gu) || []; return w.length > 0 && w.filter(x => src.includes(x.toLowerCase())).length / w.length >= 0.5; };

// 메모가 없는데 AI가 겪은 일처럼 쓴 문장을 뺀다. 실제로 없었던 경험을 중개사 이름으로 싣지 않기 위해서다.
const CLAIM = /(문의|상담|손님|고객|의뢰인|매수자분|임차인분).{0,14}(늘었|늘고|많아|많았|많습|많은 편|받았|받고 있|받아왔|했습|왔습|오십|오시|찾으시|찾아|물으|물어|하셨|드렸|드리|만나|뵈|뵙)|(현장|실제로|직접|저희|제가).{0,18}(보면|보니|봤|보았|겪|느끼|느꼈|들어|들었|다녀|방문|체감|중개했|중개해|거래했)|\d+년.{0,4}(동안|간|째|넘게|이상).{0,20}(중개|경험|지켜|일해|운영)|(중개하며|중개하면서|중개해 보니|경험상|경험으로)/;
export function dropClaims(text) {
  const cut = [];
  const kept = text.split('\n').map(l => l.split(/(?<=[가-힣][.!?])\s+/).filter(x => { if (!CLAIM.test(x)) return true; cut.push(x.trim()); return false; }).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return { text: kept, cut };
}

// opinion: { memo, raw }. raw면 적은 그대로, 아니면 AI가 쓴 문구를 넣는다. 사무소 소개는 적은 그대로 넣는다.
export function compose(body, { info = false, opinion = null, intro = '', office = '', refs = [], refOn = false, source = '', today = new Date() } = {}, log = () => {}) {
  const { secs, tags } = sections(body), [lead, ...all] = secs, rest = all.filter(x => !opinion || !isOpinion(x.head));
  const mine = [];
  if (opinion) {
    let text = opinion.raw && opinion.memo ? opinion.memo : all.filter(x => isOpinion(x.head)).map(x => x.text.replace(/^#+\s+/gm, '')).join('\n\n').trim();
    if (text && !opinion.memo) {
      const r = dropClaims(text);
      text = r.text;
      if (r.cut.length) log(`내 생각에서 실제 경험처럼 쓴 문장 ${r.cut.length}개를 뺐습니다: "${r.cut[0].slice(0, 50)}"`, 'warn');
    }
    if (!text && opinion.own) { text = opinion.memo; log('AI가 내 생각을 쓰지 않아 적은 메모를 그대로 넣습니다.', 'warn'); }
    if (text) { mine.push({ head: OPINION, text }); log(`${OPINION}: ${text.replace(/\s+/g, ' ').slice(0, 200)}`, 'ok'); } else log('AI가 내 생각을 쓰지 않아 넣지 못했습니다.', 'warn');
  }
  if (intro.trim()) mine.push({ head: office ? `${office} 소개` : '사무소 소개', text: intro.trim() });
  let list = rest;
  if (info) {
    const sum = rest.filter(x => isSummary(x.head) && x.text), old = rest.filter(x => isRefs(x.head)), main = rest.filter(x => !isSummary(x.head) && !isRefs(x.head));
    if (main.length > 1) lead.text += `${lead.text ? '\n\n' : ''}이번 글에서는 ${main.length}가지를 정리합니다.\n${main.map((x, i) => `${'①②③④⑤⑥⑦⑧⑨⑩'[i] || '·'} ${x.head}`).join('\n')}`;
    list = [...main, ...mine];
    if (sum.length) list.push({ head: SUMMARY, text: sum.flatMap(x => x.text.split('\n')).map(l => l.replace(/^[✔✅\s]+/u, '').replace(/^#+\s+/, '').trim()).filter(Boolean).map(l => `✔ ${l}`).join('\n') });
    if (refOn) {
      const src = source.toLowerCase(), named = old.flatMap(x => x.text.split('\n')).map(l => l.replace(/^#+\s+/, '').trim()).filter(Boolean), ok = named.filter(l => grounded(l, src));
      if (ok.length < named.length) log(`자료에 없는 출처 ${named.length - ok.length}개를 뺐습니다.`, 'warn');
      const links = refs.map(r => `${r.title} (${r.site})`), cited = [...links, ...ok.filter(l => !links.some(k => flat(k).includes(flat(l))))];
      const day = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;
      list.push({ head: REFS, text: `${cited.length ? `${cited.join('\n')}\n\n` : ''}이 글은 ${day}에 확인한 자료를 바탕으로 쓴 일반 정보입니다. 이후 내용이 달라질 수 있으니 중요한 결정 전에는 최신 공고를 확인해 주세요.` });
    }
  } else if (mine.length) list = [...rest, ...mine];
  return [lead.text, ...list.map(x => `## ${x.head}\n${x.text}`), tags].filter(Boolean).join('\n\n');
}

// 자료와 비교해 발행 전에 볼 점: 그대로 옮긴 비율(%)과 자료에 없는 숫자
export function compareSource(body, source) {
  const n = 12, a = flat(body.split('\n').filter(l => !TAGS.test(l.trim())).join(' ')), b = flat(source), grams = new Set();
  for (let i = 0; i + n <= b.length; i++) grams.add(b.slice(i, i + n));
  let hit = 0;
  const total = Math.max(1, a.length - n + 1);
  for (let i = 0; i < total; i++) if (grams.has(a.slice(i, i + n))) hit++;
  const nums = t => (t.match(/\d[\d,]*(?:\.\d+)?/g) || []).map(x => x.replace(/,/g, '')), had = new Set(nums(source));
  return { copied: Math.round(100 * hit / total), numbers: [...new Set(nums(body))].filter(x => x.length > 1 && !had.has(x)) };
}

// 직접 적은 주소를 장소 검색에 맞게 다듬는다. '서울특별시 강남구 압구정로 201 1층 101호' → '서울특별시 강남구 압구정로 201'
export function cleanPlace(t) {
  const x = t.replace(/\([^)]*\)/g, ' ').replace(/,/g, ' ').replace(/(\d)\s*번지/g, '$1').replace(/\s+/g, ' ').trim(), m = x.match(/^(.*?(?:로|길|동|가|리|읍|면)\s*\d+(?:-\d+)?)(?:\s.*)?$/);
  return m ? m[1].replace(/(로|길|동|가|리|읍|면)(\d+(?:-\d+)?)$/, '$1 $2') : x;
}
// 시·도부터 번지나 건물번호까지 있는 주소인지. 아니면 '신사역' 같은 장소 이름으로 찾는다.
export const isAddress = t => /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청|충북|충남|전라|전북|전남|경상|경북|경남|제주)/.test(t) && t.split(' ').length >= 3 && /\s\d+(-\d+)?$/.test(t);

// ── 업소 이름 비교 ──
// 장소 검색 결과 한 줄에서 주소 앞의 이름만 떼어 낸다.
const nameOf = t => t.split(/\s*(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청?[남북]|전라?[남북]|경상?[남북]|제주)(?:특별자치시|특별자치도|특별시|광역시|[남북]?도|시)?\s+[가-힣]+(?:시|군|구|동|읍|면|로|길)/)[0];
const plain = t => t.replace(/주식회사|\(주\)|㈜/g, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
// '제니공인중개사사무소'와 '제니부동산'을 같은 이름으로 보도록 업종을 나타내는 말을 뗀다.
const coreName = t => { const p = plain(t), c = p.replace(/(공인중개사|부동산|중개법인|중개사무소|중개|사무소|법인|공인)+$/, ''); return c.length > 1 ? c : p; };
export function likeName(a, b) {
  const x = coreName(a), y = coreName(b);
  if (!x || !y) return 0;
  if (x === y) return plain(a) === plain(b) ? 1 : 0.95;
  const grams = t => Array.from({ length: Math.max(1, t.length - 1) }, (_, i) => t.slice(i, i + 2)), g = grams(x), h = grams(y), left = [...h];
  let hit = 0;
  for (const k of g) { const i = left.indexOf(k); if (i >= 0) { hit++; left.splice(i, 1); } }
  return 2 * hit / (g.length + h.length);
}
// 업소명과 가장 비슷한 항목. 충분히 비슷한 것이 없으면 -1
export function findShop(found, shop) {
  const [best] = found.map((t, i) => ({ i, v: plain(nameOf(t) || t).length ? likeName(nameOf(t) || t, shop) : 0 })).sort((a, b) => b.v - a.v || a.i - b.i);
  return best && best.v >= 0.6 ? best.i : -1;
}

// ── 특정 장소와 본문 연결 ──
// 주소에서 지역 이름만 꺼낸다. '서울 강남구 압구정로 201' → 강남구. 장소 이름만 적었으면 그 이름을 쓴다.
export function areaOf(addr, shop = '') {
  const t = cleanPlace(addr || '').split(' ').filter(Boolean), top = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충청?[남북]|전라?[남북]|경상?[남북]|제주)(특별자치시|특별자치도|특별시|광역시|도|시)?$/;
  if (!t.length) return shop.trim() ? { name: shop.trim(), words: [shop.trim()] } : null;
  const parts = t.filter((w, i) => (i > 0 || !top.test(w)) && /^[가-힣]+\d*(시|군|구|동|읍|면|리|가)$/.test(w));
  if (!parts.length) { const x = top.test(t[0]) && t.length > 1 ? t[0] : t.join(' '); return { name: x, words: [x] }; }
  return { name: `${top.test(t[0]) ? `${t[0]} ` : ''}${parts.join(' ')}`, words: [...new Set(parts.flatMap(w => { const b = w.replace(/\d*(시|군|구|동|읍|면|리|가)$/, ''); return b.length > 1 ? [w, b] : [w]; }))] };
}
// 설명에 지역 이야기가 빠진 소제목
export const lacksArea = (body, area) => sections(body).secs.filter(x => x.head && x.text && !isOpinion(x.head) && !isRefs(x.head) && !/정리|요약/.test(x.head) && !/ 소개$/.test(x.head) && !area.words.some(w => x.text.includes(w))).map(x => x.head);
