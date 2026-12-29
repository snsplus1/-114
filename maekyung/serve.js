// 부동산써브 매물등록 화면 (중개업소 ma.serve.co.kr/good, 일반회원 www.serve.co.kr/mypage) 자동 입력
// ※ [매물등록] 버튼은 절대 자동으로 누르지 않습니다. [임시저장]은 팝업에서 켠 경우에만 누르고, 충전금이 쓰이는 등록권은 고르지 않습니다.
(() => {
  const STORE = chrome.storage.local;
  const EXPIRE_MS = 30 * 60 * 1000;
  const AGENCY = location.hostname === 'ma.serve.co.kr'; // 중개업소용 사이트
  const FORM = AGENCY ? '/good/articleRegistManage' : '/mypage/articleRegistManage'; // [매물 등록] 버튼이 여는 화면
  const onForm = () => /^\/(mypage|good)\/articleRegistManage\/?$/.test(location.pathname);
  const oldListing = () => onForm() && /[?&](atclNo|type)=/.test(location.search); // 기존 매물 수정·상세 화면
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ask = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r); }));

  async function waitFor(fn, timeout = 10000, step = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try { const v = await fn(); if (v) return v; } catch (e) { /* retry */ }
      await sleep(step);
    }
    return null;
  }

  // ---------- 진행 패널 ----------
  let box = null, body = null;
  function log(msg, kind) {
    if (!box || !box.isConnected) {
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;top:80px;right:16px;z-index:2147483647;width:330px;max-height:70vh;overflow:auto;' +
        'background:#fff;border:2px solid #2f63e6;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.25);font:13px/1.5 "Malgun Gothic",sans-serif;color:#222';
      box.innerHTML = '<div style="background:#2f63e6;color:#fff;padding:6px 10px;font-weight:bold;display:flex;justify-content:space-between">' +
        '<span>네이버 매물 → 부동산써브</span><span style="cursor:pointer">✕</span></div><div style="padding:8px 10px"></div>';
      box.firstChild.lastChild.onclick = () => box.remove();
      document.body.appendChild(box);
      body = box.lastChild;
    }
    const d = document.createElement('div');
    d.style.whiteSpace = 'pre-line';
    d.textContent = ({ ok: '✅ ', warn: '⚠️ ', err: '❌ ' }[kind] || '• ') + msg;
    if (kind === 'warn' || kind === 'err') d.style.color = kind === 'err' ? '#d00' : '#b35c00';
    body.appendChild(d);
    box.scrollTop = box.scrollHeight;
  }

  // ---------- 화면 도우미: 칸은 줄 이름(th)으로 찾음 (id가 매번 바뀜) ----------
  const shown = (el) => !!(el && el.getClientRects().length);
  const squash = (s) => String(s || '').replace(/\s/g, '');
  const txt = (el) => (el.textContent || '').trim();
  // 같은 이름의 줄이 종류별로 여러 개 있고 안 쓰는 줄은 숨겨져 있으므로 보이는 것만
  function row(name) {
    return [...document.querySelectorAll('tr')].find((t) => {
      const h = t.querySelector('th strong');
      return h && squash(h.textContent) === name && shown(t);
    }) || null;
  }
  const texts = (r) => (r ? [...r.querySelectorAll('input[type="text"],input[type="number"],textarea')].filter((i) => shown(i) && !i.closest('.v-select')) : []);
  const selects = (r) => (r ? [...r.querySelectorAll('.v-select')].filter(shown) : []);
  const selText = (s) => { const t = s && s.querySelector('.v-select__selection-text'); return t ? txt(t) : ''; };

  function setVal(el, v) {
    if (!el || el.disabled) return false;
    el.focus();
    el.value = v;
    ['input', 'change', 'blur'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
    el.blur();
    return true;
  }
  // 넣은 값을 기억해 두었다가 끝에서 지워진 칸만 다시 채움
  const kept = [];
  function put(name, i, v) {
    if (!setVal(texts(row(name))[i], String(v))) return false;
    kept.push([name, i, String(v)]);
    return true;
  }
  function control(r, label) {
    if (!r) return null;
    const l = [...r.querySelectorAll('label')].find((x) => shown(x) && squash(x.textContent) === squash(label));
    const c = l && l.closest('.v-selection-control');
    return c ? c.querySelector('input') : null;
  }
  function check(r, label) {
    const i = control(r, label);
    if (!i || i.disabled) return false;
    if (!i.checked) i.click();
    return true;
  }

  const press = (s) => s.querySelector('.v-field').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  const menuItems = () => [...document.querySelectorAll('.v-overlay--active .v-list-item')].filter((x) => txt(x) !== 'No data available');
  // 목록을 열어 find(글자들)가 고른 항목을 누름. 맞는 것이 없으면 닫고 null
  async function pick(getSel, find, timeout = 3000) {
    const end = Date.now() + timeout;
    do {
      const s = getSel();
      if (s && !s.classList.contains('v-input--disabled')) {
        press(s);
        const items = (await waitFor(() => { const a = menuItems(); return a.length ? a : null; }, 1200, 60)) || [];
        const names = items.map(txt);
        const i = items.length ? find(names) : -1;
        if (i >= 0) {
          if (selText(s) === names[i]) press(s); else items[i].click();
          await waitFor(() => !menuItems().length, 1000, 60); // 닫히기 전에 다음 목록을 열면 섞임
          await sleep(120);
          return names[i];
        }
        press(s);
        await waitFor(() => !document.querySelector('.v-overlay--active .v-list'), 1000, 60);
        if (items.length) return null; // 목록은 있는데 맞는 것이 없음
      }
      await sleep(300);
    } while (Date.now() < end);
    return null;
  }
  const same = (v) => (names) => names.findIndex((n) => squash(n) === squash(v));
  const pickRow = (name, i, v, ms) => pick(() => selects(row(name))[i], typeof v === 'function' ? v : same(v), ms);

  // 네이버 "기본 정보" 표에서 값 찾기
  const info = (L, rx) => { const r = (Array.isArray(L.info) ? L.info : []).find((x) => rx.test(squash(x[0]))); return r ? String(r[1] || '').trim() : ''; };
  const man = (n) => `${Number(n).toLocaleString()}만원`;

  // ---------- 매물 분류 ----------
  const KIND = {
    AP: ['아파트', '아파트'], JS: ['아파트', '주상복합'], RC: ['아파트', '재건축'], OP: ['오피스텔', ''],
    AB: ['분양권', '아파트 분양권'], JB: ['분양권', '주상복합 분양권'], OB: ['분양권', '오피스텔 분양권'],
    RB: ['재개발', ''], VL: ['주택', ''], DD: ['주택', ''], JW: ['주택', '전원주택'], SJ: ['주택', '상가주택'], OR: ['원룸', ''],
    SM: ['사무실', ''], JC: ['사무실', '지식산업센터'], SP: ['상가점포', ''], GJ: ['공장창고', ''],
    BD: ['빌딩건물', ''], SG: ['빌딩건물', '상가건물'], TJ: ['토지', '']
  };
  // 네이버에 작은 분류 정보가 없을 때
  const FALLBACK = { VL: '빌라', DD: '단독', OP: '주거용', OR: '일반원룸', SM: '중소형사무실', SP: '일반상가', GJ: '공장', BD: '빌딩' };

  async function fillKind(L) {
    const [big, small] = KIND[L.offeringsGbn] || [];
    if (!big) { log('매물 분류를 알 수 없습니다 – 직접 선택해주세요', 'err'); return false; }
    const changed = selText(selects(row('매물분류'))[0]) !== big;
    if (!(await pickRow('매물분류', 0, big, 10000))) { log(`매물 분류(${big})를 선택하지 못했습니다 – 직접 선택해주세요`, 'err'); return false; }
    if (changed) await sleep(1200); // 작은 분류 목록을 새로 받아옴
    const names = [L.complexName, L.buildingType, L.buildingUse, info(L, /건축물(유형|용도)|매물종류|지목/)].map(squash).filter(Boolean);
    let sure = true;
    const got = await pickRow('매물분류', 1, (opts) => {
      const at = (f) => opts.findIndex(f);
      if (small) return at((o) => squash(o) === squash(small));
      let i = -1;
      for (const n of names) {
        if (i < 0) i = at((o) => squash(o) === n || (L.offeringsGbn === 'TJ' && o === '대' && n === '대지'));
        if (i < 0 && L.offeringsGbn !== 'TJ') i = at((o) => o !== '기타' && squash(o).length > 1 && n.includes(squash(o)));
        if (i < 0 && L.offeringsGbn === 'OP' && /숙박/.test(n)) i = at((o) => o === '숙박시설');
      }
      if (i < 0) { sure = false; i = at((o) => o === FALLBACK[L.offeringsGbn]); }
      return i;
    }, 8000);
    await sleep(500);
    if (!got) log(`매물 분류: ${big} – 작은 분류는 직접 선택해주세요`, 'warn');
    else log(`매물 분류: ${big} > ${got}${sure ? '' : ' (네이버에 정보가 없어 기본값 – 확인해주세요)'}`, sure ? 'ok' : 'warn');
    return true;
  }

  async function fillTrade(L) {
    const name = N2M.TRADE[L.offerGbn];
    if (name && check(row('거래종류'), name)) { await sleep(700); log(`거래 종류: ${name}`, 'ok'); }
    else log(`거래 종류${name ? `(${name})` : ''}를 선택하지 못했습니다 – 직접 선택해주세요`, 'warn');
  }

  // ---------- 소재지 ----------
  async function fillRegion(L) {
    const has = (names, v) => { // 같은 이름 우선, 없으면 앞부분이 같은 것
      v = squash(v);
      const i = names.findIndex((n) => squash(n) === v);
      return i >= 0 ? i : v ? names.findIndex((n) => v.startsWith(squash(n)) || squash(n).startsWith(v)) : -1;
    };
    const parts = String(L.dongArea || '').trim().split(/\s+/);
    const li = parts.length > 1 && /리$/.test(parts[parts.length - 1]) ? parts.pop() : '';
    const emd = parts.join(' ');
    const steps = [
      ['시/도', L.city, (n) => n.findIndex((x) => N2M.cityShort(x) === N2M.cityShort(L.city))],
      ['시/군/구', L.gu, (n) => (n.length === 1 ? 0 : has(n, L.gu))],
      ['읍/면/동', emd, (n) => has(n, emd)]
    ];
    const got = [];
    for (const [i, [what, v, find]] of steps.entries()) {
      const r = v || i === 1 ? await pickRow('소재지', i, find, 8000) : null;
      if (!r) { log(`${what}(${v || '정보 없음'}) 선택 실패 – 소재지를 직접 선택해주세요`, 'warn'); return false; }
      got.push(r);
      await sleep(700);
    }
    if (li) {
      const el = await waitFor(() => { const r = row('소재지'); return r && r.querySelector('input[placeholder="리입력"]'); }, 2000);
      if (setVal(el, li)) got.push(li); else log(`"${li}"는 직접 입력해주세요`, 'warn');
    }
    log(`소재지: ${got.join(' ')}`, 'ok');
    return true;
  }

  // 번지 + 상세주소 (단지 없는 매물)
  function pageGeo(x, y) { // geo_main.js가 페이지의 네이버 지도 기능으로 변환
    return new Promise((resolve) => {
      const reqId = 'g' + Date.now() + Math.random();
      const done = (r) => { window.removeEventListener('message', on); clearTimeout(t); resolve(r); };
      const on = (e) => { if (e.source === window && e.data && e.data.__n2mGeoRes && e.data.reqId === reqId) done(e.data.result); };
      const t = setTimeout(() => done(null), 8000);
      window.addEventListener('message', on);
      window.postMessage({ __n2mGeo: true, reqId, x, y }, '*');
    });
  }
  const jibunInputs = () => { const r = row('소재지'); return r ? [...r.querySelectorAll('input[placeholder*="12-1"]')] : []; };
  async function findJibun(L) { // → { san, num } 또는 null
    if (!L.jibun && L.lat && L.lng) {
      log(`위도 ${L.lat}, 경도 ${L.lng}로 지번을 찾는 중…`);
      let g = await pageGeo(L.lng, L.lat);
      if (!(g && g.bun)) g = await N2M.apiGeo(L.lng, L.lat);
      if (g && g.bun) {
        L.jibun = N2M.jibunText(g); L.jibunVia = g.via;
        if (L.dongArea && g.dong && !String(L.dongArea).includes(g.dong)) log(`좌표상 동(${g.dong})이 네이버 표시 동(${L.dongArea})과 다릅니다 – 확인해주세요`, 'warn');
      }
    }
    const m = String(L.jibun || '').match(/(산)?\s*(\d+)(?:-(\d+))?/);
    return m && { san: !!m[1], num: m[2] + (+m[3] ? '-' + m[3] : '') }; // 숫자 또는 000-00 형식만 허용
  }
  async function fillJibun(L) {
    const j = await findJibun(L);
    if (!j) { log('번지 정보 없음 – 번지를 직접 입력해주세요', 'warn'); return false; }
    check(row('소재지'), j.san ? '산' : '일반');
    await sleep(300);
    if (!setVal(jibunInputs()[j.san ? 1 : 0], j.num)) { log(`번지 "${L.jibun}"를 넣지 못했습니다 – 직접 입력해주세요`, 'warn'); return false; }
    log(`번지: ${j.san ? '산 ' : ''}${j.num}${L.jibunVia ? ` (${L.jibunVia})` : ''}`, 'ok');
    if (/좌표/.test(L.jibunVia || '')) log('좌표로 찾은 번지입니다. 맞는지 꼭 확인해주세요', 'warn');
    return true;
  }
  const floorNo = (L) => { const f = String(L.floor || '').trim().replace(/층$/, '').replace(/^(B|지하)\s*/i, '-'); return /^-?\d+$/.test(f) ? f : ''; };
  async function fillDetailAddr(L) {
    const r = row('상세주소');
    if (!r) return;
    const f = floorNo(L), strip = (v, u) => String(v || '').replace(new RegExp(u + '$'), '').trim();
    const dong = strip(L.dong, '동'), ho = strip(L.ho, '호');
    const s = [dong && dong + '동', f && (f[0] === '-' ? `지하${f.slice(1)}층` : `${f}층`), ho && ho + '호'].filter(Boolean).join(' ');
    if (s) {
      check(r, '상세주소 있음');
      await sleep(200);
      if (put('상세주소', 0, s)) log(`상세주소: ${s}${ho ? '' : ' (호 정보가 없음 – 필요하면 고쳐주세요)'}`, ho ? 'ok' : 'warn');
    } else if (N2M.WHOLE_TYPES.includes(L.offeringsGbn) && check(r, '상세주소 없음')) log('상세주소 없음 선택 (건물·토지 전체)', 'ok');
    else log('상세주소 정보 없음 – 직접 입력해주세요', 'warn');
  }
  const dialogText = () => [...document.querySelectorAll('.v-overlay--active')].map(txt).join(' ');
  async function confirmLocation() {
    const b = [...document.querySelectorAll('button')].find((x) => txt(x) === '위치 확인' && shown(x));
    if (!b || b.disabled) return;
    b.click();
    const bad = await waitFor(() => /좌표를 찾을 수 없습니다|주소검색중 오류/.test(dialogText()), 3500);
    if (bad) log('[위치 확인]: 이 주소로 위치를 찾지 못했습니다 – 번지를 확인하고 다시 눌러주세요', 'warn');
    else log('[위치 확인]을 눌렀습니다 – 아래 지도의 위치가 맞는지 확인해주세요', 'ok');
  }

  // ---------- 단지 / 동 / 호 / 평형 ----------
  // 중개업소 사이트의 단지 칸은 검색창이 달린 버튼 목록
  const cmplxBox = () => { const r = row('단지'); return r && [...r.querySelectorAll('.cmplx-select-trigger')].find(shown); };
  async function pickCmplx(find) {
    const end = Date.now() + 10000;
    const opts = () => [...document.querySelectorAll('.v-overlay--active .cmplx-select-option')];
    do {
      const i = cmplxBox() && cmplxBox().querySelector('input');
      if (i && !i.disabled) {
        if (!opts().length) i.click();
        const a = (await waitFor(() => (opts().length ? opts() : null), 1500, 60)) || [];
        const names = a.map(txt), n = a.length ? find(names) : -1;
        if (n >= 0) a[n].click();
        await sleep(300);
        if (document.querySelector('.v-overlay--active .cmplx-select-dropdown')) i.click(); // 닫기
        await sleep(300);
        if (n >= 0) return names[n];
        if (a.length) return null;
      }
      await sleep(400);
    } while (Date.now() < end);
    return null;
  }
  async function fillComplex(L) {
    const CX = () => selects(row('단지'));
    const at = cmplxBox() ? 0 : 1; // 동 칸의 순서: 중개업소 사이트는 단지 칸이 목록에 들지 않음
    let score = 0;
    const find = (names) => {
      let best = -1;
      names.forEach((n, i) => { const s = N2M.similarity(n, L.complexName); if (s > score) { score = s; best = i; } });
      return score >= 0.5 ? best : -1;
    };
    const got = await (cmplxBox() ? pickCmplx(find) : pick(() => CX()[0], find, 10000));
    if (!got) { log(`단지 "${L.complexName || '이름 없음'}"를 목록에서 찾지 못했습니다 – 직접 선택해주세요`, 'warn'); return; }
    log(`단지: ${got}${score < 1 ? ` (네이버: ${L.complexName})` : ''}`, score < 1 ? 'warn' : 'ok');
    await sleep(1200);

    const dong = String(L.dong || '').replace(/동$/, '').trim(), ho = String(L.ho || '').replace(/호$/, '').trim();
    const unit = (v, u) => (names) => names.findIndex((n) => squash(n).replace(new RegExp(u + '$'), '') === squash(v));
    if (control(row('단지'), '동/호 직접입력')) { // 아파트
      let d = null, h = null;
      if (dong) d = await pick(() => CX()[at], unit(dong, '동'), 5000);
      if (d && ho) { await sleep(600); h = await pick(() => CX()[at + 1], unit(ho, '호'), 5000); }
      if (h) log(`동/호: ${d} ${h}`, 'ok');
      else if (dong && ho && check(row('단지'), '동/호 직접입력')) {
        await sleep(500);
        const t = texts(row('단지')).filter((i) => !i.readOnly);
        if (setVal(t[0], dong) && setVal(t[1], ho)) log(`동/호: ${dong}동 ${ho}호 (목록에 없어 직접입력)`, 'warn');
        else log('동/호를 직접 입력해주세요', 'warn');
      } else log(`${d ? `동: ${d} – 호` : '동/호'}는 네이버에 공개되지 않아 직접 선택해주세요. 호를 고르면 평형도 함께 정해집니다`, 'warn');
      await sleep(700);
    } else { // 오피스텔·분양권
      if (dong) put('해당동/호', 0, dong);
      if (ho) put('해당동/호', 1, ho);
      log(dong && ho ? `동/호: ${dong}동 ${ho}호` : '해당 동/호를 직접 입력해주세요', dong && ho ? 'ok' : 'warn');
    }
    await fillSpace(L, CX);
  }
  // 중개업소 사이트의 다세대·연립·빌라: 번지를 직접 넣을 수 없고, 이름 뒤에 번지가 붙은 빌라 목록에서 골라야 함
  async function fillVilla(L) {
    const j = await findJibun(L);
    if (!j) { log('번지를 몰라 빌라단지를 찾지 못했습니다 – 직접 선택해주세요', 'warn'); return; }
    const num = (j.san ? '산' : '') + j.num;
    let many = 0;
    const got = await pickCmplx((names) => {
      const hit = names.map((n, i) => [squash(n), i]).filter(([n]) => ((n.match(/\(([^()]*)\)$/) || [])[1] || '').split(',').includes(num));
      many = hit.length;
      if (many < 2) return many ? hit[0][1] : -1;
      const best = hit.map(([n, i]) => [N2M.similarity(n.replace(/\(.*$/, ''), L.complexName), i]).sort((a, b) => b[0] - a[0]);
      return best[0][0] >= 0.5 && best[0][0] > best[1][0] ? best[0][1] : -1;
    });
    if (!got) { log(`번지 ${num}의 빌라단지가 ${many > 1 ? many + '개라 정하지 못했습니다' : '써브 목록에 없습니다'} – 직접 선택하거나 매물 분류(다세대·연립·빌라)를 바꿔보세요`, 'warn'); return; }
    log(`빌라단지: ${got}${L.jibunVia ? ` (번지: ${L.jibunVia})` : ''}`, /좌표/.test(L.jibunVia || '') ? 'warn' : 'ok');
    await sleep(1000);
    const unit = (v, u) => (names) => {
      const w = squash(v).replace(new RegExp(u + '$'), '');
      const i = w ? names.findIndex((n) => squash(n).replace(new RegExp(u + '$'), '') === w) : -1;
      return i < 0 && u === '동' && !w && names.length === 1 ? 0 : i; // 동이 하나뿐이면 그 동
    };
    const CX = () => selects(row('단지'));
    const d = await pick(() => CX()[0], unit(L.dong, '동'), 4000);
    await sleep(600);
    const h = d && L.ho ? await pick(() => CX()[1], unit(L.ho, '호'), 4000) : null;
    log(h ? `동/호: ${d} ${h}` : `${d ? `동: ${d} – 호` : '동/호'}를 직접 선택해주세요 (면적은 호를 고르면 써브가 채움)`, h ? 'ok' : 'warn');
    await sleep(700);
  }
  async function fillSpace(L, CX) {
    const s = () => { const a = CX(); return a[a.length - 1]; };
    const now = selText(s());
    if (/전용/.test(now)) { // 호에 맞춰 써브가 정한 평형
      const e = parseFloat((now.match(/전용\s*:?\s*([\d.]+)/) || [])[1]), far = +L.exclusiveSpace && Math.abs(e - L.exclusiveSpace) > 1;
      log(`평형: ${now}${far ? ` – 네이버 전용면적(${L.exclusiveSpace}㎡)과 다릅니다. 동/호를 확인해주세요` : ''}`, far ? 'warn' : 'ok');
      return;
    }
    const exc = +L.exclusiveSpace || 0, sup = +L.supplySpace || 0;
    let diff = Infinity;
    const got = exc || sup ? await pick(s, (names) => { // "112.4㎡ (34A) 전용:84.9㎡"
      let best = -1;
      names.forEach((n, i) => {
        const a = parseFloat(n) || 0, e = parseFloat((n.match(/전용\s*:?\s*([\d.]+)/) || [])[1]) || 0;
        const d = (exc ? Math.abs(e - exc) : 0) + (sup ? Math.abs(a - sup) * 0.5 : 0);
        if (d < diff) { diff = d; best = i; }
      });
      return diff < 3 ? best : -1;
    }, 4000) : null;
    if (got) log(`평형: ${got}`, diff < 0.5 ? 'ok' : 'warn');
    else log('평형을 정하지 못했습니다 – 직접 선택해주세요', 'warn');
  }

  // ---------- 가격 ----------
  async function fillPrice(L) {
    const og = L.offerGbn, presale = ['AB', 'JB', 'OB'].includes(L.offeringsGbn);
    const title = { S: '매매가', L: '전세가', M: '보증금', T: '보증금' }[og];
    const amt = og === 'S' ? L.dealPrice : L.deposit;
    if (og === 'S' && presale) log(`분양권은 분양금액과 프리미엄을 직접 입력해주세요 (네이버 가격: ${amt ? man(amt) : '없음'})`, 'warn');
    else if (title) {
      if (amt !== '' && amt != null && put(title, 0, amt)) log(`${title}: ${man(amt)}`, 'ok');
      else log(`${title} 없음 – 직접 입력해주세요`, 'warn');
    }
    if (og === 'M' || og === 'T') {
      if (+L.rent && put('월세', 0, L.rent)) log(`월세: ${man(L.rent)}`, 'ok'); else log('월세 없음 – 직접 입력해주세요', 'warn');
    }
    if (og === 'S') { // 세를 안고 파는 매물
      const [d, r] = info(L, /^(기|현)보증금/).split('/').map((x) => N2M.priceManwon(x));
      if (d && put('현보증금', 0, d)) log(`현 보증금: ${man(d)}`, 'ok');
      if (r && put('현월세', 0, r)) log(`현 월세: ${man(r)}`, 'ok');
    }
    if (row('권리금')) { const k = N2M.priceManwon(info(L, /^권리금/)); if (k && put('권리금', 0, k)) log(`권리금: ${man(k)}`, 'ok'); }

    const lt = String(L.loanText || '').trim();
    if (lt && row('융자여부/융자금')) {
      const won = /%|없음/.test(lt) ? 0 : N2M.priceManwon(lt);
      const opt = /없음/.test(lt) ? '융자금 없음' : /30\s*%\s*미만/.test(lt) || (won && +L.dealPrice && won < L.dealPrice * 0.3) ? '시세대비 30% 미만'
        : /30\s*%\s*이상/.test(lt) || (won && +L.dealPrice) ? '시세대비 30% 이상' : '';
      if (opt && (await pickRow('융자여부/융자금', 0, opt))) {
        if (won) { await sleep(300); put('융자여부/융자금', 0, won); }
        log(`융자: ${opt}${won ? ` ${man(won)}` : ''}`, 'ok');
      } else log(`융자금 "${lt}" – 직접 선택해주세요`, 'warn');
    }

    const fee = N2M.manageWon(L.managementFee), raw = String(L.managementFee || '').trim();
    if (row('월관리비')) {
      if (fee >= 100) { if (put('월관리비', 0, fee)) log(`월 관리비: ${fee.toLocaleString()}원`, 'ok'); }
      else if (/없음/.test(raw) && check(row('월관리비'), '관리비 없음')) log('관리비 없음 선택', 'ok');
      else log(raw ? `관리비 "${raw}" – 직접 입력해주세요` : '관리비 정보 없음 – 직접 입력해주세요', 'warn');
    } else if (row('부과방식')) log(`관리비 부과방식·부과기준·세부내역은 직접 입력해주세요 (네이버: ${raw || '정보 없음'})`, 'warn');
  }

  // ---------- 매물 정보 ----------
  const useNames = (u) => { // 네이버 표기 → 써브 표기
    const a = [u, u.replace(/^제?1종/, '제1종'), u.replace(/^제?2종/, '제2종')];
    if (/오피스텔/.test(u)) a.push('업무시설');
    if (/^근린생활시설$/.test(u)) a.push('제2종근린생활시설', '제1종근린생활시설');
    return a;
  };
  async function fillInfo(L) {
    const gbn = L.offeringsGbn;
    if (row('단기임대계약기간')) log('단기임대 계약기간을 직접 선택해주세요', 'warn');
    if (row('건물유형')) { const c = row('건물유형').querySelector('input:checked'); if (c) log(`건물유형: ${txt(c.closest('.v-selection-control'))} – 다르면 바꾼 뒤 면적과 층을 다시 확인해주세요`, 'ok'); }

    // 면적: 종류마다 칸 이름이 다르므로 이름에 맞는 값을 넣음
    [['대지면적', L.landSpace, 1], ['연면적', L.totalArea, 1], ['공급면적', L.supplySpace, 1], ['계약면적', L.supplySpace, 1], ['임대(계약)면적', L.supplySpace, 1],
      ['전용면적', L.exclusiveSpace, !N2M.WHOLE_TYPES.includes(gbn)], ['건축면적', L.buildArea, 0], ['대지지분', N2M.num((info(L, /^대지지분/).match(/[\d.,]+/) || [])[0]), 0]
    ].forEach(([name, v, must]) => {
      if (!row(name)) return;
      const n = +v, first = texts(row(name))[0];
      if (first && first.disabled) { if (first.value) log(`${name}: ${first.value}㎡ (써브 자동)`, 'ok'); return; }
      if (n && gbn === 'OR' && name === '전용면적' && n > 50) log(`전용면적 ${n}㎡ – 써브의 원룸은 50㎡까지만 됩니다. 매물 분류를 확인해주세요`, 'err');
      else if (n && put(name, 0, n)) log(`${name}: ${n}㎡`, 'ok');
      else if (must) log(`${name} 정보 없음 – 직접 입력해주세요`, 'warn');
    });

    // 층
    if (row('지상/지하총층')) {
      const num = (v) => { const s = String(v || '').replace(/층$/, '').trim(); return /^\d+$/.test(s) ? +s : null; };
      const g = num(L.groundFloors || L.totalFloor), u = num(L.underFloors || '0');
      if (g != null) put('지상/지하총층', 0, g);
      if (u != null) put('지상/지하총층', 1, u);
      log(`지상 ${g == null ? '?' : g}층 / 지하 ${u == null ? '?' : u}층${g == null || u == null ? ' – 빈 칸은 직접 입력해주세요' : ''}`, g == null || u == null ? 'warn' : 'ok');
    }
    if (row('해당층/해당동총층')) {
      const f = floorNo(L), t = String(L.totalFloor || '').replace(/층$/, '').trim();
      if (f) put('해당층/해당동총층', 0, f);
      if (/^[1-9]\d*$/.test(t)) put('해당층/해당동총층', 1, t);
      const now = texts(row('해당층/해당동총층')).map((i) => i.value), ok = !!(now[0] && now[1]);
      log(ok ? `층: ${now[0]} / ${now[1]}층` : `층을 직접 입력해주세요 (네이버: ${L.floor || '?'} / ${L.totalFloor || '?'})`, ok ? 'ok' : 'warn');
    }
    if (row('층노출동의여부')) log('층노출 동의여부는 소유자의 동의에 따라 직접 선택해주세요', 'warn');

    // 방 / 욕실
    if (row('방수/욕실수')) {
      const r = row('방수/욕실수');
      if (gbn === 'OR') { if (+L.rooms) check(r, `${Math.min(+L.rooms, 2)}개`); if (+L.baths) put('방수/욕실수', 0, L.baths); }
      else { if (+L.rooms) put('방수/욕실수', 0, L.rooms); if (+L.baths) put('방수/욕실수', 1, L.baths); }
      const full = texts(r).every((i) => i.value);
      log(full ? `방 ${L.rooms || '(써브 단지정보)'} / 욕실 ${L.baths || '(써브 단지정보)'}` : '방수 / 욕실수를 직접 입력해주세요', full ? 'ok' : 'warn');
    }
    if (row('화장실수') && +L.baths && put('화장실수', 0, L.baths)) log(`화장실수: ${L.baths}`, 'ok');

    // 방향
    const dir = N2M.DIRECTION[L.direction], two = row('방향기준/방향');
    if (two || row('방향')) {
      if (!dir) log('방향 정보 없음 – 직접 선택해주세요', 'warn');
      else {
        let base = '';
        if (two) base = await pickRow('방향기준/방향', 0, L.directionBase === 'B' ? '안방' : '거실');
        const d = await (two ? pickRow('방향기준/방향', 1, dir) : pickRow('방향', 0, dir));
        const odd = two && L.directionBase !== 'A' && L.directionBase !== 'B';
        log(d ? `방향: ${d}향${base ? ` (${base} 기준${odd ? ' – 네이버 기준과 다를 수 있어 확인' : ''})` : ''}` : '방향 선택 실패 – 직접 선택해주세요', d && !odd ? 'ok' : 'warn');
      }
    }
    const ent = info(L, /^현관(구조|유형)/).match(/복도식|계단식|복합식/);
    if (ent && row('현관유형') && check(row('현관유형'), ent[0])) log(`현관유형: ${ent[0]}`, 'ok');
    const dup = info(L, /^복층/);
    if (dup && row('복층여부') && check(row('복층여부'), /단층|아니|없음|^N/i.test(dup) ? '단층' : '복층')) log(`복층여부: ${dup}`, 'ok');
    const hh = N2M.num((info(L, /^(총)?(세대|가구)수/).match(/\d+/) || [])[0]);
    if (hh && row('세대(가구수)') && put('세대(가구수)', 0, hh)) log(`세대: ${hh}`, 'ok');

    // 주차
    const tp = L.totalParking !== '' && L.totalParking != null && !isNaN(+L.totalParking) ? +L.totalParking : null;
    if (row('주차가능여부')) {
      const yn = L.parkingPossible || (tp > 0 ? 'Y' : '');
      if (yn && check(row('주차가능여부'), yn === 'Y' ? '주차 가능' : '주차 불가능')) log(`주차: ${yn === 'Y' ? '가능' : '불가능'}`, 'ok');
      else log('주차가능여부를 직접 선택해주세요', 'warn');
    }
    const pk = row('총주차대수') ? ['총주차대수', 0] : row('세대당/총주차대수') ? ['세대당/총주차대수', 1] : null;
    if (pk) {
      if (tp != null && put(pk[0], pk[1], tp)) log(`총 주차대수: ${tp}대`, 'ok');
      else if (pk[1] === 0 || gbn === 'RB') log('총 주차대수 정보 없음 – 직접 입력해주세요', 'warn');
    }

    // 상가·건물·토지
    const biz = info(L, /^현(재)?업종/), rec = info(L, /^추천(업종|용도)/), str = info(L, /^건축(물)?구조/);
    if (biz && row('현업종')) { const g = await pickRow('현업종', 0, (n) => n.findIndex((x) => squash(x) === squash(biz) || squash(x).split('/').includes(squash(biz)))); log(`현업종: ${g || `"${biz}" – 직접 선택해주세요`}`, g ? 'ok' : 'warn'); }
    ['추천업종', '추천용도'].forEach((n) => { if (rec && row(n) && put(n, 0, N2M.serveText(rec))) log(`${n}: ${rec}`, 'ok'); });
    if (str && row('건축구조')) { const g = await pickRow('건축구조', 0, (n) => n.findIndex((x) => squash(str).includes(squash(x)))); if (g) log(`건축구조: ${g}`, 'ok'); }
    if (L.useArea && row('용도지역')) { const g = await pickRow('용도지역', 0, L.useArea); log(`용도지역: ${g || `"${L.useArea}" – 직접 선택해주세요`}`, g ? 'ok' : 'warn'); }
    ['국토이용', '도시계획', '건축허가', '토지거래허가', '진입도로'].forEach((n) => {
      const v = row(n) && info(L, new RegExp('^' + n));
      if (v && check(row(n), /없음/.test(v) ? '없음' : '있음')) log(`${n}: ${/없음/.test(v) ? '없음' : '있음'}`, 'ok');
    });
    if (L.illegal && row('위반건축물여부') && (await pickRow('위반건축물여부', 0, L.illegal === 'Y' ? '예' : '아니오'))) log(`위반건축물: ${L.illegal === 'Y' ? '예' : '아니오'}`, L.illegal === 'Y' ? 'warn' : 'ok');

    // 건축물용도: 단지 매물은 동그라미, 나머지는 목록
    if (row('건축물용도')) {
      const norm = (x) => String(x || '').replace(/[\s·ㆍ()]/g, '');
      const use = norm(L.buildingUse), al = use ? useNames(use) : [];
      let g = null;
      if (selects(row('건축물용도')).length) {
        if (use) g = await pickRow('건축물용도', 0, (names) => {
          for (const a of al) {
            let i = names.findIndex((n) => norm(n) === a);
            if (i < 0) i = names.findIndex((n) => norm(n).includes(a) || a.includes(norm(n)));
            if (i >= 0) return i;
          }
          return -1;
        });
      } else g = al.concat(/아파트|주택/.test(use) ? ['공동주택'] : []).find((a) => check(row('건축물용도'), a)) || null;
      log(g ? `건축물용도: ${g}` : `건축물용도${use ? ` "${L.buildingUse}"` : ''} – 직접 선택해주세요`, g ? 'ok' : 'warn');
    }

    // 건축물일자
    if (row('건축물일자')) {
      const d = String(L.buildDate || '').replace(/\D/g, ''), kind = { B: '사용검사일', C: '준공인가일' }[L.buildDateType] || '사용승인일';
      if (d.length >= 6) {
        const want = [kind, d.slice(0, 4), d.slice(4, 6)].concat(d.length >= 8 ? [d.slice(6, 8)] : []);
        let ok = 0;
        for (const [i, v] of want.entries()) if (await pickRow('건축물일자', i, v)) ok++;
        log(`건축물일자(${kind}): ${want.slice(1).join('-')}${want.length < 4 ? ' – 일은 직접 선택해주세요' : ok < 4 ? ' 일부 선택 실패 – 확인해주세요' : ''}`, ok === 4 ? 'ok' : 'warn');
      } else log('사용승인일 정보 없음 – 건축물일자를 직접 선택해주세요', 'warn');
    }
  }

  // ---------- 시설 / 입주 / 설명 ----------
  async function fillFacilities(L) {
    if (!row('보안시설')) return;
    const heat = info(L, /^난방/), on = [];
    const sys = heat.match(/개별|중앙|지역/), fuel = heat.match(/도시가스|열병합|기름|심야전기|태양열|LPG|지열|전기/);
    if (sys && row('난방시설') && (await pickRow('난방시설', 0, sys[0] + '난방'))) on.push(sys[0] + '난방');
    if (fuel && row('난방연료') && (await pickRow('난방연료', 0, fuel[0]))) on.push(fuel[0]);
    const alias = { 시스템에어컨: '천장에어컨', 현관보안시스템: '현관보안', 무인택배: '무인택배함', 인덕션: '인덕션레인지', 승강기: '엘리베이터' };
    const labels = [...row('보안시설').closest('tbody').querySelectorAll('label')].filter(shown);
    (L.facilities || []).forEach((f) => {
      const n = alias[squash(f)] || squash(f);
      const l = labels.find((x) => squash(x.textContent) === n), c = l && l.closest('.v-selection-control') && l.closest('.v-selection-control').querySelector('input');
      if (c && !c.disabled) { if (!c.checked) c.click(); on.push(n); }
    });
    if (on.length) log(`시설: ${on.join(', ')}`, 'ok');
  }
  async function fillMoveIn(L) {
    const r = row('입주정보');
    if (!r) return;
    const mv = String(L.moveIn || ''), d = mv.replace(/\D/g, ''), n = new Date();
    const today = n.getFullYear() * 10000 + (n.getMonth() + 1) * 100 + n.getDate();
    if (/즉시|NOW|IMMEDIATE/i.test(mv) || (d.length >= 8 && +d.slice(0, 8) <= today)) { check(r, '즉시 입주'); log('입주: 즉시 입주', 'ok'); }
    else if (d.length >= 8) {
      const c = r.querySelector('input[type="radio"][value="1"]');
      if (c && !c.checked) c.click();
      await sleep(400);
      const y = await pickRow('입주정보', 0, d.slice(0, 4)), m = await pickRow('입주정보', 1, d.slice(4, 6)), dd = await pickRow('입주정보', 2, d.slice(6, 8));
      log(`입주: ${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)} 이후${y && m && dd ? '' : ' – 날짜 일부 선택 실패, 확인해주세요'}`, y && m && dd ? 'ok' : 'warn');
    } else log(mv ? `입주가능일 "${mv}" – 직접 선택해주세요` : '입주 정보 없음 – 직접 선택해주세요', 'warn');
    if (/협의/.test(mv) || L.moveInNegotiable === true || L.moveInNegotiable === 'true') check(r, '협의가능');
  }
  function fillText(L) {
    if (L.feature && put('매물특징', 0, N2M.serveText(L.feature).slice(0, 40))) log('매물특징 입력', 'ok');
    else log('매물특징 없음 – 필요하면 입력해주세요', 'warn');
    if (!L.description) return;
    const t = N2M.serveText(L.description), s = N2M.clipDesc(t, N2M.serveText(L.footer));
    if (put('상세정보', 0, s)) log(`상세정보 입력 (${s.length}자${t === L.description ? '' : ' – 써브에서 못 쓰는 "평"은 ㎡로 바꾸고 특수문자는 뺐습니다. 글을 확인해주세요'})`, 'ok');
  }

  // ---------- 등록 성공 → 건축물대장 열람 (옵션, 매경과 같음) ----------
  // 사용자가 직접 [매물등록] → [확인]을 누른 순간의 매물을 기억. 등록되면 써브가 매물 목록(써브만) 또는 전송 상세(써브+네이버) 화면으로 넘어감
  let filled = null, armed = ''; // '임시저장' 또는 '매물등록'
  function arm(kind) {
    const L = Object.assign({}, filled), j = jibunInputs().map((i) => i.value.trim()); // 화면에서 고친 번지·호
    if (j[0] || j[1]) L.jibun = j[0] || '산 ' + j[1];
    const d = row('상세주소') && texts(row('상세주소'))[0], ho = d && d.value.match(/([A-Za-z]?\d+)\s*호/);
    if (ho) L.ho = ho[1];
    armed = kind;
    return ask({ type: 'N2M_LEDGER_ARM', listing: L });
  }
  document.addEventListener('click', (e) => {
    const b = e.isTrusted && filled && e.target.closest && e.target.closest('button');
    const kind = b && txt(b) === '확인' && (dialogText().match(/(임시저장|매물등록을) 하시겠습니까/) || [])[1];
    if (kind) arm(kind.slice(0, 4));
  }, true);

  // ---------- 네이버 등록권 / 임시저장 ----------
  async function pickTicket() {
    if (!row('네이버등록권')) return; // 등록대상이 "써브"이면 이 줄이 없음
    // 첫 번째 표(등록권 사용)만. 두 번째 표(충전금 사용)는 돈이 들므로 건드리지 않음
    const group = () => { const r = row('네이버등록권'); return r && r.querySelector('.v-radio-group'); };
    const radios = () => (group() ? [...group().querySelectorAll('input[type="radio"]')] : []);
    await waitFor(() => radios().length, 6000);
    const i = radios().find((x) => x.checked) || radios().find((x) => !x.disabled);
    if (!i) { log('사용할 수 있는 네이버 등록권이 없습니다 – 직접 확인해주세요', 'warn'); return; }
    if (!i.checked) i.click();
    await sleep(300);
    const td = [...i.closest('tr').querySelectorAll('td')].map((x) => txt(x).replace(/\s+/g, ' ')), n = radios().filter((x) => !x.disabled).length;
    log(`네이버 등록권: ${td[1]} (잔여 ${td[2]}, ${td[4]} 남음)${n > 1 ? ` – 쓸 수 있는 등록권 ${n}개 중 첫 번째입니다` : ''}`, i.checked ? 'ok' : 'warn');
  }
  const dialogBtn = (name) => [...document.querySelectorAll('.v-overlay--active button')].find((x) => txt(x) === name && shown(x));
  async function saveTemp() {
    const b = [...document.querySelectorAll('button')].find((x) => txt(x) === '임시저장' && shown(x) && !x.disabled);
    if (!b) { log('[임시저장] 버튼을 찾지 못했습니다 – 직접 눌러주세요', 'warn'); return; }
    b.click();
    const open = await waitFor(() => /임시저장 하시겠습니까/.test(dialogText()) && dialogBtn('확인'), 5000);
    if (!open) { log(`임시저장을 하지 못했습니다 – ${dialogText().slice(0, 80) || '직접 눌러주세요'}`, 'warn'); return; }
    await arm('임시저장');
    open.click();
    log('임시저장 중…');
    const end = await waitFor(() => (dialogText().match(/임시저장이 완료되었습니다|실패/) || [])[0], 60000);
    if (end !== '임시저장이 완료되었습니다') { armed = ''; log('임시저장이 끝났는지 확인하지 못했습니다 – 써브 화면의 안내를 확인해주세요', 'err'); return; }
    log('임시저장 완료. 임시저장 리스트에서 매물을 열어 사진과 ⚠️ 항목을 채운 뒤 [매물등록]을 눌러주세요.', 'ok');
    const ok = dialogBtn('확인');
    if (ok) ok.click(); // 임시저장 리스트로 이동
  }

  // ---------- 메인 ----------
  const hasLogin = () => !!(sessionStorage.getItem('accessToken') || localStorage.getItem('accessToken'));
  let running = false;
  async function main() {
    const { n2mServePending: P } = await STORE.get('n2mServePending');
    if (!P || !P.listing) return;
    if (Date.now() - P.createdAt > EXPIRE_MS) { await STORE.remove('n2mServePending'); return; }
    // 중개업소 사이트는 로그인 정보가 조금 늦게 들어올 수 있어 잠깐 기다림
    if (!hasLogin() && !(AGENCY && (await waitFor(hasLogin, 4000)))) {
      const atLogin = /^\/member\//.test(location.pathname);
      if (!AGENCY && !atLogin) return; // 따로 열어둔 일반 써브 화면은 건드리지 않음
      if (!P.login) { P.login = true; await STORE.set({ n2mServePending: P }); }
      if (!atLogin) { location.href = 'https://www.serve.co.kr/member/login'; return; }
      log('부동산써브에 로그인해주세요. 로그인하면 매물등록 화면으로 이동해 자동 입력이 이어집니다.', 'warn');
      return;
    }
    if (oldListing()) { log('기존 매물 화면이라 자동 입력하지 않았습니다. 새 [매물 등록] 화면을 열어주세요.', 'warn'); return; }
    if (!onForm()) {
      if (/^\/member\//.test(location.pathname)) return; // 로그인 처리가 끝나 화면이 바뀔 때까지 기다림
      // 방금 로그인함: 써브의 자체 이동과 겹쳐 끊길 수 있어 등록 화면에 닿을 때까지 3번까지 이동
      if (P.login && (P.tries = (P.tries || 0) + 1) <= 3) { await STORE.set({ n2mServePending: P }); location.href = FORM; return; }
      log('[매물 등록] 버튼을 눌러 등록 화면을 열면 자동 입력이 시작됩니다.', 'warn');
      return;
    }
    if (running) return;
    running = true;
    try { await run(P.listing); } finally { running = false; }
  }

  async function run(L) {
    const st = await ask({ type: 'N2M_CHECK' });
    await STORE.remove('n2mServePending'); // 다시 실행되지 않도록 먼저 지움
    if (!st || !st.registered || st.blocked || st.full) {
      log(st && (st.blocked || st.full) ? `${st.reason || '⛔ 사용이 중지된 기기입니다'}. 관리자에게 문의해주세요.${st.notice ? '\n' + st.notice : ''}` : '확장 팝업에서 사용자 등록(이메일)을 먼저 해주세요.', 'err');
      return;
    }
    if (!(await waitFor(() => selText(selects(row('매물분류'))[0]), 20000))) { log('매물등록 폼을 찾지 못했습니다. 새로고침 후 다시 시도해주세요.', 'err'); return; }
    await STORE.set({ n2mLast: { listing: L, at: Date.now() } });
    kept.length = 0;
    // 써브가 중개업소 주소를 먼저 채우므로 끝날 때까지 기다림
    await waitFor(() => selText(selects(row('소재지'))[2]), 5000);
    await sleep(800);

    const notice = [...document.querySelectorAll('label')].find((x) => /주의사항을\s*확인/.test(x.textContent));
    const nc = notice && notice.closest('.v-selection-control') && notice.closest('.v-selection-control').querySelector('input');
    if (nc) { if (!nc.checked) nc.click(); log('주의사항 확인 체크', 'ok'); } else log('주의사항 확인 칸을 찾지 못했습니다 – 직접 체크해주세요', 'warn');

    if (!(await fillKind(L))) return;
    await fillTrade(L);
    const complex = N2M.COMPLEX_TYPES.includes(L.offeringsGbn) && L.offeringsGbn !== 'RB'; // 써브의 재개발은 번지로 입력
    const region = await fillRegion(L);
    if (complex) { if (region) await fillComplex(L); }
    else if (cmplxBox()) { if (region) await fillVilla(L); }
    else {
      const ok = await fillJibun(L);
      await fillDetailAddr(L);
      if (region && ok) await confirmLocation();
      if (L.offeringsGbn === 'RB') log('재개발 구역을 직접 선택해주세요', 'warn');
    }
    filled = L;
    await fillPrice(L);
    await fillInfo(L);
    await fillFacilities(L);
    await fillMoveIn(L);
    fillText(L);

    await sleep(1200);
    const again = kept.filter(([n, i, v]) => { const el = texts(row(n))[i]; return el && !el.value && setVal(el, v); });
    if (again.length) log(`지워진 칸을 다시 채웠습니다: ${[...new Set(again.map((a) => a[0]))].join(', ')}`, 'ok');
    if (AGENCY) await pickTicket();
    if (AGENCY) log('등록대상, 검증방식, 의뢰인 정보, 약관 동의는 직접 확인해주세요', 'warn');
    log('자동 입력 완료. 사진과 등록권, ⚠️ 항목을 확인한 뒤 [매물등록]을 직접 눌러주세요.', 'ok');
    const { n2mServeTemp } = await STORE.get('n2mServeTemp');
    if (AGENCY && n2mServeTemp !== false) {
      if (region) await saveTemp(); else log('소재지가 비어 임시저장을 하지 않았습니다', 'warn');
    }
  }

  // 화면 이동 때 페이지가 새로 열리지 않으므로 주소와 로그인 상태가 바뀌면 다시 확인
  let last = '';
  setInterval(() => {
    const now = location.pathname + location.search + hasLogin();
    if (now === last) return;
    last = now;
    if (armed && (armed === '임시저장' ? /\/articleTempList/ : /\/article(RegistList|TrsmDetail)/).test(location.pathname)) {
      armed = ''; filled = null;
      ask({ type: 'N2M_LEDGER_FIRE' }).then((r) => { 
        if (r && r.error) log('건축물대장: ' + r.error, 'warn');
        else if (r && r.off) log('건축물대장 열람이 꺼져 있습니다 – 팝업에서 "건축물대장도 열람 (세움터)"을 켜주세요', 'warn');
        else if (r && r.ok) log('건축물대장: 세움터를 열었습니다', 'ok');
      });
    }
    main().catch((e) => log('오류: ' + e.message, 'err'));
  }, 700);
})();
