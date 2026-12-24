// 처음 1회 이메일 등록, 하루 1회 사용 보고, 사용 중지 확인, 대본 메일.
// 매경 자동등록 확장과 같은 Google Apps Script(apps_script/사용보고.gs)를 쓴다.
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
const TOKEN = 'n2m-usage-v1', APP = '유튜브 모아보기';
export const ADMIN = 'admin'; // 관리자에게만 보내기. 실제 주소는 관리자 스크립트(YT_ADMIN)에만 있다
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const today = () => { const d = new Date(), z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
export const loadUsage = async () => (await chrome.storage.local.get('usage')).usage || {};
let saving = Promise.resolve();
// 동시에 저장해도 서로 덮어쓰지 않게 차례로 저장한다.
const patch = p => (saving = saving.then(async () => { const u = { ...await loadUsage(), ...p }; await chrome.storage.local.set({ usage: u }); return u; }));

async function send(data) {
  const r = await fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: TOKEN, ...data }), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`응답 ${r.status}`);
  const text = await r.text(), res = text.trim() === 'ok' ? { ok: true } : JSON.parse(text); // 예전 스크립트는 'ok' 글자만 돌려준다
  if (!res.ok) throw new Error(res.error || '거부됨');
  if (typeof res.blocked === 'boolean') await patch({ blocked: res.blocked, expired: !!res.expired, pending: !!res.pending, endDate: res.endDate || '' });
  return res;
}
async function info(u) {
  let ip;
  try { ip = (await (await fetch('https://api.ipify.org?format=json', { cache: 'no-store', signal: AbortSignal.timeout(8000) })).json()).ip; } catch { ip = '(확인 실패)'; }
  return { app: APP, email: u.email, ip, deviceId: u.deviceId, firstUse: u.firstUse, useDays: u.useDays, date: new Date().toISOString(), version: `${APP} ${chrome.runtime.getManifest().version}`, userAgent: navigator.userAgent };
}

export async function register(email) {
  email = email.trim();
  if (!EMAIL.test(email)) throw new Error('이메일 주소를 확인해 주세요.');
  return patch({ firstUse: today(), useDays: 0, lastDay: '', lastReported: '', deviceId: crypto.randomUUID(), ...await loadUsage(), email });
}

// 이 기기나 이메일이 사용 중지되었는지 확인한다. 연결이 안 되면 마지막으로 확인한 상태를 쓴다.
export async function checkStatus() {
  const u = await loadUsage();
  if (!u.email) return u;
  await send({ type: 'check', app: APP, email: u.email, deviceId: u.deviceId }).catch(() => {});
  return loadUsage();
}

// 하루 중 처음 쓸 때 한 번 보고하고, 전에 보내지 못한 발행 알림을 다시 보낸다.
let busy = Promise.resolve();
const queued = fn => (busy = busy.then(fn, fn));
export const reportDaily = () => queued(async () => {
  let u = await loadUsage();
  if (!u.email) return;
  if (u.lastDay !== today()) u = await patch({ useDays: (u.useDays || 0) + 1, lastDay: today() });
  if (u.lastReported !== today()) { await send(await info(u)); await patch({ lastReported: today() }); }
});
// 대본을 받는 사람과 관리자에게 메일로 보내고 시트에 남긴다.
// 관리자 스크립트가 예전 버전이면 엉뚱한 사용 보고 메일이 나가므로 먼저 지원 여부를 확인한다.
export const sendScript = (to, script) => queued(async () => {
  const u = await loadUsage();
  const state = await send({ type: 'check', app: APP, email: u.email, deviceId: u.deviceId });
  if (state.blocked) throw new Error('사용이 중지된 사용자입니다.');
  if (!state.features?.includes('script')) throw new Error('관리자 스크립트에 대본 메일 기능이 아직 없습니다. 사용법.md의 "관리자 설정"대로 새로 배포해 주세요.');
  return send({ ...await info(u), type: 'script', to, script });
});
