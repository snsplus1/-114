/* 물건 사진. 물건에는 사진 번호(photos)만 두고, 사진은 이 브라우저의 보관함(IndexedDB)과 관리자 구글 드라이브에 둔다.
   큰 사진은 서버를 거쳐 드라이브로 가고, 목록에 쓰는 작은 사진만 서버에 남는다. */
globalThis.Photos = (() => {
  const MAX = 20, RX = /^p[a-z0-9]{12,40}$/, mem = new Map(), DAY = 86400000;
  const newId = () => 'p' + Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');
  // ---------- 보관함. 데모에서는 새로고침하면 사라진다 ----------
  let db = null;
  const open = () => (db ||= new Promise((ok, no) => { const o = indexedDB.open('photos', 1); o.onupgradeneeded = () => o.result.createObjectStore('p', { keyPath: 'id' }); o.onsuccess = () => ok(o.result); o.onerror = () => { db = null; no(o.error); }; }));
  const tx = async (mode, work) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('p', mode), q = work(t.objectStore('p')); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || Error('사진을 저장할 자리가 부족합니다')); }); };
  const get = async id => (Gate.LIVE ? tx('readonly', s => s.get(id)) : mem.get(id)), put = async r => (Gate.LIVE ? tx('readwrite', s => { s.put(r); }) : void mem.set(r.id, r)), drop = async ids => (Gate.LIVE ? tx('readwrite', s => { ids.forEach(id => s.delete(id)); }) : ids.forEach(id => mem.delete(id)));
  const keys = async () => (Gate.LIVE ? tx('readonly', s => s.getAllKeys()) : [...mem.keys()]);

  // 사진을 줄인다. 다시 그리므로 촬영 위치 같은 정보는 남지 않는다
  async function shrink(file, big = 1600) {
    const url = URL.createObjectURL(file), img = new Image();
    try { img.src = url; await img.decode(); } catch { URL.revokeObjectURL(url); throw Error(`${file.name || '파일'}은 사진으로 열 수 없습니다`); }
    const at = (max, q) => { const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', q); };
    const r = { id: newId(), at: Date.now(), t: at(260, .7), f: at(big, .9) }; URL.revokeObjectURL(url); return r;
  }

  // ---------- 등록 창 ----------
  let list = [], fresh = new Map(), busy = Promise.resolve(), waiting = 0;
  const box = p => { list = [...(p.photos || [])]; fresh = new Map(); return `<div id="phBox"><h3>사진</h3><div class="ph" id="phList"></div><p><button type="button" id="phAdd">사진 추가</button> <span class="help" id="phNote"></span></p><input type="file" id="phFile" accept="image/*" multiple hidden></div>`; };
  function paint() {
    const el = document.querySelector('#phList'); if (!el) return;
    el.innerHTML = list.map((id, i) => `<figure>${fresh.has(id) ? `<img src="${fresh.get(id).t}" alt="사진 ${i + 1}">` : `<img data-photo="${id}" alt="사진 ${i + 1}">`}<figcaption>${i ? `<button type="button" data-pf="${id}">대표로</button>` : '<b>대표</b>'}<button type="button" data-px="${id}" aria-label="사진 ${i + 1} 빼기">빼기</button></figcaption></figure>`).join('');
    document.querySelector('#phNote').textContent = waiting ? `사진 ${waiting}장을 준비하고 있습니다.` : where();
  }
  const where = () => { const d = Gate.me?.drive; return !Gate.LIVE ? `${MAX}장까지 넣을 수 있습니다.` : d ? `${MAX}장까지. 관리자 구글 드라이브에 저장합니다.` : `${MAX}장까지. 구글 드라이브를 연결하지 않아 이 PC에만 저장합니다.`; };
  function add(files) {
    for (const f of files) {
      if (list.length + waiting >= MAX) { say(`사진은 ${MAX}장까지 넣을 수 있습니다.`); break; }
      waiting++; busy = busy.then(() => shrink(f)).then(r => { fresh.set(r.id, r); list.push(r.id); }, e => say(`${e.message}.`)).finally(() => { waiting--; paint(); });
    }
    paint();
  }
  function bind() {
    const b = document.querySelector('#phBox'), f = b.querySelector('#phFile'); paint();
    b.querySelector('#phAdd').onclick = () => f.click(); f.onchange = () => { add([...f.files]); f.value = ''; };
    b.addEventListener('click', e => { const { px, pf } = e.target.dataset; if (px) list = list.filter(x => x !== px); else if (pf) list = [pf, ...list.filter(x => x !== pf)]; else return; paint(); });
    b.ondragover = e => e.preventDefault(); b.ondrop = e => { e.preventDefault(); add([...e.dataTransfer.files]); };
  }
  // 저장을 눌렀을 때: 새 사진을 보관함에 넣고 사진 번호를 돌려준다
  async function done() { const l = [...list]; await busy; for (const id of list) if (fresh.has(id)) await put(fresh.get(id)); return waiting ? l : [...list]; }

  // ---------- 보여주기 ----------
  const srcs = p => [...(p.photos || []).filter(id => RX.test(id)).map(id => ({ id })), ...(p.images || []).map(u => ({ u }))];
  const img = (s, alt) => (s.id ? `<img data-photo="${s.id}" alt="${alt}">` : `<img src="${safe(s.u)}" alt="${alt}" loading="lazy">`);
  const want = new Map(), none = new Map(); let timer = 0;
  async function load(els) {
    const need = [];
    for (const el of els) { const id = el.dataset.photo; if (!RX.test(id) || el.src) continue; const r = await get(id).catch(() => null); if (r?.t) { el.src = r.t; continue; } if (Date.now() - (none.get(id) || 0) > 20000) { (want.get(id) || want.set(id, new Set()).get(id)).add(el); need.push(id); } }
    if (need.length && !timer) timer = setTimeout(ask, 60);
  }
  async function ask() {
    timer = 0; const ids = [...want.keys()].slice(0, 40), els = ids.map(id => [id, want.get(id)]); ids.forEach(id => want.delete(id));
    if (ids.length && Gate.me?.drive !== undefined) { const r = await Gate.call('photoGet', { ids }); for (const [id, set] of els) { const t = r.photos?.[id]; if (!t) { none.set(id, Date.now()); continue; } const u = 'data:image/jpeg;base64,' + t; set.forEach(el => { el.src = u; }); await put({ id, at: Date.now(), t: u, up: 'server' }).catch(() => {}); } }
    if (want.size) timer = setTimeout(ask, 60);
  }
  // 큰 사진. 이 PC에 없으면 서버를 거쳐 드라이브에서 받고, 그것도 안 되면 작은 사진이라도 준다
  async function full(id) { const r = await get(id).catch(() => null); if (r?.f) return r.f; if (Gate.me?.drive !== undefined) { const x = await Gate.call('photoGet', { ids: [id], full: true }); if (x.photos?.[id]) return 'data:image/jpeg;base64,' + x.photos[id]; } if (r?.t) return r.t; const y = Gate.me?.drive !== undefined ? await Gate.call('photoGet', { ids: [id] }) : {}; return y.photos?.[id] ? 'data:image/jpeg;base64,' + y.photos[id] : ''; }
  // 사진 넘겨 보기. l은 {id} 또는 {u}의 목록이고 cap은 사진 아래에 적을 글이다. 닫기는 X나 Esc
  const bigs = new Map(); let L = [], at = 0;
  async function big(s) {
    if (s.u) return { u: s.u }; if (bigs.has(s.id)) return { u: bigs.get(s.id) };
    const r = await get(s.id).catch(() => null); let u = r?.f, err = '';
    if (!u && Gate.me?.drive !== undefined) { const x = await Gate.call('photoGet', { ids: [s.id], full: true }); if (x.photos?.[s.id]) u = 'data:image/jpeg;base64,' + x.photos[s.id]; else err = x.error || ''; }
    if (!u) return { err: `큰 사진을 불러오지 못했습니다. ${err || '사진을 등록한 PC에서 아직 올리지 않았습니다'}.` };
    if (bigs.size > 30) bigs.clear(); bigs.set(s.id, u); return { u };
  }
  function slide(l, i = 0) {
    if (!l.length) return; L = l;
    let d = document.querySelector('#phBig'); if (!d) { d = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'phBig' })); d.setAttribute('aria-label', '사진 크게 보기');
      d.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.go) turn(at + +b.dataset.go); else if (b.dataset.n) turn(+b.dataset.n); else d.close(); };
      d.onkeydown = e => { const k = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: L.length - 1 }[e.key]; if (k !== undefined && L.length > 1) { e.preventDefault(); turn(k); } };
      d.onclose = () => { if (d.open) return; L = []; d.innerHTML = ''; }; /* 닫자마자 다시 열었으면 그대로 둔다 */ }
    const many = l.length > 1;
    d.innerHTML = `<div class="top"><span class="no" aria-live="polite"></span><button type="button" class="x" aria-label="닫기">✕</button></div><div class="shot">${many ? '<button type="button" class="go" data-go="-1" aria-label="앞 사진">‹</button>' : ''}<div class="pane"></div>${many ? '<button type="button" class="go" data-go="1" aria-label="다음 사진">›</button>' : ''}</div>${many ? `<div class="strip">${l.map((s, k) => `<button type="button" data-n="${k}" aria-label="사진 ${k + 1}">${img(s, '')}</button>`).join('')}</div>` : ''}`;
    if (!d.open) d.showModal(); d.querySelector('.x').focus(); turn(i);
  }
  async function turn(i) {
    const d = document.querySelector('#phBig'), l = L; at = (i + l.length) % l.length; const n = at, s = l[n], pane = d.querySelector('.pane'), here = () => L === l && at === n;
    d.querySelector('.no').textContent = `${n + 1} / ${l.length}${s.cap ? `  ${s.cap}` : ''}`;
    d.querySelectorAll('.strip button').forEach((b, k) => { b.toggleAttribute('aria-current', k === n); if (k === n) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
    pane.innerHTML = '<p>사진을 불러오는 중입니다.</p>'; const r = await big(s); if (!here()) return;
    if (r.u) { const e = Object.assign(new Image(), { alt: `사진 ${n + 1}` }); e.onerror = () => { if (here()) pane.innerHTML = '<p>사진을 불러오지 못했습니다. 매물 사이트에서 지운 사진일 수 있습니다.</p>'; }; e.src = r.u; pane.replaceChildren(e); }
    else { pane.innerHTML = `${img(s, `사진 ${n + 1}`)}<p>${esc(r.err)}</p>`; }
    if (l.length > 1) { const x = l[(n + 1) % l.length]; if (x.u) new Image().src = x.u; else big(x).catch(() => {}); } // 다음 사진을 미리 받는다
  }

  // ---------- 드라이브로 보내기 ----------
  let sending = false, checked = 0, left = 0; const sent = new Set();
  // 다른 PC에서 올린 사진은 나중에 도착하므로 아직 못 받은 자리는 다시 묻는다
  const again = () => { const l = [...document.querySelectorAll('img[data-photo]:not([src])')].filter(x => x.getClientRects().length); if (l.length) load(l); };
  const tell = () => { const el = document.querySelector('#phState'); if (el) { el.innerHTML = state(); el.hidden = !el.innerHTML; } };
  const state = () => (!left ? '' : !Gate.me?.drive ? `사진 ${left}장이 이 PC에만 있습니다. 관리자가 설정에서 구글 드라이브를 연결하면 저절로 올라갑니다.` : note ? `사진 ${left}장을 아직 올리지 못했습니다. ${esc(note)}. 30초마다 다시 보냅니다.` : `사진 ${left}장을 올리고 있습니다. 끝날 때까지 이 화면을 열어 두세요.`);
  async function sync() {
    if (!Gate.LIVE || !Gate.me?.hosted || Gate.me.drive === undefined || sending) return; sending = true;
    try {
      // 직원이 로그인한 뒤에 관리자가 드라이브를 연결했을 수 있다
      if (Date.now() - checked > (Gate.me.drive ? 300000 : 25000)) { checked = Date.now(); await Gate.refresh(); }
      const k = Gate.me.drive; again(); left = 0;
      for (const id of new Set(DB.props.flatMap(p => p.photos || []))) { if (sent.has(k + id)) continue; const r = await get(id).catch(() => null); if (r?.f && (!k || r.up !== k)) left++; else if (k && r?.up === k) sent.add(k + id); }
      tell(); if (!k || !left) return;
      for (const p of DB.props) for (const [i, id] of (p.photos || []).entries()) {
        const r = await get(id).catch(() => null); if (!r?.f || r.up === k) continue;
        const x = await Gate.call('photoPut', { id, t: r.t.split(',')[1], f: r.f.split(',')[1], name: `${F.full(p)} ${i + 1}` });
        if (x.error) { note = x.error; if (x.drive === '') Gate.me.drive = ''; if (/읽지 못했/.test(x.error)) continue; return; }
        note = ''; await put({ ...r, up: k }); sent.add(k + id); left = Math.max(0, left - 1); tell();
      }
    } catch (e) { note = e.message; } finally { sending = false; tell(); }
  }
  let note = '';
  // 물건에서 뺀 사진. 함께 보기를 켰으면 서버가 물건을 고칠 때 스스로 치운다
  async function forget(ids) { if (ids.length && Gate.LIVE && Gate.me?.drive && !Share.on) await Gate.call('photoDel', { ids }).catch(() => {}); }
  async function clean() { const used = new Set(DB.props.flatMap(p => p.photos || [])); const old = []; for (const id of await keys()) if (!used.has(id)) { const r = await get(id); if (Date.now() - (r?.at || 0) > 30 * DAY) old.push(id); } if (old.length) await drop(old); }
  // 백업 파일에 넣을 사진. 합쳐서 200MB까지
  async function pack() { const out = {}; let n = 0, left = 0; for (const id of new Set(DB.props.flatMap(p => p.photos || []))) { const r = await get(id).catch(() => null); if (!r?.f) continue; n += r.f.length; if (n > 2e8) left++; else out[id] = [r.t, r.f]; } return { out, left }; }
  async function unpack(o) { for (const [id, v] of Object.entries(o || {})) if (RX.test(id) && Array.isArray(v) && v.every(x => /^data:image\/jpeg;base64,[\w+/=]+$/.test(x))) await put({ id, at: Date.now(), t: v[0], f: v[1] }); }

  // ---------- 설정 ----------
  const drives = () => { const m = Gate.me, b = (a, t, main) => `<button type="button"${main ? ' class="main"' : ''} data-act="${a}">${t}</button>`;
    return `<h2>사진 보관 (구글 드라이브)</h2>${!m.hosted ? '<p>서버를 연결하면 물건 사진을 관리자 구글 드라이브에 저장하고 직원과 함께 볼 수 있습니다. 지금은 이 PC에만 저장합니다.</p>' : m.drive === undefined ? '<p>관리자 서버가 아직 새 버전이 아닙니다. 프로그램 관리자가 서버 파일을 새로 올리면 쓸 수 있습니다.</p>' : !m.consent ? '<p>먼저 자료 보관에 동의해야 연결할 수 있습니다.</p>' : m.drive ? `<p><b>작동 중입니다.</b> 사진은 드라이브의 ‘세븐매물사진’ 폴더 안에 직원 이름 폴더로 나누어 저장합니다.</p>${note ? `<p><b class="err">마지막 오류: ${esc(note)}.</b></p>` : ''}<p>${b('driveOn', '다시 연결')} ${b('driveOff', '연결 끊기')}</p>` : m.driveReady ? `<p>직원이 올리는 물건 사진을 관리자 구글 드라이브에 저장합니다. 연결하기 전에는 사진이 이 PC에만 저장됩니다.</p><p>${b('driveOn', '구글 드라이브 연결', 1)}${m.dev ? ` ${b('ofGoogle', '준비 방법 다시 보기')}` : ''}</p>` : m.dev ? `<p>처음 한 번 구글에 프로그램을 등록해야 합니다.</p><p>${b('ofGoogle', '구글 연결 준비하기', 1)}</p>` : '<p>프로그램 관리자가 구글 연결을 준비하면 쓸 수 있습니다.</p>'}`; };
  async function act(a) {
    if (a === 'driveOff') { if (await Gate.form('<h2>구글 드라이브 연결을 끊을까요?</h2><p>드라이브의 사진은 그대로 남지만 프로그램에서 큰 사진을 볼 수 없고, 새 사진은 등록한 PC에만 저장됩니다.</p>', () => Gate.call('driveCut'), true)) { Gate.me.drive = ''; await window.admin(); say('연결을 끊었습니다.'); } return; }
    const r = await Gate.form('<h2>구글 드라이브 연결</h2><ul class="help"><li>새 창에서 <b>사진을 저장할 구글 계정</b>을 고르고 허용해 주세요.</li><li>이 프로그램이 만든 ‘세븐매물사진’ 폴더와 사진만 다룹니다. 드라이브의 다른 파일은 볼 수 없습니다.</li><li>직원이 올린 사진도 이 계정의 용량을 씁니다. 직원은 구글 로그인이 필요 없습니다.</li><li>연결을 유지하도록 접속 허가를 서버(주식회사 세븐텔비즈 운영)에 암호화해 보관합니다. 언제든 끊을 수 있습니다.</li></ul>', () => Gate.call('driveLink'), true);
    if (!r) return; window.open(r.url, '_blank', 'noopener'); say('새 창에서 구글 계정을 허용해 주세요.');
    for (let i = 0; i < 100; i++) { await new Promise(x => setTimeout(x, 3000)); const m = await Gate.call('me'); if (m.ok && m.drive && m.driveAt !== r.was) { Object.assign(Gate.me, { drive: m.drive, driveAt: m.driveAt }); if (tab === 'admin') await window.admin(); say('구글 드라이브를 연결했습니다.'); return sync(); } }
  }
  function start() {
    const see = new IntersectionObserver(es => { const on = es.filter(e => e.isIntersecting).map(e => e.target); on.forEach(e => see.unobserve(e)); if (on.length) load(on); }, { rootMargin: '300px' });
    const scan = n => { if (n.nodeType !== 1) return; if (n.matches('img[data-photo]')) see.observe(n); n.querySelectorAll('img[data-photo]').forEach(x => see.observe(x)); };
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', e => { const b = e.target.closest('[data-big],[data-pic]'); if (!b) return; const l = [...(b.closest('.photos,.shots') || b.parentNode).querySelectorAll('[data-big],[data-pic]')]; slide(l.map(x => ({ id: x.dataset.big, u: x.dataset.pic, cap: x.textContent.trim() })), l.indexOf(b)); });
    clean().catch(() => {}); if (!Gate.LIVE) return; sync(); setInterval(sync, 30000);
  }
  return { state: () => `<p id="phState" class="help"${state() ? '' : ' hidden'}>${state()}</p>`, MAX, RX, shrink, box, bind, done, srcs, img, slide, full, sync, forget, pack, unpack, drives, act, start, put, get };
})();
