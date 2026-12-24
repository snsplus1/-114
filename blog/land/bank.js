// 부동산뱅크 관리자 화면: 로그인된 화면에서 네이버 매물관리 목록과 매물 상세를 읽는다. 저장·전송 요청은 보내지 않는다.
// 상세 화면에는 소유자 이름과 연락처도 들어 있다. 아래에서 고른 값만 밖으로 넘긴다.
(() => {
  if (globalThis.__nblBk) return;
  const BASE = '/novo-agency/view/offerings/';
  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const pos = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return n > 0 ? n : ''; };
  const parse = html => new DOMParser().parseFromString(html, 'text/html');
  const plain = t => { const e = document.createElement('textarea'); e.innerHTML = String(t ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''); return e.value.replace(/\r/g, '').trim(); };
  const HOME = ['AP', 'JS', 'OP', 'RB', 'RC', 'AB', 'JB', 'OB', 'VL', 'DD', 'JW', 'SJ', 'OR'];
  // 건축물 용도 코드
  const USAGE = { USG01: '단독주택', USG02: '공동주택', USG03: '제1종 근린생활시설', USG04: '제2종 근린생활시설', USG05: '문화 및 집회시설', USG06: '종교시설', USG07: '판매시설', USG08: '운수시설', USG09: '의료시설', USG10: '교육연구시설', USG11: '노유자시설', USG13: '운동시설', USG14: '업무시설', USG15: '숙박시설', USG17: '공장', USG18: '창고시설' };
  async function get(path) {
    const r = await fetch(BASE + path, { credentials: 'include' });
    if (/login/i.test(new URL(r.url).pathname)) throw new Error('로그인이 풀렸습니다.');
    if (!r.ok) throw new Error(`부동산뱅크 응답 오류 ${r.status}`);
    return new TextDecoder('euc-kr').decode(await r.arrayBuffer());
  }

  async function page(n) {
    const d = parse(await get(`NaverOfferingsList.neo?status_gbn=70&list_cnt=100&page=${n}`));
    if (!d.getElementById('list_cnt')) throw new Error('부동산뱅크 로그인이 풀렸거나 목록 화면이 바뀌었습니다.');
    const rows = [];
    for (const tr of d.querySelectorAll('tr')) {
      if (tr.querySelector('table')) continue;
      const m = tr.innerHTML.match(/goDetail\(\s*'(\d+)',\s*'(\w+)',\s*'(\w+)'/);
      if (!m || /노출종료|거래완료|전송실패|기간만료/.test(tr.textContent)) continue;
      const c = [...tr.cells].map(x => clean(x.textContent));
      rows.push({ no: m[1], key: `bk:${m[1]}`, kind: m[2], offer: m[3], naver: c.join(' ').match(/\((\d{8,12})\)/)?.[1] || '', sig: `bank|${c.slice(3, 10).join('|')}` });
    }
    return { rows, expected: +(clean(d.body.textContent).match(/서비스중\s*\(([\d,]+)\)/)?.[1] || '0').replace(/,/g, '') };
  }

  async function detail(row) {
    // 거래 종류 값은 뱅크 목록 화면이 상세를 열 때 쓰는 것과 같다
    const offer = 'ADEFHI'.includes(row.offer) ? 'P' : row.offer === 'B' ? 'L' : row.offer === 'J' ? 'S' : 'M';
    const d = parse(await get(`OfferingsDetail.neo?offerings_cd=${row.no}&offerings_gbn=${row.kind}&offer_gbn=${offer}&page=1&call_gbn=naver_list`));
    let f;
    try { f = JSON.parse(d.getElementById('inline-data').textContent); } catch { throw new Error('상세 정보를 읽지 못했습니다.'); }
    if (String(f.OFFERINGS_CD) !== row.no) throw new Error('다른 매물이 열렸습니다.');
    const kind = clean(f.OFFERINGS_GBN_NM), code = N2M.offeringsCode(kind), trade = N2M.tradeCode(f.OFFER_GBN_NM), home = HOME.includes(code), land = code === 'TJ', complex = f.IS_COMPLEX === 'Y';
    const parts = clean(f.FULL_REGION_NM).split(' '), dongArea = clean(f.RI_NM) || parts.pop() || '';
    const exc = pos(f.EXC_AREA), whole = land || (!exc && !!pos(f.LAND_AREA)), fee = pos((f.MNEX_NSPEC_ITEMS_ARRAY || {}).AMOUNT);
    const L = {
      offeringsGbn: code, offerGbn: trade, city: parts.join(' '), dongArea, complexName: land ? '' : clean(f.COMPLEX_NM || f.OFFERINGS_NM),
      dealPrice: trade === 'S' ? pos(f.SELL_PRC) : '', deposit: trade === 'L' ? pos(f.LEASE_PRC) : trade === 'S' ? '' : pos(f.DEPOSIT_PRC) || 0, rent: trade === 'M' || trade === 'T' ? pos(f.MONTHLY_PRC) : '',
      exclusiveSpace: land ? '' : exc, supplySpace: whole ? pos(f.LAND_AREA) : pos(f.SUP_AREA), floor: whole ? '' : clean(f.FLOOR_NO), totalFloor: clean(f.TOT_FLOOR), rooms: pos(f.ROOM_CNT), baths: pos(f.BATH_CNT),
      direction: N2M.DIRECTION[f.DIRECTION_CD] ? f.DIRECTION_CD : '', managementFee: fee ? `${fee / 10000}만` : clean(f.MANAGE_PRC), totalParking: pos(f.PARK_CNT) || pos(f.APT_PARK_CNT), parkingPossible: f.IS_PARKING || '', buildDate: clean(f.BUILD_YM),
      moveIn: f.MOVE_GBN === 'A' ? '즉시입주' : clean(f.MOVE_TIME), moveInNegotiable: f.IS_MOVE_CONSULT === 'Y', buildingUse: land ? '' : USAGE[f.USAGE_GBN] || '', feature: clean(plain(f.FEATURE)), description: plain(f.MEMO),
    };
    if (!{ S: L.dealPrice, L: L.deposit, M: L.rent, T: L.rent }[trade]) throw new Error('가격을 읽지 못했습니다.');
    const values = N2M.templateValues(L, '');
    if (kind) values.매물종류 = kind;
    // 단지 매물의 HOUSE_NO는 번지가 아니라 호수라서 쓰지 않는다.
    const single = code === 'JW' || (code === 'DD' && !/다가구/.test(kind)), lot = complex ? '' : clean(f.HOUSE_NO).match(/^(?:산\s*)?\d+(?:-\d+)?$/)?.[0] || '';
    const bd = clean(f.BUILDING_NO) || (complex ? '' : clean(f.DETAIL_ADDR).match(/(?:^|\s)([\dA-Za-z가-힣]{1,6}동)(?=\s|$)/)?.[1] || ''), fl = +f.FLOOR_NO, tf = +f.TOT_FLOOR;
    const law = {
      home, land, whole, needLot: home && !single, lot, dong: home && bd ? (/동$/.test(bd) ? bd : `${bd}동`) : '',
      level: home && f.FLOOR_DISPLAY_CD === 'N' && fl > 0 && tf > 0 ? (fl <= tf / 3 ? '저층' : fl <= tf * 2 / 3 ? '중층' : '고층') : '',
      state: f.IS_ILLEGAL_HOUSE === 'Y' ? '위반건축물' : '', fee, loan: pos(f.LOAN_PRC) ? `융자금 ${N2M.priceText(pos(f.LOAN_PRC))}` : '', lease: f.IS_LEASEHOLD === 'Y',
      parking: L.totalParking ? `총 ${L.totalParking}대${pos(f.PARKING_PER_HOUSEHOLD) ? ` (세대당 ${pos(f.PARKING_PER_HOUSEHOLD)}대)` : ''}` : f.IS_PARKING === 'N' ? '주차 불가' : '',
    };
    // 등기부 같은 확인 서류(/verify/)는 빼고 매물 사진만 고른다.
    const images = [...new Set((f.DETAIL_IMAGES || []).map(i => i.IMG_URL).filter(u => /^https:\/\/image\.neonet\.co\.kr\/repository\//.test(u || '')))];
    const text = id => { const e = document.getElementById(id) || d.getElementById(id); return clean(e?.value || e?.textContent); };
    return { law, listing: L, values, images, options: [], office: { name: text('ECLAgencyName'), tel: text('ECLAgencyTel') }, supLabel: whole ? '대지면적' : N2M.COMPLEX_TYPES.includes(code) || code === 'VL' ? '공급면적' : '계약면적', total: '' };
  }
  globalThis.__nblBk = { page, detail };
})();
