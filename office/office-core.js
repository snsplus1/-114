/* 직원 코드와 엑셀 승인. 이 함수 하나를 PC 안(혼자 쓸 때)과 구글 Apps Script(여러 PC)에서 똑같이 쓴다.
   store를 고치고 답을 돌려준다. env: { now, id() } */
globalThis.officeHandle = function officeHandle(store, req, env) {
  function sha256(text) {
    const s = unescape(encodeURIComponent(text)), K = [], H = [], w = [];
    for (let n = 2, c = 0; c < 64; n++) { let p = true; for (let i = 2; i * i <= n; i++) if (n % i === 0) { p = false; break; } if (p) { const f = (x) => ((x - Math.floor(x)) * 4294967296) | 0; if (c < 8) H[c] = f(Math.pow(n, 1 / 2)); K[c++] = f(Math.pow(n, 1 / 3)); } }
    const len = s.length, all = ((len + 8) >> 6) * 16 + 16, m = new Array(all).fill(0), r = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < len; i++) m[i >> 2] |= s.charCodeAt(i) << (24 - (i % 4) * 8);
    m[len >> 2] |= 0x80 << (24 - (len % 4) * 8); m[all - 1] = len * 8;
    for (let i = 0; i < all; i += 16) {
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        w[t] = t < 16 ? m[i + t] : ((r(w[t - 2], 17) ^ r(w[t - 2], 19) ^ (w[t - 2] >>> 10)) + w[t - 7] + (r(w[t - 15], 7) ^ r(w[t - 15], 18) ^ (w[t - 15] >>> 3)) + w[t - 16]) | 0;
        const x = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0, y = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        h = g; g = f; f = e; e = (d + x) | 0; d = c; c = b; b = a; a = (x + y) | 0;
      }
      [a, b, c, d, e, f, g, h].forEach((v, k) => { H[k] = (H[k] + v) | 0; });
    }
    return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
  }
  const HOUR = 3600000, now = env.now;
  store.staff = store.staff || {}; store.sessions = store.sessions || {}; store.requests = store.requests || []; store.logs = store.logs || []; store.fails = store.fails || {};
  const hash = (salt, pw) => { let h = salt + pw; for (let i = 0; i < 3000; i++) h = sha256(salt + h); return h; };
  const make = (pw) => { const salt = env.id(); return { salt, hash: hash(salt, pw) }; };
  const bad = (error) => ({ error });
  const log = (who, what) => { store.logs.unshift({ at: now, who, what }); store.logs.length = Math.min(store.logs.length, 100); };
  const isAdmin = (code) => code === '관리자', own1 = (c) => Object.prototype.hasOwnProperty.call(store.staff, c); // 대표 관리자
  const isBoss = (c) => own1(c) && !!store.staff[c].boss && !!store.staff[c].use; // 관리자 권한을 받은 직원. 자기 코드와 비밀번호를 그대로 쓴다
  const check = (code, pw) => {
    const f = store.fails[code];
    if (f && f.n >= 5 && now - f.at < 10 * 60000) return '비밀번호를 5번 틀려 10분 동안 잠겼습니다';
    const who = isAdmin(code) ? store.admin : Object.prototype.hasOwnProperty.call(store.staff, code) ? store.staff[code] : null;
    if (who && who.hash === hash(who.salt, String(pw))) { delete store.fails[code]; return ''; }
    if (who) store.fails[code] = { n: f && now - f.at < 10 * 60000 ? f.n + 1 : 1, at: now };
    return '코드나 비밀번호가 다릅니다';
  };
  const a = req.action;
  if (a === 'state') return { ok: true, ready: !!store.admin };
  if (a === 'setup') {
    if (store.admin) return bad('관리자 비밀번호가 이미 있습니다');
    if (String(req.pw || '').length < 8) return bad('관리자 비밀번호는 8자 이상이어야 합니다');
    store.admin = make(String(req.pw)); log('관리자', '관리자 비밀번호를 만들었습니다');
    return { ok: true };
  }
  if (a === 'login') {
    const code = String(req.code || '').trim(), no = check(code, req.pw);
    if (no) return bad(no);
    if (!isAdmin(code) && !store.staff[code].use) return bad('관리자가 사용을 막아 둔 코드입니다');
    for (const k of Object.keys(store.sessions)) if (store.sessions[k].exp < now) delete store.sessions[k];
    const tok = env.id() + env.id();
    store.sessions[tok] = req.step && (isAdmin(code) || isBoss(code)) ? { code, exp: now + HOUR / 2, step: true } : { code, exp: now + 12 * HOUR };
    log(code, req.step ? '직원관리·설정 열기' : '로그인');
    return { ok: true, tok };
  }
  // 여기부터는 로그인한 사람만
  const ses = req.tok && Object.prototype.hasOwnProperty.call(store.sessions, req.tok) ? store.sessions[req.tok] : null;
  if (!ses || ses.exp < now) return { error: '다시 로그인해 주세요', login: true };
  const code = ses.code, owner = isAdmin(code), admin = owner || isBoss(code), me = owner ? { name: '관리자', use: true, excel: true } : store.staff[code];
  if (!me || !me.use) { delete store.sessions[req.tok]; return { error: '관리자가 사용을 막아 둔 코드입니다', login: true }; }
  if (a === 'me') return { ok: true, code, name: me.name, admin, boss: admin && !owner, excel: admin || !!me.excel, noDel: !admin && !!me.noDel, paper: admin || !!me.paper, paperAll: admin || me.paper === 'all', callsAll: admin || !!me.calls, rankRun: admin || me.rankRun !== false, rankSee: admin || me.rankSee !== false, scan: admin || !!(me.scan && me.paper), work: true, people: [{ code: '관리자', name: '관리자' }].concat(Object.keys(store.staff).filter((c) => store.staff[c].use).sort().map((c) => ({ code: c, name: store.staff[c].name }))), waiting: admin ? store.requests.filter((r) => r.state === '대기').length : 0 };
  if (a === 'logout') { delete store.sessions[req.tok]; return { ok: true }; }
  if (a === 'mail') return { ok: true, mail: { subject: String(req.subject || '').slice(0, 200), html: String(req.html || '') } };
  if (a === 'excel') { // 엑셀 저장. 비밀번호를 다시 확인하고, 권한이나 승인이 있을 때만 허락한다
    const no = check(code, req.pw), what = String(req.what || '').slice(0, 100), rows = Number(req.rows) || 0;
    if (no) return bad(no);
    if (!me.excel && !admin) {
      const mine = store.requests.filter((r) => r.code === code && r.what === what);
      const ok = mine.find((r) => r.state === '승인' && now - r.decided < 24 * HOUR && rows <= r.rows);
      if (!ok) {
        if (mine.some((r) => r.state === '대기' && r.rows >= rows)) return { ok: true, need: true, asked: true };
        store.requests.unshift({ id: env.id(), code, name: me.name, what, rows, at: now, state: '대기' });
        store.requests.length = Math.min(store.requests.length, 50);
        return { ok: true, need: true, mail: { subject: `[엑셀 승인 요청] ${me.name} · ${what} ${rows}건`, html: '<p>세븐매물관리프로그램의 직원관리 화면에서 승인하거나 거절해 주세요.</p>' } };
      }
      ok.state = '사용함';
    }
    log(code, `엑셀 저장: ${what} ${rows}건`);
    return { ok: true, name: me.name, code };
  }
  if (a === 'password') {
    const no = check(code, req.old), pw = String(req.pw || '');
    if (no) return bad(no);
    if (pw.length < (admin ? 8 : 6)) return bad(`새 비밀번호는 ${admin ? 8 : 6}자 이상이어야 합니다`);
    if (owner) store.admin = make(pw); else Object.assign(me, make(pw));
    for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === code && k !== req.tok) delete store.sessions[k];
    log(code, '비밀번호를 바꿨습니다');
    return { ok: true };
  }
  /* 할 일, 근태, 매출 기록. 시각은 이 함수가 정하고(한국 시간), 직접 넣은 시각에는 h를 남긴다.
     work: { on, since, cfg: { 달: 기준 }, days: { 날짜: { 코드: { ev: [{ k, t, h }], n } } }, deals: { 기기: [{ id, c, d, s, at }] }, grades: { 달: { 코드: { s, r, g } } } } */
  if (/^work/.test(a)) {
    const W = store.work = Object.assign({ on: false, since: '', cfg: {}, days: {}, deals: {}, grades: {} }, store.work), kst = new Date(now + 9 * HOUR).toISOString(), day = kst.slice(0, 10), hm = kst.slice(11, 16), own = Object.prototype.hasOwnProperty;
    const T = /^([01]\d|2[0-9]):[0-5]\d$/, isDay = (d) => /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(d), int = (v, max) => Math.max(0, Math.min(max, Math.round(Number(v) || 0)));
    // 출근 → 퇴근의 순서가 맞는지
    const wrong = (ev) => {
      let st = '', t = '';
      if (ev.some((e) => e.k === '휴가')) return ev.length > 1 ? '휴가인 날에는 다른 기록을 함께 둘 수 없습니다' : '';
      for (const e of ev) {
        if (e.t < t) return '시각의 순서가 맞지 않습니다'; t = e.t;
        if (e.k === '출근' || e.k === '재택근무') { if (st === 'in' || st === 'site') return '이미 근무 중입니다'; st = 'in'; }
        else if (e.k === '현장출근') { if (st === 'site') return '이미 현장에 있습니다'; st = 'site'; }
        else if (e.k === '현장퇴근') { if (st !== 'site' && st !== 'in') return '출근이나 현장출근 기록이 먼저 있어야 합니다'; st = 'back'; }
        else if (e.k === '퇴근') { if (st !== 'in' && st !== 'back') return st === 'site' ? '현장퇴근을 먼저 눌러 주세요' : '출근 기록이 먼저 있어야 합니다'; st = ''; }
        else return '알 수 없는 기록입니다';
      }
      return '';
    };
    const row = (d, c) => { const x = W.days[d] = W.days[d] || {}; return own.call(x, c) ? x[c] : (x[c] = { ev: [], n: {} }); };
    const mine = (c) => { const o = {}; for (const d of Object.keys(W.days)) if (own.call(W.days[d], c)) o[d] = W.days[d][c]; return o; };
    const step = admin && ses.step, head = { ok: true, on: W.on, since: W.since, day, now: hm };
    if (a === 'work') {
      const cfg = {}, grades = {}, deals = {};
      for (const k of Object.keys(W.cfg)) { const g = W.cfg[k].goals || {}; cfg[k] = Object.assign({}, W.cfg[k], { goals: Object.assign({ '*': g['*'] || {} }, own.call(g, code) ? { [code]: g[code] } : {}) }); }
      for (const k of Object.keys(W.grades)) if (own.call(W.grades[k], code)) grades[k] = W.grades[k][code];
      for (const k of Object.keys(W.deals)) deals[k] = W.deals[k].filter((x) => x.c === code);
      return Object.assign(head, { cfg, days: mine(code), deals, grades, at: owner ? 0 : me.at || 0 });
    }
    if (a === 'workDeals') { // 이 PC의 계약 매출. 직원은 자기 것만 바꿀 수 있다
      if (!W.on) return { ok: true, off: true };
      const dev = String(req.device || 'pc').replace(/[^\w-]/g, '').slice(0, 64) || 'pc', old = W.deals[dev] || [], was = {};
      if (!own.call(W.deals, dev) && Object.keys(W.deals).length >= 30) return bad('기록할 수 있는 PC는 30대까지입니다');
      for (const x of old) was[x.id] = x;
      const list = (Array.isArray(req.deals) ? req.deals : []).slice(0, 5000).filter((x) => x && /^[\w-]{1,80}$/.test(x.id) && isDay(x.d) && (admin ? isAdmin(x.c) || own.call(store.staff, x.c) || (was[x.id] || {}).c === x.c : x.c === code))
        .map((x) => { const y = { id: String(x.id), c: String(x.c), d: x.d, s: int(x.s, 1e13) }, o = was[y.id]; return Object.assign(y, { at: o && o.c === y.c && o.d === y.d && o.s === y.s ? o.at : now }); });
      W.deals[dev] = admin ? list : old.filter((x) => x.c !== code).concat(list);
      return { ok: true };
    }
    if (a === 'workMark' || a === 'workCount') {
      if (!W.on) return bad('관리자가 직원관리에서 할 일과 근태 기록을 켜야 합니다');
      if (a === 'workCount') { const r = row(day, code); for (const k of ['list', 'visit']) if (req[k] !== undefined) r.n = Object.assign({}, r.n, { [k]: int(req[k], 999) }); return { ok: true, day, row: r }; }
      const hand = !!req.t, k = String(req.k || ''); let d = day, t = hand ? String(req.t) : hm;
      if (hand && (!T.test(t) || t > hm)) return bad('지금보다 앞선 시각을 넣어 주세요');
      if (k === '휴가') return bad('휴가는 관리자가 넣습니다');
      if (/^현장/.test(k)) return bad('현장출근과 현장퇴근은 휴대폰에서 사진을 찍어야 합니다. 관리자 서버를 연결하면 쓸 수 있습니다');
      if (!hand && /퇴근$/.test(k) && hm < '06:00' && !(mine(code)[day] || { ev: [] }).ev.length) { // 자정을 넘겨 일했으면 전날에 적는다
        const y = new Date(now + 9 * HOUR - 24 * HOUR).toISOString().slice(0, 10), last = ((mine(code)[y] || { ev: [] }).ev.slice(-1)[0] || {}).k;
        if (last && last !== '퇴근' && last !== '휴가') { d = y; t = `${24 + Number(hm.slice(0, 2))}${hm.slice(2)}`; }
      }
      const old = (mine(code)[d] || { ev: [] }).ev, e = Object.assign({ k, t }, hand ? { h: 1 } : {}), i = old.filter((x) => x.t <= t).length, ev = old.slice(0, i).concat([e], old.slice(i)), no = ev.length > 20 ? '하루에 20번까지 기록할 수 있습니다' : wrong(ev);
      if (no) return bad(no);
      const r = row(d, code); r.ev = ev; if (hand) log(code, `${d} ${k} ${t} 직접 입력`);
      return { ok: true, day: d, row: r };
    }
    if (!step) return admin ? { error: '관리자 비밀번호를 다시 확인해 주세요', step: true } : bad('관리자만 할 수 있습니다');
    if (a === 'workAll') return Object.assign(head, { cfg: W.cfg, days: W.days, deals: W.deals, grades: W.grades, people: [{ code: '관리자', name: '관리자', use: true, at: 0 }].concat(Object.keys(store.staff).sort().map((c) => ({ code: c, name: store.staff[c].name, use: store.staff[c].use, at: store.staff[c].at || 0 }))) });
    if (a === 'workSet') {
      if (req.on !== undefined) { W.on = !!req.on; if (W.on && !W.since) W.since = day; log(code, `할 일과 근태 기록 ${W.on ? '켜기' : '끄기'}`); }
      if (req.cfg) { const text = JSON.stringify(req.cfg); if (text.length > 60000 || typeof req.cfg !== 'object') return bad('설정이 너무 깁니다'); W.cfg[day.slice(0, 7)] = JSON.parse(text); log(code, '목표와 점수 기준을 바꿨습니다'); }
      return { ok: true };
    }
    if (a === 'workFix') {
      const c = String(req.code || ''), d = String(req.day || ''), ev = (Array.isArray(req.ev) ? req.ev : []).slice(0, 20).map((e) => Object.assign({ k: String(e.k), t: String(e.t) }, e.h ? { h: 1 } : {}, ((x) => (x ? { ph: x.ph } : {}))((((W.days[d] || {})[c] || {}).ev || []).find((o) => o.k === String(e.k) && o.t === String(e.t) && o.ph)))).sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : 0));
      if (!(isAdmin(c) || own.call(store.staff, c)) || !isDay(d) || d > day) return bad('직원과 날짜를 확인해 주세요');
      if (ev.some((e) => !T.test(e.t))) return bad('시각을 09:00처럼 넣어 주세요');
      const no = wrong(ev); if (no) return bad(no);
      W.days[d] = W.days[d] || {}; W.days[d][c] = { ev, n: { list: int((req.n || {}).list, 999), visit: int((req.n || {}).visit, 999) } };
      log(code, `${c} ${d} 기록 수정`); return { ok: true };
    }
    if (a === 'workGrades') {
      const ym = String(req.ym || ''), g = {}; if (!/^20\d\d-\d\d$/.test(ym)) return bad('달을 확인해 주세요');
      for (const c of Object.keys(req.g || {}).slice(0, 200)) { const x = req.g[c]; if (isAdmin(c) || own.call(store.staff, c)) g[c] = { s: Number(x.s) || 0, r: Number(x.r) || 0, g: int(x.g, 5) }; }
      W.grades[ym] = g; return { ok: true };
    }
    if (a === 'workWipe') { store.work = { on: false, since: '', cfg: W.cfg, days: {}, deals: {}, grades: {} }; log(code, '근태, 할 일, 매출 기록을 모두 지웠습니다'); return { ok: true }; }
    return bad('알 수 없는 요청');
  }
  // 여기부터는 관리자만. 로그인과 별도로 비밀번호를 다시 확인한 30분짜리 열쇠가 있어야 한다
  if (!admin) return bad('관리자만 할 수 있습니다');
  if (!ses.step) return { error: '관리자 비밀번호를 다시 확인해 주세요', step: true };
  if (a === 'staff') return { ok: true, staff: Object.keys(store.staff).sort().map((c) => ({ code: c, name: store.staff[c].name, use: store.staff[c].use, excel: store.staff[c].excel, noDel: !!store.staff[c].noDel, boss: !!store.staff[c].boss, calls: !!store.staff[c].calls, rankRun: store.staff[c].rankRun !== false, rankSee: store.staff[c].rankSee !== false, scan: !!store.staff[c].scan, bank: store.staff[c].bank || {}, paper: store.staff[c].paper ?? null, docs: store.staff[c].docs || [], job: store.staff[c].job || '', need: store.staff[c].docs || [] })), requests: store.requests, logs: store.logs };
  if (a === 'staffSave') {
    const c = String(req.code || '').trim(), old = Object.prototype.hasOwnProperty.call(store.staff, c) ? store.staff[c] : null, pw = String(req.pw || '');
    if (!/^[A-Za-z0-9가-힣_-]{2,20}$/.test(c) || isAdmin(c)) return bad('직원 코드는 한글, 영문, 숫자 2~20자로 정해 주세요');
    if (req.isNew && old) return bad('이미 있는 직원 코드입니다');
    if (!req.isNew && !old) return bad('없는 직원 코드입니다');
    const was = !!(old && old.boss), up = req.boss === undefined ? was : !!req.boss;
    if (!owner && (was || up)) return bad('관리자 권한이 있는 직원은 대표 관리자만 바꿀 수 있습니다');
    if ((!old || pw) && pw.length < (up ? 8 : 6)) return bad(up ? '관리자 권한이 있는 직원의 비밀번호는 8자 이상이어야 합니다' : '직원 비밀번호는 6자 이상이어야 합니다');
    const docs = Array.isArray(req.docs) ? { docs: ['info', 'prog'].filter((k) => req.docs.includes(k)), job: ['free', 'work'].includes(req.job) ? req.job : '' } : {}; // 휴대폰에서 받을 서약서와 계약 형태
    if (docs.docs?.length && !docs.job) return bad('서약서를 받으려면 계약 형태를 골라 주세요');
    const bank = req.bank && typeof req.bank === 'object' ? { bank: Object.fromEntries(['b', 'n', 'h'].map((k) => [k, String(req.bank[k] || '').trim().slice(0, 30)])) } : {}; // 지급 계좌
    if (bank.bank?.n && !/^[\d -]{6,30}$/.test(bank.bank.n)) return bad('계좌번호는 숫자와 - 로 넣어 주세요');
    store.staff[c] = Object.assign({ at: now }, old, docs, pw ? make(pw) : {}, { name: String(req.name || c).slice(0, 30), use: !!req.use, excel: !!req.excel, boss: up }, req.noDel === undefined ? {} : { noDel: !!req.noDel }, req.calls === undefined ? {} : { calls: !!req.calls }, req.rankRun === undefined ? {} : { rankRun: !!req.rankRun }, req.rankSee === undefined ? {} : { rankSee: !!req.rankSee }, req.scan === undefined ? {} : { scan: !!req.scan }, bank, req.paper == null ? {} : { paper: req.paper === 'all' ? 'all' : !!req.paper });
    if (pw || !req.use || was !== up) for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === c) delete store.sessions[k];
    if (pw) delete store.fails[c];
    log(code, `직원 ${c} ${old ? '수정' : '추가'} (사용 ${req.use ? '가능' : '막음'}, 엑셀 ${req.excel ? '바로 저장' : '승인 필요'}, 삭제 ${store.staff[c].noDel ? '못 함' : '가능'}, 다른 직원 통화 ${up || store.staff[c].calls ? '보기' : '못 봄'}, 순위체크 ${up || store.staff[c].rankRun !== false ? '하기' : '못 함'}, 순위 결과 ${up || store.staff[c].rankSee !== false ? '보기' : '못 봄'}, 계약서 ${up ? '모두' : store.staff[c].paper === 'all' ? '회사 전체 보기' : store.staff[c].paper ? '본인 것만' : '못 함'}, 계약서 사본 ${up || store.staff[c].scan ? '보기' : '못 봄'}${up ? ', 관리자 권한' : ''})`);
    return { ok: true };
  }
  if (a === 'staffDelete') {
    if (!owner && own1(req.code) && store.staff[req.code].boss) return bad('관리자 권한이 있는 직원은 대표 관리자만 지울 수 있습니다');
    delete store.staff[req.code];
    for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === req.code) delete store.sessions[k];
    store.requests = store.requests.filter((r) => r.code !== req.code);
    log(code, `직원 ${req.code} 삭제`);
    return { ok: true };
  }
  if (a === 'decide') {
    const r = store.requests.find((x) => x.id === req.id && x.state === '대기');
    if (!r) return bad('이미 처리한 요청입니다');
    r.state = req.ok ? '승인' : '거절'; r.decided = now;
    log(code, `${r.name} 엑셀 요청 ${r.state}: ${r.what} ${r.rows}건`);
    return { ok: true };
  }
  return bad('알 수 없는 요청');
};

// 관리자의 구글 계정에 붙여 넣을 코드. 메일은 항상 그 계정 본인에게만 간다.
globalThis.serverScript = token => `// 세븐매물관리프로그램 관리자 서버
const TOKEN = '${token}';
const officeHandle = ${officeHandle.toString()};

function doPost(e) {
  const out = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out({ error: '잘못된 요청' }); }
  if (!d || d.token !== TOKEN) return out({ error: '연결 코드가 다릅니다' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return out({ error: '잠시 뒤 다시 해 주세요' });
  try {
    const P = PropertiesService.getScriptProperties(), all = P.getProperties();
    let text = '';
    for (let i = 0; all['s' + i] !== undefined; i++) text += all['s' + i];
    const store = text ? JSON.parse(text) : {};
    const r = officeHandle(store, d, { now: Date.now(), id: () => Utilities.getUuid().replace(/-/g, '') });
    const now = JSON.stringify(store);
    if (now !== text) { // 한 칸에 9KB까지만 들어가므로 나눠 담는다
      const parts = {}, n = Math.ceil(now.length / 2500);
      for (let i = 0; i < n; i++) parts['s' + i] = now.slice(i * 2500, i * 2500 + 2500);
      P.setProperties(parts);
      for (let i = n; all['s' + i] !== undefined; i++) P.deleteProperty('s' + i);
    }
    if (r.mail) { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), r.mail.subject, '이 메일은 HTML로 볼 수 있습니다.', { htmlBody: r.mail.html }); delete r.mail; }
    return out(r);
  } finally { lock.releaseLock(); }
}
`;
