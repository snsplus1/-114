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
  const list = (await (await get('programs.json')).json()).programs;
  const ok = Array.isArray(list) && list.every(p => safe(p.dir) && safe(p.folder) && !p.folder.includes('/') && /^[a-p]{32}$/.test(p.id) && /^\d+(\.\d+)*$/.test(p.version) && p.files?.['manifest.json'] && Object.keys(p.files).every(safe));
  if (!ok) throw new Error('프로그램 목록이 올바르지 않습니다. 관리자에게 알려 주세요.');
  return list;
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

// manifest.json을 맨 나중에 써서, 도중에 멈추면 새 버전으로 보이지 않게 한다. 전 버전에만 있던 파일은 목록에 있는 것만 지운다.
export async function writeAll(root, p, data) {
  const dir = await root.getDirectoryHandle(p.folder, { create: true });
  const old = Object.keys((await jsonAt(dir, 'files.json'))?.files || {});
  for (const f of [...data.keys()].filter(f => f !== 'manifest.json').concat('manifest.json')) {
    const had = await readAt(dir, f);
    if (had && await sha(had) === p.files[f]) continue;
    const w = await (await fileAt(dir, f, true)).handle.createWritable();
    await w.write(data.get(f));
    // 저장할 때 Windows나 백신이 파일을 지우면 크롬은 영어 문구(Aborted due to security policy)만 준다
    try { await w.close(); } catch (e) { throw e.name === 'AbortError' ? new Error(`이 PC의 백신이나 Windows 보안 설정이 파일을 막았습니다: ${p.name} - ${f}. 백신을 끄지 말고 이 화면을 찍어 관리자에게 보내 주세요.`) : e; }
  }
  for (const f of old) if (safe(f) && !data.has(f)) try { const x = await fileAt(dir, f, false); await x.dir.removeEntry(x.name); } catch { /* 이미 없음 */ }
  // 백신이 지웠거나 덜 써진 파일이 있는지 다시 읽어 확인한다
  await new Promise(r => setTimeout(r, 1500));
  const bad = [];
  for (const f of data.keys()) { const b = await readAt(dir, f); if (!b || await sha(b) !== p.files[f]) bad.push(f); }
  if (bad.length) throw new Error(`PC에 저장되지 않은 파일이 있습니다: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ` 외 ${bad.length - 3}개` : ''}. 백신이 막았는지 확인하고 관리자에게 알려 주세요.`);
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

export async function badge(list) {
  const { saved } = await state(), me = chrome.runtime.getManifest().version;
  const n = list.filter(p => p.id === chrome.runtime.id ? newer(p.version, me) : saved[p.folder] && newer(p.version, saved[p.folder])).length;
  await chrome.action.setBadgeText({ text: n ? String(n) : '' });
}
