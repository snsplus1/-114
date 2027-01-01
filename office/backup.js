/* 백업과 복구. 두 곳에 둔다.
   1) 이 PC의 프로그램 안: 정한 주기마다 저절로, 최근 10개. 실수로 지우거나 고쳤을 때 쓴다.
   2) 다운로드 폴더의 암호 걸린 파일: 비밀번호를 정하면 같은 주기로 저절로. 확장을 지우거나 PC가 바뀌었을 때 쓴다. */
globalThis.Backup = (() => {
  const DAY = 86400000, KEEP = 10, EVERY = { 0: '하지 않음', 1: '매일', 3: '3일마다', 7: '매주', 14: '2주마다', 30: '매월(30일마다)' };
  const LISTS = ['props', 'clients', 'contracts', 'clauses', 'calls'], MORE = ['settings', 'biz_map', 'biz_links', 'biz_report']; // 접속 암호와 인증키는 넣지 않는다
  const PLACE = k => /^pl_(places|set|[hdm]:[\w-]+)$/.test(k); // 지도 상위노출의 업소와 순위 기록. 카카오톡 연결은 넣지 않는다
  const cfg = async () => ({ every: 1, last: 0, file: false, list: [], ...await Gate.get('bk') }), put = async v => Gate.set('bk', { ...await cfg(), ...v });
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);

  // ---------- 암호 ----------
  const keyOf = async (pw, salt) => crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  async function sealBy(key, salt, obj) { const iv = crypto.getRandomValues(new Uint8Array(12)); return new Blob([salt, iv, await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)))]); }
  const seal = async (pw, obj) => { const salt = crypto.getRandomValues(new Uint8Array(16)); return sealBy(await keyOf(pw, salt), salt, obj); };
  const unseal = async (pw, buf) => JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(16, 28) }, await keyOf(pw, buf.slice(0, 16)), buf.slice(28))));
  // 자동 파일의 열쇠. 비밀번호는 저장하지 않고, 꺼내 볼 수 없는 열쇠만 이 브라우저에 둔다
  const idb = (mode, work) => new Promise((ok, no) => { const o = indexedDB.open('backup', 1); o.onupgradeneeded = () => o.result.createObjectStore('k'); o.onerror = () => no(o.error); o.onsuccess = () => { const t = o.result.transaction('k', mode), q = work(t.objectStore('k')); t.oncomplete = () => { o.result.close(); ok(q.result); }; t.onerror = () => { o.result.close(); no(t.error); }; }; });
  async function setPassword(pw) { const salt = crypto.getRandomValues(new Uint8Array(16)), key = await keyOf(pw, salt); await idb('readwrite', s => s.put({ salt, key }, 'auto')); }

  // ---------- 모으기 ----------
  async function collect() {
    const db = {}, more = {};
    for (const k of Object.keys(DB)) db[k] = (Gate.LIVE && await Gate.get('biz_' + k)) || DB[k];
    for (const k of MORE) { const v = await Gate.get(k); if (v !== undefined) more[k] = v; }
    if (Gate.LIVE) for (const [k, v] of Object.entries(await chrome.storage.local.get(null))) if (PLACE(k)) more[k] = v;
    return { app: '중개업 프로그램', v: 2, at: Date.now(), db, more, look: Look.get() };
  }
  // 백업 내용을 읽어 확인한다. 예전 파일은 { props, clients, contracts, shop } 그대로다
  function read(d) {
    const src = isObj(d) && isObj(d.db) ? d.db : d;
    if (!isObj(src) || !['props', 'clients', 'contracts'].every(k => Array.isArray(src[k]))) throw Error('백업 파일이 아닙니다');
    const db = {}; for (const k of LISTS) if (Array.isArray(src[k])) db[k] = src[k].filter(isObj).map(x => (/^[\w-]{1,80}$/.test(x.id) ? x : { ...x, id: Gate.id() }));
    if (isObj(src.shop)) db.shop = src.shop;
    if (isObj(src.books)) db.books = src.books;
    return { db, more: Object.fromEntries(Object.entries(isObj(d.more) ? d.more : {}).filter(([k, v]) => MORE.includes(k) || PLACE(k) && (k === 'pl_places' ? Array.isArray(v) : isObj(v)))), look: d.look, at: Number(d.at) || 0 };
  }
  const count = db => [db.props, db.clients, db.contracts, db.calls].map(x => (x || []).length);

  // ---------- 저장 ----------
  async function snapshot(data, why) {
    const c = await cfg(), row = { at: data.at, why, n: count(data.db) }, list = [row, ...c.list.filter(x => x.at !== row.at)];
    await Gate.set('bk_' + row.at, data); await put({ list: list.slice(0, KEEP) });
    for (const x of list.slice(KEEP)) await Gate.drop('bk_' + x.at);
  }
  async function toFile(data) {
    const k = await idb('readonly', s => s.get('auto')); if (!k) throw Error('백업 비밀번호를 다시 정해 주세요');
    const url = URL.createObjectURL(await sealBy(k.key, k.salt, data));
    try {
      const d = new Date(data.at), two = n => String(n).padStart(2, '0'), id = await chrome.downloads.download({ url, filename: `중개업백업/중개업백업_${d.toLocaleDateString('sv')}_${two(d.getHours())}${two(d.getMinutes())}.dat`, conflictAction: 'uniquify', saveAs: false });
      for (let i = 0; i < 60; i++) { const [f] = await chrome.downloads.search({ id }); if (f?.state === 'complete') return; if (!f || f.state === 'interrupted') throw Error('다운로드 폴더에 저장하지 못했습니다'); await new Promise(r => setTimeout(r, 500)); }
      throw Error('파일 저장이 끝나지 않았습니다');
    } finally { URL.revokeObjectURL(url); }
  }
  // 창을 여러 개 열어도 한 번만 돈다
  const run = (why = '직접', force = true) => navigator.locks.request('backup', async () => {
    const c = await cfg(); if (!force && (!c.every || Date.now() - c.last < c.every * DAY)) return null;
    const data = await collect(); await snapshot(data, why); await put({ last: data.at });
    let error = ''; if (c.file) { try { await toFile(data); } catch (e) { error = e.message; } await put(error ? { error } : { error: '', fileAt: data.at }); }
    return { error };
  });
  const auto = () => run('자동', false).catch(e => put({ error: e.message }));

  // ---------- 복구 ----------
  async function restore(raw) {
    const d = read(raw); await snapshot(await collect(), '복구 직전');
    for (const k of Object.keys(d.db)) { DB[k] = k === 'props' ? Share.restored(d.db[k]) : ['calls', 'clients'].includes(k) ? await Team.restored(k, d.db[k]) : d.db[k]; await persist(k); }
    for (const [k, v] of Object.entries(d.more)) await Gate.set(k, v);
    if (isObj(raw.photos)) await Photos.unpack(raw.photos);
    if (d.look) Look.set(d.look);
    chan?.postMessage('reload'); return count(d.db);
  }
  // 다른 창에 옛 자료가 남아 있으면 복구한 내용을 덮어쓰므로 새로 연다
  const chan = Gate.LIVE && globalThis.BroadcastChannel ? new BroadcastChannel('backup') : null; if (chan) chan.onmessage = () => location.reload();

  // ---------- 화면 (직원·설정) ----------
  const when = t => (t ? new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '없음'), sum = n => `물건 ${n[0]}, 고객 ${n[1]}, 계약 ${n[2]}, 통화 ${n[3] || 0}`;
  async function html() {
    const c = await cfg();
    return `<h2>백업과 복구</h2><p>물건, 고객, 계약, 통화, 저장한 특약, 사무소 정보와 설정을 함께 저장합니다. 이 PC에 있는 물건 사진은 ‘파일로 저장’을 누를 때만 넣습니다.</p><dl class="bk"><dt>백업 주기</dt><dd>${EVERY[c.every]}</dd><dt>마지막 백업</dt><dd>${when(c.last)}</dd><dt>백업 파일</dt><dd>${c.error ? `<b class="err">${esc(c.error)}</b>` : c.file ? `다운로드 폴더의 ‘중개업백업’에 저장 (${when(c.fileAt)})` : '저절로 저장하지 않음'}</dd></dl>
<div class="row"><button type="button" class="main" data-act="bkNow">지금 백업</button><button type="button" data-act="bkSet">주기 설정</button><button type="button" data-act="backup">파일로 저장</button><button type="button" data-act="restore">파일에서 복구</button></div>${c.file ? '' : '<p class="help">아래 보관본은 이 PC의 크롬 안에 있어 확장을 지우면 함께 사라집니다. ‘주기 설정’에서 파일 저장을 켜 두세요.</p>'}
${c.list.length ? `<div class="scroll"><table><thead><tr><th scope="col">보관한 때</th><th scope="col">내용</th><th scope="col">복구</th></tr></thead><tbody>${c.list.map(x => `<tr><td>${when(x.at)}<small>${esc(x.why)}</small></td><td>${sum(x.n)}</td><td><button type="button" data-act="bkBack" data-id="${x.at}">복구</button></td></tr>`).join('')}</tbody></table></div>` : ''}`;
  }
  const pwForm = (h, p) => Gate.form(`<h2>${h}</h2><p>${p}</p><label>백업 비밀번호 (8자 이상)<input name="p" type="password" minlength="8" required autocomplete="off"></label>`, async v => ({ pw: v('p') }), true);
  const sure = (n, at) => Gate.form(`<h2>복구할까요?</h2><p>${at ? `${when(at)}에 저장한 ` : ''}자료(${sum(n)})로 모두 바뀝니다. 그 뒤에 넣거나 고친 내용은 사라집니다.</p><p>지금 자료는 ‘복구 직전’으로 보관하니 되돌릴 수 있습니다.</p>`, async () => ({ ok: true }), true);
  async function finish(raw) { const n = await restore(raw); if (Gate.LIVE) { await Gate.set('bkSay', `복구했습니다. ${sum(n)}건입니다.`); location.reload(); } else { say(`복구했습니다. ${sum(n)}건입니다.`); await admin(); } }
  async function act(a, id) {
    if (a === 'bkNow') { const r = await run(); await admin(); return say(r.error ? `프로그램 안에는 저장했지만 파일은 저장하지 못했습니다: ${r.error}.` : '백업했습니다.'); }
    if (a === 'bkSet') {
      const c = await cfg(), r = await Gate.form(`<h2>백업 주기 설정</h2><label>주기<select name="e">${Object.entries(EVERY).map(([k, t]) => `<option value="${k}"${+k === c.every ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label class="inline"><input type="checkbox" name="f"${c.file ? ' checked' : ''}> 같은 주기로 백업 파일도 저장</label><label>백업 비밀번호 ${c.file ? '(바꿀 때만)' : '(8자 이상)'}<input name="p" type="password" autocomplete="new-password"></label><p>파일은 다운로드 폴더의 ‘중개업백업’에 쌓입니다. 고객 정보가 들어 있어 비밀번호로 잠급니다. 잊으면 열 수 없습니다. 비밀번호를 바꾸면 그 뒤의 파일부터 적용됩니다.</p><p>백업은 크롬에서 이 프로그램이 열려 있을 때 됩니다. 때를 놓치면 다음에 열 때 바로 합니다.</p>`, async v => {
        const file = document.querySelector('.gate [name=f]').checked, pw = v('p');
        if (file) {
          if (!Gate.LIVE) return { error: '데모에서는 파일을 저절로 저장할 수 없습니다' };
          if (pw ? pw.length < 8 : !c.file) return { error: '백업 비밀번호를 8자 이상 넣어 주세요' };
          if (!await chrome.permissions.request({ permissions: ['downloads'] })) return { error: '파일을 저장하도록 허용해야 합니다' };
          if (pw) await setPassword(pw);
        }
        await put({ every: +v('e'), file, error: '' }); return { ok: true, first: file && (!c.file || pw) };
      }, true);
      if (!r) return; if (r.first) return act('bkNow'); await auto(); await admin(); return say('백업 주기를 저장했습니다.');
    }
    if (a === 'bkBack') { const d = await Gate.get('bk_' + id); if (!d) return say('보관본을 찾지 못했습니다.'); if (await sure(count(d.db), d.at)) await finish(d); return; }
    if (a === 'backup') { const r = await pwForm('백업 파일 저장', '고객 정보가 들어 있어 암호를 겁니다. 잊으면 되살릴 수 없습니다.'); if (r) { const ph = await Photos.pack(); Gate.save(await seal(r.pw, { ...await collect(), photos: ph.out }), `중개업백업_${today()}.dat`); say(`백업 파일을 저장했습니다.${ph.left ? ` 사진이 많아 ${ph.left}장은 넣지 못했습니다.` : ''}`); } return; }
    const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.dat' });
    f.onchange = async () => {
      const buf = new Uint8Array(await f.files[0].arrayBuffer());
      const r = await Gate.form('<h2>파일에서 복구</h2><p>백업할 때 정한 비밀번호를 넣으세요.</p><label>백업 비밀번호<input name="p" type="password" required autocomplete="off"></label>', async v => { try { const d = await unseal(v('p'), buf); return { d, x: read(d) }; } catch { return { error: '비밀번호가 다르거나 백업 파일이 아닙니다' }; } }, true);
      if (r && await sure(count(r.x.db), r.x.at)) await finish(r.d);
    };
    f.click();
  }
  return { EVERY, collect, read, run, auto, restore, html, act, seal, unseal, cfg };
})();
