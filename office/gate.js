// 로그인, 관리자 서버 연결, 승인받은 엑셀 저장. 순위체크 패널과 중개업 프로그램이 같이 쓴다.
globalThis.Gate = (() => {
  const LIVE = !!globalThis.chrome?.runtime?.id, mem = {};
  const get = async k => (LIVE ? (await chrome.storage.local.get(k))[k] : mem[k]);
  const set = (k, v) => (LIVE ? chrome.storage.local.set({ [k]: v }) : void (mem[k] = structuredClone(v)));
  const drop = async k => { if (LIVE) await chrome.storage.local.remove(k); else delete mem[k]; };
  const ses = LIVE ? { get: async () => (await chrome.storage.session.get('tok')).tok, set: tok => chrome.storage.session.set({ tok }) } : { get: async () => mem.tok, set: async t => { mem.tok = t; } };
  const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  const URL_RX = /^https:\/\/[\w.-]+(:\d+)?\/\S+$/;
  let me = null, box = null, step = ''; // step: 직원·설정을 여는 동안만 메모리에 두는 관리자 열쇠
  const ADMIN = ['wipe', 'wipeSet', 'officeDemo', 'bizPut', 'bizOff', 'boltaGet', 'boltaSet', 'boltaOff', 'boltaIssue', 'boltaState', 'boltaCancel', 'staff', 'staffSave', 'staffDelete', 'decide', 'offices', 'office', 'officeCopy', 'officeUse', 'officeDelete', 'ledgerKeys', 'workAll', 'workSet', 'workFix', 'workGrades', 'workWipe', 'shareSet', 'bookSet', 'driveLink', 'driveCut', 'pledgeDel'];

  /* 관리자 확인은 30분 동안만 유효하다. 지났으면 비밀번호를 다시 받아 이어서 한다.
     창 안에서 부른 일이면 form이 그 창에 비밀번호 칸을 보이고, 아니면 확인 창을 띄운다 */
  let asking = null;
  async function call(action, data = {}) {
    const r = await send(action, data); if (!ADMIN.includes(action) || !r.error || !(r.step || r.login)) return r;
    if (!asking && document.querySelector('dialog[open]')) return { error: '관리자 확인이 필요합니다. 비밀번호를 넣어 주세요', step: true };
    asking ||= unlock().finally(() => { asking = null; }); return await asking ? send(action, data) : { error: '관리자 확인을 하지 않아 바꾸지 않았습니다' };
  }
  async function send(action, data) {
    const conn = await get('conn'), req = { ...data, action, tok: ADMIN.includes(action) ? step : data.tok || await ses.get() };
    if (conn) {
      try { return await (await fetch(conn.url, { method: 'POST', body: JSON.stringify({ ...req, token: conn.token }) })).json(); }
      catch { return { error: '관리자 서버에 연결하지 못했습니다. 인터넷과 서버 주소를 확인해 주세요' }; }
    }
    return navigator.locks.request('office', async () => { // 서버가 없으면 이 PC 안에서 처리한다
      const store = (await get('office')) || {}, r = officeHandle(store, req, { now: Date.now(), id });
      await set('office', store);
      if (r.mail) { delete r.mail; if (action === 'mail') return { error: '메일을 보내려면 관리자 서버를 연결해 주세요' }; }
      return r;
    });
  }
  // 로그인한 뒤에 관리자가 바꾼 것(드라이브 연결, 권한)을 다시 읽는다
  async function refresh() { const r = await call('me'); if (r.ok && me) for (const k of ['drive', 'driveAt', 'driveReady', 'mobile', 'noDel', 'paper', 'paperAll', 'callsAll', 'rankRun', 'rankSee', 'scan', 'rankShare', 'maps', 'deals', 'biz', 'excel', 'admin', 'boss', 'dev', 'demo', 'wipe']) me[k] = r[k]; return r; }
  function dialog(html) {
    box ||= document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'gate' }));
    box.innerHTML = html;
    if (!box.open) box.showModal();
    return s => box.querySelector(s);
  }
  // 창의 확인을 누를 때까지 기다린다. work가 오류 글자를 돌려주면 그대로 두고 알려준다.
  const form = (html, work, cancel, yes = '확인') => new Promise(done => {
    const $ = dialog(`<form>${html}<p class="err" role="alert"></p><div class="acts"><button class="main">${yes}</button>${cancel ? `<button type="button" class="no">${cancel === true ? '취소' : cancel}</button>` : ''}</div></form>`);
    box.oncancel = e => { e.preventDefault(); if (cancel) end(null); };
    const end = v => { box.close(); done(v); };
    if (cancel) $('.no').onclick = () => end(null);
    $('form').onsubmit = async e => {
      e.preventDefault(); const b = $('.main'); b.disabled = true; $('.err').textContent = '';
      const run = () => work(n => $(`[name=${n}]`)?.value ?? '').catch(x => ({ error: x.message })), again = $('.again');
      let r = again ? await prove(again.querySelector('input').value) : null; if (again && !r.error) again.remove(); if (!r?.error) r = await run();
      if (r?.error && r.step && !$('.again')) { $('.err').insertAdjacentHTML('beforebegin', `<label class="again">${me?.boss ? '내' : '관리자'} 비밀번호<input type="password" autocomplete="off" required></label>`); $('.again input').focus(); }
      b.disabled = false;
      if (r?.error) $('.err').textContent = r.error + '.'; else end(r);
    };
    const link = $('.link'); if (link) link.onclick = () => { box.close(); connect().then(() => location.reload()); };
  });
  const connect = () => form('<h2>관리자 서버 연결</h2><p>관리자에게 받은 연결 코드를 붙여 넣으세요.</p><p>관리자가 자료 보관에 동의한 업소는 이 PC의 물건, 고객, 계약 사본도 주식회사 세븐텔비즈 서버에 저장됩니다.</p><label>연결 코드<input name="c" autocomplete="off" required></label>', async v => {
    let c; try { c = JSON.parse(atob(v('c').trim())); } catch { return { error: '연결 코드가 올바르지 않습니다' }; }
    const r = await useServer(c.url, c.token); if (r.ok) await set('consentMore', !!c.more); return r;
  }, true);
  /* 연결 창에 미리 넣는 서버 주소. 한 번 연결하면 그 주소를 기억해 대신 넣는다. */
  const SERVER = 'https://jh1.nice314.com/office.php';
  // 도메인만 넣어도 https:// 와 office.php 를 붙인다
  function address(u) {
    u = String(u || '').trim().replace(/^http:\/\//i, 'https://');
    if (u && !/^https:\/\//i.test(u)) u = 'https://' + u;
    return /^https:\/\/[^/?#]+\/?$/i.test(u) ? u.replace(/\/$/, '') + '/office.php' : u;
  }
  async function useServer(url, token) {
    url = address(url);
    if (!token) return { error: '먼저 ‘서버 파일 저장’으로 office.php를 받아 서버에 올려 주세요' };
    if (!URL_RX.test(url) || !/^\w{20,80}$/.test(token)) return { error: '서버 주소는 https:// 로 시작하고 office.php 까지 들어가야 합니다' };
    if (LIVE && !await chrome.permissions.request({ origins: [new URL(url).origin + '/*'] })) return { error: '이 주소에 접속하도록 허용해야 합니다' };
    const old = await get('conn');
    await set('conn', { url, token });
    const r = await call('state');
    if (!r.ok) { await set('conn', old || null); return { error: r.error || '서버가 답하지 않습니다' }; }
    await set('serverUrl', url); await ses.set('');
    return { ok: true };
  }
  /* 여러 업소가 함께 쓰는 서버에 이 업소를 연결한다. 업소마다 자기 암호(serverToken)가 있어 서로 볼 수 없고,
     서버가 사용자 시트의 승인을 확인한다. 주소는 넣지 않는다. */
  const CONSENT = '<ul class="help"><li><b>저장하는 자료:</b> 물건(사진은 작은 사진만. 큰 사진은 관리자가 연결한 구글 드라이브에 저장. 의뢰인 이름과 전화, 의뢰 기록 포함), 고객(이름, 전화번호, 상담 내용), 계약(당사자와 대리인 정보, 금액, 특약), 저장한 특약, 네이버에서 마지막으로 읽은 매물 목록, 사무소 정보, 직원 코드와 사용 기록. 관리자가 켜면 직원의 출퇴근 시각, 휴대폰으로 찍은 현장출퇴근 사진, 할 일 건수, 매출 금액과 점수, 직원이 휴대폰에서 서명한 서약서, 알림을 받을 관리자 휴대폰의 알림 주소도 저장합니다. 관리자가 ‘통화와 고객 함께 쓰기’를 켜면 통화 기록(이름, 전화번호, 통화 내용)도 저장합니다.</li><li><b>지도와 주소 검색:</b> 지도를 보거나 소재지를 검색하면 그 주소를 네이버와 카카오에 묻습니다.</li><li><b>볼 수 있는 사람:</b> 이 프로그램의 개발자인 주식회사 세븐텔비즈. 다른 중개업소는 볼 수 없습니다. 관리자가 ‘물건 함께 보기’를 켜면 이 사무소의 직원들도 물건(의뢰인 이름과 전화, 의뢰 기록 포함)을 봅니다. ‘통화와 고객 함께 쓰기’를 켜면 통화 기록과 고객 정보도 봅니다. 이 사무소의 관리자와, 관리자가 ‘회사 전체 계약서 보기’를 준 직원은 직원들의 계약을 봅니다.</li><li><b>쓰는 목적:</b> 자료 보관과 프로그램 지원</li><li><b>그만두기:</b> 설정에서 언제든 동의를 거둘 수 있고, 그때 서버의 물건, 고객, 계약 사본과 통화 기록을 모두 지웁니다.</li></ul><label class="inline"><input type="checkbox" name="agree" required> 위 내용에 동의하며, 고객에게 개인정보 처리위탁 사실을 알리겠습니다.</label>';
  const device = async () => ((await get('n2mUsage')) || {}).deviceId || '';
  async function join() {
    let token = await get('serverToken'); if (!token) { token = id() + id(); await set('serverToken', token); }
    if (!await chrome.permissions.request({ origins: [new URL(SERVER).origin + '/*'] })) return { error: '서버에 접속하도록 허용해야 합니다' };
    const old = await get('conn'), u = (await get('n2mUsage')) || {};
    await set('conn', { url: SERVER, token });
    const r = await call('join', { email: u.email, device: u.deviceId, consent: true });
    if (!r.ok) { await set('conn', old || null); return { error: r.login || /연결 코드/.test(r.error) ? '서버가 아직 준비되지 않았습니다. 프로그램 관리자에게 문의해 주세요' : r.error || '서버가 답하지 않습니다' }; }
    await set('serverUrl', SERVER); await set('consentMore', true); await set('copyDirty', Date.now()); await ses.set('');
    return { ok: true };
  }
  const joinForm = (title, cancel, more = '') => form(`<h2>${title}</h2><p>연결하면 여러 PC에서 직원 코드를 쓰고, 승인 요청과 순위 결과를 등록한 이메일로 받습니다. 아래 자료는 서버에 저장됩니다.</p>${CONSENT}${more}`, join, cancel);
  async function consent(ok) { const r = await call('consent', { ok }); if (r.ok) { await set('consentMore', !!ok); await set('copyDirty', ok ? Date.now() : null); if (me) me.consent = ok; } return r; }
  /* 동의한 업소의 물건, 고객, 계약 사본을 서버에 둔다. 바뀐 것이 있을 때만 압축해서 보낸다. */
  async function pushCopy(data) {
    if (!LIVE || !me?.consent) return;
    const dirty = await get('copyDirty'); if (!dirty || Date.now() - dirty < 15000) return;
    await navigator.locks.request('copy', { ifAvailable: true }, async l => {
      if (!l) return;
      const z = new Uint8Array(await new Response(new Blob([JSON.stringify(await data())]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
      let b = ''; for (let i = 0; i < z.length; i += 32768) b += String.fromCharCode(...z.subarray(i, i + 32768));
      const r = await call('copy', { device: await device(), gz: btoa(b) });
      if (r.consent === false) me.consent = false;
      if (r.ok && await get('copyDirty') === dirty) await set('copyDirty', null);
      await set('copyNote', r.ok ? { at: Date.now() } : { error: r.error });
    });
  }
  /* 처음 한 번 이메일을 등록하고 관리자 승인을 받는다. 다른 세븐프로그램과 같은 사용자 시트(중개프로그램_extension)를 쓴다.
     시트에 프로그램명 ‘중개업 프로그램’으로 한 줄이 생기고, 승인 칸에 1을 적으면 쓸 수 있다. */
  async function licensed() {
    if (!LIVE) return;
    const ask = m => chrome.runtime.sendMessage(m).catch(() => null), user = async () => (await get('n2mUsage')) || {};
    for (;;) {
      if (!(await user()).email) {
        await form('<h2>처음 1회 사용자 등록</h2><label>이메일<input name="e" type="email" required autocomplete="email" placeholder="name@example.com"></label><p>등록한 뒤 관리자가 승인하면 사용할 수 있습니다.</p><p>사용자 확인을 위해 이메일, IP 주소, 기기 ID, 처음 사용일, 사용일수, 브라우저 정보가 관리자에게 전송됩니다. 하루에 처음 쓸 때 한 번 보냅니다.</p>', async v => {
          const email = v('e').trim();
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: '이메일 주소를 확인해 주세요' };
          return (await ask({ type: 'N2M_REGISTER', email })) || { error: '확장 프로그램을 새로고침한 뒤 다시 해 주세요' };
        });
        continue;
      }
      const s = await ask({ type: 'N2M_CHECK' });
      if (s && !s.error && !s.blocked) { ask({ type: 'N2M_REPORT' }); return; }
      const u = await user(), [h, p] = !u.checkedAt ? ['인증 서버에 연결하지 못했습니다', '인터넷 연결을 확인한 뒤 다시 확인해 주세요.'] : u.expired ? ['사용 기간이 끝났습니다', `사용 기간이 ${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.`] : u.pending ? ['관리자 승인을 기다리고 있습니다', '등록했습니다. 관리자가 승인한 뒤 확인을 누르면 사용할 수 있습니다.'] : u.pcs ? ['사용할 수 있는 PC 수를 넘었습니다', `관리자가 허용한 PC ${u.pcs}대를 이미 쓰고 있습니다. PC를 바꾸려면 관리자에게 문의해 주세요.`] : ['사용이 중지된 기기입니다', '관리자에게 문의해 주세요.'];
      if (await form(`<h2>${h}</h2><p>${p}</p><p>이메일: ${RankCore.esc(u.email)}<br>기기 ID: ${RankCore.esc(u.deviceId)}</p>`, async () => ({ ok: true }), '이메일 바꾸기') === null) await set('n2mUsage', { ...u, email: '', lastReported: '', checkedAt: 0 });
    }
  }
  async function ensure() {
    await licensed();
    const was = LIVE && await get('conn'); // 호스팅어의 임시 주소로 연결한 PC는 같은 서버의 정식 주소로 바꾼다
    if (was && /^https:\/\/giddy-darkgreen-eel-38\.hostingersite\.com\//.test(was.url)) { await set('conn', { ...was, url: SERVER }); await set('serverUrl', SERVER); }
    if (LIVE && !await get('conn') && !await get('localOnly') && !((await get('office')) || {}).admin) { // 처음 시작
      if (await joinForm('프로그램 시작하기', '이 PC에서만 사용', '<p><button type="button" class="link">직원이라면 연결 코드 넣기</button></p>') === null) await set('localOnly', true);
    }
    for (;;) {
      const r = await call('me');
      if (r.ok && r.hosted && r.admin && !r.boss && r.consent === null) { // 예전부터 서버를 쓰던 업소
        me = r; const y = await form(`<h2>자료 보관 동의</h2><p>동의하면 아래 자료를 서버에 저장합니다. 동의하지 않아도 프로그램은 그대로 쓸 수 있습니다.</p>${CONSENT}`, () => consent(true), '동의하지 않음');
        if (y === null) await consent(false);
        continue;
      }
      if (r.ok) { if (r.consent && !r.copies.includes(await device())) await set('copyDirty', 1); me = r; guard(); return me; }
      if (!r.login) { await form(`<h2>연결할 수 없습니다</h2><p>${RankCore.esc(r.error)}.</p>`, async () => ({ ok: true })); continue; }
      const st = await call('state');
      if (st.ok && !st.ready) {
        await form('<h2>관리자 비밀번호 만들기</h2><p>처음 한 번 정합니다. 잊으면 되찾을 수 없으니 따로 적어 두세요.</p><label>관리자 비밀번호 (8자 이상)<input name="p" type="password" autocomplete="new-password" required minlength="8"></label><label>한 번 더<input name="q" type="password" autocomplete="new-password" required></label><p><button type="button" class="link">직원이라면 연결 코드 넣기</button></p>', async v => {
          if (v('p') !== v('q')) return { error: '두 비밀번호가 다릅니다' };
          const a = await call('setup', { pw: v('p') }); if (a.error) return a;
          const b = await call('login', { code: '관리자', pw: v('p') }); if (b.tok) await ses.set(b.tok); return b;
        });
      } else await form('<h2>로그인</h2><p>관리자는 코드에 ‘관리자’를 넣으세요.</p><label>직원 코드<input name="c" autocomplete="username" required></label><label>비밀번호<input name="p" type="password" autocomplete="current-password" required></label><p><button type="button" class="link">연결 코드 넣기</button></p>', async v => {
        const b = await call('login', { code: v('c'), pw: v('p') }); if (b.tok) await ses.set(b.tok); return b;
      });
    }
  }
  // 직원·설정: 관리자로 로그인했어도 비밀번호를 다시 묻는다. 직원 PC에서도 관리자가 비밀번호를 넣으면 열린다.
  // 관리자 권한을 받은 직원은 자기 비밀번호로 연다
  async function prove(pw) {
    const r = await call('login', { code: me?.boss ? me.code : '관리자', pw, step: true }); if (!r.tok) return r.error ? { error: r.error } : { error: '확인하지 못했습니다' };
    if (me?.boss && !(await call('me', { tok: r.tok })).admin) return { error: '관리자 권한이 없어졌습니다. 다시 로그인해 주세요' };
    step = r.tok; return r;
  }
  async function unlock() {
    const r = await form(`<h2>관리자 확인</h2><p>직원관리, 손익관리, 설정을 열려면 ${me?.boss ? '내' : '관리자'} 비밀번호가 필요합니다.</p><label>${me?.boss ? '내' : '관리자'} 비밀번호<input name="p" type="password" autocomplete="off" required></label>${LIVE ? '' : '<p>데모 비밀번호는 demo1234입니다.</p>'}`, v => prove(v('p')), true);
    return !!r?.tok;
  }
  /* 관리자가 권한을 빼거나 사용을 막으면 서버가 그 직원의 로그인을 끊는다. 30초마다 확인해 열려 있던 화면을 가리고 로그인부터 다시 받는다.
     같은 사람이 같은 권한으로 돌아오면 쓰던 내용을 그대로 두고, 아니면 화면을 새로 연다. 인터넷이 끊긴 것만으로는 가리지 않는다. */
  let cover = null, looking = false;
  const SAME = ['code', 'admin', 'boss', 'paper', 'paperAll', 'callsAll', 'rankRun', 'rankSee', 'scan', 'excel', 'noDel'], same = r => SAME.every(k => r[k] === me[k]);
  async function watch() {
    if (!me || cover || looking) return; looking = true;
    try {
      const tok = await ses.get(), r = await call('me', { tok });
      if (await ses.get() !== tok) return; // 그사이 다른 탭에서 로그인했다. 다음에 다시 본다
      if (r.ok && r.code !== me.code) location.reload(); else if (r.login) shut();
    } finally { looking = false; }
  }
  function shut() {
    cover = document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'gate cover' }));
    cover.innerHTML = '<form><h2>다시 로그인해 주세요</h2><p>관리자가 권한을 바꿨거나 로그인한 시간이 오래 지났습니다.</p><label>직원 코드<input name="c" autocomplete="username" required></label><label>비밀번호<input name="p" type="password" autocomplete="current-password" required></label><p class="err" role="alert"></p><div class="acts"><button class="main">로그인</button></div></form>';
    const $ = s => cover.querySelector(s); cover.oncancel = e => e.preventDefault(); cover.onclose = () => cover?.showModal(); // Esc를 여러 번 눌러도 닫히지 않는다
    $('form').onsubmit = async e => {
      e.preventDefault(); const b = $('.main'); b.disabled = true; $('.err').textContent = '';
      const a = await call('login', { code: $('[name=c]').value, pw: $('[name=p]').value }), r = a.tok ? await call('me', { tok: a.tok }) : a;
      b.disabled = false; if (!r.ok) { $('.err').textContent = r.error + '.'; return; }
      const back = same(r); await ses.set(a.tok); if (!back) return location.reload();
      Object.assign(me, r); const d = cover; cover = null; d.close(); d.remove();
    };
    cover.showModal();
  }
  function guard() { if (!LIVE || guard.on) return; guard.on = true; setInterval(watch, 30000); addEventListener('visibilitychange', () => { if (!document.hidden) watch(); }); }
  function lock() { if (step) call('logout', { tok: step }); step = ''; }
  async function logout() { await call('logout'); await ses.set(''); location.reload(); }
  /* 엑셀 저장: 비밀번호를 확인하고 권한이나 승인이 있으면 그 비밀번호로 잠근 파일을 만든다.
     { what: 승인 화면에 보일 이름, file, sheet: { name, head, widths, rows } } → 화면에 보일 글 */
  async function excel({ what, file, sheet, more = [] }) {
    const sheets = [sheet, ...more].filter(s => s.rows.length), count = sheets.reduce((n, s) => n + s.rows.length, 0);
    if (!count) return '저장할 내용이 없습니다.';
    let pw = '';
    const r = await form(`<h2>엑셀로 저장</h2><p>${RankCore.esc(what)} ${count}건을 저장합니다. 파일을 열 때도 지금 넣는 비밀번호가 필요합니다.</p><label>${me.admin && !me.boss ? '관리자' : '내'} 비밀번호<input name="p" type="password" autocomplete="current-password" required></label>${LIVE ? '' : '<p>데모 비밀번호는 demo1234입니다.</p>'}`, async v => { pw = v('p'); return call('excel', { pw, what, rows: count }); }, true);
    if (!r) return '';
    if (r.need) return r.asked ? '관리자 승인을 기다리고 있습니다. 승인되면 다시 눌러 저장하세요.' : '관리자에게 승인을 요청했습니다. 승인되면 24시간 안에 한 번 저장할 수 있습니다.';
    const date = new Date(), log = { name: '저장 기록', head: ['항목', '내용'], widths: [16, 50], rows: [['저장한 사람', `${r.name} (${r.code})`], ['저장한 때', date.toLocaleString('ko-KR')], ['내용', `${what} ${count}건`]] };
    const data = await Xlsx.locked([...sheets, log], pw);
    save(new Blob([data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${file}_${date.toLocaleDateString('sv')}.xlsx`);
    return `엑셀 ${count}건을 저장했습니다. 방금 넣은 비밀번호로 열 수 있습니다.`;
  }
  function save(blob, name) {
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  // 홈페이지 데모: 지어낸 직원과 승인 요청을 넣고 관리자로 들어간다
  async function demo() {
    const s = {}, t = Date.now(), env = { now: t, id }, go = (action, d = {}) => officeHandle(s, { action, ...d }, env);
    go('setup', { pw: 'demo1234' }); const a = go('login', { code: '관리자', pw: 'demo1234', step: true }).tok;
    go('staffSave', { tok: a, isNew: true, code: 'staff01', name: '예시직원', pw: 'demo1234', use: true, excel: false, paper: true });
    go('staffSave', { tok: a, isNew: true, code: 'staff02', name: '예시실장', pw: 'demo1234', use: true, excel: true, paper: 'all' });
    go('excel', { tok: go('login', { code: 'staff01', pw: 'demo1234' }).tok, pw: 'demo1234', what: '전체 물건', rows: 11 });
    s.logs = []; mem.office = s; mem.tok = go('login', { code: '관리자', pw: 'demo1234' }).tok;
  }
  return { LIVE, get, set, drop, id, call, refresh, ensure, unlock, prove, lock, get unlocked() { return !!step; }, logout, excel, form, save, demo, useServer, address, SERVER, joinForm, CONSENT, consent, device, pushCopy, get me() { return me; } };
})();
