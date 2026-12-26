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
  const isAdmin = (code) => code === '관리자';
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
    store.sessions[tok] = req.step && isAdmin(code) ? { code, exp: now + HOUR / 2, step: true } : { code, exp: now + 12 * HOUR };
    log(code, req.step ? '직원·설정 열기' : '로그인');
    return { ok: true, tok };
  }
  // 여기부터는 로그인한 사람만
  const ses = req.tok && Object.prototype.hasOwnProperty.call(store.sessions, req.tok) ? store.sessions[req.tok] : null;
  if (!ses || ses.exp < now) return { error: '다시 로그인해 주세요', login: true };
  const code = ses.code, admin = isAdmin(code), me = admin ? { name: '관리자', use: true, excel: true } : store.staff[code];
  if (!me || !me.use) { delete store.sessions[req.tok]; return { error: '관리자가 사용을 막아 둔 코드입니다', login: true }; }
  if (a === 'me') return { ok: true, code, name: me.name, admin, excel: !!me.excel, waiting: admin ? store.requests.filter((r) => r.state === '대기').length : 0 };
  if (a === 'logout') { delete store.sessions[req.tok]; return { ok: true }; }
  if (a === 'mail') return { ok: true, mail: { subject: String(req.subject || '').slice(0, 200), html: String(req.html || '') } };
  if (a === 'excel') { // 엑셀 저장. 비밀번호를 다시 확인하고, 권한이나 승인이 있을 때만 허락한다
    const no = check(code, req.pw), what = String(req.what || '').slice(0, 100), rows = Number(req.rows) || 0;
    if (no) return bad(no);
    if (!me.excel) {
      const mine = store.requests.filter((r) => r.code === code && r.what === what);
      const ok = mine.find((r) => r.state === '승인' && now - r.decided < 24 * HOUR && rows <= r.rows);
      if (!ok) {
        if (mine.some((r) => r.state === '대기' && r.rows >= rows)) return { ok: true, need: true, asked: true };
        store.requests.unshift({ id: env.id(), code, name: me.name, what, rows, at: now, state: '대기' });
        store.requests.length = Math.min(store.requests.length, 50);
        return { ok: true, need: true, mail: { subject: `[엑셀 승인 요청] ${me.name} · ${what} ${rows}건`, html: '<p>세븐매물관리프로그램의 직원·설정 화면에서 승인하거나 거절해 주세요.</p>' } };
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
    if (admin) store.admin = make(pw); else Object.assign(me, make(pw));
    for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === code && k !== req.tok) delete store.sessions[k];
    log(code, '비밀번호를 바꿨습니다');
    return { ok: true };
  }
  // 여기부터는 관리자만. 로그인과 별도로 비밀번호를 다시 확인한 30분짜리 열쇠가 있어야 한다
  if (!admin) return bad('관리자만 할 수 있습니다');
  if (!ses.step) return { error: '관리자 비밀번호를 다시 확인해 주세요', step: true };
  if (a === 'staff') return { ok: true, staff: Object.keys(store.staff).sort().map((c) => ({ code: c, name: store.staff[c].name, use: store.staff[c].use, excel: store.staff[c].excel })), requests: store.requests, logs: store.logs };
  if (a === 'staffSave') {
    const c = String(req.code || '').trim(), old = Object.prototype.hasOwnProperty.call(store.staff, c) ? store.staff[c] : null, pw = String(req.pw || '');
    if (!/^[A-Za-z0-9가-힣_-]{2,20}$/.test(c) || isAdmin(c)) return bad('직원 코드는 한글, 영문, 숫자 2~20자로 정해 주세요');
    if (req.isNew && old) return bad('이미 있는 직원 코드입니다');
    if (!req.isNew && !old) return bad('없는 직원 코드입니다');
    if ((!old || pw) && pw.length < 6) return bad('직원 비밀번호는 6자 이상이어야 합니다');
    store.staff[c] = Object.assign({}, old, pw ? make(pw) : {}, { name: String(req.name || c).slice(0, 30), use: !!req.use, excel: !!req.excel });
    if (pw || !req.use) for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === c) delete store.sessions[k];
    if (pw) delete store.fails[c];
    log('관리자', `직원 ${c} ${old ? '수정' : '추가'} (사용 ${req.use ? '가능' : '막음'}, 엑셀 ${req.excel ? '바로 저장' : '승인 필요'})`);
    return { ok: true };
  }
  if (a === 'staffDelete') {
    delete store.staff[req.code];
    for (const k of Object.keys(store.sessions)) if (store.sessions[k].code === req.code) delete store.sessions[k];
    store.requests = store.requests.filter((r) => r.code !== req.code);
    log('관리자', `직원 ${req.code} 삭제`);
    return { ok: true };
  }
  if (a === 'decide') {
    const r = store.requests.find((x) => x.id === req.id && x.state === '대기');
    if (!r) return bad('이미 처리한 요청입니다');
    r.state = req.ok ? '승인' : '거절'; r.decided = now;
    log('관리자', `${r.name} 엑셀 요청 ${r.state}: ${r.what} ${r.rows}건`);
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
