// 매경 이실장 광고등록(ad_regist) 화면 자동 입력
// ※ 마지막 [광고하기] 버튼은 절대 자동으로 누르지 않습니다.
(() => {
  const STORE = chrome.storage.local;
  const EXPIRE_MS = 30 * 60 * 1000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout = 10000, step = 150) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      try { const v = fn(); if (v) return v; } catch (e) { /* retry */ }
      await sleep(step);
    }
    return null;
  }

  // ---------- 진행 패널 ----------
  let panelBody;
  function panel() {
    if (panelBody) return panelBody;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;top:80px;right:16px;z-index:2147483647;width:330px;max-height:70vh;overflow:auto;' +
      'background:#fff;border:2px solid #f36f21;border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.25);font:13px/1.5 "Malgun Gothic",sans-serif;color:#222';
    box.innerHTML = '<div style="background:#f36f21;color:#fff;padding:6px 10px;font-weight:bold;display:flex;justify-content:space-between">' +
      '<span>네이버 매물 자동입력</span><a style="cursor:pointer;color:#fff;text-decoration:none">✕</a></div><div style="padding:8px 10px"></div>';
    box.querySelector('a').onclick = () => box.remove();
    document.body.appendChild(box);
    panelBody = box.lastChild;
    return panelBody;
  }
  // 좌표 → 지번 (geo_main.js가 페이지의 네이버 지도 기능으로 변환)
  function pageGeo(x, y) {
    return new Promise((resolve) => {
      const reqId = 'g' + Date.now() + Math.random();
      const done = (r) => { window.removeEventListener('message', on); clearTimeout(t); resolve(r); };
      const on = (e) => { if (e.source === window && e.data && e.data.__n2mGeoRes && e.data.reqId === reqId) done(e.data.result); };
      const t = setTimeout(() => done(null), 8000);
      window.addEventListener('message', on);
      window.postMessage({ __n2mGeo: true, reqId, x, y }, '*');
    });
  }

  function log(msg, kind) {
    const icon = kind === 'ok' ? '✅ ' : kind === 'warn' ? '⚠️ ' : kind === 'err' ? '❌ ' : '• ';
    const d = document.createElement('div');
    d.style.whiteSpace = 'pre-line';
    d.textContent = icon + msg;
    if (kind === 'warn' || kind === 'err') d.style.color = kind === 'err' ? '#d00' : '#b35c00';
    panel().appendChild(d);
  }

  // ---------- DOM 도우미 ----------
  const byId = (id) => document.getElementById(id);
  const visible = (el) => !!(el && (el.offsetParent || el.getClientRects().length));

  function setVal(el, v) {
    if (!el) return false;
    el.focus();
    el.value = v;
    ['input', 'keyup', 'change', 'blur'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
    return true;
  }
  function clickEl(el) { if (!el) return false; el.click(); return true; }
  function checkRadio(id) {
    const el = byId(id);
    if (!el) return false;
    if (!el.checked) el.click();
    return true;
  }

  // 같은 id가 여러 섹션에 있을 수 있어 화면에 보이는 섹션의 것을 우선
  function listItems(listId) {
    const lists = [...document.querySelectorAll(`[id="${listId}"]`)];
    const list = lists.find((l) => visible(l.closest('.selectBox'))) || lists[0];
    return list ? [...list.querySelectorAll('a')] : [];
  }
  const txt = (a) => (a.innerText || a.textContent || '').trim();
  // 그 칸의 줄(tr)이 화면에 보이는지 (매물종류마다 보이는 칸이 다름)
  function rowShown(el) {
    if (!el) return false;
    let n = el.closest('tr');
    while (n && n !== document.body) {
      if (n.style && n.style.display === 'none') return false;
      if (n.getAttribute && n.getAttribute('aria-hidden') === 'true' && n.tagName === 'TR') return false;
      n = n.parentElement;
    }
    return true;
  }
  const rowLabel = (el, fb) => { const th = el && el.closest('tr') && el.closest('tr').querySelector('th'); return (th && txt(th).replace(/\s+/g, ' ')) || fb; };
  function pickFromList(listId, attr, val) {
    const a = listItems(listId).find((x) => x.dataset[attr] === String(val));
    if (a) { a.click(); return true; }
    return false;
  }

  // ---------- 주소 ----------
  const cityShort = N2M.cityShort;

  async function pickAddr(listId, code, name) {
    const items = await waitFor(() => { const a = listItems(listId).filter((x) => x.dataset.areacd && x.dataset.areacd !== '99'); return a.length ? a : null; }, 8000);
    if (!items) return null;
    let a = code ? items.find((x) => x.dataset.areacd === code) : null;
    if (!a && name) {
      const n = String(name).replace(/\s/g, '');
      a = items.find((x) => txt(x) === n) || items.find((x) => n.startsWith(txt(x)) || txt(x).startsWith(n));
    }
    if (a) { a.click(); await sleep(700); }
    return a ? txt(a) : null;
  }

  async function fillAddress(L) {
    const code = String(L.cortarNo || '').replace(/\D/g, '');
    const c1 = code.length >= 2 ? code.slice(0, 2) : '';
    const c2 = code.length >= 5 ? code.slice(0, 5) : '';
    const c3 = code.length === 10 ? code : '';
    // 단지 매물은 addr1~3, 단지 없는 매물(사무실·상가·빌라 등)은 naddr1~3 목록을 사용
    const p = (!N2M.COMPLEX_TYPES.includes(L.offeringsGbn) && byId('naddr1List')) ? 'naddr' : 'addr';
    const r1 = await pickAddr(p + '1List', c1, cityShort(L.city));
    if (!r1) { log('시/도 선택 실패 – 직접 선택해주세요', 'warn'); return false; }
    const r2 = await pickAddr(p + '2List', c2, L.gu);
    if (!r2) { log(`시/군/구(${L.gu}) 선택 실패 – 직접 선택해주세요`, 'warn'); return false; }
    const r3 = await pickAddr(p + '3List', c3, L.dongArea);
    if (!r3) { log(`읍/면/동(${L.dongArea}) 선택 실패 – 직접 선택해주세요`, 'warn'); return false; }
    log(`소재지: ${r1} ${r2} ${r3}`, 'ok');
    return true;
  }

  // ---------- 단지/동/호/면적 ----------
  const similarity = N2M.similarity;

  async function fillComplex(L) {
    const items = await waitFor(() => { const a = listItems('complexList').filter((x) => x.dataset.complexcd); return a.length ? a : null; }, 8000);
    if (!items) { log('단지 목록을 불러오지 못했습니다 – 직접 선택해주세요', 'warn'); return false; }
    let best = null, score = 0;
    items.forEach((a) => { const s = similarity(a.dataset.complexnm || txt(a), L.complexName); if (s > score) { score = s; best = a; } });
    if (!best || score < 0.5) { log(`단지 "${L.complexName}"를 목록에서 찾지 못했습니다 – 직접 선택해주세요`, 'warn'); return false; }
    best.click();
    await waitFor(() => listItems('dongList').length > 1 || listItems('sqrList').length > 1, 8000);
    await sleep(400);
    log(`단지: ${txt(best)}${score < 1 ? ` (네이버: ${L.complexName})` : ''}`, score < 1 ? 'warn' : 'ok');
    return true;
  }

  async function fillDongHo(L) {
    if (L.dong) {
      const items = listItems('dongList').filter((x) => x.dataset.dongcd);
      const d = String(L.dong).replace(/동$/, '').trim();
      const a = items.find((x) => txt(x).replace(/동$/, '') === d) || items.find((x) => txt(x).includes(d));
      if (a) {
        a.click();
        log(`동: ${txt(a)}`, 'ok');
        await waitFor(() => listItems('hoList').length > 1 || visible(byId('hoNm')), 6000);
        await sleep(300);
      } else {
        log(`동 "${L.dong}"을 찾지 못했습니다 – 직접 선택해주세요`, 'warn');
      }
    } else {
      log('동 정보 없음 – 직접 선택해주세요', 'warn');
    }

    if (!L.ho) { log('호 정보 없음(네이버 비공개) – 직접 입력해주세요', 'warn'); return; }
    const ho = String(L.ho).replace(/호$/, '').trim();
    const hoItems = listItems('hoList');
    const hoA = hoItems.find((x) => txt(x) === ho);
    if (hoA) { hoA.click(); await sleep(800); log(`호: ${ho}`, 'ok'); return; }
    const direct = hoItems.find((x) => /직접/.test(txt(x)));
    if (direct) { direct.click(); await sleep(400); }
    if (setVal(byId('hoNm'), ho)) log(`호: ${ho} (직접입력)`, 'ok');
    else log('호 입력칸을 찾지 못했습니다 – 직접 입력해주세요', 'warn');
  }

  async function fillSqr(L) {
    const cur = byId('setSqrCd');
    if (cur && cur.value) { log(`면적: ${txt(byId('sqrText') || cur)}`, 'ok'); return; }
    const items = listItems('sqrList').filter((x) => x.dataset.sqrcd);
    if (!items.length) { log('면적 목록 없음 – 직접 확인해주세요', 'warn'); return; }
    const exc = parseFloat(L.exclusiveSpace) || 0, sup = parseFloat(L.supplySpace) || 0;
    if (!exc && !sup) { log('면적 정보 없음 – 직접 선택해주세요', 'warn'); return; }
    let best = null, diff = Infinity;
    items.forEach((a) => {
      const t = txt(a);
      const e = parseFloat((t.match(/전용\s*:?\s*([\d.]+)/) || [])[1]) || 0;
      const s = parseFloat((t.match(/공급\s*:?\s*([\d.]+)/) || [])[1]) || 0;
      const dd = (exc ? Math.abs(e - exc) : 0) + (sup ? Math.abs(s - sup) * 0.5 : 0);
      if (dd < diff) { diff = dd; best = a; }
    });
    if (best && diff < 3) { best.click(); await sleep(500); log(`면적: ${txt(best)}`, diff < 0.5 ? 'ok' : 'warn'); }
    else log(`면적(공급 ${sup}/전용 ${exc}㎡)과 맞는 항목이 없습니다 – 직접 선택해주세요`, 'warn');
  }

  // ---------- 상세 항목 ----------
  async function fillDetails(L) {
    // 거래유형 & 가격
    const og = L.offerGbn;
    if (og && checkRadio('setOfferGbn_' + og)) {
      await sleep(500);
      log(`거래유형: ${N2M.TRADE[og]}`, 'ok');
    } else log('거래유형 선택 실패 – 직접 선택해주세요', 'warn');

    const isPresale = ['AB', 'JB', 'OB'].includes(L.offeringsGbn);
    if (og === 'S') {
      if (isPresale) log('분양권은 분양가/프리미엄을 직접 입력해주세요 (네이버 가격: ' + (L.dealPrice || '?') + '만원)', 'warn');
      else if (L.dealPrice && setVal(byId('setSellPrc'), String(L.dealPrice))) log(`매매가: ${Number(L.dealPrice).toLocaleString()}만원`, 'ok');
      else log('매매가 없음 – 직접 입력해주세요', 'warn');
    } else if (og === 'L') {
      if (L.deposit && setVal(byId('setLeasePrc'), String(L.deposit))) log(`전세가: ${Number(L.deposit).toLocaleString()}만원`, 'ok');
      else log('전세가 없음 – 직접 입력해주세요', 'warn');
    } else if (og === 'M' || og === 'T') {
      if (L.deposit) setVal(byId('setDepositPrc'), String(L.deposit));
      if (L.rent) setVal(byId('setMonthlyPrc'), String(L.rent));
      log(`보증금/월세: ${L.deposit || '?'} / ${L.rent || '?'}만원`, L.deposit && L.rent ? 'ok' : 'warn');
    }

    // 층
    // 건물 전체 폼은 같은 칸이 [지하층] / [지상층] (안내 글자로 구분)
    const fEl = byId('setFloor'), tEl = byId('setTotFloor');
    const whole = !!(fEl && /지하/.test(fEl.placeholder || ''));
    if (whole) {
      const g = String(L.groundFloors || '').trim(), u = String(L.underFloors || '').trim();
      if (/^\d+$/.test(g)) { setVal(tEl, g); log(`지상층: ${g}층`, 'ok'); } else log('지상 층수 정보 없음 – 직접 입력해주세요', 'warn');
      if (/^\d+$/.test(u) && +u) { setVal(fEl, u); log(`지하층: ${u}층`, 'ok'); }
      else if (!u || /^0+$/.test(u)) { setVal(fEl, '0'); log('지하층: 0 입력 (네이버에 지하층 정보 없음)', 'ok'); }
      else log(`지하층이 "${u}"로 되어 있습니다 – 직접 입력해주세요`, 'warn');
    }
    const fl = String(L.floor || '').trim().replace(/층$/, '').replace(/^(B|지하)\s*/i, '-');
    if (whole || !vis(fEl)) { /* 위에서 처리했거나 층 칸이 없는 종류(토지) */ }
    else if (/^-?\d+$/.test(fl)) {
      setVal(byId('setFloor'), fl);
      log(fl.startsWith('-') ? `층: 지하${fl.slice(1)}층 (${fl} 입력)` : `층: ${fl}층`, 'ok');
    } else if (fl) log(`층이 "${fl}"로만 공개되어 있습니다 – 실제 층을 입력해주세요`, 'warn');
    else log('층 정보 없음 – 직접 입력해주세요', 'warn');
    const tf = String(L.totalFloor || '').replace(/층$/, '').trim();
    if (!whole && byId('setTotFloor') && vis(byId('setTotFloor')) && rowShown(byId('setTotFloor'))) {
      if (/^\d+$/.test(tf)) { setVal(byId('setTotFloor'), tf); log(`총층: ${tf}층`, 'ok'); }
      else log('총층 정보 없음 – 직접 입력해주세요', 'warn');
    }

    // 방/욕실
    if (L.rooms) setVal(byId('setRoomCnt'), String(L.rooms));
    if (L.baths) setVal(byId('setBathCnt'), String(L.baths));
    if (L.rooms || L.baths) log(`방 ${L.rooms || '?'} / 욕실 ${L.baths || '?'}`, 'ok');

    // 방향
    if (L.direction) {
      const stdShown = byId('livingroom') && vis(byId('livingroom').closest('td') || byId('livingroom'));
      if (stdShown) checkRadio(L.directionBase === 'B' ? 'mainroom' : 'livingroom');
      const a = listItems('item-directionCd').find((x) => x.dataset.directioncd === L.direction);
      if (a) { a.click(); log(`방향: ${N2M.DIRECTION[L.direction]}향 (${!stdShown || L.directionBase === 'C' ? '주된 출입구' : L.directionBase === 'B' ? '안방' : '거실'} 기준)`, 'ok'); }
      else log('방향 선택 실패 – 직접 선택해주세요', 'warn');
    }

    // 입주가능일
    const mv = String(L.moveIn || '');
    const ymd = mv.replace(/\D/g, '');
    if (/즉시|NOW|IMMEDIATE/i.test(mv)) { checkRadio('moveGbn1'); log('입주: 즉시입주', 'ok'); }
    else if (ymd.length >= 8) {
      checkRadio('moveGbn2');
      await sleep(300);
      setVal(byId('moveYmd'), `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`);
      log(`입주: ${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`, 'ok');
    } else if (mv) log(`입주가능일 "${mv}" – 직접 확인해주세요`, 'warn');
    if (/협의/.test(mv) || L.moveInNegotiable === true || L.moveInNegotiable === 'true') {
      const c = byId('isMoveChg'); if (c && !c.checked) c.click();
    }

    // 매물특징 / 매물설명
    if (L.feature) { setVal(byId('setMemo'), String(L.feature).slice(0, 40)); log('매물특징 입력', 'ok'); }
    else log('매물특징 없음 – 직접 입력해주세요(필수일 수 있음)', 'warn');
    if (L.description) {
      const desc = N2M.clipDesc(L.description, L.footer);
      setVal(byId('setDetailMemo'), desc);
      log(`매물설명 입력 (${desc.length}자${String(L.description).length > desc.length ? ', ' + N2M.DESC_MAX + '자로 줄임' : ''})`, 'ok');
    }

    await fillBuildingInfo(L);
  }

  // ---------- 면적 / 주차 / 관리비 / 건축물일자 / 건물 정보 (단지 없는 매물 위주) ----------
  async function fillBuildingInfo(L) {
    const isComplex = N2M.COMPLEX_TYPES.includes(L.offeringsGbn);

    // 총 주차대수 / 주차가능여부
    const pk = byId('setTotParkCnt');
    if (pk && rowShown(pk)) {
      if (L.totalParking !== '' && L.totalParking != null && !isNaN(+L.totalParking)) { setVal(pk, String(+L.totalParking)); log(`총 주차대수: ${+L.totalParking}대`, 'ok'); }
      else log('총 주차대수 정보 없음 – 직접 입력해주세요', 'warn');
    }
    if (byId('item-isPark') && rowShown(byId('item-isPark'))) {
      const yn = L.parkingPossible || (+L.totalParking > 0 ? 'Y' : '');
      if (yn && pickFromList('item-isPark', 'ispark', yn)) log(`주차: ${yn === 'Y' ? '가능' : '불가능'}`, 'ok');
    }

    // 월평균 관리비 (원)
    const mp = byId('setManagePrc');
    if (mp && rowShown(mp)) {
      const won = N2M.manageWon(L.managementFee);
      if (won) { setVal(mp, String(won)); log(`관리비: ${won.toLocaleString()}원`, 'ok'); }
      else if (L.managementFee) log(`관리비 "${L.managementFee}" – 금액이 아니라 직접 입력해주세요`, 'warn');
      else log('관리비 정보 없음 – 직접 입력해주세요', 'warn');
    } else if (L.managementFee) log(`관리비(네이버): ${L.managementFee} – 관리비 항목은 직접 입력해주세요`, 'warn');

    // 융자여부
    const lt = String(L.loanText || '').trim();
    if (lt && byId('setLoanPrc') && rowShown(byId('setLoanPrc'))) {
      const id = /30\s*%\s*미만/.test(lt) ? 'loan30down' : /30\s*%\s*이상/.test(lt) ? 'loan30up' : /없음/.test(lt) ? 'loan0' : '';
      const won = id ? 0 : N2M.priceManwon(lt);
      if (id && checkRadio(id)) log(`융자: ${lt}`, 'ok');
      else if (won) { setVal(byId('setLoanPrc'), String(won)); log(`융자금: ${won.toLocaleString()}만원`, 'ok'); }
      else log(`융자금 "${lt}" – 직접 선택해주세요`, 'warn');
    }
    // 위반건축물 여부
    if (L.illegal && byId('setIllegalBuilding3') && rowShown(byId('setIllegalBuilding3'))) {
      checkRadio(L.illegal === 'Y' ? 'setIllegalBuilding2' : 'setIllegalBuilding3');
      log(`위반건축물: ${L.illegal === 'Y' ? '위반건축물' : '아님'}`, L.illegal === 'Y' ? 'warn' : 'ok');
    }
    // 용도지역
    if (L.useArea && byId('item-useAreaCd') && rowShown(byId('item-useAreaCd'))) {
      const n = String(L.useArea).replace(/\s/g, '');
      const a = listItems('item-useAreaCd').find((x) => txt(x).replace(/\s/g, '') === n);
      if (a) { a.click(); log(`용도지역: ${txt(a)}`, 'ok'); } else log(`용도지역 "${L.useArea}" – 목록에 없어 직접 선택해주세요`, 'warn');
    }
    // 토지특징: 네이버에서 "해당없음/없음"이 아닌 것만 체크
    if (L.offeringsGbn === 'TJ') {
      const on = [];
      [['feature0', /^국토이용/], ['feature1', /^도시계획/], ['feature2', /^건축허가/], ['feature3', /^토지거래허가/], ['feature4', /^진입도로/]].forEach(([id, rx]) => {
        const r = (L.info || []).find((x) => rx.test(x[0])), c = byId(id);
        if (r && c && !/없음/.test(r[1])) { if (!c.checked) c.click(); on.push(r[0]); }
      });
      if (on.length) log(`토지특징: ${on.join(', ')}`, 'ok');
    }

    // 건축물일자 (사용승인일 등)
    if (byId('item-buildYY') && vis(byId('item-buildYY').closest('td'))) {
      const d = String(L.buildDate || '').replace(/\D/g, '');
      if (d.length >= 6) {
        checkRadio({ A: 'setBuildYmdGbn1', B: 'setBuildYmdGbn2', C: 'setBuildYmdGbn3' }[L.buildDateType] || 'setBuildYmdGbn1');
        const y = pickFromList('item-buildYY', 'buildyy', d.slice(0, 4)); await sleep(200);
        const m = pickFromList('item-buildMM', 'buildmm', d.slice(4, 6)); await sleep(200);
        const dd = d.length >= 8 ? pickFromList('item-buildDD', 'builddd', d.slice(6, 8)) : false;
        const label = { A: '사용승인일', B: '사용검사일', C: '준공인가일' }[L.buildDateType] || '사용승인일';
        const shown = `${d.slice(0, 4)}-${d.slice(4, 6)}${d.length >= 8 ? '-' + d.slice(6, 8) : ''}`;
        if (y && m && (dd || d.length < 8)) log(`건축물일자(${label}): ${shown}`, 'ok');
        else log(`건축물일자 ${shown} 일부 선택 실패 – 확인해주세요`, 'warn');
      } else log('사용승인일 정보 없음 – 건축물일자를 직접 선택해주세요', 'warn');
    }

    if (isComplex) return;

    // 번지 (단지 없는 매물) – 없으면 위도·경도로 지번 찾기
    const bun = byId('setBun');
    if (bun && !L.jibun && L.lat && L.lng) {
      log(`위도 ${L.lat}, 경도 ${L.lng}로 지번을 찾는 중…`);
      let g = await pageGeo(L.lng, L.lat);
      const why = [];
      if (!(g && g.bun)) { why.push('네이버지도: ' + ((g && g.error) || '응답 없음')); const k = await N2M.apiGeo(L.lng, L.lat); if (k.bun) g = k; else why.push(k.error); }
      if (g && g.bun) {
        L.jibun = (g.mountain ? '산 ' : '') + g.bun + (g.ji ? '-' + g.ji : '');
        L.jibunVia = g.via;
        if (L.dongArea && g.dong && g.dong !== L.dongArea) log(`⚠️ 좌표상 동(${g.dong})이 네이버 표시 동(${L.dongArea})과 다릅니다 – 확인해주세요`, 'warn');
      } else log(`좌표로 지번을 찾지 못했습니다 (${why.join(' / ')})`, 'warn');
    }
    if (bun && L.jibun) {
      const mm = String(L.jibun).match(/(산)?\s*(\d+)(?:-(\d+))?/);
      if (mm) {
        checkRadio(mm[1] ? 'setAddrGbn2' : 'setAddrGbn1');
        setVal(bun, mm[2]);
        if (mm[3]) setVal(byId('setJi'), mm[3]);
        log(`번지: ${L.jibun}${L.jibunVia ? ' (' + L.jibunVia + ')' : ''}`, 'ok');
        if (/좌표/.test(L.jibunVia || '')) log('좌표로 찾은 번지는 건물 위치 기준입니다. [주소확인] 결과가 맞는지 꼭 확인해주세요', 'warn');
      }
    } else if (bun) log('번지 정보 없음 – 번지를 직접 입력해주세요', 'warn');

    // 건물 종류 (예: 대형사무실) / 건축물용도 (예: 업무시설)
    if (byId('item-buildingTypeCd') && rowShown(byId('item-buildingTypeCd'))) {
      const names = [L.complexName, L.buildingType].filter(Boolean).map((x) => String(x).replace(/\s/g, ''));
      const a = listItems('item-buildingTypeCd').find((x) => x.dataset.buildingtypecd && names.some((n) => n.includes(txt(x).replace(/\s/g, ''))));
      if (a) { a.click(); log(`건물 종류: ${txt(a)}`, 'ok'); }
      else log('건물 종류 – 직접 선택해주세요', 'warn');
    }
  }

  // 계약면적(#setSupSqr) / 전용면적(#setExcSqr) – 페이지가 주소 변경 시 비우는 경우가 있어 마지막에 넣고 다시 확인
  async function fillArea(L) {
    // 칸 이름이 매물종류마다 다름: 이름을 보고 알맞은 값을 넣음
    const th = (id) => { const el = byId(id), h = byId('th' + id.replace(/^set/, '')); return h ? txt(h).replace(/\s+/g, '') : el ? rowLabel(el, '') : ''; };
    const pairs = [
      ['setSupSqr', /대지/.test(th('setSupSqr')) ? L.landSpace : L.supplySpace, th('setSupSqr') || '계약면적'],
      ['setExcSqr', L.exclusiveSpace, th('setExcSqr') || '전용면적'],
      ['setBuildSqr', L.buildArea, '건축면적'],
    ];
    if (/연면적/.test(th('setEtcSqr'))) pairs.push(['setEtcSqr', L.totalArea, '연면적']);
    const put = (quiet) => pairs.forEach(([id, v, fb]) => {
      const el = byId(id);
      if (!el || !vis(el)) return;
      const n = Number(v);
      if (!n) { if (!quiet && !el.value) log(`${fb} 정보 없음 – 직접 입력해주세요`, 'warn'); return; }
      if (parseFloat(el.value) === n) { if (!quiet) log(`${fb}: ${n}㎡`, 'ok'); return; }
      setVal(el, String(n));
      log(`${fb}: ${n}㎡${quiet ? ' (지워져서 다시 입력)' : ''}`, 'ok');
    });
    put(false);
    await sleep(1500);
    put(true);
  }

  // 건축물 용도: 비단지(item-offeringsUseCd) / 단지(item-sBuildMainUseCd) 목록에서 선택
  function fillBuildingUse(L) {
    const lists = [['item-offeringsUseCd', 'offeringsusecd'], ['item-sBuildMainUseCd', 'sbuildmainusecd']]
      .filter(([id]) => byId(id) && rowShown(byId(id)));
    if (!lists.length) return;
    const land = L.offeringsGbn === 'TJ', what = land ? '지목' : '건축물용도', use = String((land ? L.complexName : L.buildingUse) || '').trim(); // 토지는 같은 칸이 지목 (네이버 매물명 "대", "전" 등)
    if (!use) { log(what + ' 정보 없음 – 직접 선택해주세요', 'warn'); return; }
    const norm = (x) => String(x).replace(/[\s·ㆍ()]/g, '');
    const u = norm(use);
    if (land && u === '대') return pickUse(lists, [u, '대지'], norm, true, what, use);
    if (land) return pickUse(lists, [u], norm, true, what, use);
    // 네이버 표기 → 이실장 표기 보정
    const alias = [u, u.replace(/^제?1종/, '제1종'), u.replace(/^제?2종/, '제2종')];
    if (/오피스텔/.test(u)) alias.push('업무시설');
    if (/^근린생활시설$/.test(u)) alias.push('제2종근린생활시설', '제1종근린생활시설');
    pickUse(lists, alias, norm, false, what, use);
  }
  function pickUse(lists, alias, norm, exact, what, use) {
    for (const [id, attr] of lists) {
      const items = listItems(id).filter((x) => x.dataset[attr]);
      let a = null;
      for (const n of alias) {
        a = items.find((x) => norm(txt(x)) === n) || (!exact && items.find((x) => norm(txt(x)).includes(n) || n.includes(norm(txt(x)))));
        if (a) break;
      }
      if (a) { a.click(); log(`${what}: ${txt(a)} (네이버: ${use})`, 'ok'); }
      else log(`${what} "${use}" – 목록에 없어 직접 선택해주세요`, 'warn');
    }
  }

  const vis = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) if (n.hidden || getComputedStyle(n).display === 'none') return false;
    return !!el;
  };

  // [주소확인(필수)] 자동 클릭 – 결과 팝업은 사용자가 확인
  async function confirmAddress(L) {
    const btn = document.querySelector('#registForm .addressConfirm button.btn-address-confirm') || document.querySelector('button.btn-address-confirm');
    if (!btn || !vis(btn)) { log('주소확인 버튼이 없거나 이미 확인됨', 'info'); return; }
    // 페이지 경고창(alert)이 뜨지 않도록 미리 확인
    const t = (id) => (byId(id) ? txt(byId(id)) : '');
    const complex = byId('complexFlag') && byId('complexFlag').value;
    if (!complex) {
      if (['시/도', '시/군/구', '읍/면/동', ''].includes(t('naddr3Text')) || t('naddr1Text') === '시/도') { log('소재지가 다 선택되지 않아 [주소확인]을 누르지 않았습니다', 'warn'); return; }
      if (byId('setBun') && !byId('setBun').value.trim()) { log('본번이 없어 [주소확인]을 누르지 않았습니다', 'warn'); return; }
      const d = byId('detailAddr'), none = byId('nothing');
      const unit = /^(B|지하|-)?\s*\d+/i.test(String(L.floor || '').trim());
      if (N2M.WHOLE_TYPES.includes(L.offeringsGbn) && !L.ho && !unit && none) {
        if (!(d && d.value.trim()) && !none.checked) { none.click(); log('상세주소 없음 선택 (건물·토지 전체)', 'ok'); }
      } else if (d && !d.value.trim() && !(none && none.checked)) {
        const fl = String(L.floor || '').trim().replace(/층$/, '');
        const detail = L.ho ? `${String(L.ho).replace(/호$/, '')}호` : unit ? (/^(B|지하|-)/i.test(fl) ? `지하${fl.replace(/^(B|지하|-)\s*/i, '')}층` : `${fl}층`) : '';
        if (!detail) { log('상세주소가 없어 [주소확인]을 누르지 않았습니다 – 상세주소 입력 후 직접 눌러주세요', 'warn'); return; }
        setVal(d, detail);
        log(`상세주소: ${detail} (호 정보가 없어 층으로 넣음 – 필요하면 고쳐주세요)`, L.ho ? 'ok' : 'warn');
      }
    }
    btn.click();
    log('[주소확인(필수)] 눌렀습니다 – 결과 확인 중…', 'info');
    const res = await waitFor(() => {
      const ok = byId('mapOkMsg'), ng = byId('mapNotOkMsg');
      if (ok && vis(ok)) return 'ok';
      if (ng && vis(ng) && !vis(btn)) return null;
      const pop = document.querySelector('.popup-address-confirm');
      return pop && vis(pop) ? (ng && vis(ng) ? 'ng' : 'pop') : null;
    }, 15000);
    if (res === 'ok') log('주소확인: 확인완료 ✅ (팝업 내용을 확인 후 닫아주세요)', 'ok');
    else if (res === 'ng' || res === 'pop') log('주소확인: 지도에서 주소가 확인되지 않음 – 팝업을 보고 번지를 확인해주세요', 'warn');
    else log('주소확인 결과를 알 수 없습니다 – 화면을 확인해주세요', 'warn');
  }

  // ---------- 광고 등록 성공 → 건축물대장 열람 (옵션) ----------
  // [광고하기]는 사용자가 직접 누름. 등록에 성공했을 때만 페이지가 /offerings/verification 으로 넘어감
  let filled = null;
  document.addEventListener('click', (e) => {
    if (!e.isTrusted || !filled || !e.target.closest || !e.target.closest('#offeringsAdSave')) return;
    const L = Object.assign({}, filled);
    const v = (id) => (byId(id) ? String(byId(id).value || '').trim() : '');
    if (v('setBun')) L.jibun = (/^산/.test(String(filled.jibun || '')) ? '산 ' : '') + v('setBun') + (+v('setJi') ? '-' + v('setJi') : ''); // 화면에서 고친 번지
    const ho = v('detailAddr').match(/([A-Za-z]?\d+)\s*호/);
    if (ho) L.ho = ho[1];
    chrome.runtime.sendMessage({ type: 'N2M_LEDGER_ARM', listing: L }, () => void chrome.runtime.lastError);
  }, true);
  if (/^\/offerings\/verification/.test(location.pathname)) {
    watchElecForm();
    chrome.runtime.sendMessage({ type: 'N2M_LEDGER_FIRE' }, (r) => {
      void chrome.runtime.lastError;
      if (r && r.error) log('건축물대장: ' + r.error, 'warn');
      fillVerify().catch((e) => log('검증 정보 입력 오류: ' + e.message, 'err'));
    });
  }

  // 검증 화면: 검증방식·소유자 구분·소유자명·관계까지 입력. 의뢰인 확인 체크·서명과 결제는 사람이 직접 함
  // 전자 홍보확인서 작성 창은 같은 화면의 #setPopCanvasDiv 안에 단계마다 새로 그려짐 (프레임 아님)
  // 의뢰인 이름: 팝업에서 고른 이름을 넣고, 고르지 않았으면 저장된 이름을 버튼으로 보여줌. 확인 체크·서명·[다음]은 사람이 직접
  function watchElecForm() {
    const done = new WeakSet();
    let signed = false, ending = false, started = false;
    document.addEventListener('click', (e) => {
      if (e.isTrusted && e.target.closest && e.target.closest('#setPopCanvasDiv button')) signed = true;
    }, true);
    setInterval(async () => {
      // 홍보확인서 창이 열리면 [작성하기]를 한 번 누름 (첫 단계인 확인 체크 칸이 열릴 뿐, 체크는 의뢰인이 함)
      const form = byId('elecForm'), open = !!form && form.getAttribute('aria-hidden') === 'false', start = byId('elecSendStart');
      if (!open) started = false;
      else if (!started && start && vis(start) && byId('flagResend3') && byId('flagResend3').value !== 'Y') {
        started = true;
        const step = byId('setPopCanvasDiv');
        if (!step || !step.children.length) { start.click(); log('[작성하기]를 눌렀습니다 – 확인 체크와 서명은 의뢰인이 직접 하게 해주세요', 'warn'); }
      }
      const el = byId('typingOname');
      if (el && vis(el) && !done.has(el)) {
        done.add(el); // 같은 칸에는 한 번만: 사용자가 지우거나 고친 값을 되돌리지 않음
        if (!el.value.trim()) {
          const v = await askVerify(); // 이름 칸이 열린 순간의 선택을 읽음 (②를 누른 뒤에 골라도 반영)
          if (v && v.client && !el.value.trim()) putClient(el, v.client);
          else if (!el.value.trim()) clientButtons(el);
        }
      }
      // 사람이 서명까지 마치고 매경이 문서를 저장했을 때만 [작성완료] (재전송 화면은 누르면 바로 전송되므로 제외)
      const end = byId('elecSendEnd'), val = (id) => (byId(id) ? byId(id).value : '');
      const ready = () => signed && vis(end) && val('setConfirmdocUrl') && val('flagResend3') !== 'Y';
      if (!ending && end && ready()) {
        ending = true;
        await sleep(1500);
        if (ready()) { end.click(); log('전자 홍보확인서 [작성완료] – 첨부된 문서 내용을 확인해주세요', 'ok'); }
        signed = false; ending = false;
      }
    }, 400);
  }
  // [전자 홍보확인서 작성하기(클릭)]: 소유자명과 관계가 매경에 들어간 뒤에 누름 (없으면 매경이 경고창을 띄움)
  async function openElecForm(auto, nameEl) {
    const val = (id) => (byId(id) ? byId(id).value.trim() : '');
    const ready = () => val('setOname') && val('setOrel') && val('setOrel') !== '00' && val('type') === '구홍보확인서' &&
      (auto || document.activeElement !== nameEl()); // 직접 입력 중이면 다 쓸 때까지 기다림
    const opened = () => byId('elecForm') && byId('elecForm').getAttribute('aria-hidden') === 'false';
    if (!ready()) log('소유자명과 관계를 입력하면 전자 홍보확인서 창이 자동으로 열립니다.', 'info');
    const end = Date.now() + 10 * 60 * 1000;
    while (Date.now() < end) {
      if (opened() || val('setConfirmdocUrl')) return; // 이미 직접 열었거나 작성함
      const btn = byId('elecConfirmdocUrl');
      if (btn && !btn.disabled && ready()) {
        await sleep(800);
        if (!ready() || opened()) continue;
        byId('elecConfirmdocUrl').click();
        log('전자 홍보확인서 창을 열었습니다.', 'ok');
        return;
      }
      await sleep(500);
    }
  }
  function putClient(el, name) {
    setVal(el, name);
    log(`의뢰인 이름: ${name} – 실제 의뢰인이 맞는지 확인하고, 서명은 의뢰인이 직접 하게 해주세요`, 'warn');
  }
  async function clientButtons(el) {
    const { n2mLedger: o } = await STORE.get('n2mLedger');
    const names = [...new Set(((o && o.clients) || []).filter(Boolean))];
    if (!names.length) { log('의뢰인 이름을 직접 입력해주세요 (확장 팝업에 이름을 저장해두면 골라 넣을 수 있습니다)', 'info'); return; }
    const box = document.createElement('div');
    box.className = 'n2m-clients';
    box.style.cssText = 'margin:8px 0;display:flex;gap:6px;flex-wrap:wrap;justify-content:center';
    names.forEach((n) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = n;
      b.style.cssText = 'padding:6px 14px;border:2px solid #f36f21;border-radius:6px;background:#fff;color:#c4530f;font-size:15px;cursor:pointer';
      b.addEventListener('click', () => putClient(el, n));
      box.appendChild(b);
    });
    el.insertAdjacentElement('afterend', box);
    log('이 매물의 의뢰인 이름을 골라주세요 (주황색 버튼)', 'warn');
  }
  // 개인정보 동의: 팝업에서 이 매물의 소유자·의뢰인 동의를 받았다고 표시한 경우에만 체크
  function watchConsent() {
    const done = new WeakSet();
    let stop = false, said = false;
    document.addEventListener('click', (e) => { // 사용자가 직접 해제하면 다시 체크하지 않음
      const c = byId('consentRequired');
      if (e.isTrusted && c && e.target.closest && (e.target === c || e.target.closest('label[for="consentRequired"]'))) stop = true;
    }, true);
    const t = setInterval(() => {
      if (stop) { clearInterval(t); return; }
      const c = byId('consentRequired'); // 검증방식을 바꾸면 새로 그려지므로 새 칸마다 한 번씩
      if (!c || !vis(c.closest('.checkBox') || c) || done.has(c)) return;
      done.add(c);
      if (!c.checked) c.click();
      if (c.checked && !said) { said = true; log('개인정보 동의 체크 – 팝업에서 "동의를 받았습니다"로 표시한 매물입니다', 'ok'); }
    }, 400);
  }
  const askVerify = () => new Promise((res) => chrome.runtime.sendMessage({ type: 'N2M_VERIFY_GET' }, (r) => { void chrome.runtime.lastError; res(r); }));
  async function fillVerify() {
    let v = await askVerify();
    if (!v) return;
    if (v.type) {
      const want = v.type === 'mobile' ? '모바일' : '구홍보확인서';
      const radio = await waitFor(() => [...document.querySelectorAll('input[name="verifyType"]')].find((x) => x.value === want), 10000);
      if (!radio) { if (v.agreed) watchConsent(); log(`검증방식 "${want}"이 이 매물에는 없습니다 – 직접 선택해주세요`, 'warn'); return; }
      if (!radio.checked) radio.click();
      log(`검증방식: ${v.type === 'mobile' ? '모바일 확인' : '(구) 홍보확인서'}`, 'ok');
    }
    if (v.agreed) watchConsent();
    // 검증방식·개인/법인을 고르면 매경이 칸을 새로 그리므로 쓸 때마다 다시 찾음
    const nameEl = () => [...document.querySelectorAll('[id="inputOname"]')].find(vis) || null;
    const nameVal = () => (nameEl() ? nameEl().value.trim() : '');
    if (!(await waitFor(nameEl, 10000))) { log('소유자명 칸을 찾지 못했습니다 – 직접 입력해주세요', 'warn'); return; }
    if (!v.owner && v.ledger) {
      log('건축물대장이 열리면 소유자명이 자동으로 들어갑니다. 먼저 직접 입력해도 됩니다.', 'info');
      const end = Date.now() + 10 * 60 * 1000;
      while (!v.owner && !nameVal() && Date.now() < end) { await sleep(500); v = (await askVerify()) || v; }
    }
    const list = (v.owner && v.owner.owners) || [];
    if (!v.owner && nameVal()) log('소유자명을 직접 입력하셨습니다 – 개인/법인과 관계도 선택해주세요', 'warn'); else
    if (list.length !== 1 || /\*/.test(list[0].name)) {
      log(list.length > 1 ? `소유자가 여러 명입니다 (${list.map((o) => o.name).join(', ')}) – 소유자 정보를 직접 입력해주세요`
        : '소유자명을 읽지 못했습니다 – 건축물대장을 보고 직접 입력해주세요', 'warn');
    } else {
      const { name, corp } = list[0];
      const rel = corp === null ? '' : corp ? '직원' : '본인';
      const before = nameVal();
      const relEl = () => { const e = byId('selectOrel'); return e && vis(e) ? e : null; };
      const typeEl = () => byId(corp ? 'inputOwnerType2' : 'inputOwnerType1');
      // 빠진 것만 채움. 소유자명은 다른 선택 때문에 지워지지 않도록 맨 마지막에 넣음
      const fill = async (n) => {
        if (corp !== null && typeEl() && !typeEl().checked) { typeEl().click(); await sleep(400); }
        const sel = relEl();
        if (rel && sel && txt(sel) !== rel) {
          sel.click(); await sleep(300);
          const box = (relEl() || sel).closest('.selectBox') || sel.parentElement;
          const a = [...box.querySelectorAll('a')].find((x) => x.id !== 'selectOrel' && txt(x) === rel);
          if (a) { a.click(); await sleep(300); }
        }
        const el = nameEl();
        if (el && !el.value.trim()) {
          if (n < 2) setVal(el, name);
          else { // 입력 이벤트 때문에 지워지는 경우: 값과 input 신호만
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, name);
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        }
      };
      if (before && before !== name) log(`소유자명 칸에 이미 "${before}"이 있어 바꾸지 않았습니다 (대장: ${name})`, 'warn');
      // 화면이 늦게 다시 그려져 지워질 수 있어 몇 초 동안 확인하며 다시 채움
      for (const [n, ms] of [[0, 500], [1, 900], [2, 1200], [3, 1500]]) { await fill(n); await sleep(ms); }
      if (corp === null) log('개인/법인을 확실히 알 수 없어 선택하지 않았습니다 – 직접 선택해주세요', 'warn');
      else if (typeEl() && typeEl().checked) log(`소유자 구분: ${corp ? '법인' : '개인'}`, 'ok');
      else log(`소유자 구분(${corp ? '법인' : '개인'})을 선택하지 못했습니다 – 직접 선택해주세요`, 'warn');
      if (nameVal() === name) log(`소유자명: ${name}`, 'ok');
      else if (!nameVal()) log(`소유자명을 넣지 못했습니다 – "${name}"을 직접 입력해주세요`, 'err');
      if (rel && relEl()) {
        if (txt(relEl()) === rel) log(`의뢰인 관계: ${rel} – 실제 의뢰인과 다르면 바꿔주세요`, 'warn');
        else log(`의뢰인 관계 "${rel}"을 선택하지 못했습니다 – 직접 선택해주세요`, 'warn');
      }
    }
    if (v.type === 'promo') {
      openElecForm(list.length === 1 && nameVal() === list[0].name, nameEl);
    }
    log(v.agreed ? '결제는 내용을 확인한 뒤 직접 눌러주세요.' : '개인정보 동의와 결제는 내용을 확인한 뒤 직접 눌러주세요.', 'warn');
  }

  // 면적 검수기준: 건축물대장. 선택하면 매경이 대장 면적을 불러오므로 다른 면적을 다 넣은 뒤 마지막에 선택
  async function selectAreaStd(L) {
    const r = byId('setSqrVerifyStd2');
    if (!r || L.offeringsGbn === 'TJ' || !vis(r.closest('td') || r)) return;
    if (!r.checked) r.click();
    await sleep(800);
    if (!r.checked) { log('면적 검수기준(건축물대장)을 선택하지 못했습니다 – 직접 선택해주세요', 'warn'); return; }
    const none = /확인할 수 없습니다/.test(txt(byId('sqrVerifyStdTitle') || document.createElement('i')));
    log('면적 검수기준: 건축물대장', 'ok');
    log(none ? '매경이 대장 정보를 찾지 못했습니다. 면적이 건축물대장과 같은지 확인해주세요 (지금은 네이버 값).'
      : '건축물대장 창이 열리면 해당 건물·층을 골라 적용해주세요. 적용 전 면적은 네이버 값입니다.', 'warn');
  }

  // ---------- 메인 ----------
  async function main() {
    const { n2mPending } = await STORE.get('n2mPending');
    if (!n2mPending || !n2mPending.listing) return;
    if (Date.now() - n2mPending.createdAt > EXPIRE_MS) { await STORE.remove('n2mPending'); return; }

    if (/\/login/.test(location.pathname)) {
      log('매경 로그인 후 광고등록 화면으로 돌아오면 자동 입력이 이어집니다.', 'warn');
      return;
    }
    if (!location.pathname.startsWith('/offerings/ad_regist')) return;

    // 관리자가 차단한 기기/이메일이면 입력하지 않음
    const st = await new Promise((res) => chrome.runtime.sendMessage({ type: 'N2M_CHECK' }, (r) => { void chrome.runtime.lastError; res(r); }));
    if (!st || !st.registered || st.blocked || st.full) {
      await STORE.remove('n2mPending');
      log(st && (st.blocked || st.full) ? `${st.reason || '⛔ 사용이 중지된 기기입니다'}. 관리자에게 문의해주세요.${st.notice ? '\n' + st.notice : ''}` : '확장 팝업에서 사용자 등록(이메일)을 먼저 해주세요.', 'err');
      return;
    }

    const L = n2mPending.listing;
    const code = L.offeringsGbn;
    const gbnEl = await waitFor(() => byId('setOfferingsGbn'), 15000);
    if (!gbnEl) { log('광고등록 폼을 찾지 못했습니다.', 'err'); return; }

    // 1단계: 매물종류 선택 (선택 시 페이지가 새로고침됨)
    if (gbnEl.value !== code) {
      if ((n2mPending.typeTries || 0) >= 2) {
        log(`매물종류(${N2M.OFFERINGS[code]}) 자동 선택에 실패했습니다. 직접 선택해주세요.`, 'err');
        await STORE.remove('n2mPending');
        return;
      }
      n2mPending.typeTries = (n2mPending.typeTries || 0) + 1;
      await STORE.set({ n2mPending });
      const btn = byId('detailTypeitem' + code);
      if (!btn) { log('매물종류 버튼 없음: ' + code, 'err'); return; }
      log(`매물종류 선택: ${N2M.OFFERINGS[code]} (페이지가 새로고침됩니다)`);
      clickEl(byId('saleType' + btn.dataset.type));
      await sleep(500);
      clickEl(btn);
      // 새로고침이 안 되는 경우 대비
      await sleep(4000);
      if (byId('setOfferingsGbn').value !== code) return;
    }

    // 2단계: 이후 모든 항목 입력 (재실행 방지 위해 먼저 삭제)
    await STORE.remove('n2mPending');
    await STORE.set({ n2mLast: { listing: L, at: Date.now() } });
    filled = L;
    log(`매물종류: ${N2M.OFFERINGS[code]}`, 'ok');

    if (N2M.COMPLEX_TYPES.includes(code)) {
      if (await fillAddress(L)) {
        if (await fillComplex(L)) {
          await fillDongHo(L);
          await fillSqr(L);
        }
      }
    } else {
      await fillAddress(L);
    }

    await fillDetails(L);
    fillBuildingUse(L);
    await confirmAddress(L);
    await fillArea(L);
    await selectAreaStd(L);
    log('자동 입력 완료. 사진·상세주소·⚠️ 항목을 확인한 뒤 맨 아래 [광고하기]를 직접 눌러주세요.', 'ok');
  }

  main().catch((e) => log('오류: ' + e.message, 'err'));
})();
