// 사용자 등록과 승인 확인, 좌표 → 주소. 다른 세븐프로그램과 같은 사용자 시트를 쓴다.
importScripts('geo.js', 'calls.js', 'land/common.js', 'land/naver.js', 'relay.js');
chrome.alarms.clear('place'); // ‘지도 상위노출’은 세븐플레이스 순위추적 확장에서 돈다. 2.39.3까지 여기서 순위를 읽던 알람을 끈다
// 아이콘을 누르면 브라우저 오른쪽에 패널을 연다.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
// 아이콘에 오늘 할 전화 수를 보인다. 통화나 고객이 바뀔 때와 30분마다 다시 센다.
async function badge() {
  const d = await chrome.storage.local.get(['biz_calls', 'biz_clients', 'biz_me']), n = Calls.due(d.biz_calls || [], d.biz_clients || [], new Date().toLocaleDateString('sv'), d.biz_me || '').length;
  await chrome.action.setBadgeBackgroundColor({ color: '#b3141a' }); await chrome.action.setBadgeText({ text: n ? String(n) : '' });
}
chrome.alarms.get('badge').then(a => a || chrome.alarms.create('badge', { periodInMinutes: 30 }));
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'badge') badge(); }); chrome.runtime.onStartup.addListener(badge);
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.biz_calls || c.biz_clients)) badge(); });
badge();

/* 통화 알람. 다음 연락일 아침 9시, 답이 없으면 12시, 시각을 정했으면 그 30분 전에 프로그램 화면을 앞으로 띄운다. 같은 알람은 한 번만 띄운다.
   컴퓨터가 꺼져 있었으면 크롬을 켰을 때 띄운다. 이름과 전화는 로그인한 화면(calls-ui.js ring)에서만 보인다 */
const bellNow = () => { const d = new Date(); return [d.toLocaleDateString('sv'), d.toTimeString().slice(0, 5)]; };
async function bell(show) {
  const cur = show ? null : await chrome.alarms.get('bell'); if (cur && cur.scheduledTime <= Date.now() + 2000) return; // 곧 울릴 알람을 지우지 않는다
  const d = await chrome.storage.local.get(['biz_calls', 'biz_clients', 'biz_me', 'biz_rung']), [day, hm] = bellNow(), a = [d.biz_calls || [], d.biz_clients || [], day, hm, d.biz_me || ''];
  if (show && d.biz_me) {
    const was = d.biz_rung?.day === day ? d.biz_rung.keys : [], fresh = Calls.bells(...a).map(x => `${x.key} ${x.stage}`).filter(k => !was.includes(k));
    if (fresh.length) { await chrome.storage.local.set({ biz_rung: { day, keys: [...was, ...fresh] }, biz_ring: day }); await bellOpen(); }
  }
  const at = Calls.nextBell(...a), when = new Date(`${at ? day : Calls.add(day, 1)}T${at || Calls.BELLS[0]}:00`).getTime(); await chrome.alarms.create('bell', { when: when + 500 });
}
async function bellOpen() {
  const url = chrome.runtime.getURL('office.html'), c = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(x => x.documentUrl?.split(/[?#]/)[0] === url);
  if (!c) return void await chrome.windows.create({ url, type: 'popup', width: 1200, height: 860, focused: true });
  await chrome.tabs.update(c.tabId, { active: true }); await chrome.windows.update(c.windowId, { focused: true, drawAttention: true }); await chrome.runtime.sendMessage({ type: 'BELL' }).catch(() => {});
}
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'bell') bell(true); }); chrome.runtime.onStartup.addListener(() => bell(true));
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && (c.biz_calls || c.biz_clients || c.biz_me)) bell(false); });
chrome.alarms.get('bell').then(a => a || bell(false));

// ---------- 사용자 등록 / 하루 1회 사용 보고 ----------
// 보고 받을 Google Apps Script 웹앱 주소. 비어 있으면 보내지 않음.
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
const APP = '중개업 프로그램'; // 사용자 시트의 프로그램명. 화면 이름은 세븐매물관리프로그램이지만, 이 값을 바꾸면 이미 받은 승인이 끊긴다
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
    token: REPORT_TOKEN, app: APP, email: u.email, ip, deviceId: u.deviceId, firstUse: u.firstUse, useDays: u.useDays,
    date: new Date().toISOString(), version: `${APP} ${chrome.runtime.getManifest().version}`, userAgent: navigator.userAgent,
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
  Object.assign(u, { blocked: res.blocked, expired: !!res.expired, pending: !!res.pending, endDate: res.endDate || '', pcs: res.pcs || 0, checkedAt: Date.now() });
  return true;
}
async function readJson(r) {
  try { return JSON.parse(await r.text()); } catch (e) { return null; } // 예전 스크립트는 'ok' 글자만 돌려줌
}

// 관리자가 이 기기/이메일을 차단했는지 확인. 연결이 안 되면 마지막으로 확인한 상태를 씀.
async function checkStatus() {
  const { n2mUsage: u } = await chrome.storage.local.get('n2mUsage');
  if (!u || !u.email) return { blocked: false, registered: false };
  if (!REPORT_URL) return { blocked: false, registered: true };
  try {
    const r = await fetch(REPORT_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ token: REPORT_TOKEN, type: 'check', app: APP, email: u.email, deviceId: u.deviceId }),
    });
    const res = r.ok ? await readJson(r) : null;
    if (setState(u, res)) {
      await chrome.storage.local.set({ n2mUsage: u });
    }
  } catch (e) { /* 오프라인 등: 마지막 상태 사용 */ }
  if (!u.checkedAt) return { blocked: true, registered: true, deviceId: u.deviceId, reason: '인증 서버에 연결하지 못했습니다' }; // 한 번도 확인받지 못한 기기
  return { blocked: !!u.blocked, registered: true, deviceId: u.deviceId, reason: '' };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  const work = { N2M_REGISTER: () => register(String(msg.email || '').trim()).then(() => ({ ok: true })), N2M_REPORT: reportDaily, N2M_CHECK: checkStatus, N2M_GEO_API: () => Geo.api(msg.x, msg.y) }[msg?.type];
  if (!work) return false;
  work().then(reply, e => reply({ error: String(e) }));
  return true;
});
