// 플레이스관리/세븐에넣기.py가 만든 파일입니다. 고치지 마세요. 원본: naver-place-extension
globalThis.Backup ||= { auto() {} };
(() => {
/* 네이버 지도 화면 안에서 실행되는 함수. 화면에 이미 받아 놓은 자료만 읽고 네이버에 따로 요청하지 않는다.
   돌려주는 값: {kind:'list'|'detail'|'captcha'} 또는 null(이 프레임에는 읽을 것이 없음) */
function readFrame() {
  const captcha = document.querySelector('#wtm-captcha-root')?.childElementCount > 0 || /captcha/i.test(location.pathname);
  if (captcha) return { kind: 'captcha' };
  const a = window.__APOLLO_STATE__, q = a?.ROOT_QUERY;
  if (!q) return null;
  const see = v => (v?.__ref ? a[v.__ref] : v), num = v => { const m = String(v ?? '').replace(/,/g, '').match(/\d+(\.\d+)?/); return v == null || !m ? null : Math.round(+m[0] * (/만/.test(v) ? 10000 : /천/.test(v) ? 1000 : 1)); };
  // 업체 상세
  const dk = Object.keys(q).find(k => k.startsWith('placeDetail('));
  if (dk) {
    const d = q[dk], b = see(d.base), get = n => { const k = Object.keys(d).find(x => x === n || x.startsWith(n + '(')); return k && d[k]; };
    if (!b?.id) return null;
    const info = get('informationTab'), home = get('homepages'), feed = get('hasFeed'), book = get('naverBooking'), menus = get('menus') || [], tool = get('businessTools')?.tools?.find(t => t.type === 'smartCall'), hours = get('newBusinessHours'), top = get('topPhotos'), pics = get('images');
    const miss = b.missingInfo || {};
    return { kind: 'detail', detail: {
      id: b.id, name: b.name, category: b.category, address: [b.address, b.roadAddress].filter(Boolean).join(' '), photo: see(top?.items?.[0])?.originalUrl || pics?.images?.[0]?.origin || null,
      photos: num(top?.total ?? pics?.totalImages), desc: get('description') || '', hours: !!(hours?.length || b.openingHours || get('businessHours')), phone: !!(b.phone || b.virtualPhone || get('phoneInfo')?.phone),
      menu: !!(menus.length || get('menuImages')?.length), menus: menus.map(m => see(m)?.name).filter(Boolean).join(' ').slice(0, 500), site: !!(home?.repr?.url || home?.etc?.length || b.naverBlog || feed?.blogExist), way: !!b.road,
      amenity: !!(b.conveniences?.length || info?.facilities?.length || info?.parkingInfo) || (miss.isConveniencesMissing === false), tags: info ? info.keywordList || [] : null,
      visitor: num(b.visitorReviewsTotal) ?? 0, blog: num(b.cafeBlogReviewsTotal) ?? 0, score: +b.visitorReviewsScore || null, booking: !!(book?.naverBookingUrl || book?.bookingBusinessId || b.talktalkUrl), call: tool ? !!tool.using : null, clips: num(get('photoTabInfo')?.clipTotal),
      stations: (get('subwayStations') || []).map(s => see(s.station)?.displayName || see(s.station)?.name).filter(Boolean),
    } };
  }
  // 검색 목록. 업종에 따라 이름이 달라서(placeList, restaurantList …) 모양으로 찾는다. 광고 목록은 뺀다
  let best = null;
  for (const [k, v] of Object.entries(q)) {
    if (/^ad/i.test(k) || !/list|places|businesses|hospitals|hairshops/i.test(k) || !v || typeof v !== 'object') continue;
    const box = v.businesses?.items ? v.businesses : v; if (!Array.isArray(box.items)) continue;
    const items = box.items.map(see).filter(i => i?.id && i.name && !i.adId), first = /"start":(\d+)/.exec(k)?.[1];
    if (first && first !== '1') continue;
    if (!best || items.length > best.items.length) best = { total: num(box.total), query: /"query":"((?:[^"\\]|\\.)*)"/.exec(k)?.[1] || '', items };
  }
  if (!best) return null;
  return { kind: 'list', total: best.total, query: best.query, items: best.items.map((i, n) => ({ rank: n + 1, id: String(i.id), name: i.name, category: i.category || '', address: [i.fullAddress || i.address, i.roadAddress].filter(x => typeof x === 'string').join(' '), visitor: num(i.visitorReviewCount), blog: num(i.blogCafeReviewCount), photos: num(i.imageCount) })) };
}
if (typeof module !== 'undefined') module.exports = readFrame;
const HOME = 'https://p.nice314.com', APP = ENV.app;
const USERS = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec'; // 다른 세븐프로그램과 같은 승인 서버
const GAP = ENV.gap || [3000, 7000]; // 사람이 찾는 속도로 천천히 읽는다
const box = ENV.box, ses = ENV.ses;
const wait = ms => new Promise(r => setTimeout(r, ms)), rest = () => wait(GAP[0] + Math.random() * (GAP[1] - GAP[0]));
const z = n => String(n).padStart(2, '0'), today = (d = new Date()) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, clock = (d = new Date()) => `${z(d.getHours())}:${z(d.getMinutes())}`;
const SET = { at: '09:00', on: true, kakao: true, chrome: true, only: false };
const settings = async () => ({ ...SET, ...(await box.get('set')).set });
const server = async () => (await box.get('server')).server || HOME; // server는 시험할 때만 쓴다
const CAPTCHA = '네이버가 확인 화면을 띄웠습니다. 네이버 지도를 열어 직접 확인한 뒤 다시 읽어 주세요.';

// 저장이 겹쳐 서로 지우지 않게 한 줄로 세운다
let saving = Promise.resolve();
const change = (key, f) => (saving = saving.catch(() => {}).then(async () => { const v = await f((await box.get(key))[key]); await box.set({ [key]: v }); return v; }));

/* ---------- 사용자 등록과 승인 ---------- */
async function check() {
  if (ENV.usage) return ENV.usage(true); // 이미 승인받은 프로그램 안에서는 그 승인을 쓴다
  const { usage: u } = await box.get('usage'); if (!u?.email) return { none: true };
  const r = await fetch(USERS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: 'n2m-usage-v1', q: 1, type: 'check', app: APP, email: u.email, deviceId: u.deviceId, firstUse: u.firstUse, version: chrome.runtime.getManifest().version }), signal: AbortSignal.timeout(30000) }).then(x => x.json()).catch(() => null);
  if (typeof r?.blocked !== 'boolean') return { ...u, offline: true }; // 연결하지 못하면 마지막 상태를 쓴다
  return change('usage', v => ({ ...v, blocked: r.blocked, pending: !!r.pending, expired: !!r.expired, endDate: r.endDate || '', pcs: r.pcs || 0, checked: today() }));
}
async function register(email) {
  await change('usage', u => ({ firstUse: today(), deviceId: crypto.randomUUID(), blocked: true, pending: true, ...u, email }));
  return check();
}
const allowed = async () => { if (ENV.usage) return (await ENV.usage()).blocked === false; let { usage: u } = await box.get('usage'); if (!u?.email) return false; if (u.blocked || u.checked !== today()) u = await check(); return !u.blocked; };

/* ---------- 정한 시각에 읽기 ---------- */
const arm = async () => { if (!ENV.demo) await chrome.alarms.create(ENV.alarm, { periodInMinutes: 1, delayInMinutes: 0.1 }); };
if (!ENV.demo) {
  chrome.runtime.onInstalled.addListener(arm); chrome.runtime.onStartup.addListener(arm);
  chrome.alarms.onAlarm.addListener(a => { if (a.name === ENV.alarm) tick(); });
}
async function tick() {
  if (busy) return;
  const { queue } = await ses.get('queue'); if (queue?.length) return run(); // 크롬이 잠깐 끈 뒤에는 이어서 읽는다
  const s = await settings(), { auto = {}, places = [] } = await box.get(['auto', 'places']);
  if (!s.on || clock() < s.at || !places.some(p => p.words.length)) return;
  const a = auto.day === today() ? auto : { day: today(), tries: 0, next: 0 };
  if (a.done || a.tries >= 3 || Date.now() < a.next || !await allowed()) return;
  await box.set({ auto: { ...a, tries: a.tries + 1, next: Date.now() + 3600000 } });
  await enqueue(places.map(p => p.id), true);
}
// 할 일 목록. 읽는 중에 더해도 서로 지우지 않게 한 줄로 고친다
let lining = Promise.resolve();
const line = f => (lining = lining.catch(() => {}).then(async () => { const v = f((await ses.get('queue')).queue || []); await ses.set({ queue: v }); return v; }));
const keep = q => line(l => l.map(x => x.n === q.n ? q : x));
async function enqueue(ids, auto = false, words = null) { // words가 있으면 그 키워드만 읽는다
  const { places = [] } = await box.get('places');
  await line(queue => [...queue, ...places.filter(p => ids.includes(p.id) && !queue.some(q => q.id === p.id && !q.words && !words)).map(p => ({ n: crypto.randomUUID(), id: p.id, words, auto }))]);
  run();
}

/* ---------- 읽기. 할 일은 저장해 두고 한 번에 하나씩 한다 ---------- */
let busy = null, halt = false;
const say = state => ses.set({ state: { at: Date.now(), ...state } });
const run = () => (busy ||= work().catch(async e => { await line(() => []); await say({ error: '읽는 중에 문제가 생겼습니다. 다시 눌러 주세요.', why: String(e) }); }).finally(async () => { busy = null; if ((await ses.get('queue')).queue?.length) run(); }));
async function work() {
  const { tab: old } = await ses.get('tab'); if (old) await chrome.tabs.remove(old).catch(() => {});
  let blocked = false, auto = false, bad = [], { queue = [] } = await ses.get('queue'); halt = false;
  while (queue.length && !blocked && !halt) {
    const q = queue[0], p = (await box.get('places')).places?.find(x => x.id === q.id); auto ||= q.auto;
    if (p) {
      if (!q.words) { // 업소 정보를 먼저 읽는다
        q.words = [...p.words]; await say({ busy: true, id: p.id, text: `${p.name} 정보를 읽고 있습니다` });
        const d = await look(`https://map.naver.com/p/entry/place/${p.placeId}`, 'detail');
        blocked = d?.kind === 'captcha';
        if (d?.detail?.id === p.placeId) await keepDetail(p.id, d.detail); else if (!blocked) bad.push('업소 정보');
        await keep(q);
      }
      if (!blocked) await volumes(p).catch(() => bad.push('검색량'));
      while (!blocked && !halt && q.words.length) {
        const w = q.words[0]; await say({ busy: true, id: p.id, word: w, text: `${p.name} · ${w}`, left: q.words.length });
        await rest(); if (halt) break; const l = await look('https://map.naver.com/p/search/' + encodeURIComponent(w), 'list', w);
        if (halt) break;
        if (l?.kind === 'captcha') { blocked = true; break; }
        if (l) await keepRank(p, w, l.items); else bad.push(w);
        q.words.shift(); await keep(q);
      }
    }
    if (blocked || halt) break;
    queue = await line(l => l.filter(x => x.n !== q.n));
  }
  if (blocked || halt) await line(() => []);
  await say(halt ? { text: '읽기를 멈췄습니다' } : blocked ? { error: CAPTCHA, captcha: true } : { text: bad.length ? `읽지 못한 것: ${[...new Set(bad)].join(', ')}` : '순위를 읽었습니다', warn: !!bad.length });
  const s = await settings();
  if (auto && halt) await box.set({ auto: { day: today(), done: true } });
  else if (auto) {
    const a = (await box.get('auto')).auto || {}, last = blocked && a.tries < 3; // 막히면 한 시간 뒤에 세 번까지 다시 읽는다
    if (!last) { await box.set({ auto: { ...a, done: true } }); await notify(blocked); } else if (s.chrome) tell('네이버 확인이 필요합니다', CAPTCHA);
  } else if (blocked && s.chrome) tell('네이버 확인이 필요합니다', CAPTCHA);
  Backup.auto();
}
const tell = (title, message) => ENV.demo ? null : chrome.notifications.create({ type: 'basic', iconUrl: 'icons/128.png', title, message });
if (!ENV.demo) chrome.notifications.onClicked.addListener(() => open());

/* 뒤쪽 탭에서 지도를 열고, 자료가 나올 때까지 최대 30초 본다 */
async function look(url, kind, word) {
  if (ENV.look) return ENV.look(url, kind, word);
  const tab = await chrome.tabs.create({ url, active: false }); await ses.set({ tab: tab.id });
  try {
    let moved = false;
    for (const end = Date.now() + 30000; Date.now() < end;) {
      await wait(1000);
      const got = (await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: 'MAIN', func: readFrame }).catch(() => [])).map(r => r.result).filter(Boolean);
      const cap = got.find(r => r.kind === 'captcha'); if (cap) return cap;
      const hit = got.find(r => r.kind === kind && (kind === 'detail' || same(r.query, word))); if (hit) return hit;
      // 결과가 한 곳뿐이면 목록 없이 바로 그 업소가 열린다
      const now = await chrome.tabs.get(tab.id), id = /\/place\/(\d{5,15})/.exec(now.url || '')?.[1];
      if (kind === 'list' && id && Date.now() > end - 18000) {
        const d = got.find(r => r.kind === 'detail' && r.detail.id === id)?.detail;
        if (d) return { kind: 'list', items: [{ rank: 1, id, name: d.name, category: d.category || '', visitor: d.visitor, blog: d.blog, photos: d.photos }] };
      }
      if (kind === 'detail' && id && !moved && Date.now() > end - 18000) { moved = true; await chrome.tabs.update(tab.id, { url: `https://map.naver.com/p/entry/place/${id}` }); }
    }
    return null;
  } catch { return null; } finally { await chrome.tabs.remove(tab.id).catch(() => {}); await ses.remove('tab'); }
}
const same = (a, b) => { const f = s => String(s || '').normalize('NFC').replace(/\s/g, '').toLowerCase(); return !a || f(a) === f(b); };

/* ---------- 기록. h:업소번호 = { 날짜: { at, r: {키워드: [순위, 본 곳 수]}, v 방문자, b 블로그, s 별점, q: {키워드: [PC, 모바일]} } } ---------- */
const KEEP = 400;
const day = (id, f) => change('h:' + id, (h = {}) => { const k = today(), d = h[k] ||= { r: {} }; d.at = clock(); f(d); for (const old of Object.keys(h).sort().slice(0, -KEEP)) delete h[old]; return h; });
async function keepDetail(id, d) {
  await change('places', ps => (ps || []).map(p => p.id === id ? { ...p, name: d.name, category: d.category || '', address: d.address || '', photo: /^https:/.test(d.photo) ? d.photo : '' } : p));
  const was = (await box.get('d:' + id))['d:' + id]; // 이번에 대표키워드가 안 보였으면 전에 읽은 것을 둔다
  await box.set({ ['d:' + id]: { ...d, tags: d.tags?.length ? d.tags : was?.tags || d.tags, tagTry: was?.tagTry } });
  await day(id, x => Object.assign(x, { at: clock(), v: d.visitor, b: d.blog, s: d.score || null }));
}
async function keepRank(p, w, items) {
  const mine = items.find(i => i.id === p.placeId);
  await day(p.id, x => { x.at = clock(); x.r[w] = [mine?.rank ?? null, items.length]; });
  await change('t:' + p.id, (t = {}) => ({ ...t, [w]: { at: `${today()} ${clock()}`, items: items.slice(0, 70) } }));
}

/* ---------- 월간 검색량. 키는 관리자가 서버에 한 번만 넣는다. 10보다 적으면 -1 ---------- */
async function volumes(p) {
  if (!p.words.length) return;
  const had = (await box.get('h:' + p.id))['h:' + p.id]?.[today()]?.q || {}, need = p.words.filter(w => !had[w]); if (!need.length) return;
  const r = await talkApi('volume', { ...await member(), words: need });
  if (r.error) throw Error(r.error);
  if (Object.keys(r.q || {}).length) await day(p.id, x => { x.q = { ...x.q, ...r.q }; });
}
const member = async () => { const u = ENV.usage ? await ENV.usage() : (await box.get('usage')).usage; return { app: APP, email: u.email, device: u.deviceId }; };
// 업소의 대표키워드. 자료가 없으면 업소 화면을, 그래도 안 보이면 ‘정보’ 화면을 한 번 더 읽는다
async function tagged(p) {
  const get = async () => (await box.get('d:' + p.id))['d:' + p.id], url = `https://map.naver.com/p/entry/place/${p.placeId}`;
  const go = async u => { const r = await idle(async () => { const l = await look(u, 'detail'); return l?.detail?.id === p.placeId ? l : { error: l?.kind === 'captcha' ? CAPTCHA : '업소 정보를 읽지 못했습니다. 잠시 뒤 다시 해 주세요.' }; }); if (r.detail) await keepDetail(p.id, r.detail); return r; };
  if (!await allowed()) return { error: '관리자 승인을 기다리고 있습니다.' };
  // 못 읽었으면 알고 있는 이름과 위치로 하고, 다음에 화면을 열 때 다시 읽는다
  if (!await get()) { const r = await go(url); if (r.error) return r.error === CAPTCHA ? r : { name: p.name, category: p.category, address: p.address, part: true }; }
  let d = await get();
  if (!d.tags?.length && d.tagTry !== today().slice(0, 7)) {
    const r = await go(url + '?placePath=/information'); if (r.error) return r.error === CAPTCHA ? r : { ...d, part: true };
    await change('d:' + p.id, v => ({ ...v, tagTry: today().slice(0, 7) })); d = await get();
  }
  return d;
}
// 추천 키워드. 하루에 한 번, 또는 키워드가 바뀌었을 때만 새로 묻는다
async function suggest(id, sig) {
  const p = (await box.get('places')).places?.find(x => x.id === id); if (!p) return {};
  const d = await tagged(p); if (d.error) return d;
  const r = await talkApi('related', { ...await member(), words: p.words, detail: d });
  if (!r.error) await box.set({ ['s:' + id]: { sig, ads: r.ads && !d.part, tags: r.tags, start: r.start, list: r.list } }); return r;
}
// 점수와 할 일. 계산은 서버가 하고 자료는 이 PC에만 둔다
async function study(id, sig) {
  const p = (await box.get('places')).places?.find(x => x.id === id); if (!p) return {};
  const g = await box.get(['d:' + id, 't:' + id, 'm:' + id]), t = g['t:' + id] || {}, m = g['m:' + id] || {}, rivals = {};
  for (const w of p.words) for (const i of (t[w]?.items || []).slice(0, 5)) if (i.id !== p.placeId) rivals[i.id] = i;
  const r = await talkApi('study', { ...await member(), words: p.words, detail: g['d:' + id] || null, rivals: Object.values(rivals), checks: m.checks || {}, clips: (m.clips || []).map(c => ({ day: c.day })), blog: m.blog || '' });
  if (!r.error) await box.set({ ['a:' + id]: { ...r, sig } }); return r;
}
const drop = ['h:', 't:', 'd:', 's:', 'a:', 'm:'];
// 오늘 이미 읽은 업소에 검색량만 비어 있으면 채운다
async function fill() {
  if (busy || !await allowed()) return {};
  for (const p of (await box.get('places')).places || []) if ((await box.get('h:' + p.id))['h:' + p.id]?.[today()]) await volumes(p).catch(() => {});
  return { ok: true };
}

/* ---------- 알림 ---------- */
async function report() {
  const { places = [] } = await box.get('places'), out = []; let changed = false;
  for (const p of places.filter(p => p.words.length)) {
    const h = (await box.get('h:' + p.id))['h:' + p.id] || {}, days = Object.keys(h).sort(), d = h[today()];
    out.push(`■ ${p.name}`, ...p.words.map(w => {
      const r = d?.r[w]; if (!r) return `${w}  읽지 못함`;
      const b = days.filter(k => k < today() && h[k].r[w]).pop(), y = b && h[b].r[w];
      if (!y || y[0] !== r[0]) changed = true;
      const m = !y ? '' : r[0] && y[0] ? (y[0] > r[0] ? ` (▲${y[0] - r[0]})` : y[0] < r[0] ? ` (▼${r[0] - y[0]})` : ' (-)') : r[0] ? ' (새로 진입)' : y[0] ? ' (순위 밖으로)' : '';
      return `${w}  ${r[0] ? r[0] + '위' : r[1] + '위 밖'}${m}`;
    }), ...d?.v != null ? [`리뷰  방문자 ${d.v.toLocaleString()} · 블로그 ${d.b.toLocaleString()}`] : [], '');
  }
  const make = l => `[플레이스 순위] ${+today().slice(5, 7)}월 ${+today().slice(8)}일 ${clock()}\n\n${l.join('\n').trim()}`;
  let text = make(out); if (text.length > 195) text = make(out.filter(x => !x.startsWith('리뷰  '))); // 카카오톡은 한 번에 200자까지라 길면 리뷰 줄을 뺀다
  return { text, changed };
}
async function talkApi(name, data = {}) {
  if (ENV.api) return ENV.api(name, data);
  const { talk } = await box.get('talk');
  const r = await fetch(`${await server()}/ext/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (talk?.token || '') }, body: JSON.stringify(data), signal: AbortSignal.timeout(40000) }).catch(() => null);
  if (!r) return { error: '인터넷 연결을 확인해 주세요.' };
  const j = await r.json().catch(() => ({ error: `카카오톡 서버가 응답하지 않습니다 (${r.status}).` }));
  if (r.status === 401 && talk && name.startsWith('talk-')) await box.remove('talk');
  return j;
}
async function sendTalk(text, more = {}) {
  if (!(await box.get('talk')).talk) return { error: '먼저 설정에서 카카오톡을 연결해 주세요.' };
  const r = await talkApi('talk-send', { text, ...more }); await box.set({ talkLast: `${today()} ${clock()} ${r.error ? '실패: ' + r.error : '보냄'}` }); return r;
}
async function notify(blocked) {
  const s = await settings(), r = await report(), text = r.text + (blocked ? '\n\n네이버 확인 화면이 나와 모두 읽지 못했습니다.' : '');
  if (s.only && !r.changed && !blocked) return; // 순위가 그대로면 조용히 넘어간다
  if (s.kakao && (await box.get('talk')).talk) await sendTalk(text);
  if (s.chrome) tell(blocked ? '네이버 확인이 필요합니다' : '지도 순위를 읽었습니다', text.split('\n').filter(x => /위/.test(x) && !x.startsWith('[')).slice(0, 4).join('\n'));
}
/* 카카오 동의는 처음 한 번만 받는다. 카카오 비밀번호는 이 프로그램이 볼 수 없다 */
async function linkTalk() {
  const back = ENV.auth ? await ENV.auth(await server()) : await chrome.identity.launchWebAuthFlow({ url: `${await server()}/login?app=rank`, interactive: true }).catch(() => null);
  const h = new URLSearchParams((back || '').split('#')[1]), code = h.get('code');
  if (!code) return { error: h.get('error') === 'talk' ? '‘카카오톡 메시지 전송’에 동의해야 알림을 받을 수 있습니다. 다시 눌러 동의해 주세요.' : '카카오톡 연결을 마치지 못했습니다. 다시 눌러 주세요.' };
  const r = await talkApi('talk-link', { code }); if (!r.token) return { error: r.error || '카카오톡을 연결하지 못했습니다.' };
  await box.set({ talk: { token: r.token, nick: r.nick } }); return { ok: true };
}

/* ---------- 화면에서 부탁하는 것 ---------- */
async function open() {
  if (ENV.open) return ENV.open();
  const url = chrome.runtime.getURL('app.html'), t = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(x => x.documentUrl?.split(/[?#]/)[0] === url); // tabs 권한이 없으면 주소로는 찾지 못한다
  if (t) { await chrome.tabs.update(t.tabId, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); } else await chrome.tabs.create({ url });
}
if (!ENV.tag && !ENV.demo) {
  chrome.action.onClicked.addListener(open);
  // 세븐매물관리프로그램의 ‘지도 상위노출’ 메뉴를 누르면 이 화면을 연다. 여는 일 말고는 아무것도 해 주지 않는다 (개발 PC에서는 세븐의 확장 번호가 달라 번호로 가리지 않는다)
  chrome.runtime.onMessageExternal.addListener((m, _, reply) => { if (m?.type !== 'OPEN') return; open().then(() => reply({ ok: true }), () => reply({ error: true })); return true; });
}
const idle = async f => { if (busy || (await ses.get('queue')).queue?.length) return { error: '순위를 읽는 중입니다. 끝난 뒤에 다시 눌러 주세요.' }; let r; busy = (async () => { r = await f(); })().finally(() => { busy = null; }); await busy; return r; };
const DO = {
  register: m => register(m.email), check,
  // 지도 주소로 업소 찾기
  place: m => idle(async () => { const d = await look(m.url, 'detail'); return d?.detail ? { detail: d.detail } : { error: d ? CAPTCHA : '업소를 찾지 못했습니다. 네이버 지도에서 ‘공유’를 눌러 복사한 주소인지 확인해 주세요.' }; }),
  // 검색 목록에서 고르기
  find: m => idle(async () => { const l = await look('https://map.naver.com/p/search/' + encodeURIComponent(m.word), 'list', m.word); return l?.items ? { items: l.items.slice(0, 70) } : { error: l ? CAPTCHA : '검색 결과를 읽지 못했습니다. 검색어를 바꿔 다시 해 주세요.' }; }),
  read: async m => { if (!await allowed()) return { error: '관리자 승인을 기다리고 있습니다.' }; await enqueue(m.ids, false, m.words || null); return { ok: true }; },
  stop: async () => { halt = true; const { tab } = await ses.get('tab'); if (tab) await chrome.tabs.remove(tab).catch(() => {}); if (!busy) { await line(() => []); await say({ text: '읽기를 멈췄습니다' }); } return { ok: true }; },
  add: async m => {
    const { places = [] } = await box.get('places'), was = places.find(p => p.placeId === m.place.id); if (was) return { error: '이미 등록한 업소입니다.', id: was.id };
    const id = crypto.randomUUID().slice(0, 8), d = m.place;
    await change('places', (ps = []) => [...ps, { id, placeId: d.id, name: d.name, category: d.category || '', address: '', photo: '', words: [] }]);
    if (d.desc !== undefined) await keepDetail(id, d);
    // 대표 키워드 5개를 먼저 넣고 바로 읽는다. 서버에 연결하지 못하면 네이버에 등록된 대표키워드만 쓴다
    const words = ((await suggest(id, '').catch(() => null))?.start || d.tags || []).slice(0, 5);
    if (words.length) { await change('places', ps => ps.map(p => p.id === id ? { ...p, words } : p)); await enqueue([id], false, words); }
    return { id, words };
  },
  words: async m => { await change('places', ps => ps.map(p => p.id === m.id ? { ...p, words: m.words } : p)); return { ok: true }; },
  drop: m => idle(async () => { await change('places', ps => ps.filter(p => p.id !== m.id)); await box.remove(drop.map(k => k + m.id)); return { ok: true }; }),
  set: async m => { const was = await settings(); await change('set', s => ({ ...s, ...m.set })); if (m.set.at && m.set.at !== was.at) await box.set({ auto: m.set.at <= clock() ? { day: today(), done: true } : {} }); await arm(); return { ok: true }; },
  fill, suggest: m => suggest(m.id, m.sig), study: m => study(m.id, m.sig),
  // 블로그, 클립, 직접 표시한 것, 인사말
  mine: async m => { await change('m:' + m.id, (v = {}) => ({ ...v, ...m.set })); return { ok: true }; },
  talk: linkTalk, send: async () => sendTalk((await report()).text), report, please: m => sendTalk(m.text, { place: m.place, way: m.way }),
  talkCut: async () => { await talkApi('talk-cut'); await box.remove('talk'); return { ok: true }; },
};
ENV.run = m => DO[m.type](m);
if (!ENV.demo) chrome.runtime.onMessage.addListener((m, from, reply) => { if (from.id !== chrome.runtime.id || (m.pl || '') !== ENV.tag || !Object.hasOwn(DO, m.type)) return; DO[m.type](m).then(r => reply(r ?? {}), e => reply({ error: '처리하지 못했습니다. 다시 눌러 주세요.', why: String(e) })); return true; });
arm();
})();
