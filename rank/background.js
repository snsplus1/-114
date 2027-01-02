// 사용자 등록과 승인 확인. 다른 세븐프로그램과 같은 사용자 시트를 쓴다.
const USERS = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
const APP = '매물 순위체크'; // 사용자 시트의 프로그램명이자 설치 폴더 이름. 한 번 팔기 시작한 뒤 바꾸면 받은 승인이 끊긴다. 화면 이름은 manifest.json에서 따로 바꾼다
const box = chrome.storage.local;
const today = () => new Date().toLocaleDateString('sv');
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); // 아이콘을 누르면 오른쪽에 패널을 연다

// 저장이 겹쳐 서로 지우지 않게 한 줄로 세운다
let saving = Promise.resolve();
const change = f => (saving = saving.catch(() => {}).then(async () => { const v = f((await box.get('usage')).usage || {}); await box.set({ usage: v }); return v; }));
const post = d => fetch(USERS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: 'n2m-usage-v1', app: APP, ...d }), signal: AbortSignal.timeout(30000) }).then(r => r.json()).catch(() => null);
const late = u => !!u.endDate && today() > u.endDate; // 연결이 끊겨 있어도 기간이 지나면 멈춘다

async function check() {
  const { usage: u } = await box.get('usage'); if (!u?.email) return { none: true };
  const version = chrome.runtime.getManifest().version, who = { email: u.email, deviceId: u.deviceId, firstUse: u.firstUse, version };
  const r = await post({ ...who, type: 'check' });
  if (typeof r?.blocked !== 'boolean') return { ...u, offline: true, ...(late(u) && { blocked: true, expired: true }) }; // 연결하지 못하면 마지막 상태를 쓴다
  const now = await change(v => (v.email !== u.email ? v : { ...v, blocked: r.blocked, pending: !!r.pending, expired: !!r.expired, endDate: r.endDate || '', pcs: r.pcs || 0, checked: today() }));
  // 승인된 뒤 버전마다 한 번 알린다. 이메일만 적힌 줄에 이 PC의 기기 번호가 적혀, 한 번의 승인으로 여러 PC에서 쓰지 못한다
  if (!now.blocked && now.told !== version && await post({ ...who, useDays: 1, date: new Date().toISOString() })) await change(v => ({ ...v, told: version }));
  return now;
}
async function register(email) {
  await change(u => ({ firstUse: today(), deviceId: crypto.randomUUID(), ...u, email, blocked: true, pending: true, expired: false, endDate: '', checked: '', told: '' }));
  return check();
}
// 읽기를 시작할 때: 오늘 이미 확인했으면 다시 묻지 않는다
async function allowed() {
  let { usage: u } = await box.get('usage'); if (!u?.email) return false;
  if (u.blocked || late(u) || u.checked !== today()) u = await check();
  return u.blocked === false;
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const work = { REGISTER: () => register(String(m.email || '').trim()), CHECK: check, ALLOWED: allowed }[m?.type];
  if (!work || !sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
  work().then(reply, e => reply({ error: String(e) }));
  return true;
});
