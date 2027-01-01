/* 매물 업데이트. 부동산매경(이실장), 부동산서브, 부동산뱅크의 내 매물을 세븐지도를 거치지 않고 물건관리로 가져온다.
   정한 시간이 지나면 하루 한 번 저절로 돌고, 사진과 매물 목록을 관리자가 연결한 구글 드라이브에 백업한다.
   설정(biz_feed)은 이 PC에만 둔다: { sites, at: '04:00', done: { 곳: 때 }, tried: { 곳: 때 }, asked: 놓친 업데이트를 물어본 시각, note, warn, bk: 마지막 목록 백업, need: 백업할 것이 있음 } */
globalThis.Feed = (() => {
  const SITES = MapSync.SITES.slice(0, 3), PRE = { 이실장: 'mk:', 부동산서브: 'sv:', 부동산뱅크: 'bk:' }, RETRY = 2 * 3600000, LATE = 15 * 60000, AT = '04:00';
  let cfg = { sites: [] }, going = false;
  const save = () => Gate.set('biz_feed', cfg), label = s => NAMES[s] || s, when = t => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  // 가장 최근에 지나간 업데이트 시각
  function mark(now = Date.now()) { const [h, m] = (cfg.at || AT).split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0); if (d > now) d.setDate(d.getDate() - 1); return d.getTime(); }
  const due = (now = Date.now()) => cfg.sites.filter(s => (cfg.done?.[s] || 0) < mark(now) && now - (cfg.tried?.[s] || 0) >= RETRY);
  // 그 시각에 PC나 프로그램이 꺼져 있어 한 번도 해 보지 못한 곳. 저절로 돌리지 않고 관리자에게 물어본다
  const missed = (now = Date.now()) => (now - mark(now) < LATE ? [] : due(now).filter(s => (cfg.tried?.[s] || 0) < mark(now)));
  async function ask(l) {
    if (document.querySelector('dialog[open]') || !$('#paperBox').hidden) return; // 다른 창을 닫은 뒤에 묻는다
    cfg.asked = mark(); await save(); const at = cfg.at || AT, dawn = at < '07:00';
    const r = await Gate.form(`<h2>${dawn ? '새벽' : '정한 시간의'} 업데이트를 하지 못했습니다</h2><p>${dawn ? '새벽' : '정한 시간'}(${esc(at)})에 컴퓨터나 프로그램이 꺼져 있어 업데이트가 작동하지 않았습니다.</p><p><b>지금 업데이트하시겠습니까?</b></p><p class="help">${l.map(s => esc(label(s))).join(', ')}에서 내 매물을 가져옵니다. 로그인이 풀려 있으면 열린 탭에서 로그인해 주세요.</p>`, async () => ({ ok: true }), '나중에', '바로 업데이트');
    if (!r) { cfg.warn = `오늘 ${at} 업데이트를 하지 않았습니다. ‘매물 가져오기’를 누르면 바로 가져옵니다.`; await save(); return paint(); }
    if (await pull(l)) say(cfg.warn || '매물 업데이트를 마쳤습니다.');
  }
  async function pull(l, quiet) {
    const here = quiet ? null : await chrome.tabs.getCurrent(); cfg.tried = { ...cfg.tried, ...Object.fromEntries(l.map(s => [s, Date.now()])) }; await save();
    let good = {}; const out = await mapJob(async notes => { good = await run(l, notes, quiet); });
    if (here) chrome.tabs.update(here.id, { active: true }).catch(() => {});
    if (!out) { for (const s of l) delete cfg.tried[s]; await save(); return false; }
    cfg.note = `${when(Date.now())} ${out.join(' ')}`; cfg.warn = l.some(s => !good[s]) ? out.filter((t, i) => !good[l[i]]).join(' ') : ''; await save(); paint(); return true;
  }

  // 고른 곳의 매물을 읽어 물건관리에 넣는다. { 곳: 잘 읽었는지 }를 준다
  async function run(sites, notes, quiet) {
    const { collect } = await import('./land/market.js'), good = {};
    for (const s of sites) {
      const n = { new: 0, changed: 0, skipped: 0, same: 0 }, bad = []; let wait = 0;
      const keep = async () => { wait = 0; await persist('props'); if (tab === 'props' && $('#list')) $('#list').innerHTML = V.props.list(); };
      try {
        const r = await collect[s](row => { const h = MapSync.has(DB.props, row); if (h) n.same++; return h; }, async (row, d) => { n[MapSync.take(DB.props, s, row, d, Gate.id(), ids => Photos.forget(ids))]++; if (++wait >= 10) await keep(); }, (row, e) => bad.push(`${row.label || row.key}: ${e}`), busy, quiet);
        const off = r.complete ? MapSync.ended(DB.props, PRE[s], r.keys) : 0; if (off) wait++; good[s] = true;
        notes.push(`${label(s)}: 새 물건 ${n.new}건, 금액이나 사진을 고친 물건 ${n.changed}건, 이미 있는 물건 ${n.skipped + n.same}건${off ? `, 광고가 끝난 물건 ${off}건` : ''}${bad.length ? `, 못 읽은 물건 ${bad.length}건 (${bad[0]})` : ''}.`);
      } catch (e) { notes.push(`${label(s)}: ${e.message.replace(/\.$/, '')}.${n.new ? ` 그전까지 읽은 새 물건 ${n.new}건은 넣었습니다.` : ''}`); } finally { if (wait) await keep(); }
    }
    if (Object.keys(good).length) cfg.need = Date.now();
    for (const s of Object.keys(good)) (cfg.done ||= {})[s] = Date.now();
    await save(); return good;
  }

  /* 사이트의 사진은 광고가 끝나면 지워질 수 있어 물건 사진(photos)으로 옮겨 담는다. 드라이브로 보내는 일은 Photos.sync가 한다.
     pics는 { 사진 주소: 사진 번호 }이고, 못 받은 사진은 images에 남겨 다음에 다시 받는다 */
  async function stash() {
    for (const id of DB.props.filter(p => p.got && !p.map?.no && p.images?.length && (p.photos || []).length < Photos.MAX).map(p => p.id)) {
      for (const u of [...(byId('props', id)?.images || [])]) {
        let p = byId('props', id); if (!p || (p.photos || []).length >= Photos.MAX) break;
        let r; try { const x = await fetch(u, { credentials: 'omit' }), b = await x.blob(); if (!x.ok || !/^image\//.test(b.type)) continue; r = await Photos.shrink(b); } catch { continue; }
        await Photos.put(r); p = byId('props', id); if (!p?.images?.includes(u)) continue;
        Object.assign(p, { photos: [...(p.photos || []), r.id], images: p.images.filter(x => x !== u), pics: { ...p.pics, [u]: r.id } });
      }
      await persist('props');
    }
  }
  const CSV = [['출처', p => p.src || '직접 등록'], ['소재지', p => p.addr], ['건물명', p => p.name], ['동', p => p.dong], ['호', p => p.ho], ['층', p => p.floor && `${p.floor}층`], ['종류', p => p.type], ['거래', p => p.trade], ['매매가·보증금(원)', p => p.price], ['월세(원)', p => p.rent], ['관리비(원)', p => p.fee], ['전용면적(㎡)', p => p.area], ['상태', p => p.state], ['네이버 매물번호', p => p.naver], ['매물 특징', p => p.title], ['사진 수', p => (p.photos || []).length + (p.images || []).length]];
  // 의뢰인, 전화, 메모는 넣지 않는다. =, +, -, @로 시작하는 글자는 엑셀이 수식으로 읽지 않게 막는다
  const cell = v => { const t = String(v ?? ''); return `"${(/^[=+\-@\t\r]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; }, csv = l => '\ufeff' + [CSV.map(c => cell(c[0])), ...l.map(p => CSV.map(c => cell(c[1](p))))].map(r => r.join(',')).join('\r\n');
  const file = l => JSON.stringify({ app: Intake.APP, props: l.map(p => Object.fromEntries(['id', ...Intake.KEYS.filter(k => !Intake.FILL.includes(k))].filter(k => p[k] !== undefined && p[k] !== '').map(k => [k, p[k]]))) });
  const b64 = t => { const u = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
  async function backup() {
    if (!cfg.need || !Gate.me.drive || Date.now() - (cfg.bkTry || 0) < 10 * 60000) return;
    const need = cfg.need; cfg.bkTry = Date.now(); await stash();
    const r = DB.props.length ? await Gate.call('propFile', { csv: b64(csv(DB.props)), json: b64(file(DB.props)) }) : { ok: true };
    if (r.ok) { cfg.bk = Date.now(); cfg.bkErr = ''; if (cfg.need === need) cfg.need = 0; } else cfg.bkErr = r.login ? '로그인하면 이어서 백업합니다' : r.error;
    await save(); paint();
  }

  /* 하룻밤 지나 로그인이 풀려도 대표 관리자가 켜 둔 업데이트는 이 PC에서 계속한다. 화면은 로그인 창이 가리고 있고,
     서버로 보내는 일은 다시 로그인한 뒤에 한다. 권한받은 관리자와 사용이 막힌 PC는 멈춘다 */
  async function awake() {
    if (!Gate.me?.admin) return false;
    const r = await Gate.call('me'); if (r.ok) return !!r.admin;
    return !!r.login && !Gate.me.boss && !((await Gate.get('n2mUsage')) || {}).blocked;
  }
  async function tick() {
    if (!Gate.LIVE || going || MAP.busy) return; cfg = { ...cfg, ...await Gate.get('biz_feed') }; const late = missed(), l = due().filter(s => !late.includes(s)), q = cfg.asked === mark() ? [] : late; // 다른 탭에서 이미 물었을 수 있다
    if (!l.length && !q.length && !cfg.need) return; going = true;
    try {
      if (!await awake()) return;
      if (l.length && !await pull(l, true)) return;
      if (q.length) await ask(q);
      await backup();
    } finally { going = false; }
  }
  const paint = () => { const a = $('#feedState'), g = $('#getNote'); if (a) a.innerHTML = state(); if (g && !MAP.busy) { g.textContent = cfg.warn || ''; g.hidden = !cfg.warn; } };
  // 메모리를 아끼려고 크롬이 이 탭을 재우면 새벽에 돌지 못한다
  const hold = async () => { if (Gate.LIVE) { const t = await chrome.tabs.getCurrent(); if (t) chrome.tabs.update(t.id, { autoDiscardable: !(cfg.sites.length || MAP.cfg.url) }).catch(() => {}); } };

  // ---------- 설정 화면 ----------
  const last = () => Math.max(0, ...SITES.map(s => cfg.done?.[s] || 0));
  const state = () => `<dl class="bk"><dt>자동 업데이트</dt><dd>${cfg.sites.length ? `매일 ${esc(cfg.at || AT)} · ${cfg.sites.map(s => esc(label(s))).join(', ')}` : '꺼져 있습니다'}</dd><dt>마지막 업데이트</dt><dd>${last() ? when(last()) : '없음'}</dd><dt>드라이브 백업</dt><dd>${!Gate.me.drive ? '구글 드라이브를 연결하면 백업합니다' : cfg.bkErr ? `<b class="err">${esc(cfg.bkErr)}</b>` : cfg.need ? '백업을 기다리고 있습니다' : cfg.bk ? when(cfg.bk) : '아직 없음'}</dd></dl>${cfg.warn ? `<p><b class="err">${esc(cfg.warn)}</b></p>` : cfg.note ? `<p class="help">${esc(cfg.note)}</p>` : ''}`;
  const html = () => `<h2>매물 업데이트</h2><p>부동산매경, 부동산서브, 부동산뱅크에서 광고 중인 내 매물을 물건관리로 가져오고, 사진과 매물 목록을 구글 드라이브에 백업합니다.</p><div id="feedState">${state()}</div><p><button type="button" class="main" data-act="feedNow">지금 가져오기</button> <button type="button" data-act="feedSet">업데이트 설정</button></p>`;
  async function setup() {
    if (!Gate.LIVE) return say('데모에서는 업데이트를 설정할 수 없습니다.');
    const r = await Gate.form(`<h2>업데이트 설정</h2><p>고른 곳의 내 매물을 매일 정한 시간에 가져옵니다. 모두 끄면 자동 업데이트를 하지 않습니다.</p>${SITES.map(s => `<label class="inline"><input type="checkbox" value="${s}"${cfg.sites.includes(s) ? ' checked' : ''}> ${label(s)}</label>`).join('')}<label>업데이트 시간<input name="at" type="time" required value="${esc(cfg.at || AT)}"></label><ul class="help"><li>그 시간에 PC와 크롬이 켜져 있고 이 프로그램 탭이 열려 있어야 합니다. 꺼져 있었으면 관리자가 그날 처음 열 때 지금 업데이트할지 물어봅니다.</li><li>고른 사이트에 로그인되어 있어야 합니다. 풀려 있으면 건너뛰고 물건관리 화면에 알려 드리며, 2시간마다 다시 해 봅니다.</li><li>같은 업소에서는 PC 한 대에서만 켜세요.</li><li>사진과 매물 목록은 ‘세븐매물사진’ 드라이브 폴더에 백업합니다. 목록에 의뢰인, 전화, 메모는 넣지 않습니다.</li></ul>`, async v => {
      const sites = [...document.querySelectorAll('.gate [type=checkbox]:checked')].map(e => e.value), at = v('at');
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(at)) return { error: '시간을 정해 주세요' };
      if (sites.includes('이실장') && !await chrome.permissions.request({ origins: ['https://*.aipartner.com/*'] })) return { error: '부동산매경에 접속하도록 허용해야 합니다' };
      return { sites, at };
    }, true);
    if (!r) return;
    const now = Date.now(); cfg.done ||= {}; cfg.at = r.at; for (const s of r.sites) if ((cfg.done[s] || 0) < mark(now)) cfg.done[s] = now; // 켜거나 시간을 바꾼 바로 그때 돌지 않고 다음 시간부터
    Object.assign(cfg, { sites: r.sites, tried: {}, warn: '' }); await save(); hold(); await admin(); say(r.sites.length ? `매일 ${r.at}에 업데이트합니다.` : '자동 업데이트를 껐습니다.');
  }
  async function start() { if (Gate.LIVE) cfg = { sites: [], ...await Gate.get('biz_feed') }; if (!Array.isArray(cfg.sites)) cfg.sites = []; hold(); }
  return { SITES, run, tick, start, html, setup, awake, hold, paint, warn: () => cfg.warn || '', clear: async () => { cfg.warn = ''; await save(); }, wiped: async () => { Object.assign(cfg, { sites: [], need: 0, warn: '' }); await save(); hold(); }, csv, file, mark, due, missed, get cfg() { return cfg; }, set cfg(v) { cfg = v; } };
})();
