// 매경 이실장: 로그인된 화면에서 광고중 매물 목록과 상세를 읽는다. 저장·수정 요청은 보내지 않는다.
// 목록과 상세 해석은 ieseljang.js(IeScrape), 값 표기는 common.js(N2M)를 쓴다.
(() => {
  if (globalThis.__nblMk) return;
  const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
  const pos = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return n > 0 ? n : ''; };
  const OPTIONS = {
    airconOptionStr: { '01': '벽걸이에어컨', '02': '스탠드에어컨', '03': '천장에어컨' },
    etcOptionStr: { '01': '엘리베이터', '02': '화재경보기', '03': '테라스', '04': '베란다', '05': '마당', '06': '무인택배함' },
    securityOptionStr: { '01': '경비원', '02': '비디오폰', '03': '인터폰', '04': '카드키', '05': 'CCTV', '06': '사설경비', '07': '현관보안', '08': '방범창' },
    lifeOptionStr: { '01': '침대', '02': '책상', '03': '옷장', '04': '붙박이장', '05': '식탁', '06': '소파', '07': '신발장', '08': '냉장고', '09': '세탁기', 10: '건조기', 11: '샤워부스', 12: '욕조', 13: '비데', 14: '싱크대', 15: '식기세척기', 16: '가스레인지', 17: '인덕션레인지', 18: '전자레인지', 19: '가스오븐', 20: 'TV' },
  };
  const HOME = ['AP', 'JS', 'OP', 'RB', 'RC', 'AB', 'JB', 'OB', 'VL', 'DD', 'JW', 'SJ', 'OR'];
  async function post(path, params) {
    const token = document.querySelector('[name=_token]')?.value;
    const r = await fetch(path, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ _token: token, ...params }) });
    if (!r.ok || /\/login/.test(new URL(r.url).pathname)) throw new Error(r.ok ? '로그인이 풀렸습니다.' : `매경 응답 오류 ${r.status}`);
    return r.text();
  }
  const parse = html => new DOMParser().parseFromString(html, 'text/html');

  // 번지·도로명을 뺀 '시 구 동'
  function region(addr) {
    const out = [];
    for (const t of clean(addr).split(' ')) {
      if (!/^[가-힣]/.test(t) || /^산\d/.test(t) || /(로|길)(\d|$)/.test(t)) break;
      if (!/(시|도|구|군|읍|면|동|리|가)$|^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|전남광주|경북|경남|제주)$/.test(t)) break;
      out.push(t);
      if (/(동|리|가)$/.test(t)) break;
    }
    return out;
  }
  // 건물 이름만 남긴다. 실제 칸에는 '299-154 지상 팔층 팔백이호'처럼 번지와 한글 호수도 적혀 있다.
  const N = '[\\d일이삼사오육륙칠팔구십백천비B-]+';
  const UNIT = new RegExp(`^(제|지하|지상)*${N}(번지|동|층|호|호실)?$|^(제|지하|지상)+${N}?(동|층|호|호실)?$`, 'i');
  const building = t => clean(t).replace(/[(),/]/g, ' ').split(' ').filter(w => w && !UNIT.test(w) && !/^산\d/.test(w) && !/^[A-Z가-힣]동$/i.test(w)
    && !/^(지상|지하|건물|토지|전체|일부분|일부|부분|서울|경기|인천)+$/.test(w) && !/[가-힣\d](시|구|군|동|가|읍|면|리|로|길)$/.test(w) && !/\d(호|층|호실)$/.test(w)).join(' ');

  async function page(n) {
    const d = parse(await post('/offerings/ad_list', { adName: 'ad', page: String(n), perPage: '50', mode: 'search' }));
    const m = d.querySelector('.statusItem.statusIng')?.textContent.replace(/,/g, '').match(/(\d+)/);
    return { expected: m ? +m[1] : null, rows: [...d.querySelectorAll('tbody tr')].map(IeScrape.parseListRow).filter(r => r?.seq) };
  }

  async function detail(row) {
    const html = await post('/offerings/ad_regist', { offeringsSeq: row.seq, transSeq: row.transSeq || '', cpCd: row.cpCd || '01' });
    const d = parse(html), { form: f, images } = IeScrape.parseDetail(html);
    if (f.offeringsSeq && f.offeringsSeq !== row.seq) throw new Error('다른 매물이 열렸습니다.');
    const trade = N2M.tradeCode(row.deal_type), on = id => !!d.getElementById(id)?.checked;
    const a = region(f.printAddr1), b = region(row.dong), area = a.length >= b.length ? a : b;
    const use = f.offeringsUseCd && [...d.querySelectorAll('[id="item-offeringsUseCd"] a')].find(x => x.dataset.offeringsusecd === f.offeringsUseCd);
    const code = N2M.offeringsCode(row.category), home = HOME.includes(code), txt = (id, drop) => { const e = d.getElementById(id)?.cloneNode(true); e?.querySelectorAll(drop).forEach(x => x.remove()); return clean(e?.textContent); };
    const single = ['DD', 'JW'].includes(code) && !/다가구/.test(`${row.category === '단독/다가구' ? '' : row.category} ${txt('trBuildingTypeCd', 'th,.comment')}`);
    const day = on('moveGbn3') ? '초순' : on('moveGbn4') ? '중순' : on('moveGbn5') ? '하순' : '';
    const L = {
      offeringsGbn: N2M.offeringsCode(row.category), offerGbn: trade, dongArea: area.at(-1) || '', city: area.slice(0, -1).join(' '), complexName: building(row.full_name),
      dealPrice: trade === 'S' ? pos(f.sellPrc) : '', deposit: trade === 'L' ? pos(f.leasePrc) : trade === 'S' ? '' : pos(f.depositPrc), rent: pos(f.monthlyPrc),
      exclusiveSpace: pos(f.excSqr), supplySpace: pos(f.supSqr), floor: f.floor || '', totalFloor: f.totFloor || '', rooms: pos(f.roomCnt), baths: pos(f.bathCnt) || pos(f.commercialBathCnt),
      direction: f.directionCd || '', managementFee: pos(f.managePrc) ? `${pos(f.managePrc) / 10000}만` : '', totalParking: pos(f.totParkCnt), parkingPossible: f.isPark || '', buildDate: f.buildYmd || '',
      moveIn: on('moveGbn1') ? '즉시입주' : on('moveGbn2') ? f.moveYmd || '' : '', moveInNegotiable: on('isMoveChg'), buildingUse: clean(use?.textContent) || { '01': '공동주택', '02': '숙박시설', '03': '업무시설' }[f.sBuildMainUseCd] || (/^(AP|JS|VL|AB|JB|RC)$/.test(code) ? '공동주택' : ''), feature: clean(f.memo), description: (f.detailMemo || '').trim(),
    };
    // 건물 전체나 토지는 전용면적이 없고, 공급면적 칸에 대지면적이 들어 있다.
    const land = L.offeringsGbn === 'TJ', whole = land || (!L.exclusiveSpace && pos(f.etcSqr) !== '');
    if (whole) L.floor = '';
    if (trade === 'M' && L.deposit === '') L.deposit = 0;
    const price = { S: L.dealPrice, L: L.deposit, M: L.rent, T: L.rent }[trade];
    if (!price) throw new Error('가격을 읽지 못했습니다.');
    const values = N2M.templateValues(L, '');
    if (row.category) values.매물종류 = row.category;
    const options = Object.entries(OPTIONS).flatMap(([k, t]) => String(f[k] || '').split(',').map(c => t[c.trim()]).filter(Boolean));
    if (day && f.moveYmd) values.입주가능일 = `${f.moveYmd.slice(0, 4)}년 ${+f.moveYmd.slice(5, 7)}월 ${day}${L.moveInNegotiable ? ' (협의 가능)' : ''}`;
    // 공인중개사법 시행령 제17조의2와 국토교통부 고시(2025.1.1 시행)가 정한 표시사항에 쓰는 값
    const fl = +f.floor, tf = +f.totFloor, dong = clean(f.rf_dongStr) || clean(f.printAddr2).match(/(?:^|\s)([\dA-Za-z가-힣]{1,6}동)(?=\s|$)/)?.[1] || '';
    const law = {
      home, land, whole,
      // 단독주택이 아닌 주택은 지번과 동까지, 나머지는 읍면동까지만 적는다. 호수는 적지 않는다.
      needLot: home && !single, lot: f.bun ? `${f.addrGbn === 'S' ? '산 ' : ''}${f.bun}${+f.ji ? `-${f.ji}` : ''}` : clean(f.printAddr1).match(/(산\s?)?\d+(-\d+)?$/)?.[0] || '',
      dong: dong && !/동$/.test(dong) ? `${dong}동` : dong,
      level: home && f.isFloorDisplay === 'N' && fl > 0 && tf > 0 ? (fl <= tf / 3 ? '저층' : fl <= tf * 2 / 3 ? '중층' : '고층') : '',
      state: f.isUnregister === 'Y' ? '미등기건물' : f.illegalBuilding === 'Y' ? '위반건축물' : '',
      dateName: { B: '사용검사일', C: '준공인가일' }[f.buildYmdGbn] || '사용승인일',
      parking: /^\d+$/.test(f.totParkCnt || '') ? `총 ${+f.totParkCnt}대${pos(f.parkCnt) ? ` (세대당 ${pos(f.parkCnt)}대)` : ''}` : pos(f.parkCnt) ? `세대당 ${pos(f.parkCnt)}대` : '',
      fee: pos(f.managePrc), loan: { N: '융자 없음', L: '시세 대비 30% 미만', H: '시세 대비 30% 이상' }[f.loanPrcGbn] || '', lease: on('isLeaseholdRegistration'),
    };
    // 사진은 '사진 첨부' 칸에 보이는 것만, 보이는 순서대로 가져온다.
    const box = d.getElementById('selectImage'), shown = box && [...new Set([...box.querySelectorAll('.imgItem img')].map(i => i.getAttribute('src')).filter(u => /^https:\/\/cdn\.aipartner\.com\/offerings-photo\//.test(u || '')))];
    const label = t => clean([...document.querySelectorAll('.agentInfo .info'), ...d.querySelectorAll('.agentInfo .info')].find(p => clean(p.querySelector('.info-tit')?.textContent) === t)?.querySelector('.name')?.textContent);
    const office = { name: clean(f.agencyNm) || label('상호'), owner: label('대표'), tel: clean(d.getElementById('setAgencyTel')?.value).replace(/^(02|0\d{2})(\d{3,4})(\d{4})$/, '$1-$2-$3') };
    return { law, office, listing: L, values, supLabel: whole ? '대지면적' : N2M.COMPLEX_TYPES.includes(L.offeringsGbn) ? '공급면적' : '계약면적', total: whole && pos(f.etcSqr) ? `${pos(f.etcSqr)}㎡ (약${Math.round(pos(f.etcSqr) / 3.3058)}평)` : '', options, images: shown || images };
  }
  globalThis.__nblMk = { page, detail };
})();
