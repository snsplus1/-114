import { SOURCE } from './config.js';

const NAME = /^[^\\/:*?"<>|\x00-\x1f]+$/;
const safe = p => typeof p === 'string' && p.split('/').every(x => NAME.test(x) && !/^\.+$/.test(x) && !/[. ]$/.test(x));
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
export const sha = async b => hex(await crypto.subtle.digest('SHA-256', b));
export const newer = (a, b) => { // a가 b보다 높은 버전인가
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

async function get(path) {
  let r;
  try { r = await fetch(SOURCE + path.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store', signal: AbortSignal.timeout(60000) }); }
  catch { throw new Error('인터넷 연결을 확인한 뒤 다시 눌러 주세요.'); }
  if (!r.ok) throw new Error(`파일을 받지 못했습니다(${r.status}). 잠시 뒤 다시 눌러 주세요.`);
  return r;
}

export async function loadList() {
  const list = (await (await get('list.json')).json()).programs;
  const ok = Array.isArray(list) && list.every(p => safe(p.dir) && safe(p.folder) && !p.folder.includes('/') && /^[a-p]{32}$/.test(p.id) && /^\d+(\.\d+)*$/.test(p.version) && p.files?.['manifest.json'] && Object.keys(p.files).every(safe));
  if (!ok) throw new Error('프로그램 목록이 올바르지 않습니다. 관리자에게 알려 주세요.');
  return list;
}

// 이 이메일에 허용한 프로그램만 돌려준다. 허용하지 않은 프로그램은 화면에 이름도 나오지 않는다.
// 사용자 시트의 프로그램명은 설치 폴더 이름(folder)과 같다. 서버에 연결하지 못하면 마지막으로 받은 목록을 쓴다.
const USERS = 'https://script.google.com/macros/s/AKfycbzDmSd1yKxTRVS62Fd9MltOVaYYlT6OqixgDeie9KZgLkpYCUqkau1zr5TZQfoWYJk5rw/exec';
export const userOf = async () => (await chrome.storage.local.get('user')).user || {};
export async function allowedFor(email) {
  const r = await fetch(USERS, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: 'n2m-usage-v1', type: 'list', email }), signal: AbortSignal.timeout(30000) }).then(x => x.json()).catch(() => null);
  return Array.isArray(r?.programs) ? r.programs : null;
}
// quick: 배경에서 자주 확인할 때. 승인 서버에 묻지 않고 마지막으로 받은 허용 목록을 쓴다.
// asked: 이미 승인 서버에 물어본 답(Promise). 프로그램 목록과 동시에 물어 기다리는 시간을 줄인다.
export const mineOf = (all, names) => all.filter(p => p.id === chrome.runtime.id || (names || []).includes(p.folder));
export async function loadMine(quick, got, asked) {
  const all = got || await loadList(), u = await userOf();
  let names = [];
  if (quick && u.email && u.names) names = u.names;
  else if (u.email) {
    names = await (asked || allowedFor(u.email));
    if (names) { if ((await userOf()).email === u.email) await chrome.storage.local.set({ user: { email: u.email, names } }); }
    else if (!(names = u.names)) throw new Error('사용자를 확인하지 못했습니다. 인터넷 연결을 확인한 뒤 [다시 확인]을 눌러 주세요.');
  }
  return mineOf(all, names);
}

// 모든 파일을 먼저 받아 확인한다. 하나라도 다르면 PC의 파일은 건드리지 않는다.
export async function download(p, onStep) {
  const names = Object.keys(p.files), out = new Map();
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: 6 }, async () => {
    try {
      while (!failed && next < names.length) {
        const f = names[next++], b = await (await get(`${p.dir}/${f}`)).arrayBuffer();
        if (await sha(b) !== p.files[f]) throw new Error('새 버전이 올라가는 중입니다. 5분쯤 뒤에 다시 눌러 주세요.');
        out.set(f, b);
        if (!failed) onStep?.(out.size, names.length); // 실패한 뒤에 진행 표시가 오류 문구를 덮지 않게
      }
    } catch (e) { failed = true; throw e; }
  }));
  return out;
}

async function fileAt(dir, path, create) {
  const parts = path.split('/'), name = parts.pop();
  for (const x of parts) dir = await dir.getDirectoryHandle(x, { create });
  return { dir, name, handle: await dir.getFileHandle(name, { create }) };
}
export async function readAt(dir, path) {
  try { return await (await (await fileAt(dir, path, false)).handle.getFile()).arrayBuffer(); } catch { return null; }
}
export const jsonAt = async (dir, path) => { try { return JSON.parse(new TextDecoder().decode(await readAt(dir, path))); } catch { return null; } };

// 백신이 막은 오류. 화면은 blocked를 보고 해결 순서를 보여 준다.
const blocked = files => Object.assign(new Error('이 PC의 백신이 파일을 막아 설치를 멈췄습니다. 아래 순서대로 해 주세요.'), { blocked: files });

// 쓰는 도중에 OneDrive 동기화나 백신이 같은 파일을 건드리면 크롬이 오류를 낸다(InvalidStateError 등). 잠깐 부딪힌 것이면 조금 뒤에 파일을 새로 열어 다시 쓴다.
// 저장할 때 Windows나 백신이 파일을 지운 것(AbortError, Aborted due to security policy)은 다시 쓰지 않고 바로 알린다.
const CLASH = ['InvalidStateError', 'NoModificationAllowedError', 'NotReadableError', 'NotFoundError'];
async function writeOne(dir, f, bytes) {
  for (const wait of [500, 1500, 3000, 0]) {
    let w;
    try {
      w = await (await fileAt(dir, f, true)).handle.createWritable();
      await w.write(bytes);
      return await w.close();
    } catch (e) {
      await w?.abort().catch(() => {});
      if (e.name === 'AbortError') throw blocked([f]);
      if (!CLASH.includes(e.name)) throw e;
      if (!wait) throw Object.assign(new Error('파일을 저장하지 못했습니다. OneDrive 같은 동기화 프로그램이나 백신이 같은 파일을 건드렸을 수 있습니다. 아래 순서대로 해 주세요.'), { clash: [f], code: e.name });
      await new Promise(r => setTimeout(r, wait));
    }
  }
}

// manifest.json을 맨 나중에 써서, 도중에 멈추면 새 버전으로 보이지 않게 한다. 전 버전에만 있던 파일은 목록에 있는 것만 지운다.
// at: 넣을 폴더를 이미 알 때(업데이터 폴더 자체를 고른 경우의 업데이터)
export async function writeAll(root, p, data, at) {
  const dir = at || await root.getDirectoryHandle(p.folder, { create: true });
  const old = Object.keys((await jsonAt(dir, 'files.json'))?.files || {});
  for (const f of [...data.keys()].filter(f => f !== 'manifest.json').concat('manifest.json')) {
    const had = await readAt(dir, f);
    if (had && await sha(had) === p.files[f]) continue;
    await writeOne(dir, f, data.get(f));
  }
  for (const f of old) if (safe(f) && !data.has(f)) try { const x = await fileAt(dir, f, false); await x.dir.removeEntry(x.name); } catch { /* 이미 없음 */ }
  // 백신이 지웠거나 덜 써진 파일이 있는지 다시 읽어 확인한다
  await new Promise(r => setTimeout(r, 1500));
  const bad = [];
  for (const f of data.keys()) { const b = await readAt(dir, f); if (!b || await sha(b) !== p.files[f]) bad.push(f); }
  if (bad.length) throw blocked(bad);
}

// 고른 폴더를 기억한다(폴더 정보는 chrome.storage에 넣을 수 없다)
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('updater', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const run = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
export const loadRoot = () => run('readonly', s => s.get('root'));
export const saveRoot = h => run('readwrite', s => s.put(h, 'root'));

// saved: 이 업데이터가 폴더에 넣은 버전 { [폴더]: 버전 }, wait: 크롬에 추가하기를 기다리는 확장 번호
export const state = async () => ({ saved: {}, wait: {}, ...(await chrome.storage.local.get('state')).state });
let queue = Promise.resolve();
export const patch = f => (queue = queue.then(async () => { const s = await state(); f(s); await chrome.storage.local.set({ state: s }); return s; }));

// 새 버전이 나온 프로그램. 이 업데이터로 넣지 않았어도 크롬에서 쓰고 있으면 함께 센다.
export async function fresh(list) {
  const { saved } = await state(), me = chrome.runtime.getManifest().version, all = await chrome.management.getAll();
  return list.filter(p => {
    const now = p.id === chrome.runtime.id ? me : saved[p.folder] || all.find(x => x.id === p.id)?.version;
    return now && newer(p.version, now);
  });
}
export async function badge(list) {
  const out = await fresh(list);
  await chrome.action.setBadgeBackgroundColor({ color: '#d5222a' });
  await chrome.action.setBadgeText({ text: out.length ? String(out.length) : '' });
  if (!out.length) chrome.notifications.clear('new');
  return out;
}
