// 백업 내용을 모으고, 바뀐 것이 있을 때만 하루 한 번 자동으로 저장한다. 파일은 이 PC의 다운로드 폴더에만 생기며 어디로도 보내지 않는다.
globalThis.Backup = (() => {
  const APP = '매경 자동등록', USER = 'n2mUsage', PHOTOS = false;
  // 다시 만들 수 있거나, 되돌리면 자동 입력이 저절로 시작될 수 있는 임시 값은 넣지 않는다
  const SKIP = ['n2mPending', 'n2mServePending', 'n2mWork', 'n2mLast', 'n2mReport', 'n2mDesc', 'autoBackup'];

  // 사진·글꼴 파일 (블로그 확장만)
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('autoblog', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  async function store(mode, fn) {
    const d = await openDb();
    try {
      return await new Promise((res, rej) => {
        const t = d.transaction('files', mode), out = fn(t.objectStore('files'));
        t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error);
      });
    } finally { d.close(); }
  }
  const toData = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(f); });
  async function readPhotos() {
    if (!PHOTOS) return {};
    const [keys, vals] = await store('readonly', (s) => [s.getAllKeys(), s.getAll()]).then((q) => q.map((x) => x.result)), out = {};
    for (let i = 0; i < keys.length; i++) out[keys[i]] = await Promise.all([].concat(vals[i]).map(async (f) => ({ name: f.name, type: f.type, data: await toData(f) })));
    return out;
  }
  const clean = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => !SKIP.includes(k)));
  const z = (n) => String(n).padStart(2, '0');
  const day = (d = new Date()) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  const collect = async (local) => JSON.stringify({ backup: 1, app: APP, version: chrome.runtime.getManifest().version, date: day(), local, photos: await readPhotos() });

  // 사용일수처럼 저절로 바뀌는 값은 빼고 비교한다
  async function mark(local) {
    const u = local[USER] || {}, files = [];
    if (PHOTOS) {
      const [keys, vals] = (await store('readonly', (s) => [s.getAllKeys(), s.getAll()])).map((x) => x.result);
      keys.forEach((k, i) => files.push([k, [].concat(vals[i]).map((f) => [f.name, f.size, f.lastModified])]));
    }
    const text = JSON.stringify([Object.entries({ ...local, [USER]: [u.email, u.deviceId] }).sort(([a], [b]) => (a < b ? -1 : 1)), files]);
    return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  async function save(text, filename) {
    const blob = new Blob([text], { type: 'application/json' }), page = typeof URL.createObjectURL === 'function';
    const url = page ? URL.createObjectURL(blob) : await toData(blob);
    try {
      const id = await chrome.downloads.download({ url, filename, conflictAction: 'overwrite', saveAs: false });
      for (let i = 0; i < 100; i++) {
        const [x] = await chrome.downloads.search({ id });
        if (x?.state === 'complete') return x.filename;
        if (!x || x.state === 'interrupted') throw new Error(x?.error || '저장이 취소됨');
        await new Promise((r) => setTimeout(r, 200));
      }
      throw new Error('저장이 끝나지 않음');
    } finally { if (page) URL.revokeObjectURL(url); }
  }
  async function run() {
    if (!chrome.downloads) return;
    const all = await chrome.storage.local.get(null), last = all.autoBackup || {}, u = all[USER];
    if (all.autoBackupOff || !u?.email || last.day === day()) return;
    const local = clean(all), now = await mark(local);
    if (last.mark === now) return;
    // 요일마다 한 파일씩, 최근 것으로 덮어쓴다. 새로 설치한 확장이 예전 백업을 덮어쓰지 않게 기기아이디 앞부분을 넣는다
    const name = `확장백업/${APP.replace(/\s/g, '')}_자동백업_${String(u.deviceId || '').replace(/[^\w-]/g, '').slice(0, 6)}_${'일월화수목금토'[new Date().getDay()]}요일.json`;
    const d = new Date();
    try {
      const path = await save(await collect(local), name);
      await chrome.storage.local.set({ autoBackup: { day: day(), at: `${day(d)} ${z(d.getHours())}:${z(d.getMinutes())}`, mark: now, path } });
    } catch (e) { // 오늘은 다시 시도하지 않고 내일 다시 한다
      await chrome.storage.local.set({ autoBackup: { ...last, day: day(), error: `${day(d)} 자동 백업 실패: ${e.message}` } });
    }
  }
  // 화면을 두 개 열어도 한 번만 저장한다
  const auto = () => navigator.locks.request('autoBackup', { ifAvailable: true }, (l) => (l ? run() : undefined)).catch(() => {});
  return { APP, USER, PHOTOS, store, clean, collect, day, auto };
})();
