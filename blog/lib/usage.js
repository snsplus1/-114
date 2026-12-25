// 처음 1회 이메일 등록, 하루 1회 사용 보고, 사용 중지 확인, 발행 알림 메일.
// 매경 자동등록 확장과 같은 Google Apps Script(apps_script/사용보고.gs)를 쓴다.
const REPORT_URL = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
const TOKEN = 'n2m-usage-v1', APP = '블로그 자동 포스팅';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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
  await flush();
});
async function flush() {
  for (let u = await loadUsage(); u.posts?.length; u = await loadUsage()) {
    const { title, url, state } = u.posts[0];
    // userAgent 칸에도 적어 두면 스크립트를 새로 배포하기 전에도 메일에서 제목과 주소를 볼 수 있다.
    await send({ ...await info(u), type: 'post', title, url, state, userAgent: `블로그 제목: ${title} / 블로그 주소: ${url || '(없음)'} / ${state}` });
    await patch({ posts: (await loadUsage()).posts.slice(1) });
  }
}
export const reportPost = post => queued(async () => {
  await patch({ posts: [...(await loadUsage()).posts || [], post].slice(-50) });
  await flush();
});

// 사용자가 [실행 로그 전송하기]를 누르면 사용자 시트의 '로그' 칸에 적는다. 셀에 들어가는 만큼 뒤쪽(최근)만 보낸다.
export async function reportLog(text) {
  const u = await loadUsage(), who = { app: APP, email: u.email, deviceId: u.deviceId };
  let r;
  try { r = await send({ type: 'check', ...who }); } catch (e) { throw new Error(`인터넷 연결을 확인해 주세요. (${e.message})`); }
  if (!r.features?.includes('log')) throw new Error('관리자 스크립트가 아직 로그를 받을 수 없는 버전입니다. 관리자에게 알려 주세요.');
  r = await send({ type: 'log', ...await info(u), log: text.slice(-45000) });
  if (!r.logged) throw new Error('시트에 기록하지 못했습니다.');
}

// 발행 뒤 주소에서 https://blog.naver.com/아이디/글번호 를 만든다.
export function postUrl(text) {
  let u;
  try { u = new URL(text); } catch { return ''; }
  if (!/^(m\.)?blog\.naver\.com$/.test(u.hostname)) return '';
  const [, id, no] = u.pathname.match(/^\/([\w-]+)\/(\d{6,})\/?$/) || [];
  const a = id || u.searchParams.get('blogId') || u.pathname.match(/^\/([\w-]+)\/?$/)?.[1], b = no || u.searchParams.get('logNo');
  return a && /^\d{6,}$/.test(b || '') ? `https://blog.naver.com/${a}/${b}` : '';
}
