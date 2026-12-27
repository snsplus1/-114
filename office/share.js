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
      if (diff) { DB.props = x.props; await Gate.set('biz_props', DB.props); told(); changed = true; }
      st = { on: true, epoch: r.epoch, rev: r.rev, base: x.base };
      if (r.rows.length || ch.length) { await Gate.set('biz_share', st); await Gate.set('biz_shareGone', left); }
      if (!r.more && !plan(DB.props, st.base, left).length) break;
    }
    tell(`직원과 함께 보는 목록입니다. 마지막 확인 ${new Date().toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`);
    if (changed) paint();
    if (denied) say('등록한 직원이나 관리자만 삭제할 수 있어 물건을 되돌렸습니다.');
  }
  const paint = () => { const el = document.querySelector('#list'); if (tab === 'props' && el) el.innerHTML = V.props.list(); };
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
    const go = a === 'shareOn', r = await Gate.form(go ? `<h2>물건을 함께 볼까요?</h2><ul class="help"><li>이 사무소의 모든 직원이 <b>의뢰인 이름과 전화, 메모, 사진까지</b> 모든 물건을 봅니다.</li><li>각 PC에 이미 등록한 물건도 모두 합칩니다. 같은 물건을 두 PC에 따로 등록했으면 두 번 보이니 하나를 지워 주세요.</li><li>누구나 고칠 수 있고, 삭제는 등록한 직원과 관리자만 할 수 있습니다.</li><li>고객, 통화, 계약은 함께 보지 않습니다.</li></ul>` : '<h2>함께 보기를 끌까요?</h2><p>서버의 공유 목록을 지웁니다. 각 PC에는 지금까지 받은 물건이 남고, 이후에 고친 내용은 서로 보이지 않습니다.</p>', () => Gate.call('shareSet', { on: go }), true);
    if (!r) return; Gate.me.share = go; await sync(); await window.admin(); say(go ? '함께 보기를 켰습니다.' : '함께 보기를 껐습니다.');
  }
  return { pack, unpack, plan, apply, rebase, gone, soon, sync, start, restored, html, box, act, get on() { return on(); } };
})();
