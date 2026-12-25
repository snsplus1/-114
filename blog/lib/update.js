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

// 세븐프로그램 업데이터로 받을 새 버전이 인터넷에 있는지 확인한다. 있으면 버전, 없거나 확인하지 못하면 null. 10분에 한 번만 받아 온다.
const LIST = 'https://raw.githubusercontent.com/snsplus1/-114/main/programs.json';
const newer = (a, b) => { // a가 b보다 높은 버전인가
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
let seen = null, seenAt = 0;
export async function findOnline() {
  const now = chrome.runtime.getManifest().version;
  if (Date.now() - seenAt > 590000) {
    try {
      const r = await fetch(LIST, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      seen = (await r.json()).programs.find(p => p.id === chrome.runtime.id)?.version || null; // 개발 폴더는 번호가 달라 알리지 않는다
      seenAt = Date.now();
    } catch { return null; }
  }
  return seen && newer(seen, now) ? { now, next: seen, online: true, ready: false } : null;
}
