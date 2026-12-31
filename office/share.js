/* 물건 함께 보기: 한 사무소의 여러 PC가 같은 물건 목록을 쓴다. 서버는 server/office.php.txt의 share.
   서버와 마지막으로 맞춘 모습(base)과 견주어 바뀐 칸만 보내므로, 서로 다른 칸을 고치면 둘 다 남고 같은 칸은 나중 것이 남는다.
   삭제는 ‘삭제’를 누른 물건(gone)만 보낸다. 그냥 없어진 물건은 서버의 것으로 되살린다. */
globalThis.Share = (() => {
  const KEY = /^(?!__)\w{1,40}$/, ID = /^[\w-]{1,80}$/, BIG = 200000;
  // 물건 → { 칸: JSON 글자 }. 서버는 글자를 그대로 보관한다
  const pack = p => { const o = {}; for (const [k, v] of Object.entries(p)) { const s = k !== 'id' && KEY.test(k) ? JSON.stringify(v) : undefined; if (s !== undefined) o[k] = s; } return o; };
  const unpack = (id, v) => { const p = { id }; for (const [k, s] of Object.entries(v)) if (KEY.test(k)) p[k] = JSON.parse(s); return p; };
  const size = v => Object.values(v).reduce((n, s) => n + s.length, 0);
  // 보낼 것. 한 번에 200건이나 약 2MB까지
  function plan(props, base, gone) {
    const out = gone.filter(id => base[id]).slice(0, 200).map(id => ({ id, x: 1 })); let bytes = 0;
    for (const p of props) {
      if (out.length >= 200 || bytes > 2e6) break;
      if (!ID.test(p.id) || gone.includes(p.id)) continue;
      const v = pack(p), b = base[p.id]; if (size(v) > BIG) continue;
      if (!b) { out.push({ id: p.id, n: 1, set: v }); bytes += size(v); continue; }
      const set = {}, del = Object.keys(b).filter(k => !(k in v)); for (const k in v) if (v[k] !== b[k]) set[k] = v[k];
      // 사진은 넣고 뺀 것만 알려, 두 사람이 함께 올려도 모두 남게 한다
      const was = b.photos ? JSON.parse(b.photos) : [], ph = set.photos ? { ph: { add: p.photos.filter(x => !was.includes(x)), rem: was.filter(x => !p.photos.includes(x)) } } : {};
      if (Object.keys(set).length || del.length) { out.push({ id: p.id, set, del, ...ph }); bytes += size(set); }
    }
    return out;
  }
  // 받은 것을 합친다. 보낸 뒤에 이 PC에서 또 고친 칸은 그대로 두고 다음에 보낸다
  function apply(props, base, rows, sent, gone) {
    const at = new Map(props.map((p, i) => [p.id, i])), list = [...props], fresh = [], b = { ...base }, was = new Map(sent.map(c => [c.id, c]));
    for (const r of rows) {
      const i = at.get(r.id), cur = i === undefined ? null : list[i];
      if (r.x) { delete b[r.id]; if (cur) list[i] = null; continue; }
      if (cur && !base[r.id] && !was.has(r.id)) continue; // 아직 보내지 않은 이 PC의 물건. 다음에 보내서 합친다
      if (cur) {
        const now = pack(cur), c = was.get(r.id), old = { ...(base[r.id] || {}), ...(c?.set || {}) }; for (const k of c?.del || []) delete old[k];
        const v = { ...r.v }; for (const k of new Set([...Object.keys(now), ...Object.keys(old)])) if (now[k] !== old[k]) { if (now[k] === undefined) delete v[k]; else v[k] = now[k]; }
        if (JSON.stringify(Object.entries(v).sort()) !== JSON.stringify(Object.entries(now).sort())) list[i] = unpack(r.id, v);
      } else if (!gone.includes(r.id)) fresh.push(unpack(r.id, r.v));
      b[r.id] = r.v;
    }
    const have = new Set([...list.filter(Boolean), ...fresh].map(p => p.id)); // 삭제를 누르지 않았는데 없어진 물건
    for (const id of Object.keys(b)) if (!have.has(id) && !gone.includes(id)) fresh.push(unpack(id, b[id]));
    return { props: [...fresh, ...list.filter(Boolean)], base: b };
  }
  // 수정 창을 연 뒤에 다른 직원이 고친 칸은 살린다
  function rebase(c, old, cur) { const a = pack(c), o = pack(old), v = pack(cur); for (const k of new Set([...Object.keys(a), ...Object.keys(o)])) if (a[k] !== o[k]) { if (a[k] === undefined) delete v[k]; else v[k] = a[k]; } return unpack(c.id, v); }

  // ---------- 화면과 이어 주기 ----------
  let st = null, note = '', timer = 0, bus = null;
  const able = () => Gate.LIVE && Gate.me?.hosted && Gate.me.share !== undefined, on = () => able() && !!st?.on;
  const load = async () => (await Gate.get('biz_share')) || { on: false, epoch: '', rev: 0, base: {} };
  const list = async () => (await Gate.get('biz_shareGone')) || [];
  const tell = t => { note = t; const el = document.querySelector('#shareNote'); if (el) { el.textContent = t; el.hidden = !t; } };
  const html = () => `<p id="shareNote" class="help"${note ? '' : ' hidden'}>${esc(note)}</p>`;
  async function gone(ids) { if (on() && ids.length) await Gate.set('biz_shareGone', [...new Set([...await list(), ...ids])]); }
  const told = () => bus?.postMessage(1);
  function soon() { told(); if (able()) { clearTimeout(timer); timer = setTimeout(sync, 1200); } }
  async function sync() {
    if (!able()) return;
    await navigator.locks.request('share', { ifAvailable: true }, async l => { if (!l) return void soon(); try { await run(); } catch (e) { tell(`함께 보기를 잠시 멈췄습니다: ${e.message}`); } });
  }
  async function run() {
    let changed = false, denied = 0;
    st = await load();
    for (let i = 0; i < 200; i++) {
      const g = await list(), ch = st.on ? plan(DB.props, st.base, g) : [], r = await Gate.call('share', { epoch: st.epoch, since: st.rev, changes: ch });
      if (r.error) throw Error(r.error);
      if (r.off) { if (st.on) { st = { on: false, epoch: '', rev: 0, base: {} }; await Gate.set('biz_share', st); await Gate.set('biz_shareGone', []); } Gate.me.share = false; return tell(''); }
      Gate.me.share = true;
      if (r.reset) { st = { on: true, epoch: r.epoch, rev: 0, base: {} }; await Gate.set('biz_share', st); await Gate.set('biz_shareGone', []); continue; }
      const left = (await list()).filter(id => !ch.some(c => c.x && c.id === id) && st.base[id]), x = apply(DB.props, st.base, r.rows, ch, left), diff = x.props.length !== DB.props.length || x.props.some((p, n) => p !== DB.props[n]);
      denied += r.denied || 0;
      const cut = r.rows.filter(y => y.x).map(y => DB.props.find(p => p.id === y.id)?.map).filter(m => m?.no && !m.gone).map(m => m.no); // 다른 직원이나 휴대폰에서 지운 지도 매물도 다시 받지 않는다
      if (cut.length && typeof MAP !== 'undefined') { MAP.st.drop = [...new Set([...(MAP.st.drop || []), ...cut])]; await saveMap(); }
      if (diff) { DB.props = x.props; await Gate.set('biz_props', DB.props); told(); changed = true; }
      st = { on: true, epoch: r.epoch, rev: r.rev, base: x.base };
      if (r.rows.length || ch.length) { await Gate.set('biz_share', st); await Gate.set('biz_shareGone', left); }
      if (!r.more && !plan(DB.props, st.base, left).length) break;
    }
    tell(`직원과 함께 보는 목록입니다. 마지막 확인 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`);
    if (changed) paint();
    if (denied) say('등록한 직원이나 관리자만 삭제할 수 있어 물건을 되돌렸습니다.');
  }
  const paint = () => { if (tab === 'atlas') return Atlas.refresh(); const el = document.querySelector('#list'); if (tab === 'props' && el) el.innerHTML = V.props.list(); };
  async function start() {
    bus = new BroadcastChannel('biz_props'); bus.onmessage = async () => { DB.props = (await Gate.get('biz_props')) || []; paint(); }; // 같은 PC의 다른 탭
    st = await load(); if (!able()) return;
    sync(); setInterval(() => { if (!document.hidden) sync(); }, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  }
  // 백업을 되살려도 함께 보는 물건은 서버의 지금 값을 쓴다
  const restored = props => (on() ? props.map(p => (st.base[p.id] ? unpack(p.id, st.base[p.id]) : p)) : props);

  // ---------- 설정 ----------
  function box() {
    const m = Gate.me, b = (act, t, main) => `<p><button type="button"${main ? ' class="main"' : ''} data-act="${act}">${t}</button></p>`;
    return `<h2>물건 함께 보기</h2>${!m.hosted ? '<p>서버를 연결하면 사무소 직원들이 같은 물건 목록을 함께 보고 고칠 수 있습니다. 지금은 이 PC에서 등록한 물건만 보입니다.</p>' : m.share === undefined ? '<p>관리자 서버가 아직 새 버전이 아닙니다. 프로그램 관리자가 서버 파일을 새로 올리면 쓸 수 있습니다.</p>' : m.share ? `<p>켜져 있습니다. 직원이 등록하거나 고친 물건이 30초 안에 다른 직원 PC에도 나타납니다.</p>${b('shareOff', '함께 보기 끄기')}` : m.consent ? `<p>켜면 사무소 직원들이 같은 물건 목록을 함께 보고 고칩니다.</p>${b('shareOn', '함께 보기 켜기', 1)}` : '<p>먼저 자료 보관에 동의해야 켤 수 있습니다.</p>'}`;
  }
  async function act(a) {
    const go = a === 'shareOn', r = await Gate.form(go ? `<h2>물건을 함께 볼까요?</h2><ul class="help"><li>이 사무소의 모든 직원이 <b>의뢰인 이름과 전화, 메모, 사진까지</b> 모든 물건을 봅니다.</li><li>각 PC에 이미 등록한 물건도 모두 합칩니다. 같은 물건을 두 PC에 따로 등록했으면 두 번 보이니 하나를 지워 주세요.</li><li>누구나 고칠 수 있고, 삭제는 등록한 직원과 관리자만 할 수 있습니다.</li><li>계약은 함께 보지 않습니다. 통화와 고객은 ‘통화와 고객 함께 쓰기’에서 따로 켭니다.</li></ul>` : '<h2>함께 보기를 끌까요?</h2><p>서버의 공유 목록을 지웁니다. 각 PC에는 지금까지 받은 물건이 남고, 이후에 고친 내용은 서로 보이지 않습니다.</p>', () => Gate.call('shareSet', { on: go }), true);
    if (!r) return; Gate.me.share = go; await sync(); await window.admin(); say(go ? '함께 보기를 켰습니다.' : '함께 보기를 껐습니다.');
  }
  return { pack, unpack, plan, apply, rebase, gone, soon, sync, start, restored, html, box, act, get on() { return on(); } };
})();

/* 내 계약을 서버에 올려 내 휴대폰과 맞춘다. 같은 직원 코드끼리 오가고, 관리자와 ‘회사 전체 보기’를 받은 직원은 Firm으로 본다. 합치는 규칙은 물건과 같다.
   이 PC에 있는 계약은 늘 맞추고, 휴대폰에서 새로 쓴 계약은 ‘휴대폰과 맞추기’를 켠 PC에만 받는다. PC를 여럿이 함께 쓸 수 있기 때문이다.
   이 PC에 남길 것(biz_deals): 직원 코드마다 { epoch, rev, base, gone } */
globalThis.Deals = (() => {
  const S = Share, able = () => can(), can = () => Gate.LIVE && Gate.me?.hosted && !!Gate.me.deals;
  // 계약을 적거나 서류를 보는 동안에는 자료를 바꾸지 않는다
  const using = () => !!document.querySelector('dialog[open]') || !document.querySelector('#paperBox').hidden;
  const all = async () => (await Gate.get('biz_deals')) || {}, me = () => Gate.me.code;
  const save = async st => { const d = await all(), g = d[me()]?.gone || []; await Gate.set('biz_deals', { ...d, [me()]: { ...st, on, gone: g.filter(id => !st.sent?.includes(id)), sent: undefined } }); };
  let ids = new Set(), snap = new Map(); // ids: 서버의 내 계약, snap: 관리자가 이 PC에서 고친 직원 계약을 알아보려고 둔 마지막 모습
  // 본인이 쓴 계약인지, 고칠 수 있는지. 예전 서버는 paperAll을 주지 않으므로 그때는 막지 않는다
  const own = c => c.staff === me() || (c.by === Gate.me.name && (!c.staff || Gate.me.admin)) || ids.has(c.id), wide = () => Gate.me.paperAll === undefined || !!Gate.me.paperAll, edits = c => Gate.me.paperAll === undefined || !!Gate.me.admin && !c[COPY] || !c[COPY] && (Firm.get(c.id) ? Firm.of(c.id) === me() : own(c));
  let timer = 0, note = '', bus = null, on = false; // on: 이 PC에서 이 직원 코드가 켰는지
  const html = () => `<div id="dealNote">${text()}</div>`, tell = () => { const el = document.querySelector('#dealNote'); if (el) el.innerHTML = text(); };
  const text = () => (can() ? `<p class="help">${esc(note || (on ? '휴대폰에서 쓴 계약도 이 PC로 받고 있습니다.' : '휴대폰에서 쓴 계약을 이 PC에서도 보려면 켜세요.'))} <button type="button" data-act="${on ? 'dealOff' : 'dealOn'}">휴대폰과 맞추기 ${on ? '끄기' : '켜기'}</button></p>` : '');
  async function act(a) {
    if (a === 'dealOn' && !await Gate.form(`<h2>휴대폰과 계약 맞추기</h2><p>${esc(Gate.me.name)}(${esc(Gate.me.code)})이 담당하는 휴대폰에서 쓴 계약을 이 PC로 받습니다. 이 PC의 계약은 켜지 않아도 휴대폰에 보입니다.</p><p><b>이 PC를 함께 쓰는 사람은 여기로 받은 계약을 볼 수 있습니다.</b> 자기 PC에서만 켜세요.</p>`, async () => ({ ok: true }), true)) return;
    on = a === 'dealOn'; note = ''; const d = await all(); await Gate.set('biz_deals', { ...d, [me()]: { epoch: '', base: {}, gone: [], ...d[me()], on, rev: 0 } }); tell(); if (on) { await sync(); tell(); }
  }
  async function gone(id, but) { const d = await all(); let hit = false; for (const [k, x] of Object.entries(d)) if (k !== but && x.base?.[id]) { x.gone = [...new Set([...(x.gone || []), id])]; hit = true; } if (hit) await Gate.set('biz_deals', d); }
  function soon() { bus?.postMessage(1); if (able()) { clearTimeout(timer); timer = setTimeout(sync, 1500); } }
  const sync = () => navigator.locks.request('deals', { ifAvailable: true }, async l => { if (!l || !able() || using()) return; try { await run(); } catch (e) { note = `휴대폰과 계약을 맞추지 못했습니다: ${e.message}.`; } tell(); }).catch(() => {});
  async function run() {
    let changed = false;
    for (let i = 0; i < 100; i++) {
      const code = me(), st = (await all())[code] || { epoch: '', rev: 0, base: {}, gone: [] }, g = st.gone || [];
      ids = new Set(Object.keys(st.base)); const mine = own, ch = S.plan(DB.contracts.filter(mine), st.base, g);
      const r = await Gate.call('dealSync', { epoch: st.epoch, since: st.rev, changes: ch }); if (r.error) throw Error(r.error);
      if (r.off) { Gate.me.deals = false; note = ''; return; }
      if (using() || me() !== code) return; // 그사이 계약을 열었다. 다음에 다시 받는다
      if (r.reset) { await save({ epoch: r.epoch, rev: 0, base: {}, sent: g }); continue; }
      const now = ((await all())[code]?.gone || []), left = now.filter(id => !ch.some(c => c.x && c.id === id)), here = new Set(DB.contracts.map(c => c.id)), x = S.apply(DB.contracts, st.base, on ? r.rows : r.rows.filter(w => here.has(w.id) || st.base[w.id]), ch, left);
      if (x.props.length !== DB.contracts.length || x.props.some((c, n) => c !== DB.contracts[n])) { DB.contracts = x.props; await Gate.set('biz_contracts', DB.contracts); changed = true; }
      for (const x of r.rows) if (x.x) await gone(x.id, code); // 이 PC를 함께 쓰는 다른 코드에서도 지운다
      if (r.rows.length || ch.length || r.rev !== st.rev) await save({ epoch: r.epoch, rev: r.rev, base: x.base, sent: ch.filter(c => c.x).map(c => c.id) });
      if (!r.more && !S.plan(DB.contracts.filter(c => mine(c) || x.base[c.id]), x.base, left).length) break;
    }
    note = '';
    if (changed) { bus?.postMessage(1); if (Gate.me.consent) await Gate.set('copyDirty', Date.now()); WorkUI.sync().catch(() => {}); paint(); }
  }
  const paint = () => { const el = document.querySelector('#list'); if (tab === 'contracts' && el) el.innerHTML = V.contracts.list(); };
  // 관리자가 이 PC에 있는 직원 계약을 고치면 서버의 그 직원 계약에도 보낸다
  const keep = () => { snap = new Map(Gate.me.admin ? DB.contracts.filter(c => !own(c)).map(c => [c.id, S.pack(c)]) : []); };
  async function start() {
    const st0 = (await all())[me()]; on = !!st0?.on; ids = new Set(Object.keys(st0?.base || {})); keep(); tell(); bus = new BroadcastChannel('biz_contracts'); bus.onmessage = async () => { if (using()) return; DB.contracts = (await Gate.get('biz_contracts')) || []; keep(); paint(); }; // 같은 PC의 다른 탭
    if (!Gate.LIVE) return; sync(); setInterval(() => { if (!document.hidden) { sync(); Firm.load(); } }, 30000); document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  }
  return { html, act, gone, soon, sync, start, own, wide, edits, paint, using, get snap() { return snap; }, get on() { return able(); } };
})();
/* 회사 전체 계약 가운데 이 PC에 없는 것. 이 PC에 저장하지 않고 화면을 열어 둔 동안에만 갖고 있는다.
   관리자는 고칠 수 있고(그 직원의 계약에 바로 적는다), 직원은 보기만 한다. 서버 규칙은 office.php의 dealAll, dealEdit */
const COPY = Symbol('copy');
globalThis.Firm = (() => {
  const S = Share, able = () => Gate.LIVE && Gate.me?.hosted && Gate.me.paperAll && Gate.me.deals;
  let at = new Map(), tag = '', ver = 0, wait = 0, line = Promise.resolve(); // at: id → { c, of, who, v }
  async function load() {
    if (!able()) { if (at.size) { at = new Map(); tag = ''; Deals.paint(); } return; }
    if (!['contracts', 'biz'].includes(tab) || Deals.using()) return; const was = ver, r = await Gate.call('dealAll', { tag }); if (r.error || was !== ver || Deals.using()) return;
    if (r.off) { at = new Map(); tag = ''; return Deals.paint(); } tag = r.tag; if (r.same) return;
    at = new Map(r.rows.map(w => { const c = S.unpack(w.id, w.v); if (!w.of) c[COPY] = true; return [w.id, { c, of: w.of || '', who: w.who, v: w.v }]; })); Deals.paint(); if (Gate.me.admin) flush();
  }
  // 고친 칸만 보낸다. 이 PC에 있는 직원 계약은 snap과, 없는 계약은 받은 값과 견준다
  function soon() { if (!able()) return; clearTimeout(wait); wait = setTimeout(flush, 800); }
  const flush = () => (line = line.then(push).catch(e => say(`계약을 서버에 저장하지 못했습니다: ${e.message}.`)));
  async function push() {
    const jobs = []; for (const [id, x] of at) { const here = DB.contracts.find(c => c.id === id); if (!x.of) continue; if (!here) jobs.push([x, x.c, x.v, v => { x.v = v; }]); else if (Gate.me.admin && Deals.snap.has(id)) jobs.push([x, here, Deals.snap.get(id), v => { Deals.snap.set(id, v); }]); }
    for (const [x, c, was, done] of jobs) {
      const v = S.pack(c), set = {}, del = Object.keys(was).filter(k => !(k in v)); for (const k in v) if (v[k] !== was[k]) set[k] = v[k]; if (!Object.keys(set).length && !del.length) continue;
      ver++; const r = await Gate.call('dealEdit', { c: x.of, changes: [{ id: c.id, set, del }] }); if (r.error) throw Error(r.error); if (r.rows?.some(w => w.id === c.id && w.x)) { at.delete(c.id); tag = ''; say('그사이 삭제된 계약이라 저장하지 않았습니다.'); Deals.paint(); continue; } done(v);
    }
  }
  const only = id => { const x = at.get(id); return x && !DB.contracts.some(c => c.id === id) ? x : null; };
  function put(c) { const x = only(c.id); if (!x) return false; x.c = c; ver++; return true; }
  // 지우기. 이 PC에 있는 직원 계약도 서버에서 함께 지운다
  async function drop(id) { const x = at.get(id); if (!x || (!x.of && !Gate.me.admin)) return; clearTimeout(wait); ver++; const r = await Gate.call('dealEdit', { c: x.of, changes: [{ id, x: 1 }] }); if ((r.error || r.denied) && (x.of || only(id))) throw Error(r.error || '관리자가 삭제를 막아 두었습니다'); /* 이 PC에 있고 서버에는 예전 사본뿐이면 이 PC 것만 지운다 */ at.delete(id); tag = ''; }
  return { load, soon, put, drop, get: id => only(id)?.c, of: id => at.get(id)?.of || '', who: id => at.get(id)?.who || '', list: () => [...at.keys()].map(id => only(id)?.c).filter(Boolean) };
})();

/* 통화 기록과 고객을 사무소 직원 모두가 PC와 휴대폰에서 함께 쓴다. 관리자가 설정에서 켠다. 합치는 규칙은 물건과 같다.
   이 PC에 남길 것(biz_books): { calls: { epoch, rev, base, gone }, clients: { … } }. 서버 규칙은 office.php의 bookSync */
globalThis.Team = (() => {
  const S = Share, KINDS = { calls: '통화', clients: '고객' }, able = () => Gate.LIVE && Gate.me?.hosted && Gate.me.books !== undefined, on = () => able() && !!Gate.me.books;
  const all = async () => (await Gate.get('biz_books')) || {}, fresh = () => ({ epoch: '', rev: 0, base: {}, gone: [] });
  const save = async (k, st) => { const d = await all(); await Gate.set('biz_books', { ...d, [k]: { ...(d[k] || fresh()), ...st } }); };
  let timer = 0, note = '', bus = null;
  // 담당자로 고를 사람. 지금 담당자가 그만둔 직원이면 그 이름도 남긴다
  const people = (code, name) => { const l = Gate.me?.people || [{ code: Gate.me?.code, name: Gate.me?.name }]; return code && !l.some(p => p.code === code) ? [...l, { code, name: name || code }] : l; };
  const nameOf = code => people().find(p => p.code === code)?.name || code;
  const me = () => ({ staff: Gate.me.code, who: Gate.me.name });
  // 담당자를 적기 전의 기록은 적은 사람을 담당으로 본다. 이름이 같은 직원이 둘이면 정하지 않는다
  function adopt(k) { for (const x of DB[k]) if (!x.staff && !x.anon && x.by) { const l = people().filter(p => p.name === x.by); if (l.length === 1) { x.staff = l[0].code; x.who = l[0].name; } } }
  const told = () => bus?.postMessage(1), soon = () => { told(); if (able()) { clearTimeout(timer); timer = setTimeout(sync, 1000); } };
  // wait이면 다른 탭이 맞추는 중이어도 기다렸다가 맞춘다
  const sync = wait => (able() ? navigator.locks.request('books', wait === true ? {} : { ifAvailable: true }, async l => { if (!l) return void soon(); try { let c = false; for (const k in KINDS) c = await run(k) || c; note = ''; if (c) { told(); paint(); } } catch (e) { note = `통화와 고객을 서버와 맞추지 못했습니다: ${e.message}. 이 PC에는 저장되어 있고, 연결되면 다시 보냅니다.`; } tell(); }) : Promise.resolve());
  async function run(k) {
    let changed = false, denied = 0;
    for (let i = 0; i < 200; i++) {
      const st = (await all())[k] || fresh(); if (on() && !st.epoch) adopt(k);
      const ch = st.epoch && on() ? S.plan(DB[k], st.base, st.gone) : [], r = await Gate.call('bookSync', { k, epoch: st.epoch, since: st.rev, changes: ch }); if (r.error) throw Error(r.error);
      if (r.off) { if (st.epoch) await save(k, fresh()); const was = Gate.me.books; Gate.me.books = false; return !!was; }
      const was = Gate.me.books; Gate.me.books = true; if (r.people) Gate.me.people = r.people; if (!was) changed = true;
      if (r.all !== undefined && Gate.me.callsAll !== r.all) { Gate.me.callsAll = r.all; changed = true; if (tab === 'calls' && !using()) setTimeout(() => { view.innerHTML = ''; draw(); }); } // 관리자가 ‘다른 직원 통화기록’을 바꿨다
      if (r.reset) { adopt(k); await save(k, { ...fresh(), epoch: r.epoch }); continue; }
      const gone = ((await all())[k]?.gone || []).filter(id => !ch.some(c => c.x && c.id === id)), x = S.apply(DB[k], st.base, r.rows, ch, gone); denied += r.denied || 0;
      if (x.props.length !== DB[k].length || x.props.some((o, n) => o !== DB[k][n])) { DB[k] = x.props; await Gate.set('biz_' + k, DB[k]); changed = true; if (k === 'clients' && Gate.me.consent) await Gate.set('copyDirty', Date.now()); }
      if (r.rows.length || ch.length || r.rev !== st.rev) await save(k, { epoch: r.epoch, rev: r.rev, base: x.base, gone });
      if (!r.more && !S.plan(DB[k], x.base, gone).length) break;
    }
    if (denied) say(`등록한 직원이나 관리자만 삭제할 수 있어 ${KINDS[k]} 기록을 되돌렸습니다.`);
    return changed;
  }
  // 지우기. 서버가 막으면 되돌아오므로, 정말 지워졌는지를 돌려준다
  async function drop(k, id) {
    DB[k] = DB[k].filter(x => x.id !== id); const st = on() ? (await all())[k] : null, shared = !!st?.base[id]; if (shared) await save(k, { gone: [...new Set([...st.gone, id])] });
    await persist(k); if (shared) await sync(true); return !DB[k].some(x => x.id === id);
  }
  const using = () => !!document.querySelector('dialog[open]');
  const paint = () => { CallUI.count(); if (!['calls', 'clients'].includes(tab)) return; const el = document.querySelector('#list'); if (!el) return; el.innerHTML = V[tab].list(); if (tab === 'calls' && !using()) V.calls.side(); };
  const tell = () => { const el = document.querySelector('#bookNote'); if (el) el.innerHTML = text(); };
  const text = () => (!able() || on() ? esc(note || (on() ? '사무소 직원 모두가 PC와 휴대폰에서 함께 씁니다.' : '이 PC에만 저장합니다. 백업에는 함께 들어갑니다.')) : `지금은 이 PC에만 저장합니다. ${Gate.me.admin ? '<button type="button" data-act="bookGo">직원·휴대폰과 함께 쓰기</button>' : '관리자가 설정에서 ‘통화와 고객 함께 쓰기’를 켜면 직원 모두가 휴대폰에서도 씁니다.'}`);
  const html = () => `<p id="bookNote" class="help">${text()}</p>`;
  async function start() {
    bus = new BroadcastChannel('biz_books'); bus.onmessage = async () => { for (const k in KINDS) DB[k] = (await Gate.get('biz_' + k)) || []; paint(); }; // 같은 PC의 다른 탭
    await Gate.set('biz_me', Gate.me.code); if (!able()) return;
    sync(); setInterval(() => { if (!document.hidden) sync(); }, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  }
  const restored = async (k, list) => { const b = on() && (await all())[k]?.base; return b ? list.map(x => (b[x.id] ? S.unpack(x.id, b[x.id]) : x)) : list; };

  // ---------- 설정 ----------
  function box() {
    const m = Gate.me, b = (act, t, main) => `<p><button type="button"${main ? ' class="main"' : ''} data-act="${act}">${t}</button></p>`; if (!m.hosted) return '';
    return `<h2>통화와 고객 함께 쓰기</h2>${m.books === undefined ? '<p>관리자 서버가 아직 새 버전이 아닙니다. 프로그램 관리자가 서버 파일을 새로 올리면 쓸 수 있습니다.</p>' : m.books ? `<p>켜져 있습니다. 직원 모두가 통화관리와 고객관리를 PC와 휴대폰에서 함께 씁니다.</p>${b('bookOff', '함께 쓰기 끄기')}` : m.consent ? `<p>켜면 직원 모두가 휴대폰에서도 통화관리와 고객관리를 쓰고, 담당자를 서로 넘길 수 있습니다.</p>${b('bookOn', '함께 쓰기 켜기', 1)}` : '<p>먼저 자료 보관에 동의해야 켤 수 있습니다.</p>'}`;
  }
  async function act(a) {
    const go = a === 'bookOn', r = await Gate.form(go ? '<h2>통화와 고객을 함께 쓸까요?</h2><ul class="help"><li>이 사무소의 <b>모든 직원이 고객 정보</b>(이름, 전화, 상담 내용)를 PC와 휴대폰에서 봅니다.</li><li>통화 기록은 관리자만 모두 봅니다. 직원은 자기가 적었거나 맡은 통화만 보고, 직원관리에서 ‘다른 직원 통화기록’을 켜 준 직원은 모두 봅니다.</li><li>각 PC에 이미 적은 통화와 고객도 모두 합칩니다. 같은 고객이 두 PC에 있으면 두 번 보이니 하나를 지워 주세요.</li><li>통화 기록과 고객을 주식회사 세븐텔비즈 서버에 암호화해 저장합니다. 끄면 서버에서 지웁니다.</li><li>누구나 고칠 수 있고 고친 사람과 시각이 남습니다. 삭제는 등록한 직원과 관리자만 할 수 있습니다.</li></ul>' : '<h2>함께 쓰기를 끌까요?</h2><p>서버의 통화 기록과 고객을 지우고, 휴대폰에서는 볼 수 없게 됩니다. 각 PC에는 지금까지 받은 것이 그대로 남습니다.</p>', async () => Gate.call('bookSet', { on: go }), true);
    if (!r) return; if (!go) await sync(true); Gate.me.books = go; await sync(true); await window.admin(); say(go ? '함께 쓰기를 켰습니다. 직원 PC에는 1분 안에, 휴대폰에는 다시 열면 나타납니다.' : '함께 쓰기를 껐습니다.');
  }
  return { sync, soon, drop, start, restored, html, box, act, people, nameOf, me, get on() { return on(); } };
})();
