// 설정은 chrome.storage.local, 사진·폰트 파일은 IndexedDB에 저장한다. 모두 이 PC에만 남는다.
export async function loadSettings() { return (await chrome.storage.local.get('settings')).settings || {}; }
export async function saveSettings(s) { await chrome.storage.local.set({ settings: s }); }

function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('autoblog', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function run(mode, fn) {
  const d = await db();
  try {
    return await new Promise((res, rej) => {
      const t = d.transaction('files', mode), q = fn(t.objectStore('files'));
      t.oncomplete = () => res(q.result);
      t.onerror = t.onabort = () => rej(t.error);
    });
  } finally { d.close(); }
}
// 값은 항상 File 배열
export const putFiles = (k, files) => run('readwrite', s => s.put(files, k));
export const getFiles = async k => (await run('readonly', s => s.get(k))) || [];
export const delFiles = k => run('readwrite', s => s.delete(k));
