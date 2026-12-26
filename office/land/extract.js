// 네이버 부동산 페이지에서 현재 보고 있는 매물 정보를 추출
(() => {
  if (window.__nblNaver) return;
  window.__nblNaver = true;

  const captures = []; // { url, data, t }
  // 광고 서버의 응답 주소에도 매물번호가 들어 있다. 네이버 부동산 서버의 응답만 매물 정보로 쓴다.
  const isLand = (url) => { try { return /(^|\.)land\.naver\.com$/.test(new URL(url, location.href).hostname); } catch (e) { return false; } };
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__nbl !== true || !isLand(e.data.url)) return;
    captures.push({ url: e.data.url, data: e.data.data, t: Date.now() });
    if (captures.length > 300) captures.shift();
  });
  window.postMessage({ __nblReplay: true }, '*');

  function currentArticleNo() {
    try {
      const u = new URL(location.href);
      return u.searchParams.get('articleNo') || u.searchParams.get('articleId') || u.searchParams.get('atclNo') ||
        (location.pathname.match(/articles?\/(\d+)/) || [])[1] || null;
    } catch (e) { return null; }
  }

  function findTargetObj(obj, id) {
    let found = null;
    (function walk(o, d) {
      if (found || !o || typeof o !== 'object' || d > 10) return;
      if (!Array.isArray(o)) {
        for (const k of ['articleNo', 'articleId', 'atclNo', 'articleNumber']) {
          if (o[k] != null && String(o[k]) === String(id)) { found = o; return; }
        }
      }
      for (const v of Object.values(o)) walk(v, d + 1);
    })(obj, 0);
    return found;
  }

  function flatten(obj, map) {
    (function walk(o, d) {
      if (!o || typeof o !== 'object' || d > 10) return;
      const entries = Array.isArray(o) ? o.slice(0, 5).map((v, i) => [String(i), v]) : Object.entries(o);
      for (const [k, v] of entries) {
        if (v == null || v === '') continue;
        // 중개사무소 정보는 건너뛴다. 사무소 주소가 매물 주소로 섞이면 안 된다.
        if (typeof v === 'object') { if (!/realtor|broker/i.test(k)) walk(v, d + 1); continue; }
        const key = k.toLowerCase();
        if (!(key in map)) map[key] = v;
      }
    })(obj, 0);
    return map;
  }

  function nextData() {
    const el = document.getElementById('__NEXT_DATA__');
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (e) { return null; }
  }

  // ---- fin.land.naver.com (Next.js App Router) : 페이지에 심어진 React Query 상태 읽기 ----
  function sliceJson(s, i) {
    let depth = 0, inStr = false, esc = false;
    for (let j = i; j < s.length; j++) {
      const c = s[j];
      if (inStr) {
        if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') inStr = true;
      else if (c === '[' || c === '{') depth++;
      else if (c === ']' || c === '}') { depth--; if (depth === 0) return s.slice(i, j + 1); }
    }
    return null;
  }

  function flightPayload() {
    let buf = '';
    document.querySelectorAll('script:not([src])').forEach((sc) => {
      const t = sc.textContent || '';
      if (!t.includes('__next_f.push')) return;
      const m = t.match(/__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/);
      if (!m) return;
      try { const arr = JSON.parse(m[1]); if (arr[0] === 1 && typeof arr[1] === 'string') buf += arr[1]; } catch (e) {}
    });
    return buf;
  }

  // [{ articleNumber, result, kind }]
  function finlandEntries() {
    const out = [];
    const payload = flightPayload();
    let pos = 0;
    while ((pos = payload.indexOf('"queries":[', pos)) !== -1) {
      const js = sliceJson(payload, pos + '"queries":'.length);
      pos += 10;
      if (!js) continue;
      try {
        JSON.parse(js).forEach((q) => {
          const result = q && q.state && q.state.data && q.state.data.result;
          if (!result || typeof result !== 'object') return;
          const qk = (q.queryKey && q.queryKey[1]) || {};
          out.push({ articleNumber: qk.articleNumber ? String(qk.articleNumber) : '', result, kind: q.queryKey && q.queryKey[0] });
        });
      } catch (e) {}
    }
    // 화면 이동(클릭) 후 새로 받아온 API 응답
    const fromCap = [];
    captures.forEach((c) => {
      const result = c.data && c.data.result;
      if (!result || typeof result !== 'object' || Array.isArray(result)) return;
      const ad = result.detailInfo && result.detailInfo.articleDetailInfo;
      const m = String(c.url).match(/(?:articleNumber|articleId|articleNo)=(\d+)|articles?\/(\d+)/);
      fromCap.push({ articleNumber: String((ad && ad.articleNumber) || result.articleNumber || (m && (m[1] || m[2])) || ''), result, kind: c.url });
    });
    // 번호가 없는 응답(예: 지번키)은 바로 앞뒤에 받은 같은 매물 응답의 번호를 붙임
    fromCap.forEach((e, i) => {
      if (e.articleNumber || !(e.result.key || e.result.type || e.result.address)) return;
      for (let d = 1; d <= 3 && !e.articleNumber; d++) {
        const near = [fromCap[i - d], fromCap[i + d]].find((x) => x && x.articleNumber && (x.result.priceInfo || x.result.detailInfo));
        if (near) e.articleNumber = near.articleNumber;
      }
    });
    return out.concat(fromCap);
  }

  const isOffice = (e) => !!(e.result.brokerageName || /realtor|broker/i.test(String(e.kind || '')));
  function officeOf(id) {
    const e = finlandEntries().reverse().find((x) => x.result.brokerageName && (!x.articleNumber || x.articleNumber === String(id))), r = e && e.result;
    return r ? { name: r.brokerageName, owner: r.brokerName || '', reg: r.businessRegistrationNumber || '', addr: typeof r.address === 'string' ? r.address : '', tel: (r.phone && (r.phone.brokerage || r.phone.mobile)) || '' } : null;
  }

  function finlandData(id) {
    const all = finlandEntries().filter((e) => !isOffice(e));
    if (!all.length) return null;
    let list = id ? all.filter((e) => e.articleNumber === String(id)) : [];
    if (!list.length) {
      // 번호를 모르면 가장 최근에 받은 상세정보 기준
      const last = all.slice().reverse().find((e) => e.result.priceInfo && e.articleNumber);
      if (!last) return null;
      list = all.filter((e) => e.articleNumber === last.articleNumber);
    }
    const basic = list.slice().reverse().find((e) => e.result.priceInfo || e.result.detailInfo);
    const key = list.slice().reverse().find((e) => e.result.type || e.result.address);
    if (!basic && !key) return null;
    return { articleNumber: list[0].articleNumber, basic: basic ? basic.result : {}, key: key ? key.result : {} };
  }

  function collectMap(id, preset) {
    const map = preset || {};
    const list = captures.filter((c) => !/realtor|broker/i.test(c.url)).reverse();
    const nd = nextData();
    if (nd) list.push({ url: location.href, data: nd });
    if (id) {
      // 1) URL에 매물번호가 들어간 응답(상세 API) 우선
      list.filter((c) => c.url.includes(id)).forEach((c) => flatten(c.data, map));
      // 2) 목록 응답 안에서 해당 매물 항목
      list.forEach((c) => { const o = findTargetObj(c.data, id); if (o) flatten(o, map); });
    } else {
      list.filter((c) => /article/i.test(c.url)).slice(0, 3).forEach((c) => flatten(c.data, map));
    }
    return map;
  }

  function pick(map, keys) {
    for (const k of keys) {
      const v = map[k.toLowerCase()];
      if (v != null && v !== '') return v;
    }
    return '';
  }

  // 화면 텍스트(라벨/값)에서 보조 추출
  function domPairs() {
    const pairs = {};
    const add = (l, v) => {
      l = (l || '').replace(/\s+/g, ' ').trim();
      v = (v || '').replace(/\s+/g, ' ').trim();
      if (l && v && l.length <= 20 && v.length <= 2000 && !(l in pairs)) pairs[l] = v;
    };
    document.querySelectorAll('tr').forEach((tr) => {
      const ths = tr.querySelectorAll('th'); const tds = tr.querySelectorAll('td');
      ths.forEach((th, i) => tds[i] && add(th.innerText, tds[i].innerText));
    });
    document.querySelectorAll('dt').forEach((dt) => {
      const dd = dt.nextElementSibling;
      if (dd && dd.tagName === 'DD') add(dt.innerText, dd.innerText);
    });
    document.querySelectorAll('[class*="title"],[class*="label"],[class*="Title"],[class*="Label"],[class*="term"],[class*="Term"]').forEach((el) => {
      const sib = el.nextElementSibling;
      if (sib && el.innerText && el.innerText.length <= 20) add(el.innerText, sib.innerText);
    });
    return pairs;
  }

  function findPair(pairs, rx) {
    for (const [k, v] of Object.entries(pairs)) if (rx.test(k)) return v;
    return '';
  }

  // 화면에 보이는 매물설명 (span, 클래스 이름이 '…_description'). 같은 이름의 p는 매물특징이다.
  function shownDesc() {
    const root = document.querySelector('#article_detail') || document;
    return [...root.querySelectorAll('span[class$="_description"]')].map((e) => (e.innerText || '').trim()).filter((t) => /[가-힣]/.test(t)).sort((a, b) => b.length - a.length)[0] || '';
  }

  function extract() {
    const p = domPairs();
    const canon = document.querySelector('link[rel="canonical"]');
    const id = (findPair(p, /^매물\s*번호$/).match(/\d{6,}/) || [])[0] || currentArticleNo() ||
      ((canon && canon.href.match(/articles\/(\d+)/)) || [])[1] || null;
    const fin = finlandData(id);
    const pre = {};
    if (fin) { flatten(fin.key, pre); flatten(fin.basic, pre); }
    const m = collectMap(id, pre);
    const out = { source: location.href, articleNo: id || (fin && fin.articleNumber) || pick(m, ['articleNo', 'articleId']) };

    // 상세 패널의 매물 종류 표시(예: "사무실") 우선, 없으면 코드
    const hl = document.querySelector('#article_detail [class*="highlight"]');
    out.offeringsGbn = N2M.offeringsCode(hl && hl.innerText) ||
      N2M.offeringsCode(pick(m, ['realEstateTypeCode', 'realEstateType', 'realestateTypeName', 'realEstateTypeName'])) ||
      N2M.offeringsCode(findPair(p, /매물\s*종류|건물\s*유형|유형/));
    out.offerGbn = N2M.tradeCode(pick(m, ['tradeTypeCode', 'tradeType', 'tradeTypeName']));

    out.complexName = pick(m, ['complexName', 'articleName', 'complexNm', 'hscpNm']) || '';
    out.cortarNo = String(pick(m, ['cortarNo', 'legalDivisionNumber', 'legalDongCode', 'legalDivisionCode', 'bjdCode']) || '');
    out.city = pick(m, ['cityName', 'cityNm']);
    out.gu = pick(m, ['divisionName', 'divisionNm', 'guName']);
    out.dongArea = pick(m, ['sectionName', 'sectionNm', 'dongName2']);
    const addr = pick(m, ['exposureAddress', 'address', 'roadAddress', 'jibunAddress', 'detailAddress']) || findPair(p, /소재지|주소/);
    out.address = addr;
    if ((!out.city || !out.gu || !out.dongArea) && addr) {
      const parts = String(addr).split(/\s+/);
      out.city = out.city || parts[0] || '';
      out.gu = out.gu || parts[1] || '';
      out.dongArea = out.dongArea || (parts.find((x, i) => i >= 2 && /(동|가|리|읍|면)$/.test(x)) || '');
    }

    let dong = pick(m, ['buildingName', 'buildingDongName', 'dongNm', 'dongName']) || findPair(p, /^동$|해당\s*동/);
    out.dong = String(dong || '').replace(/동$/, '');
    out.ho = String(pick(m, ['hoNm', 'hoNo', 'hoName']) || '').replace(/호$/, '');

    // 가격(만원)
    out.dealPrice = N2M.priceManwon(pick(m, ['dealPrice', 'dealOrWarrantPrc', 'price']));
    out.deposit = N2M.priceManwon(pick(m, ['warrantPrice', 'warrantyPrice', 'deposit', 'depositPrice']));
    out.rent = N2M.priceManwon(pick(m, ['rentPrice', 'monthlyRent', 'monthlyRentPrice', 'rentPrc']));

    // 면적/층/방
    out.supplySpace = N2M.num(pick(m, ['supplySpace', 'supplyArea', 'area1', 'spc1']));
    out.exclusiveSpace = N2M.num(pick(m, ['exclusiveSpace', 'exclusiveArea', 'area2', 'spc2']));
    let floor = pick(m, ['correspondingFloorCount', 'targetFloor', 'floor', 'floorInfo', 'flrInfo']);
    let totFloor = pick(m, ['totalFloorCount', 'totalFloor']);
    if (typeof floor === 'string' && floor.includes('/')) { const [a, b] = floor.split('/'); floor = a; totFloor = totFloor || b; }
    out.floor = String(floor || '').replace(/층/, '');
    out.totalFloor = String(totFloor || '').replace(/층/, '');
    out.rooms = N2M.num(pick(m, ['roomCount', 'roomCnt']));
    out.baths = N2M.num(pick(m, ['bathroomCount', 'bathRoomCount', 'bathCnt']));
    const seenDir = findPair(p, /^(방향|향)$/).replace(/\([^)]*\)/g, ''); // 화면: '(주된 출입구 기준) 남향'
    out.direction = N2M.directionCode(/[동서남북]/.test(seenDir) ? seenDir : pick(m, ['directionTypeCode', 'direction', 'directionTypeName', 'directionName']) || findPair(p, /^방향/));
    const base = String(pick(m, ['directionBaseTypeCode', 'directionBaseTypeName', 'directionStandard']) || findPair(p, /^방향/));
    out.directionBase = /안방|MAIN|ROOM/i.test(base) && !/거실|LIVING/i.test(base) ? 'B' : 'A';

    out.moveIn = String(pick(m, ['moveInPossibleYmd', 'moveInDate', 'moveInPossibleDate', 'moveInTypeName', 'moveInTypeCode']) || findPair(p, /입주\s*가능/));
    out.moveInNegotiable = /협의/.test(out.moveIn + ' ' + pick(m, ['moveInDiscussionPossibleYN', 'isMoveInNegotiable']));
    out.feature = String(pick(m, ['articleFeatureDescription', 'articleFeatureDesc', 'featureDescription', 'articleFeature']) || findPair(p, /매물\s*특징/));
    // 'description'은 광고 설정에도 쓰는 이름이라 화면의 매물설명을 먼저 보고, 한글이 있는 글만 쓴다.
    const loose = String(pick(m, ['description']) || '');
    out.description = String(pick(m, ['detailDescription', 'articleDescription']) || shownDesc() || (/[가-힣]/.test(loose) ? loose : '') || findPair(p, /매물\s*설명|상세\s*설명|중개사\s*설명/));
    out.loan = N2M.priceManwon(pick(m, ['financePrice', 'loanPrice']));
    out.managementFee = pick(m, ['monthlyManagementCost', 'managementFee', 'monthlyManagementFee', 'managementCost',
      'maintenanceFee', 'managementFeeAmount', 'monthlyManagementFeeAmount']) || findPair(p, /^(월\s*)?관리비/);
    if (!out.managementFee || !/\d/.test(String(out.managementFee))) {
      // 설명 글 속 "기본관리비: 200만" / "관리비 25만원"
      const fm = (out.description + '\n' + out.feature).match(/관리비\s*[:：]?\s*(약\s*)?([\d.,]+\s*만?\s*원?)/);
      if (fm) out.managementFee = fm[2].replace(/\s/g, '');
    }
    // 주차 / 사용승인일
    out.totalParking = N2M.num(pick(m, ['totalParkingCount', 'parkingCount', 'totalParkingCnt', 'parkingCountTotal'])) ||
      N2M.num((findPair(p, /총\s*주차/).match(/[\d,]+/) || [])[0]);
    const pp = pick(m, ['isParkingPossible', 'parkingPossibleYN', 'parkingPossibleYn']);
    out.parkingPossible = pp === true || /^(true|Y)$/i.test(String(pp)) ? 'Y' : pp === false || /^(false|N)$/i.test(String(pp)) ? 'N' : '';
    const bd = String(pick(m, ['buildingConjunctionDate', 'useApprovalDate', 'useApproveYmd', 'approvalDate', 'completionDate']) ||
      findPair(p, /사용\s*승인|준공/)).replace(/\D/g, '');
    out.buildDate = bd.length >= 8 ? bd.slice(0, 8) : bd.length === 6 ? bd : '';
    const bdt = String(pick(m, ['buildingConjunctionDateType']) || '');
    out.buildDateType = { CDY01: 'A', CDY02: 'B', CDY03: 'C' }[bdt] || 'A';

    // fin.land: 금액은 모두 '원' 단위 → 만원으로 정확히 변환 (작은 월세도 안전)
    if (fin && fin.basic.priceInfo) {
      const pi = fin.basic.priceInfo;
      const man = (v) => (v == null || v === '' || isNaN(+v) ? '' : Math.round(+v / 10000));
      if (pi.dealAmount != null || pi.dealPrice != null) out.dealPrice = man(pi.dealAmount != null ? pi.dealAmount : pi.dealPrice);
      if (pi.warrantyAmount != null) out.deposit = man(pi.warrantyAmount);
      if (pi.rentAmount != null) out.rent = man(pi.rentAmount);
      if (pi.loan) out.loan = man(pi.loan);
      if (out.offerGbn === 'S' && !out.dealPrice && pi.warrantyAmount) out.dealPrice = man(pi.warrantyAmount);
    }
    if (fin) {
      const mv = fin.basic.detailInfo && fin.basic.detailInfo.movingInInfo;
      if (mv && mv.movingInNegotiation) out.moveInNegotiable = true;
      const domMove = findPair(p, /입주\s*가능/);
      if (domMove) out.moveIn = domMove;
      else if (mv && mv.movingInDate) out.moveIn = String(mv.movingInDate);
      else if (mv && mv.movingInType === 'MV001') out.moveIn = '즉시입주';
      // 지번(PNU 19자리: 법정동10 + 산1 + 본번4 + 부번4)
      const pnu = String((fin.key.key && fin.key.key.pnu) || pick(m, ['pnu']) || '');
      if (/^\d{19}$/.test(pnu)) {
        const bon = +pnu.slice(11, 15), bu = +pnu.slice(15, 19);
        out.jibun = (pnu[10] === '2' ? '산 ' : '') + bon + (bu ? '-' + bu : '');
      }
      // 동 이름: 페이지 제목 "성수동2가 대형사무실"의 첫 단어
      if (!out.dongArea) {
        const w = (document.title || '').trim().split(/\s+/)[0] || '';
        if (/(동|가|리|읍|면)\d*$|\d가$/.test(w)) out.dongArea = w;
      }
      out.buildingUse = (fin.basic.detailInfo && fin.basic.detailInfo.articleDetailInfo && fin.basic.detailInfo.articleDetailInfo.buildingUse) || '';
    }

    // 건축물 용도: 상세정보에 없으면 다른 응답에서
    if (!out.buildingUse) out.buildingUse = String(pick(m, ['buildingUse', 'buildingUseName', 'mainPurpsCdNm', 'mainPurposeName']) || '');
    if (!out.buildingUse) out.buildingUse = findPair(p, /(건축물\s*)?(주\s*)?용도/) || '';
    // 단지 상세 없이 PNU만 있는 경우
    if (!out.jibun) {
      const pnu = String(pick(m, ['pnu']) || '');
      if (/^\d{19}$/.test(pnu)) out.jibun = (pnu[10] === '2' ? '산 ' : '') + +pnu.slice(11, 15) + (+pnu.slice(15, 19) ? '-' + +pnu.slice(15, 19) : '');
    }
    // 좌표 (경도 x / 위도 y)
    out.lng = N2M.num(pick(m, ['xCoordinate', 'longitude', 'lng', 'xcoordinate', 'lon']));
    out.lat = N2M.num(pick(m, ['yCoordinate', 'latitude', 'lat', 'ycoordinate']));
    // 목록 응답(지도 목록)에서 찾은 매물: 금액이 '원' 단위
    if (id && !(fin && fin.basic.priceInfo)) {
      let item = null;
      captures.slice().reverse().some((c) => { const o = findTargetObj(c.data, id); if (o && o.priceInfo) { item = o; return true; } return false; });
      if (item && item.priceInfo && item.realEstateType) {
        const pi = item.priceInfo;
        const man = (v) => (v == null || v === '' || isNaN(+v) ? '' : Math.round(+v / 10000));
        if (+pi.dealPrice) out.dealPrice = man(pi.dealPrice);
        if (pi.warrantyPrice != null) out.deposit = man(pi.warrantyPrice);
        if (pi.rentPrice != null) out.rent = man(pi.rentPrice);
        if (pi.managementFeeAmount) out.managementFee = String(pi.managementFeeAmount);
        const ad = item.address || {};
        out.cortarNo = out.cortarNo || String(ad.legalDivisionNumber || '');
        out.dongArea = out.dongArea || ad.sector || '';
        out.gu = out.gu || ad.division || '';
        out.city = out.city || ad.city || '';
      }
    }

    // --- 화면 텍스트 보조 ---
    if (!out.supplySpace || !out.exclusiveSpace) {
      const s = findPair(p, /공급.*전용|계약.*전용|면적/);
      const nums = (s.match(/[\d.]+(?=\s*㎡)/g) || s.match(/[\d.]+/g) || []).map(Number);
      if (nums.length >= 2) { out.supplySpace = out.supplySpace || nums[0]; out.exclusiveSpace = out.exclusiveSpace || nums[1]; }
    }
    if (!out.floor) {
      const s = findPair(p, /해당층|층/);
      const mm = s.match(/([^\s/]+)\s*\/\s*(\d+)/);
      if (mm) { out.floor = mm[1].replace(/층/, ''); out.totalFloor = out.totalFloor || mm[2]; }
    }
    if (!out.rooms) {
      const s = findPair(p, /방수|방\s*\/\s*욕실/);
      const mm = s.match(/(\d+)\s*\/\s*(\d+)/);
      if (mm) { out.rooms = +mm[1]; out.baths = out.baths || +mm[2]; }
    }
    if (!out.offerGbn || (!out.dealPrice && !out.deposit)) {
      const txt = document.body ? document.body.innerText : '';
      const mm = txt.match(/(매매|전세|월세|단기임대)\s+([\d억,\s]+?)(?:\s*\/\s*([\d,]+))?(?=\s|$)/);
      if (mm) {
        out.offerGbn = out.offerGbn || N2M.tradeCode(mm[1]);
        if (mm[1] === '매매') out.dealPrice = out.dealPrice || N2M.priceManwon(mm[2]);
        else { out.deposit = out.deposit || N2M.priceManwon(mm[2]); if (mm[3]) out.rent = out.rent || N2M.priceManwon(mm[3]); }
      }
    }
    // 보고서용: 매물 사진 / 시설 태그
    out.photos = collectPhotos(out.articleNo);
    out.facilities = collectFacilities(fin, p);
    // 블로그 매물 정보 표에 쓰는 값
    out.office = officeOf(out.articleNo);
    out.baseText = (String(pick(m, ['directionStandard'])) || (findPair(p, /^(향|방향)$/).match(/\(([^)]*기준)\)/) || [])[1] || '').trim();
    if (!out.baths) out.baths = N2M.num((findPair(p, /^화장실\s*수?$/).match(/\d+/) || [])[0]);
    if (/^\s*-\s*$/.test(String(out.managementFee))) out.managementFee = '';
    const bad = pick(m, ['isIllegalBuilding']);
    out.illegal = bad === true || String(bad) === 'true';
    out.addressHidden = String(pick(m, ['isAddressExposed'])) === 'false';
    // 면적 칸에는 '면적 단위 변경' 버튼 글자가 함께 들어 있어 숫자와 단위만 꺼낸다.
    const areaOf = (rx) => {
      const mm = findPair(p, rx).match(/([\d,.]+)\s*(평|㎡)/), n = mm && Number(mm[1].replace(/,/g, ''));
      return !n ? '' : mm[2] === '평' ? `${mm[1]}평 (약 ${Math.round(n * 3.305785).toLocaleString('en-US')}㎡)` : `${mm[1]}㎡ (약 ${Math.round(n / 3.305785).toLocaleString('en-US')}평)`;
    };
    out.totalArea = areaOf(/^연면적/); out.landArea = areaOf(/^대지\s*면적/); out.buildArea = areaOf(/^건축\s*면적/);
    out.loanText = findPair(p, /^융자금?$/).replace(/^-$/, '');
    // 통건물: '지상층/지하층 4/B1층'
    const gf = findPair(p, /^지상층\s*\/\s*지하층$/).match(/(\d+)\s*층?\s*\/\s*(?:B|지하)?\s*(\d+)?/i);
    if (gf) { out.groundFloor = +gf[1]; out.underFloor = +(gf[2] || 0); out.floor = ''; out.totalFloor = gf[1]; }
    out.hasPhotos = String(pick(m, ['isArticleImageExist'])) === 'true';
    out.capturedCount = captures.length;
    return out;
  }

  // 매물 사진 주소 (화면 썸네일 + 받아온 데이터). 파일 이름이 매물번호로 시작하는 것만.
  const PHOTO_RX = /https?:\/\/landthumb-phinf\.pstatic\.net\/[^"'\s\\)<>]+?\.(?:jpe?g|png|gif|webp)/gi;
  function collectPhotos(id) {
    const seen = new Set(), list = [];
    const add = (u, any) => {
      const base = String(u).split('?')[0].replace(/^http:/, 'https:');
      if (!any && id && !base.split('/').pop().startsWith(String(id))) return;
      if (!seen.has(base)) { seen.add(base); list.push(base); }
    };
    const imgs = [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src || '').filter((s) => /landthumb-phinf\.pstatic\.net/.test(s));
    imgs.forEach((s) => add(s, false));
    const texts = captures.map((c) => { try { return JSON.stringify(c.data); } catch (e) { return ''; } });
    try { texts.push(flightPayload()); } catch (e) { /* 없음 */ }
    texts.forEach((t) => {
      const s = String(t).replace(/\\+\//g, '/');
      (s.match(PHOTO_RX) || []).forEach((u) => add(u, false));
      // 서버 이름 없이 경로만 오는 응답
      for (const r of s.matchAll(/"(\/\d{8}_\d+\/[^"\s]+?\.(?:jpe?g|png|gif|webp))/gi)) add('https://landthumb-phinf.pstatic.net' + r[1], false);
    });
    // 파일 이름 규칙이 다른 매물: 상세 화면의 썸네일 버튼 사진을 그대로 사용
    if (!list.length) {
      document.querySelectorAll('#article_detail button.thumbnail img, button.thumbnail img, [class*="article_summary"] img').forEach((i) => {
        const s = i.currentSrc || i.src || '';
        if (/pstatic\.net/.test(s)) add(s, true);
      });
    }
    return list;
  }

  // 시설 코드 → 한글 (fin.land facilityInfo). 모르는 코드는 빼고 화면 글자로 보충.
  const FACILITY_NAMES = [
    [/ELEVATOR/, '엘리베이터'], [/STAND/, '스탠드에어컨'], [/WALL/, '벽걸이에어컨'], [/SYSTEM|CEILING/, '시스템에어컨'],
    [/CENTRAL.*(AIR|COOL)/, '중앙냉방'], [/GUARD|SECURITY_OFFICE|KEEPER/, '경비원'], [/CCTV/, 'CCTV'], [/INTERPHONE|INTERCOM/, '인터폰'],
    [/VIDEO/, '비디오폰'], [/CARD/, '카드키'], [/DOOR_?LOCK/, '도어락'], [/FIRE/, '화재경보기'], [/SPRINKLER/, '스프링클러'],
    [/BIDET/, '비데'], [/WATER_?PURIFIER/, '정수기'], [/PARKING/, '주차'], [/RESTROOM|TOILET/, '내부화장실'], [/LOADING/, '화물용 승강기'],
  ];
  function collectFacilities(fin, pairs) {
    const out = [];
    const push = (t) => { t = String(t || '').trim(); if (t && t.length <= 15 && !out.includes(t)) out.push(t); };
    const fi = fin && fin.basic && fin.basic.detailInfo && fin.basic.detailInfo.facilityInfo;
    if (fi) Object.values(fi).forEach((v) => {
      if (!Array.isArray(v)) return;
      v.forEach((code) => {
        const s = String(code);
        if (/[가-힣]/.test(s)) return push(s);
        const hit = FACILITY_NAMES.find(([rx]) => rx.test(s.toUpperCase()));
        if (hit) push(hit[1]);
      });
    });
    ['시설', '냉방시설', '보안시설', '기타시설', '옵션'].forEach((k) => {
      const v = pairs[k];
      if (v) v.split(/[,·\n/]+/).forEach(push);
    });
    return out.slice(0, 10);
  }

  // 좌표 → 지번 (페이지의 네이버 지도 기능 이용, 없으면 null)
  function pageGeo(x, y) {
    return new Promise((resolve) => {
      const reqId = 'g' + Date.now() + Math.random();
      const done = (r) => { window.removeEventListener('message', on); clearTimeout(t); resolve(r); };
      const on = (e) => { if (e.source === window && e.data && e.data.__rankGeoRes && e.data.reqId === reqId) done(e.data.result); };
      const t = setTimeout(() => done(null), 8000);
      window.addEventListener('message', on);
      window.postMessage({ __rankGeo: true, reqId, x, y }, '*');
    });
  }

  async function extractFull() {
    const out = extract();
    if (!out.jibun && out.lat && out.lng) {
      let g = await pageGeo(out.lng, out.lat);
      if (!(g && g.bun)) { const k = await N2M.apiGeo(out.lng, out.lat); out.geoError = [g && g.error, k.error].filter(Boolean).join(' / '); if (k.bun) g = k; }
      if (g && g.bun) {
        out.jibun = (g.mountain ? '산 ' : '') + g.bun + (g.ji ? '-' + g.ji : '');
        out.jibunVia = g.via;
        if (!out.cortarNo && g.code) out.cortarNo = g.code;
        if (!out.dongArea && g.dong) out.dongArea = g.dong;
      }
    } else if (out.jibun) out.jibunVia = '네이버 매물정보';
    return out;
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg && msg.type === 'NBL_EXTRACT') {
      // 최상위 프레임만 응답(프레임이 여러 개일 때 중복 방지), 단 데이터가 있는 프레임 우선
      if (window.top !== window && captures.length === 0) return false;
      Promise.resolve().then(extract).then((listing) => sendResponse({ ok: true, listing }))
        .catch((e) => sendResponse({ ok: false, error: String(e) }));
      return true;
    }
    return false;
  });
})();
