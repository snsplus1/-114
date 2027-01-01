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
        note = ''; const { f, ...small } = r; await put({ ...(Object.values(p.pics || {}).includes(id) ? small : r), up: k }); sent.add(k + id); // 사이트에서 옮긴 사진은 올린 뒤 이 PC에 작은 것만 둔다
        left = Math.max(0, left - 1); tell();
      }
    } catch (e) { note = e.message; } finally { sending = false; tell(); }
  }
  let note = '';
  // 물건에서 뺀 사진. 함께 보기를 켰으면 서버가 물건을 고칠 때 스스로 치운다
  async function forget(ids) { if (ids.length && Gate.LIVE && Gate.me?.drive && !Share.on) for (let i = 0; i < ids.length; i += 60) await Gate.call('photoDel', { ids: ids.slice(i, i + 60) }).catch(() => {}); }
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
  return { state: () => `<p id="phState" class="help"${state() ? '' : ' hidden'}>${state()}</p>`, MAX, RX, shrink, box, bind, done, srcs, img, slide, full, sync, forget, pack, unpack, drives, act, start, put, get, newId };
})();

/* 계약서 사본(사진). 계약에는 사진 번호(scans)만 두고, 사진은 관리자 구글 드라이브의 ‘연도별 계약서’ 폴더에 둔다.
   이 PC에는 저장하지 않는다. 보는 것은 관리자와 ‘계약서 사본보기’를 받은 직원만이고, 서버가 막는다 */
globalThis.Scans = (() => {
  const MAX = 30, mem = new Map(), ids = c => (Array.isArray(c.scans) ? c.scans : []).filter(i => Photos.RX.test(i)), sees = () => !!Gate.me?.scan;
  const block = () => (!Gate.LIVE ? '' : !Gate.me.hosted ? '관리자 서버를 연결하고 구글 드라이브를 연결해야 계약서 사진을 올릴 수 있습니다' : Gate.me.scan === undefined ? '관리자 서버가 아직 새 버전이 아니라 계약서 사진을 올릴 수 없습니다' : !Gate.me.consent ? '관리자가 설정에서 자료 보관에 동의해야 계약서 사진을 올릴 수 있습니다' : !Gate.me.drive ? '관리자가 설정에서 구글 드라이브를 연결해야 계약서 사진을 올릴 수 있습니다' : '');
  // 글씨가 읽히게 물건 사진보다 크게 두되, 서버가 받는 크기를 넘지 않게 한다
  async function shrink(file) { for (const n of [2200, 1800, 1400]) { const r = await Photos.shrink(file, n); if (r.f.length < 3.8e6) return r; } throw Error(`${file.name || '사진'}이 너무 큽니다`); }
  // ---------- 사진 고르기 ----------
  const picker = '<div id="scPick"><div class="ph"></div><p><button type="button" data-sc="add">사진 고르기</button> <span class="help" role="status"></span></p><input type="file" accept="image/*" multiple hidden></div>';
  function bind(have = 0) {
    const el = document.querySelector('#scPick'), f = el.querySelector('input'), l = []; let busy = Promise.resolve(), wait = 0;
    const paint = () => { el.querySelector('.ph').innerHTML = l.map((r, i) => `<figure><img src="${r.t}" alt="고른 사진 ${i + 1}"><figcaption><b>${i + 1}쪽</b><button type="button" data-sx="${i}" aria-label="${i + 1}쪽 빼기">빼기</button></figcaption></figure>`).join(''); el.querySelector('[role=status]').textContent = wait ? `사진 ${wait}장을 준비하고 있습니다.` : l.length ? `${l.length}장을 골랐습니다.` : '여러 장을 한꺼번에 고르거나 끌어다 놓을 수 있습니다.'; };
    const add = fs => { for (const x of fs) { if (have + l.length + wait >= MAX) { say(`계약 한 건에 ${MAX}장까지 올릴 수 있습니다.`); break; } wait++; busy = busy.then(() => shrink(x)).then(r => { l.push(r); }, e => say(`${e.message}.`)).finally(() => { wait--; paint(); }); } paint(); };
    f.onchange = () => { add([...f.files]); f.value = ''; }; el.onclick = e => { const { sc, sx } = e.target.dataset; if (sc) f.click(); else if (sx) { l.splice(+sx, 1); paint(); } }; el.ondragover = e => e.preventDefault(); el.ondrop = e => { e.preventDefault(); add([...e.dataTransfer.files]); }; paint();
    // 올리고 사진 번호를 돌려준다. 도중에 멈추면 다음에 남은 것만 올린다
    return async (name, date, from = 0) => {
      await busy; if (!l.length) return { error: '계약서 사진을 골라 주세요' }; const no = block(); if (no) return { error: no };
      const y = /^20\d\d-/.test(date || '') ? date.slice(0, 4) : today().slice(0, 4), st = el.querySelector('[role=status]');
      for (const [i, r] of l.entries()) { if (r.up) continue; st.textContent = `사진 ${i + 1}/${l.length} 올리는 중입니다.`; if (Gate.LIVE) { const q = await Gate.call('photoPut', { id: r.id, t: r.t.split(',')[1], f: r.f.split(',')[1], scan: y, name: `${date || ''} ${name} 계약서 ${from + i + 1}쪽`.trim() }); if (q.error) { paint(); return { error: `올리지 못했습니다. ${q.error}` }; } } else mem.set(r.id, r.f); r.up = true; }
      return { ids: l.map(r => r.id) };
    };
  }
  // ---------- 다른 업소에서 쓴 계약: 사진만으로 계약 목록에 올린다 ----------
  async function make() {
    const no = block(); if (no) return void say(no + '.');
    const who = Gate.me.admin && Gate.me.people?.length ? `<label>담당자<select name="who">${Gate.me.people.map(p => `<option value="${esc(p.code)}"${p.code === Gate.me.code ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>` : ''; let c = null, send;
    const ask = Gate.form(`<h2>계약서 사진 올리기</h2><p>다른 중개업소에서 쓴 계약서도 사진만 올리면 계약 목록에 들어갑니다.</p>${picker}<div class="scGrid"><label class="wide">소재지<input name="addr" required maxlength="120" autocomplete="off"></label><label>계약일<input name="date" type="date" required value="${today()}"></label><label>거래<select name="trade">${TRADES.map(t => `<option${t === '월세' ? ' selected' : ''}>${t}</option>`).join('')}</select></label><label>매매가·보증금(원)<input name="price" inputmode="numeric" data-w autocomplete="off"></label><label>월세(원)<input name="rent" inputmode="numeric" data-w autocomplete="off"></label><label>잔금일<input name="rest" type="date"></label><label>계약한 중개업소<input name="office" maxlength="60" autocomplete="off"></label><label>매출 날짜<input name="hd" type="date"></label><label>예상매출액(원)<input name="ha" inputmode="numeric" data-w autocomplete="off"></label>${who}</div>`, async v => {
      const addr = v('addr').trim(); if (!addr) return { error: '소재지를 적어 주세요' }; if (F.n(v('ha')) && !v('hd') && !v('rest')) return { error: '매출 날짜나 잔금일을 넣어 주세요' };
      const r = await send(addr, v('date')); if (r.error) return r; const code = v('who') || Gate.me.code, amt = F.n(v('ha'));
      c = { id: Gate.id(), scan: 1, scans: r.ids, trade: v('trade'), state: '계약완료', date: v('date'), price: F.n(v('price')) || '', rent: v('trade') === '월세' ? F.n(v('rent')) || '' : '', restDate: v('rest'), prop: { addr, trade: v('trade') }, a: {}, b: {}, ...(v('office').trim() ? { agents: [{ name: v('office').trim() }] } : {}), ...(amt ? { hope: { date: v('hd') || v('rest'), amt } } : {}), staff: code, by: Gate.me.name, edited: today() }; return { ok: true };
    }, true); send = bind(); document.querySelectorAll('.gate [data-w]').forEach(i => { i.oninput = () => { i.value = comma(i.value); }; });
    if (!await ask || !c) return; DB.contracts.unshift(c); await persist('contracts'); draw(); say('계약 목록에 올렸습니다.');
  }
  // ---------- 사본보기와 더 올리기 ----------
  const load = async id => { if (!Gate.LIVE) return { u: mem.get(id) || '' }; const r = await Gate.call('photoGet', { ids: [id], full: true }), b = r.photos?.[id]; return b ? { u: 'data:image/jpeg;base64,' + b } : { err: r.error || '사진을 불러오지 못했습니다' }; };
  async function open(c0, edits) {
    const at = () => byId('contracts', c0.id) || c0, d = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'scan' })); d.setAttribute('aria-label', '계약서 사본'); d.onclose = () => { d.remove(); if (tab === 'contracts') draw(); };
    const paint = () => {
      const c = at(), l = ids(c); d.innerHTML = `<div class="head"><h2>계약서 사본 ${l.length}장</h2><div class="row">${edits ? '<button type="button" class="main" data-s="add">사진 올리기</button>' : ''}<button type="button" data-s="x">닫기</button></div></div><p>${esc(F.full(c.prop || {}))}</p>${!l.length ? '<p>아직 올린 사본이 없습니다.</p>' : sees() ? l.map((id, i) => `<figure data-id="${id}"><figcaption><b>${i + 1}쪽</b>${Gate.me.admin ? `<button type="button" data-s="del" data-n="${id}">이 사진 삭제</button>` : ''}</figcaption><div class="pg"><p>사진을 불러오는 중입니다.</p></div></figure>`).join('') : '<p>사본은 관리자와 ‘계약서 사본보기’ 권한을 받은 직원만 볼 수 있습니다.</p>'}`;
      if (sees()) (async () => { for (const fig of d.querySelectorAll('figure')) { if (!fig.isConnected) return; const r = await load(fig.dataset.id), pg = fig.querySelector('.pg'); if (!fig.isConnected) return; if (r.u) pg.replaceChildren(Object.assign(new Image(), { src: r.u, alt: '계약서 사본' })); else pg.innerHTML = `<p>${esc(r.err || '사진을 불러오지 못했습니다')}.</p>`; } })();
    };
    d.onclick = async e => {
      const b = e.target.closest('[data-s]'); if (!b) return; const s = b.dataset.s; if (s === 'x') return d.close();
      if (s === 'add') { const no = block(); if (no) return say(no + '.'); let r = null, send; const ask = Gate.form(`<h2>계약서 사진 올리기</h2>${picker}`, async () => (r = await send(F.full(at().prop || {}), at().date, ids(at()).length)), true); send = bind(ids(at()).length); if (!await ask || !r?.ids) return; const c = at(); c.scans = [...ids(c), ...r.ids]; await persist('contracts'); paint(); return say(`사본 ${r.ids.length}장을 올렸습니다.`); }
      if (s === 'del') { const id = b.dataset.n; if (!await Gate.form('<h2>이 사본을 삭제할까요?</h2><p>계약에서 사라지고, 구글 드라이브에서는 휴지통으로 갑니다. 휴지통에서 30일 안에 되살릴 수 있습니다.</p>', () => (Gate.LIVE ? Gate.call('scanDel', { ids: [id] }) : Promise.resolve({ ok: true })), true)) return; const c = at(); c.scans = ids(c).filter(x => x !== id); await persist('contracts'); paint(); say('삭제했습니다.'); }
    };
    paint(); d.showModal();
  }
  const label = c => { const n = ids(c).length; return n ? (sees() ? `사본보기 ${n}` : `사본 ${n}장`) : '사본 올리기'; };
  return { make, open, label, ids, bind, picker };
})();

