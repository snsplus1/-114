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
  const r = await fetch(REPORT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: TOKEN, q: 1, ...data }), signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`응답 ${r.status}`);
  const text = await r.text(), res = text.trim() === 'ok' ? { ok: true } : JSON.parse(text); // 예전 스크립트는 'ok' 글자만 돌려준다
  if (!res.ok) throw new Error(res.error || '거부됨');
  if (typeof res.blocked === 'boolean') await patch({ blocked: res.blocked, expired: !!res.expired, pending: !!res.pending, endDate: res.endDate || '', pcs: res.pcs || 0, quota: res.quota || null });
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
  await queued(flushUses).catch(() => {});
  await send({ type: 'check', app: APP, email: u.email, deviceId: u.deviceId }).catch(() => {});
  return loadUsage();
}

// 하루 중 처음 쓸 때 한 번 보고하고, 전에 보내지 못한 발행 알림을 다시 보낸다.
let busy = Promise.resolve();
const queued = fn => (busy = busy.then(fn, fn));

// 대리점은 한 달에 쓸 수 있는 개수가 정해져 있다. 직영점은 quota가 없어 제한이 없다. 아직 보내지 못한 사용 기록도 쓴 것으로 센다.
export const usedOf = u => (u.quota ? u.quota.used + (u.uses?.length || 0) + (u.posts?.length || 0) : 0);
export const leftOf = u => (u.quota ? Math.max(0, u.quota.n - usedOf(u)) : Infinity);
export const fullText = u => u.quota.notice || `이번 달 사용 한도 ${u.quota.n}건을 모두 썼습니다. 계속 사용하려면 관리자에게 문의해 주세요.`;
// 한도를 다 썼을 때 추가 결제 안내를 창으로 보여 준다. 문구는 관리자 시트의 '한도안내' 탭에서 고친다.
export function showLimit(text) {
  document.getElementById('limitBox')?.remove();
  const d = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'limitBox' })), h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button');
  d.style.cssText = "border:0;border-radius:10px;padding:22px;max-width:380px;width:calc(100vw - 40px);box-sizing:border-box;font:15px/1.6 'Malgun Gothic',sans-serif;color:#14181f;background:#fff"; h.style.cssText = 'margin:0 0 10px;font-size:18px'; p.style.cssText = 'margin:0 0 16px;white-space:pre-line'; b.style.cssText = 'padding:9px 18px;font:inherit;cursor:pointer';
  h.textContent = '사용 한도 안내'; p.textContent = text; b.textContent = '확인'; b.onclick = () => d.remove(); d.append(h, p, b); d.showModal();
}
async function flushUses() {
  for (let u = await loadUsage(); u.uses?.length; u = await loadUsage()) {
    await send({ type: 'use', app: APP, email: u.email, deviceId: u.deviceId, ...u.uses[0] });
    await patch({ uses: (await loadUsage()).uses.slice(1) });
  }
}
// 사용량을 한 개 센다. 보내지 못하면 다음에 확인할 때 다시 보낸다. 같은 번호는 관리자 시트에서 한 번만 센다.
export const reportUse = (id, title) => queued(async () => {
  const u = await loadUsage();
  if (!u.quota) return;
  await patch({ uses: [...u.uses || [], { id: String(id), title: String(title || '').slice(0, 200) }].slice(-300) });
  await flushUses().catch(() => {});
});
export const reportDaily = () => queued(async () => {
  let u = await loadUsage();
  if (!u.email) return;
  if (u.lastDay !== today()) u = await patch({ useDays: (u.useDays || 0) + 1, lastDay: today() });
  if (u.lastReported !== today()) { await send(await info(u)); await patch({ lastReported: today() }); }
  await flush();
});
async function flush() {
  for (let u = await loadUsage(); u.posts?.length; u = await loadUsage()) {
    const { title, url, state, useId } = u.posts[0];
    // userAgent 칸에도 적어 두면 스크립트를 새로 배포하기 전에도 메일에서 제목과 주소를 볼 수 있다.
    await send({ ...await info(u), type: 'post', title, url, state, useId, userAgent: `블로그 제목: ${title} / 블로그 주소: ${url || '(없음)'} / ${state}` });
    await patch({ posts: (await loadUsage()).posts.slice(1) });
  }
}
export const reportPost = post => queued(async () => {
  await patch({ posts: [...(await loadUsage()).posts || [], { useId: crypto.randomUUID(), ...post }].slice(-50) });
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

// 국토교통부 실거래가. 인증키는 관리자 서버에만 있고, 여기에는 지역과 건물 종류만 보낸다.
export async function trades({ kind, rent, code, dong }) {
  const u = await loadUsage(), who = { app: APP, email: u.email, deviceId: u.deviceId };
  const c = await send({ type: 'check', ...who });
  if (!c.features?.includes('trades')) throw new Error('관리자 서버에 실거래가 기능이 아직 없습니다.');
  const r = await send({ type: 'trades', ...who, kind, rent: !!rent, code, dong });
  if (r.tradeError) throw new Error(r.tradeError);
  return r.trades || [];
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
