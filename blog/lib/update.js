// 폴더의 파일이 새 버전으로 바뀌었는지 확인한다. 드라이브 공유 폴더로 배포하면 파일은 저절로 바뀌고, 크롬에는 다시 불러와야 적용된다.
const read = async f => {
  const r = await fetch(chrome.runtime.getURL(f.split('/').map(encodeURIComponent).join('/')), { cache: 'no-store' });
  if (!r.ok) throw new Error(f);
  return r;
};
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

// 새 버전이 없으면 null. ready가 false면 아직 받는 중인 파일이 있다.
export async function findUpdate() {
  const now = chrome.runtime.getManifest().version;
  let next;
  try { next = JSON.parse(await (await read('manifest.json')).text()).version; } catch { return null; }
  if (!next || next === now) return null;
  let list;
  try { list = await (await read('files.json')).json(); } catch { return { now, next, ready: true }; } // 개발 폴더에는 목록이 없다
  if (list.version !== next) return { now, next, ready: false };
  const ok = await Promise.all(Object.entries(list.files).map(async ([f, sum]) => {
    try { return hex(await crypto.subtle.digest('SHA-256', await (await read(f)).arrayBuffer())) === sum; } catch { return false; }
  }));
  return { now, next, ready: ok.every(Boolean) };
}
