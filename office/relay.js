/* 휴대폰에서 넣은 매물번호를 이 PC가 대신 읽어 준다. 휴대폰 화면은 네이버 부동산을 읽을 수 없기 때문이다.
   30초마다 서버에 부탁이 있는지 묻고, 있으면 매물을 읽어 글과 줄인 사진을 돌려준다. 프로그램에 로그인되어 있을 때만 한다. */
chrome.alarms.get('naver').then(a => a || chrome.alarms.create('naver', { periodInMinutes: .5 }));
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'naver') relay().catch(() => {}); });
let relaying = false;
async function relay() {
  if (relaying) return; relaying = true;
  try {
    const { conn } = await chrome.storage.local.get('conn'), { tok, relayOff } = await chrome.storage.session.get(['tok', 'relayOff']); if (!conn || !tok || relayOff > Date.now()) return;
    const call = async (action, data = {}) => (await fetch(conn.url, { method: 'POST', body: JSON.stringify({ ...data, action, tok, token: conn.token }) })).json();
    for (let i = 0; i < 5; i++) {
      const r = await call('nvJob'); if (r.error && !r.login) await chrome.storage.session.set({ relayOff: Date.now() + 3600000 }); // 예전 서버. 한 시간 뒤에 다시 묻는다
      const job = r.job; if (!job || !/^\d{8,12}$/.test(job.no)) return;
      let p = null, error = '';
      for (const how of ['quiet', 'window']) try { p = NaverLand.prop(await NaverLand.one(job.no, how), job.no); break; } catch (e) { error = e.message; }
      if (!p) { await call('nvPut', { id: job.id, fail: error }); continue; }
      const photos = []; for (const [n, u] of p.images.slice(0, 10).entries()) { const x = await small(u, n < 6 ? 1600 : 1000).catch(() => ''); if (x) photos.push(x); }
      delete p.images; await call('nvPut', { id: job.id, p: JSON.stringify(p), photos });
    }
  } finally { relaying = false; }
}
// 보고서에 처음 들어가는 6장은 크게, 나머지는 작게 보낸다
async function small(u, max) {
  const r = await fetch(u); if (!r.ok) return ''; const i = await createImageBitmap(await r.blob()), k = Math.min(1, max / Math.max(i.width, i.height)), c = new OffscreenCanvas(Math.max(1, Math.round(i.width * k)), Math.max(1, Math.round(i.height * k)));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
  const jpg = async q => new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: q })).arrayBuffer()); let b = await jpg(.85), s = ''; if (b.length > 700000) b = await jpg(.6); // 서버는 한 장에 900KB까지 받는다
  for (let n = 0; n < b.length; n += 8192) s += String.fromCharCode(...b.subarray(n, n + 8192)); return btoa(s);
}
