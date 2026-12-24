// 세움터(eais.go.kr) 건축물대장 열람: 확장이 연 탭에서만 동작 (평소 세움터 이용에는 관여하지 않음)
(() => {
  const LIST_PATH = '/moct/bci/aaa02/BCIAAA02L01';
  const LOGIN_URL = 'https://www.eais.go.kr/moct/awp/abb01/AWPABB01F11?acrValues=2&endPoint=%2Fmoct%2Fawp%2Fabb01%2FAWPABB01F12';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const send = (m) => new Promise((res) => {
    try { chrome.runtime.sendMessage(m, (r) => { void chrome.runtime.lastError; res(r || null); }); } catch (e) { res(null); }
  });
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const vis = (el) => !!(el && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
  const txt = (el) => ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
  let job = null, stopped = false, expos = null, opened = null;

  window.addEventListener('message', (e) => {
    if (e.source === window && e.origin === location.origin && e.data && e.data.__n2mExpos) expos = e.data.items;
    if (e.source === window && e.origin === location.origin && e.data && e.data.__n2mOpen) opened = e.data;
  });

  class Stop extends Error {}
  async function waitFor(fn, timeout = 15000, step = 120) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      if (stopped) throw new Stop('중지');
      try { const v = fn(); if (v) return v; } catch (e) { /* 다시 시도 */ }
      await sleep(step);
    }
    return null;
  }

  // ---------- 진행 패널 ----------
  let body;
  function panel() {
    if (body && body.isConnected) return body;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:80px;left:16px;z-index:2147483647;width:320px;max-height:60vh;overflow:auto;background:#fff;' +
      'border:2px solid #2f63e6;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.25);font:13px/1.5 "Malgun Gothic",sans-serif;color:#222';
    box.innerHTML = '<div style="background:#2f63e6;color:#fff;padding:6px 10px;font-weight:bold;display:flex;justify-content:space-between">' +
      '<span>건축물대장 열람</span><a href="#" style="color:#fff">중지</a></div><div style="padding:8px 10px"></div>';
    box.querySelector('a').onclick = (e) => { e.preventDefault(); stopped = true; send({ type: 'N2M_LEDGER_END' }); box.remove(); };
    document.body.appendChild(box);
    body = box.lastChild;
    return body;
  }
  function draw(msg, kind) {
    const d = document.createElement('div');
    d.textContent = ({ ok: '✅ ', warn: '⚠️ ', err: '❌ ', hand: '🖐 ' }[kind] || '• ') + msg;
    if (kind && kind !== 'ok') d.style.color = kind === 'err' ? '#d00' : '#b35c00';
    panel().appendChild(d);
    d.scrollIntoView({ block: 'nearest' });
  }
  function log(msg, kind) { draw(msg, kind); send({ type: 'N2M_LEDGER_LOG', line: [msg, kind || ''] }); }
  async function setStep(step, extra) { Object.assign(job, { step }, extra); await send({ type: 'N2M_LEDGER_SET', patch: Object.assign({ step }, extra) }); }

  // ---------- 화면 조작 ----------
  function setVal(el, v) {
    el.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); // 화면(Vue)이 값 변경을 알아채도록
    ['input', 'keyup', 'change'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
  }
  function click(el) { el.scrollIntoView({ block: 'center' }); el.click(); }
  // 알림창: 내용을 패널에 남기고 닫음
  async function alertBox(wait = 1500) {
    const ov = await waitFor(() => $('.swal-overlay--show-modal'), wait);
    if (!ov) return '';
    const t = txt(ov.querySelector('.swal-text')) || txt(ov.querySelector('.swal-title'));
    log('알림: ' + t, 'warn');
    const b = ov.querySelector('.swal-button--confirm') || ov.querySelector('.swal-footer button');
    if (b) b.click();
    await sleep(300);
    return t || ' ';
  }
  // 자동으로 정하기 애매하면 사용자가 하고, 끝나면 이어서 진행 (최대 10분)
  async function userDo(msg, done) {
    log(msg, 'hand');
    const r = await waitFor(done, 10 * 60 * 1000, 700);
    if (!r) throw new Error('10분 동안 진행되지 않아 멈췄습니다');
    return r;
  }
  const goto = async (url) => { location.href = url; await sleep(60000); throw new Error('화면 이동이 되지 않습니다'); };

  // ---------- 1. 대장 화면 열기 / 로그인 ----------
  const onList = () => location.pathname === LIST_PATH && vis($('.srchArchitecture'));
  async function stepOpen() {
    const r = await waitFor(() => (onList() ? 'list' : /\/(aza01|awp)\//.test(location.pathname) ? 'login' : null), 15000);
    if (r === 'list') { await setStep('search'); return; }
    const opens = (job.opens || 0) + 1;
    if (opens > 4) throw new Error('로그인 후에도 건축물대장 화면이 열리지 않습니다');
    if (!r && location.pathname !== LIST_PATH) { await setStep('open', { opens }); await goto(LIST_PATH); }
    await setStep('login', { opens });
    await goto(LOGIN_URL);
  }
  const loggedIn = () => !/AWPABB01F1[13]/.test(location.pathname) && !$('#pwd') && $$('button, a').some((b) => /^로그아웃$/.test(txt(b)) && vis(b));
  async function stepLogin() {
    await waitFor(() => loggedIn() || $('#pwd') || /AWPABB01F11/.test(location.pathname), 8000);
    if (loggedIn()) { await setStep('open'); await goto(LIST_PATH); }
    if (/AWPABB01F11/.test(location.pathname)) {
      const tab = await waitFor(() => $('#idloginc li a h4') || $('#idloginc li a'), 15000);
      if (tab) { await sleep(250); click(tab); }
      await waitFor(() => !/AWPABB01F11/.test(location.pathname), 8000);
    }
    const pw = await waitFor(() => (vis($('#pwd')) ? $('#pwd') : null), 8000);
    if (pw) {
      // 비밀번호는 이 탭의 로그인 화면에서 한 번만 받아 씀 (틀린 비밀번호로 반복 시도해 계정이 잠기지 않도록)
      const c = await send({ type: 'N2M_LEDGER_CRED' });
      if (c && c.id) setVal($('#membId'), c.id);
      if (c && c.id && c.pw) {
        await sleep(200); setVal(pw, c.pw); await sleep(200);
        click($('section.idform .login-btn') || $('.login-btn'));
        log('로그인 시도');
        const out = await waitFor(() => (!$('#pwd') ? 'ok' : $('.swal-overlay--show-modal') ? 'msg' : null), 12000);
        if (out === 'ok') { await sleep(700); await setStep('open'); await goto(LIST_PATH); }
        log('자동 로그인이 되지 않았습니다. 화면의 안내를 확인해주세요.', 'warn');
      }
    }
    await userDo('세움터에 직접 로그인해주세요. 로그인되면 자동으로 이어집니다.', loggedIn);
    await setStep('open'); await goto(LIST_PATH);
  }

  // ---------- 2. 주소 조회 → 건물/호 선택 → 민원담기 ----------
  const num = (s) => String(s || '').replace(/\D/g, '');
  const dongName = (s) => String(s || '').replace(/\s|^제|동$/g, '').toUpperCase();
  const hoName = (s) => String(s || '').replace(/\s|호$/g, '').toUpperCase();
  // 호 이름에서 층: 1001→10, 305→3, B101→B1
  function floorOfHo(h) {
    const m = hoName(h).match(/^(B|지하|지)?(\d+)/);
    if (!m) return '';
    const f = m[2].length >= 3 ? m[2].slice(0, -2) : '';
    return f ? (m[1] ? 'B' : '') + +f : '';
  }
  const floorKey = (f) => { const m = String(f || '').trim().match(/^(B|지하|-)?\s*(\d+)/i); return m ? (m[1] ? 'B' : '') + +m[2] : ''; };

  // 전유부 목록에서 이 매물의 호 찾기. 하나로 정해질 때만 번호를 돌려줌
  function matchUnit(items, a) {
    const noDong = (d) => !d || /^(-|없음|동명칭\s*없음)$/.test(d.trim());
    const dongOk = (d) => !a.dong || noDong(d) || dongName(d) === dongName(a.dong) ||
      (/^\d+$/.test(dongName(a.dong)) && !/[A-Z]/.test(dongName(d)) && num(d) === num(a.dong));
    const pick = (f) => { const r = items.map((x, i) => [x, i]).filter(([x]) => f(x)); return r.length === 1 ? r[0][1] : -1; };
    if (a.ho) {
      const exact = pick((x) => hoName(x.ho) === hoName(a.ho) && dongOk(x.dong));
      if (exact >= 0) return exact;
      return pick((x) => num(a.ho) && num(x.ho) === num(a.ho) && /^B|지하/.test(hoName(x.ho)) === /^B|지하/.test(hoName(a.ho)) && dongOk(x.dong));
    }
    const fl = floorKey(a.floor), ar = +a.area;
    if (!ar) return -1;
    return pick((x) => Math.abs(parseFloat(x.area) - ar) < 0.1 && dongOk(x.dong) && (!fl || floorOfHo(x.ho) === fl));
  }

  const unitGrid = () => $$('.ag-center-cols-container').find((c) => vis(c) && c.querySelector('[col-id="hoNm"]'));
  async function selectUnit(idx, it) {
    const find = () => {
      const g = unitGrid();
      return g && [...g.querySelectorAll('.ag-row')].find((r) => hoName(txt(r.querySelector('[col-id="hoNm"]'))) === hoName(it.ho) &&
        (!r.querySelector('[col-id="dongNm"]') || txt(r.querySelector('[col-id="dongNm"]')) === it.dong.trim()));
    };
    for (let k = 0; k < 6; k++) {
      const row = find();
      if (row) { click(row.querySelector('.ag-selection-checkbox input') || row.querySelector('input[type="checkbox"]') || row); return true; }
      const g = unitGrid(), vp = g && g.closest('.ag-body-viewport');
      if (vp) vp.scrollTop = Math.max(0, idx * 42 - 100 - k * 84);
      await sleep(700);
    }
    return false;
  }
  const selectedRow = () => $$('.ag-row-selected, .ag-row[aria-selected="true"]').find(vis);

  async function stepSearch() {
    if (!(await waitFor(onList, 15000))) { await setStep('open'); return; }
    const a = job.addr;
    await sleep(300);
    await alertBox(300);
    const btn = await waitFor(() => $('.AddrSearch button.btnAddrSrch'));
    if (!btn) throw new Error('주소 조회 버튼을 찾지 못했습니다');
    click(btn);
    const kw = await waitFor(() => (vis($('#keyword')) ? $('#keyword') : null));
    if (!kw) throw new Error('주소 입력 칸을 찾지 못했습니다');
    const q = [a.gu, a.dongArea, a.jibun].filter(Boolean).join(' ');
    await sleep(200); setVal(kw, q); await sleep(250);
    click($('.popAddrSearch .formIn button'));
    log('주소 조회: ' + q);
    const LI = '.popAddrSearch .addrList ul > li > button';
    const list = await waitFor(() => ($$(LI).length ? $$(LI) : $('.swal-overlay--show-modal') ? [] : null), 15000);
    await alertBox(150);
    // 번지까지 똑같은 주소만 자동 선택 (315-9 를 315-97 로 잘못 고르지 않도록)
    const rx = new RegExp(a.dongArea.replace(/\s/g, '') + a.jibun.replace(/\s/g, '').replace('-', '\\-') + '(?![\\d-])');
    const hit = (list || []).filter((b) => rx.test(txt(b.closest('li')).replace(/\s|번지/g, '')));
    const tabs = () => $$('.contLeft ul > li.st2').some(vis) && !vis($('#keyword'));
    if (hit.length) { click(hit[0]); await waitFor(tabs, 10000); } else await userDo(`"${q}"와 똑같은 주소를 찾지 못했습니다. 주소를 직접 골라주세요.`, tabs);
    await sleep(700);

    // 일반건축물이 있으면 일반, 없으면 집합건축물(전유부)
    const em = await waitFor(() => { const e = $('.contLeft ul > li.st2 > a em') || $('.contLeft ul > li.st2 em'); return e && /\d/.test(txt(e)) ? e : null; }, 6000);
    if (em) await waitFor(() => +num(txt(em)) > 0, 3000); // 건수가 늦게 채워지는 경우
    const general = em ? +num(txt(em)) : 0;
    if (general > 0) {
      log(`일반건축물 ${general}건`, 'ok');
      click($('.contLeft ul > li.st2 > a') || $('.contLeft ul > li.st2'));
      await waitFor(() => $('.contLeft ul > li.st2.on'), 1500); // 다른 탭의 목록을 잘못 고르지 않도록
      await sleep(500);
      const rows = await waitFor(() => { const g = $$('.ag-center-cols-container').find((c) => vis(c) && c.querySelector('.ag-row')); return g ? [...g.querySelectorAll('.ag-row')] : null; }, 10000);
      if (rows && rows.length === 1) {
        if (!selectedRow()) click(rows[0].querySelector('.ag-selection-checkbox input') || rows[0]);
        log('건축물 선택', 'ok');
      } else await userDo('건물이 여러 개입니다. 목록에서 해당 건물을 체크해주세요.', selectedRow);
    } else {
      log('집합건축물 → 전유부에서 호를 찾습니다');
      expos = null;
      click($('.contLeft ul > li.st5 > a') || $('.contLeft ul > li.st5'));
      await waitFor(() => expos && unitGrid(), 15000);
      const idx = expos ? matchUnit(expos, a) : -1;
      const want = [a.dong && a.dong + '동', a.ho ? a.ho + '호' : `${a.floor ? a.floor + '층 ' : ''}전용 ${a.area || '?'}㎡`].filter(Boolean).join(' ');
      if (idx >= 0 && await selectUnit(idx, expos[idx])) log(`전유부 선택: ${expos[idx].dong} ${expos[idx].ho}`, 'ok');
      else await userDo(`${want}를 하나로 정하지 못했습니다. 목록에서 해당 호를 체크해주세요.`, selectedRow);
    }
    await sleep(300);
    const add = await waitFor(() => $('#complaintToltal > button'));
    if (!add) throw new Error('[민원담기] 버튼을 찾지 못했습니다');
    click(add);
    log('민원담기');
    await alertBox(2000);
    const issue = await waitFor(() => $$('.floatComplaint button').find((b) => vis(b) && /발급|발행|신청/.test(txt(b))) || $('.floatComplaint.contRight > button'));
    if (!issue) throw new Error('[건축물대장 발급] 버튼을 찾지 못했습니다');
    await setStep('issue');
    click(issue);
  }

  // ---------- 3. 열람으로 신청 ----------
  async function stepIssue() {
    // "발급"이 아니라 "열람"이라고 적힌 것만 고름
    const radio = await waitFor(() => $$('.chkApply label').find((l) => vis(l) && /열람/.test(txt(l)) && !/발급/.test(txt(l))), 20000);
    if (!radio) { await alertBox(500); throw new Error('[열람] 선택 칸을 찾지 못해 신청하지 않았습니다'); }
    await sleep(250); click(radio); await sleep(350);
    const btn = $$('.btns button.btnNext').find((b) => vis(b) && /신청/.test(txt(b)));
    if (!btn) throw new Error('[신청하기] 버튼을 찾지 못했습니다');
    await setStep('view');
    click(btn);
    log('열람 신청');
    await alertBox(2000);
  }

  // ---------- 4. 신청 결과에서 열람 열기 ----------
  async function stepView() {
    const a = job.addr;
    // 줄에 다른 지번이 적혀 있으면 예전 신청. 도로명으로만 적힌 줄은 지번이 없으므로 그대로 사용
    const otherLot = (t) => {
      const m = t.match(new RegExp(a.dongArea.replace(/\s/g, '') + '(산?)(\\d+)(?:-(\\d+))?'));
      const w = a.jibun.replace(/\s/g, '').match(/^(산?)(\d+)(?:-(\d+))?/);
      return !!(m && w && (m[1] !== w[1] || +m[2] !== +w[2] || +(m[3] || 0) !== +(w[3] || 0)));
    };
    const VIEW = 'a[title="열람"], a.tbsBadge';
    const link = await waitFor(() => {
      const tr = $('.bbsWrap table > tbody > tr');
      const l = tr && ([...tr.querySelectorAll(VIEW)].find((x) => vis(x) && /열람/.test(txt(x))) || [...tr.querySelectorAll('a, button')].find((x) => vis(x) && /^열람/.test(txt(x))) || [...tr.querySelectorAll('td:nth-child(5) a')].find(vis));
      if (!l) return null;
      return otherLot(txt(tr).replace(/\s/g, '')) ? null : l;
    }, 60000, 300);
    if (!link) throw new Error('신청 목록에 [열람]이 아직 없습니다. 잠시 뒤 목록에서 직접 눌러주세요.');
    await sleep(200);
    await setStep('report');
    opened = null;
    link.scrollIntoView({ block: 'center' });
    const press = (full) => {
      if (link.isConnected) link.setAttribute('data-n2m-view', '1');
      window.postMessage({ __n2mClick: true, full }, location.origin);
    };
    press(false);
    log('열람 창 여는 중…');
    const seen = async () => { const j = await send({ type: 'N2M_LEDGER_JOB' }); return !j || j.reportSeen; };
    let retried = false, direct = false;
    for (let i = 0; i < 30; i++) {
      await sleep(400);
      if (stopped) return;
      if (await seen()) { draw('건축물대장을 열었습니다.', 'ok'); return; }
      if (opened && opened.blocked && !direct) { // 크롬이 새 창을 막으면 같은 주소를 확장이 탭으로 엶
        direct = true;
        const r = await send({ type: 'N2M_LEDGER_OPEN', url: opened.url });
        if (r && r.ok) log('크롬이 새 창을 막아 탭으로 엽니다');
      }
      if (!opened && !retried && i >= 7) { retried = true; press(true); } // 3초 동안 반응이 없으면 한 번 더
    }
    link.style.outline = '4px solid #f36f21';
    log('원인: ' + (opened ? (opened.blocked ? '크롬이 팝업을 차단함' : '창은 열렸으나 문서 화면이 확인되지 않음') + ` (${(opened.url || '주소 없음').split('?')[0]})` : `[${txt(link) || link.tagName}]을 눌렀지만 창을 열려는 동작이 없음`), 'warn');
    log('열람 창이 열리지 않았습니다. 주황색 [열람]을 직접 눌러주세요. 다음부터 자동으로 열리게 하려면 주소창 오른쪽의 팝업 차단 표시 → "항상 허용"을 선택하세요.', 'hand');
  }

  // ---------- 열람 창: 원하면 화면을 PNG로 저장 ----------
  // 화면 글자를 위치와 함께 모음 (열린 shadow DOM 포함)
  function domText(root) {
    const out = [];
    const doc = root.ownerDocument || root;
    const walk = doc.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.nodeType === 1) { if (n.shadowRoot) out.push(...domText(n.shadowRoot)); continue; }
      const t = n.nodeValue.trim();
      if (!t || (n.parentElement && (/^(SCRIPT|STYLE)$/i.test(n.parentElement.tagName) || n.parentElement.closest('#n2mOwnerBox')))) continue;
      const r = doc.createRange(); r.selectNodeContents(n);
      const b = r.getBoundingClientRect();
      if (b.width && b.height) out.push({ t, x: b.left, y: b.top + b.height / 2, w: b.width, h: b.height / 1.2 });
    }
    return out;
  }
  const frames = () => $$('iframe').filter((f) => { try { return !!f.contentDocument.body; } catch (e) { return false; } });
  let drawn = [], pairs = [];
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || !e.data.__n2mText) return;
    if (e.data.items.length) drawn.push(e.data.items);
    if (e.data.pairs && e.data.pairs.length) pairs = e.data.pairs;
  });
  async function readOnce() {
    drawn = [];
    [window, ...frames().map((f) => f.contentWindow)].forEach((w) => w.postMessage({ __n2mTextReq: true }, location.origin));
    await sleep(60);
    const sets = [domText(document), ...frames().map((f) => domText(f.contentDocument)), ...drawn];
    for (const set of sets) { const o = N2MOwner.find(set); if (o.length) return o; }
    const seen = new Set();
    return pairs.filter((p) => !seen.has(p.name) && seen.add(p.name)).map((p) => ({ name: p.name, corp: N2MOwner.isCorp(p.name, p.reg) }));
  }

  // 못 읽을 때 보낼 진단 정보: 글자는 모양만 남김 (한글 → 가, 숫자 → 0)
  function diagnose() {
    const mask = (t) => t.replace(/[가-힣]/g, '가').replace(/\d/g, '0').replace(/[A-Za-z]/g, 'a').slice(0, 24);
    const info = (d) => ({
      tags: Object.fromEntries(['canvas', 'svg', 'text', 'tspan', 'path', 'img', 'object', 'embed', 'iframe', 'span', 'div'].map((t) => [t, d.querySelectorAll(t).length])),
      text: domText(d).length, sample: domText(d).slice(0, 12).map((x) => mask(x.t)),
      ids: [...d.querySelectorAll('[id]')].slice(0, 25).map((e) => e.tagName.toLowerCase() + '#' + e.id.slice(0, 30)),
      cls: [...new Set([...d.querySelectorAll('[class]')].map((e) => String(e.className.baseVal == null ? e.className : e.className.baseVal).split(' ')[0]))].slice(0, 30),
      js: [...d.scripts].map((s) => (s.src ? s.src.split('?')[0].split('/').slice(-2).join('/') : '')).filter(Boolean).slice(0, 25),
      canvas: [...d.querySelectorAll('canvas')].slice(0, 3).map((c) => c.width + 'x' + c.height),
    });
    return JSON.stringify({
      v: chrome.runtime.getManifest().version, path: location.pathname, main: info(document),
      frames: $$('iframe').slice(0, 4).map((f) => { try { return Object.assign({ path: f.contentWindow.location.pathname }, info(f.contentDocument)); } catch (e) { return '다른 사이트'; } }),
      drawn: drawn.map((d) => ({ n: d.length, sample: N2MOwner.merge(d).slice(0, 15).map((x) => mask(x.t)) })), pairs: pairs.length,
    });
  }

  // 대장 창 위쪽 입력줄: 이름을 적어 보내면 매경 검증 화면에 바로 들어감
  function ownerBox() {
    return new Promise((resolve) => {
      const box = document.createElement('div');
      box.id = 'n2mOwnerBox';
      box.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#fff;border:2px solid #2f63e6;border-radius:8px;padding:10px 12px;' +
        'box-shadow:0 4px 16px rgba(0,0,0,.35);font:13px/1.6 "Malgun Gothic",sans-serif;color:#222;display:flex;gap:6px;align-items:center;white-space:nowrap;width:max-content;max-width:96vw';
      box.innerHTML = '<b>소유자명을 자동으로 읽지 못했습니다</b><input placeholder="대장의 소유자명 입력" style="width:170px;padding:5px;border:1px solid #999;border-radius:4px">' +
        '<button data-a="send" style="padding:5px 10px;background:#2f63e6;color:#fff;border:0;border-radius:4px;cursor:pointer">매경에 넣기</button>' +
        '<button data-a="diag" style="padding:5px 8px;cursor:pointer">진단 복사</button><button data-a="skip" style="padding:5px 8px;cursor:pointer">닫기</button>';
      document.body.appendChild(box);
      const input = box.querySelector('input');
      const done = (v) => { box.remove(); resolve(v); };
      const submit = () => { const n = input.value.trim(); if (n) done([{ name: n, corp: N2MOwner.isCorp(n, '') === true ? true : /^[가-힣]{2,4}$/.test(n) ? false : null }]); };
      input.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') submit(); });
      box.addEventListener('click', async (e) => {
        const a = e.target.dataset && e.target.dataset.a;
        if (a === 'send') submit();
        if (a === 'skip') done([]);
        if (a === 'diag') {
          const t = diagnose();
          try { await navigator.clipboard.writeText(t); e.target.textContent = '복사됨'; } catch (x) { window.prompt('아래 내용을 복사해 주세요', t); }
        }
      });
      ownerBox.close = done;
      input.focus();
    });
  }

  async function report() {
    await send({ type: 'N2M_LEDGER_SET', patch: { reportSeen: true } });
    let found = null, closed = false, saved = false;
    const poll = (async () => {
      const end = Date.now() + 60000; // 문서가 늦게 떠도 읽히면 자동으로 보냄
      while (!found && !closed && Date.now() < end) { const o = await readOnce().catch(() => []); if (o.length) found = o; else await sleep(300); }
    })();
    await Promise.race([poll, sleep(5000)]);
    if (found) await send({ type: 'N2M_LEDGER_OWNER', owners: found });
    if (job.png) {
      await sleep(300);
      const r = await send({ type: 'N2M_LEDGER_SHOT' });
      if (r && r.dataUrl) {
        const l = document.createElement('a');
        l.href = r.dataUrl;
        l.download = `건축물대장_${[job.addr.dongArea, job.addr.jibun, job.addr.dong && job.addr.dong + '동', job.addr.ho && job.addr.ho + '호'].filter(Boolean).join(' ').replace(/[\\/:*?"<>|]/g, '_')}.png`;
        l.click();
        saved = true;
      } else draw('화면 저장 실패: ' + ((r && r.error) || '알 수 없음'), 'err');
    }
    if (!found) {
      const typed = ownerBox();
      poll.then(() => { if (found) ownerBox.close(found); });
      const o = await typed;
      closed = true;
      await send({ type: 'N2M_LEDGER_OWNER', owners: o });
    }
    if (saved) await sleep(1500); // 저장이 끝나기 전에 창이 닫히지 않도록
    await send({ type: 'N2M_LEDGER_DONE', saved });
  }

  const STEPS = { open: stepOpen, login: stepLogin, search: stepSearch, issue: stepIssue, view: stepView };
  (async () => {
    job = await send({ type: 'N2M_LEDGER_JOB' });
    if (!job) return;
    if (/\/report\b/.test(location.pathname)) { await report(); return; }
    if (!job.own) return;
    (job.log || []).forEach(([m, k]) => draw(m, k));
    try {
      while (STEPS[job.step] && !stopped) await STEPS[job.step]();
    } catch (e) {
      if (e instanceof Stop) return;
      log(e.message + ' – 이 화면에서 직접 이어서 진행해주세요.', 'err');
      await send({ type: 'N2M_LEDGER_END' });
    }
  })();
})();
