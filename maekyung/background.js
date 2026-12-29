importScripts('common.js', 'backup-core.js'); // N2M.ncpKey, Backup.auto

// 설정이 바뀌었으면 하루 한 번 자동으로 백업함. 쓰는 중에 창이 닫히지 않도록 팝업이 닫힌 뒤에 저장
chrome.runtime.onConnect.addListener((p) => { if (p.name === 'autoBackup') p.onDisconnect.addListener(() => Backup.auto()); });
const REGIST_URL = 'https://www.aipartner.com/offerings/ad_regist';
const SERVE_URL = 'https://ma.serve.co.kr/good/articleRegistManage';

// 네이버 클라우드 Maps Reverse Geocoding (사용자 본인의 Client ID/Secret). x=경도, y=위도
async function naverGeo(x, y) {
  const { id: n2mNcpId, secret: n2mNcpSecret } = await N2M.ncpKey();
  if (!n2mNcpId || !n2mNcpSecret) return { error: '네이버 API 키 없음 (naver_key.txt 또는 팝업 ⚙️ 설정에 입력)' };
  const q = `coords=${encodeURIComponent(x)},${encodeURIComponent(y)}&orders=addr,legalcode&output=json`;
  let lastErr = '';
  for (const host of ['https://maps.apigw.ntruss.com', 'https://naveropenapi.apigw.ntruss.com']) {
    try {
      const res = await fetch(`${host}/map-reversegeocode/v2/gc?${q}`, {
        headers: { 'x-ncp-apigw-api-key-id': n2mNcpId, 'x-ncp-apigw-api-key': n2mNcpSecret }
      });
      if (!res.ok) { lastErr = `응답 오류 ${res.status} (키 또는 Reverse Geocoding 이용 신청 확인)`; continue; }
      const j = await res.json();
      const list = j.results || [];
      const a = list.find((r) => r.name === 'addr') || {};
      const land = a.land || {}, reg = a.region || {};
      const legal = list.find((r) => r.name === 'legalcode') || {};
      if (!land.number1) { lastErr = '네이버에서 지번을 찾지 못함'; continue; }
      return {
        mountain: String(land.type) === '2', bun: String(land.number1),
        ji: land.number2 && land.number2 !== '0' ? String(land.number2) : '',
        code: (a.code && a.code.id) || (legal.code && legal.code.id) || '',
        si: reg.area1 && reg.area1.name, gu: reg.area2 && reg.area2.name, dong: reg.area3 && reg.area3.name,
        via: '네이버 API 좌표변환'
      };
    } catch (e) { lastErr = String(e.message || e); }
  }
  return { error: lastErr };
}

async function apiGeo(x, y) {
  const n = await naverGeo(x, y);
  if (n.bun) return n;
  const k = await kakaoGeo(x, y);
  if (k.bun) return k;
  return { error: `네이버 API: ${n.error}` + (/키 없음/.test(k.error) ? '' : ` / 카카오: ${k.error}`) };
}

async function kakaoGeo(x, y) {
  const { n2mKakaoKey } = await chrome.storage.local.get('n2mKakaoKey');
  if (!n2mKakaoKey) return { error: '카카오 키 없음 (팝업 ⚙️ 설정에서 입력)' };
  const url = `https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}&input_coord=WGS84`;
  const res = await fetch(url, { headers: { Authorization: 'KakaoAK ' + n2mKakaoKey } });
  if (!res.ok) return { error: `카카오 응답 오류 ${res.status} (키·카카오맵 사용 설정 확인)` };
  const j = await res.json();
  const a = j.documents && j.documents[0] && j.documents[0].address;
  if (!a || !a.main_address_no) return { error: '카카오에서 지번을 찾지 못함' };
  return {
    mountain: a.mountain_yn === 'Y', bun: String(a.main_address_no),
    ji: a.sub_address_no && a.sub_address_no !== '0' ? String(a.sub_address_no) : '',
    si: a.region_1depth_name, gu: a.region_2depth_name, dong: a.region_3depth_name, via: '카카오 좌표변환'
  };
}

// ---------- 보고서: 사진·지도 이미지를 data URL로 (이미지 저장 시 필요) ----------
async function toDataUrl(res) {
  const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0];
  const buf = new Uint8Array(await res.arrayBuffer());
  let bin = '';
  for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return `data:${type};base64,${btoa(bin)}`;
}
async function fetchImage(url) {
  try {
    if (!/^https:\/\/[a-z0-9.-]+\.pstatic\.net\//.test(url)) return { error: '허용되지 않은 주소' };
    const r = await fetch(url);
    if (!r.ok) return { error: `사진 응답 ${r.status}` };
    return { dataUrl: await toDataUrl(r) };
  } catch (e) { return { error: String(e.message || e) }; }
}
// 네이버 Static Map (팝업 ⚙️의 같은 키 사용, 콘솔에서 Static Map 사용 체크 필요)
async function staticMap(lng, lat, w, h) {
  const { id: n2mNcpId, secret: n2mNcpSecret } = await N2M.ncpKey();
  if (!n2mNcpId || !n2mNcpSecret) return { error: '네이버 API 키 없음 (naver_key.txt 또는 팝업 ⚙️ 설정에 입력)' };
  if (!+lng || !+lat) return { error: '좌표 없음' };
  const q = new URLSearchParams({ w: String(w || 640), h: String(h || 480), center: `${lng},${lat}`, level: '16', scale: '2',
    markers: `type:d|size:mid|color:red|pos:${lng} ${lat}` });
  try {
    const r = await fetch('https://maps.apigw.ntruss.com/map-static/v2/raster?' + q, {
      headers: { 'x-ncp-apigw-api-key-id': n2mNcpId, 'x-ncp-apigw-api-key': n2mNcpSecret },
    });
    if (!r.ok) return { error: `지도 응답 ${r.status}` + (r.status === 401 || r.status === 403 ? ' (네이버 클라우드 콘솔에서 Static Map 사용 체크 필요)' : '') };
    return { dataUrl: await toDataUrl(r) };
  } catch (e) { return { error: String(e.message || e) }; }
}

// ---------- 사용자 등록 / 하루 1회 사용 보고 ----------
// 보고 받을 Google Apps Script 웹앱 주소 (apps_script/사용보고.gs 배포 후 붙여넣기). 비어 있으면 보내지 않음.
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
const REPORT_TOKEN = 'n2m-usage-v1'; // Apps Script 쪽 TOKEN과 같아야 함

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

async function register(email) {
  const { n2mUsage } = await chrome.storage.local.get('n2mUsage');
  const u = Object.assign({ firstUse: today(), useDays: 0, lastDay: '', lastReported: '', deviceId: crypto.randomUUID() }, n2mUsage || {}, { email });
  await chrome.storage.local.set({ n2mUsage: u });
  return reportDaily();
}

let reporting = null;
function reportDaily() {
  if (!reporting) reporting = doReport().finally(() => { reporting = null; });
  return reporting;
}
async function doReport() {
  const { n2mUsage: u } = await chrome.storage.local.get('n2mUsage');
  if (!u || !u.email) return { error: '등록된 이메일 없음' };
  const day = today();
  if (u.lastDay !== day) { u.useDays = (u.useDays || 0) + 1; u.lastDay = day; await chrome.storage.local.set({ n2mUsage: u }); }
  if (u.lastReported === day) return { ok: true, skipped: true };
  if (!REPORT_URL) return { ok: true, skipped: 'REPORT_URL 없음' };
  let ip = '';
  try { ip = (await (await fetch('https://api.ipify.org?format=json', { cache: 'no-store' })).json()).ip || ''; } catch (e) { ip = '(확인 실패)'; }
  const data = {
    token: REPORT_TOKEN, email: u.email, ip, deviceId: u.deviceId, firstUse: u.firstUse, useDays: u.useDays,
    q: 1, date: new Date().toISOString(), version: chrome.runtime.getManifest().version, userAgent: navigator.userAgent,
  };
  try {
    const r = await fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) });
    if (!r.ok) return { error: `보고 실패 ${r.status}` };
    const res = await readJson(r);
    u.lastReported = day;
    setState(u, res);
    await chrome.storage.local.set({ n2mUsage: u });
    return { ok: true, blocked: !!u.blocked };
  } catch (e) {
    return { error: '보고 실패: ' + e.message }; // 다음 사용 때 다시 시도
  }
}

// 서버가 알려준 사용 가능 여부와 이유를 적어 둠
function setState(u, res) {
  if (!res || typeof res.blocked !== 'boolean') return false;
  Object.assign(u, { blocked: res.blocked, expired: !!res.expired, pending: !!res.pending, endDate: res.endDate || '', pcs: res.pcs || 0, quota: res.quota || null, checkedAt: Date.now() });
  return true;
}
async function readJson(r) {
  try { return JSON.parse(await r.text()); } catch (e) { return null; } // 예전 스크립트는 'ok' 글자만 돌려줌
}

// 대리점은 한 달에 등록할 수 있는 매물 수가 정해져 있다(직영점은 quota가 없음). 등록에 성공할 때마다 한 건으로 센다(총건수).
// 같은 매물을 다시 올리거나 매경과 써브에 모두 올리면 각각 센다. 번호에 [광고하기]를 누른 시각이 있어 다시 보내도 겹치지 않는다. 보내지 못한 기록은 다음 확인 때 다시 보낸다.
let useQ = Promise.resolve();
const inUseQ = (fn) => (useQ = useQ.then(fn, fn));
async function flushUses() {
  for (;;) {
    const { n2mUsage: u, n2mUses: l = [] } = await chrome.storage.local.get(['n2mUsage', 'n2mUses']);
    if (!l.length || !u || !u.email) return;
    const r = await fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: REPORT_TOKEN, q: 1, type: 'use', email: u.email, deviceId: u.deviceId, ...l[0] }) });
    const res = r.ok ? await readJson(r) : null;
    if (!res || !res.ok) return;
    const { n2mUsage: now } = await chrome.storage.local.get('n2mUsage');
    if (setState(now, res)) await chrome.storage.local.set({ n2mUsage: now });
    await chrome.storage.local.set({ n2mUses: l.slice(1) });
  }
}
const countUse = (L, site, at) => inUseQ(async () => {
  const { n2mUsage: u, n2mUses: l = [] } = await chrome.storage.local.get(['n2mUsage', 'n2mUses']);
  if (!u || !u.quota) return;
  const id = [site, at, String(L.articleNo || '')].join('|');
  if (!l.some((x) => x.id === id)) await chrome.storage.local.set({ n2mUses: l.concat([{ id, title: [site, L.articleNo, L.dongArea, L.jibun, L.complexName].filter(Boolean).join(' ') }]).slice(-300) });
  await flushUses().catch(() => {});
});

// 관리자가 이 기기/이메일을 차단했는지 확인. 연결이 안 되면 마지막으로 확인한 상태를 씀.
async function checkStatus() {
  await inUseQ(flushUses).catch(() => {});
  const { n2mUsage: u } = await chrome.storage.local.get('n2mUsage');
  if (!u || !u.email) return { blocked: false, registered: false };
  if (!REPORT_URL) return { blocked: false, registered: true };
  try {
    const r = await fetch(REPORT_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: REPORT_TOKEN, q: 1, type: 'check', email: u.email, deviceId: u.deviceId }),
    });
    const res = r.ok ? await readJson(r) : null;
    if (setState(u, res)) {
      await chrome.storage.local.set({ n2mUsage: u });
    }
  } catch (e) { /* 오프라인 등: 마지막 상태 사용 */ }
  const { n2mUses: wait = [] } = await chrome.storage.local.get('n2mUses'), full = !!u.quota && u.quota.used + wait.length >= u.quota.n;
  return { blocked: !!u.blocked, full, registered: true, deviceId: u.deviceId, reason: u.blocked ? N2M.blockReason(u).title : full ? '⛔ 이번 달 등록 한도를 모두 썼습니다' : '', notice: full ? N2M.fullText(u) : '' };
}

// ---------- 세움터 건축물대장 열람 ----------
// 작업 정보와 비밀번호는 메모리(storage.session)에만 둠: 크롬을 닫으면 지워지고 파일로 남지 않음
const EAIS_LIST = 'https://www.eais.go.kr/moct/bci/aaa02/BCIAAA02L01';
const LEDGER_TTL = 30 * 60 * 1000;
const ses = chrome.storage.session;
async function ledgerJob() {
  const { n2mLedgerJob: j } = await ses.get('n2mLedgerJob');
  return j && Date.now() - j.at < LEDGER_TTL ? j : null;
}
const addrKey = (a) => [a.dongArea, a.jibun, String(a.dong || '').replace(/동$/, ''), String(a.ho || '').replace(/호$/, '')].join('|');
async function ledgerStart(L, from) { // from: 광고를 등록한 매경 탭 (끝나면 돌아갈 곳)
  const { n2mLedger: o } = await chrome.storage.local.get('n2mLedger');
  if (L.offeringsGbn === 'TJ') return { error: '토지는 건축물대장이 없습니다' };
  if (!L.dongArea || !L.jibun) return { error: '동 또는 지번이 없어 건축물대장을 조회할 수 없습니다' };
  const st = await checkStatus();
  if (st.blocked || !st.registered) return { error: '사용할 수 없는 기기입니다' };
  const addr = {
    gu: String(L.gu || ''), dongArea: String(L.dongArea), jibun: String(L.jibun).trim(),
    dong: String(L.dong || '').replace(/동$/, ''), ho: String(L.ho || '').replace(/호$/, ''),
    floor: String(L.floor || ''), area: +L.exclusiveSpace || 0,
  };
  // 열람 문서는 새 창으로 열림: 세움터 한 곳만 팝업 허용
  try { await chrome.contentSettings.popups.set({ primaryPattern: 'https://www.eais.go.kr/*', setting: 'allow' }); } catch (e) { /* 안 되면 화면에서 안내 */ }
  // 탭이 열리기 전에 작업을 저장해야 하므로 빈 탭을 먼저 만들고 이동
  const tab = await chrome.tabs.create({ url: 'about:blank', active: true });
  await ses.set({ n2mLedgerJob: { tabId: tab.id, addr, step: 'open', from: from || 0, png: !!(o && o.png), at: Date.now(), log: [] } });
  await chrome.tabs.update(tab.id, { url: EAIS_LIST });
  return { ok: true };
}
async function ledgerMsg(msg, sender) {
  const tab = sender.tab || {};
  const fromAip = /^https:\/\/www\.aipartner\.com\//.test(sender.url || '');
  const fromServe = /^https:\/\/(ma|www)\.serve\.co\.kr\//.test(sender.url || '');
  const fromEais = /^https:\/\/www\.eais\.go\.kr\//.test(sender.url || '');
  if (msg.type === 'N2M_LEDGER_NOW') return sender.tab ? { error: '허용되지 않음' } : ledgerStart(msg.listing || {}); // 팝업에서만
  if (msg.type === 'N2M_LEDGER_ARM' && (fromAip || fromServe)) { // [광고하기]를 누른 순간의 매물을 기억
    await ses.set({ n2mLedgerArm: { tabId: tab.id, listing: msg.listing, at: Date.now() } });
    return { ok: true };
  }
  if (msg.type === 'N2M_LEDGER_FIRE' && (fromAip || fromServe)) { // 등록 성공 화면이 열림 → 한 번만 실행
    const { n2mLedgerArm: a } = await ses.get('n2mLedgerArm');
    if (!a || a.tabId !== tab.id) return { skip: true };
    await ses.remove('n2mLedgerArm');
    if (Date.now() - a.at > 10 * 60 * 1000) return { skip: true };
    countUse(a.listing, fromAip ? '매경' : '써브', a.at).catch(() => {}); // 화면을 기다리게 하지 않는다
    // 이 탭의 이 검증 화면에서만 소유자 정보를 채움
    if (fromAip) await ses.set({ n2mVerify: { tabId: tab.id, path: new URL(sender.url).pathname, key: addrKey(a.listing), articleNo: String(a.listing.articleNo || ''), client: String(a.listing.clientName || '').slice(0, 40), agreed: a.listing.clientAgreed === true, at: Date.now() } });
    const { n2mLedger: o } = await chrome.storage.local.get('n2mLedger');
    if (!o || !o.on) return { skip: true, off: true };
    // 조금 전에 이미 열람해 소유자를 아는 매물이면 다시 열지 않고 바로 사용
    const { n2mOwner: w } = await ses.get('n2mOwner');
    if (fromAip && w && w.owners.length && w.key === addrKey(a.listing) && Date.now() - w.at < LEDGER_TTL) return { ok: true, cached: true };
    return ledgerStart(a.listing, tab.id);
  }
  if (msg.type === 'N2M_VERIFY_GET' && fromAip) {
    const { n2mVerify: v, n2mOwner: w } = await ses.get(['n2mVerify', 'n2mOwner']);
    if (!v || v.tabId !== tab.id || v.path !== new URL(sender.url).pathname || Date.now() - v.at > LEDGER_TTL) return null;
    const { n2mLedger: o } = await chrome.storage.local.get('n2mLedger');
    // ②를 누른 뒤 팝업에서 바꾼 선택도 반영 (같은 매물일 때만)
    const mine = (x) => !!(x && v.articleNo && String(x.articleNo) === v.articleNo);
    const client = o && mine(o.client) ? String((o.clients || [])[o.client.i] || '').slice(0, 40) : v.client || '';
    const agreed = o && mine(o.agree) ? o.agree.on === true : !!v.agreed;
    return { type: (o && o.verify) || '', client, agreed, ledger: !!(o && o.on), owner: w && w.key === v.key && Date.now() - w.at < LEDGER_TTL ? w : null };
  }
  if (!fromEais) return { error: '허용되지 않음' };
  const j = await ledgerJob();
  if (!j) return null;
  const own = tab.id === j.tabId;
  // 열람 창: 작업 탭이 연 창이거나, 열람을 누른 직후 열린 문서 창
  const isReport = !own && (tab.openerTabId === j.tabId || j.step === 'report');
  if (!own && !isReport) return null;
  if (msg.type === 'N2M_LEDGER_JOB') return Object.assign({ own }, j);
  if (msg.type === 'N2M_LEDGER_SET') {
    const p = msg.patch || {};
    ['step', 'opens', 'reportSeen'].forEach((k) => { if (k in p) j[k] = p[k]; });
    await ses.set({ n2mLedgerJob: j });
    return { ok: true };
  }
  if (msg.type === 'N2M_LEDGER_LOG') { j.log = (j.log || []).concat([msg.line]).slice(-30); await ses.set({ n2mLedgerJob: j }); return { ok: true }; }
  if (msg.type === 'N2M_LEDGER_DONE') { // 열람 끝: 매경 탭으로 돌아가고, 파일로 저장했으면 세움터 창을 닫음
    await ses.remove('n2mLedgerJob');
    const back = j.from && await chrome.tabs.get(j.from).catch(() => null);
    if (!back || !/^https:\/\/(www\.aipartner\.com|(ma|www)\.serve\.co\.kr)\//.test(back.url || '')) return { ok: true };
    await chrome.tabs.update(back.id, { active: true });
    await chrome.windows.update(back.windowId, { focused: true });
    if (msg.saved) for (const id of new Set([tab.id, j.tabId])) await chrome.tabs.remove(id).catch(() => {});
    return { ok: true, back: true };
  }
  if (msg.type === 'N2M_LEDGER_END') { await ses.remove('n2mLedgerJob'); return { ok: true }; }
  if (msg.type === 'N2M_LEDGER_CRED') {
    if (!own || j.step !== 'login' || !/^https:\/\/www\.eais\.go\.kr\/moct\/awp\//.test(sender.url)) return null;
    const { n2mLedger: o } = await chrome.storage.local.get('n2mLedger');
    const { n2mLedgerPw: pw } = await ses.get('n2mLedgerPw');
    const first = !j.autoTried;
    if (pw && first) { j.autoTried = true; await ses.set({ n2mLedgerJob: j }); }
    return { id: (o && o.id) || '', pw: first ? pw || '' : '' };
  }
  if (msg.type === 'N2M_LEDGER_OPEN') { // 막힌 열람 창을 탭으로 열기: 세움터 문서 주소만
    let u = null; try { u = new URL(msg.url, 'https://www.eais.go.kr/'); } catch (e) { /* 잘못된 주소 */ }
    if (!own || !u || u.origin !== 'https://www.eais.go.kr' || !u.pathname.startsWith('/report/')) return { error: '허용되지 않은 주소' };
    await chrome.tabs.create({ url: u.href, openerTabId: tab.id, active: true });
    return { ok: true };
  }
  if (msg.type === 'N2M_LEDGER_OWNER') { // 소유자명도 메모리에만
    await ses.set({ n2mOwner: { key: addrKey(j.addr), owners: (msg.owners || []).slice(0, 20), at: Date.now() } });
    return { ok: true };
  }
  if (msg.type === 'N2M_LEDGER_SHOT') {
    try { return { dataUrl: await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }) }; } catch (e) { return { error: String(e.message || e) }; }
  }
  return null;
}
// 작업 탭이 [열람]으로 연 창은 주소와 상관없이 열린 것으로 처리
chrome.tabs.onCreated && chrome.tabs.onCreated.addListener((t) => {
  ledgerQ = ledgerQ.then(async () => {
    const j = await ledgerJob();
    if (j && j.step === 'report' && t.openerTabId === j.tabId) { j.reportSeen = true; await ses.set({ n2mLedgerJob: j }); }
  }).catch(() => {});
});
// 로그·단계 저장이 겹쳐 서로 덮어쓰지 않도록 한 번에 하나씩 처리
let ledgerQ = Promise.resolve();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && /^N2M_(LEDGER_|VERIFY_)/.test(msg.type || '')) {
    ledgerQ = ledgerQ.then(() => ledgerMsg(msg, sender)).then(sendResponse, (e) => sendResponse({ error: String(e) }));
    return true;
  }
  if (msg && msg.type === 'N2M_REGISTER') {
    register(String(msg.email || '').trim()).then(() => sendResponse({ ok: true }), (e) => sendResponse({ error: String(e) }));
    return true;
  }
  if (msg && msg.type === 'N2M_REPORT') {
    reportDaily().then(sendResponse, (e) => sendResponse({ error: String(e) }));
    return true;
  }
  if (msg && msg.type === 'N2M_REGION') {
    regionOf(String(msg.code || '')).then(sendResponse, () => sendResponse(null));
    return true;
  }
  if (msg && msg.type === 'N2M_IMAGE') {
    fetchImage(String(msg.url || '')).then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'N2M_STATIC_MAP') {
    staticMap(msg.lng, msg.lat, msg.w, msg.h).then(sendResponse);
    return true;
  }
  if (msg && msg.type === 'N2M_CHECK') {
    checkStatus().then(sendResponse, (e) => sendResponse({ error: String(e) }));
    return true;
  }
  if (msg && msg.type === 'N2M_GEO_API') {
    apiGeo(msg.x, msg.y).then(sendResponse).catch((e) => sendResponse({ error: String(e) }));
    return true;
  }
  if (msg && (msg.type === 'N2M_OPEN_AIPARTNER' || msg.type === 'N2M_OPEN_SERVE')) {
    const [site, page] = msg.type === 'N2M_OPEN_SERVE' ? ['https://ma.serve.co.kr/*', SERVE_URL] : ['https://www.aipartner.com/*', REGIST_URL];
    reportDaily();
    (async () => {
      const tabs = await chrome.tabs.query({ url: site });
      if (tabs.length) {
        const t = tabs[0];
        await chrome.tabs.update(t.id, { url: page, active: true });
        await chrome.windows.update(t.windowId, { focused: true });
      } else {
        await chrome.tabs.create({ url: page, active: true });
      }
      sendResponse({ ok: true });
    })();
    return true;
  }
  return false;
});

// 법정동 코드(10자리) → 시/도, 시/군/구, 읍/면/동
let regions = null;
async function regionOf(code) {
  if (!regions) regions = await (await fetch(chrome.runtime.getURL('regions.json'))).json();
  const r = regions[code.slice(0, 5)], dong = r && r[1][code.slice(5)];
  if (!dong) return null;
  const [city, ...gu] = r[0].split(' ');
  return { city, gu: gu.join(' '), dong };
}
