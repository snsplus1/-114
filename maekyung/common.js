// 공용 변환 함수 (네이버 값 → 매경 이실장 코드)
const N2M = {
  // 매경 매물종류 코드 → 이름
  OFFERINGS: {
    AP: '아파트', JS: '주상복합', OP: '오피스텔', RB: '재개발', RC: '재건축',
    AB: '아파트분양권', JB: '주상복합분양권', OB: '오피스텔분양권',
    VL: '빌라/연립', DD: '단독/다가구', JW: '전원/농가', SJ: '상가주택',
    OR: '원룸', SM: '사무실', SP: '상가점포', GJ: '공장/창고', JC: '지식산업센터', TJ: '토지/임야',
    BD: '빌딩/건물', SG: '상가건물'
  },
  // 단지 선택형(단지/동/호/면적 드롭다운) 매물종류
  COMPLEX_TYPES: ['AP', 'JS', 'OP', 'RB', 'RC', 'AB', 'JB', 'OB'],
  // 건물 전체·토지를 거래하는 종류 (층·호·전용면적 대신 대지·연면적, 지상·지하 층수)
  WHOLE_TYPES: ['BD', 'SG', 'TJ'],
  TRADE: { S: '매매', L: '전세', M: '월세', T: '단기임대' },
  DIRECTION: { E: '동', W: '서', S: '남', N: '북', SE: '남동', SW: '남서', NE: '북동', NW: '북서' },

  offeringsCode(v) {
    if (v == null) return '';
    const s = String(v).trim().toUpperCase();
    const codeMap = {
      APT: 'AP', ABYG: 'AB', JGC: 'RC', JGB: 'RB', OPST: 'OP', OBYG: 'OB', JSHB: 'JS', JBYG: 'JB',
      VL: 'VL', YR: 'VL', DSD: 'VL', DDDGG: 'DD', DJ: 'DD', DGJ: 'DD', HOJT: 'DD', JWJT: 'JW', SGJT: 'SJ',
      OR: 'OR', SG: 'SP', SMS: 'SM', GJCG: 'GJ', APTHGJ: 'JC', TJ: 'TJ', GM: 'BD',
      // fin.land.naver.com 신규 코드(확인된 것만; 나머지는 화면의 매물종류 글자로 판별)
      A01: 'AP', A02: 'OP', A05: 'VL', D01: 'SM', D03: 'BD', E03: 'TJ'
    };
    if (codeMap[s]) return codeMap[s];
    if (N2M.OFFERINGS[s]) return s;
    const t = String(v).replace(/\s/g, '');
    const names = [
      ['아파트분양권', 'AB'], ['오피스텔분양권', 'OB'], ['주상복합분양권', 'JB'], ['분양권', 'AB'],
      ['지식산업센터', 'JC'], ['주상복합', 'JS'], ['오피스텔', 'OP'], ['재건축', 'RC'], ['재개발', 'RB'],
      ['상가주택', 'SJ'], ['상가건물', 'SG'], ['전원', 'JW'], ['단독', 'DD'], ['다가구', 'DD'], ['한옥', 'DD'],
      ['빌라', 'VL'], ['연립', 'VL'], ['다세대', 'VL'], ['원룸', 'OR'], ['사무실', 'SM'], ['상가', 'SP'],
      ['공장', 'GJ'], ['창고', 'GJ'], ['토지', 'TJ'], ['임야', 'TJ'], ['빌딩', 'BD'], ['건물', 'BD'], ['아파트', 'AP']
    ];
    for (const [k, c] of names) if (t.includes(k)) return c;
    return '';
  },

  tradeCode(v) {
    if (v == null) return '';
    const s = String(v).trim().toUpperCase();
    const m = { A1: 'S', B1: 'L', B2: 'M', B3: 'T', DEAL: 'S', SALE: 'S', LEASE: 'L', JEONSE: 'L', RENT: 'M', MONTHLY_RENT: 'M', SHORT_TERM_RENT: 'T' };
    if (m[s]) return m[s];
    if (['S', 'L', 'M', 'T'].includes(s)) return s;
    if (/단기/.test(v)) return 'T';
    if (/월세/.test(v)) return 'M';
    if (/전세/.test(v)) return 'L';
    if (/매매/.test(v)) return 'S';
    return '';
  },

  directionCode(v) {
    if (v == null || v === '') return '';
    const s = String(v).trim().toUpperCase();
    const m = { EE: 'E', WW: 'W', SS: 'S', NN: 'N', ES: 'SE', SE: 'SE', WS: 'SW', SW: 'SW', EN: 'NE', NE: 'NE', WN: 'NW', NW: 'NW', E: 'E', W: 'W', S: 'S', N: 'N' };
    if (m[s]) return m[s];
    const t = String(v);
    const two = [['남동', 'SE'], ['동남', 'SE'], ['남서', 'SW'], ['서남', 'SW'], ['북동', 'NE'], ['동북', 'NE'], ['북서', 'NW'], ['서북', 'NW']];
    for (const [k, c] of two) if (t.includes(k)) return c;
    if (t.includes('남')) return 'S';
    if (t.includes('북')) return 'N';
    if (t.includes('동')) return 'E';
    if (t.includes('서')) return 'W';
    return '';
  },

  // "15억 5,000" / "9,500" / 155000 / 1550000000(원) → 만원 단위 숫자
  priceManwon(v) {
    if (v == null || v === '') return '';
    if (typeof v === 'number') return v >= 1e7 ? Math.round(v / 10000) : v;
    const s = String(v).replace(/\s/g, '').replace(/원$/, '');
    if (/억/.test(s)) {
      const [eok, rest] = s.split('억');
      const e = parseFloat(eok.replace(/,/g, '')) || 0;
      const r = parseInt((rest || '').replace(/[^\d]/g, ''), 10) || 0;
      return Math.round(e * 10000 + r);
    }
    const n = parseFloat(s.replace(/[^\d.]/g, ''));
    if (isNaN(n)) return '';
    return n >= 1e7 ? Math.round(n / 10000) : n;
  },

  num(v) {
    if (v == null || v === '') return '';
    const n = parseFloat(String(v).replace(/[^\d.]/g, ''));
    return isNaN(n) ? '' : n;
  },

  // 시/도 이름 → 짧은 이름 (사이트마다 표기가 달라 맞춰 비교)
  CITY_ALIAS: {
    서울: '서울', 경기: '경기', 인천: '인천', 부산: '부산', 대구: '대구', 대전: '대전', 울산: '울산', 세종: '세종',
    강원: '강원', 충청북: '충북', 충북: '충북', 충청남: '충남', 충남: '충남', 전라북: '전북', 전북: '전북',
    전라남: '전남광주', 전남: '전남광주', 광주: '전남광주', 경상북: '경북', 경북: '경북', 경상남: '경남', 경남: '경남', 제주: '제주'
  },
  cityShort(name) {
    const n = String(name || '');
    for (const [k, v] of Object.entries(N2M.CITY_ALIAS)) if (n.startsWith(k)) return v;
    return n.slice(0, 2);
  },

  // 단지 이름이 얼마나 비슷한지 (0~1)
  similarity(a, b) {
    a = N2M.normName(a); b = N2M.normName(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.includes(b) || b.includes(a)) return 0.8 * Math.min(a.length, b.length) / Math.max(a.length, b.length) + 0.15;
    let common = 0; const bs = b.split('');
    a.split('').forEach((ch) => { const i = bs.indexOf(ch); if (i >= 0) { common++; bs.splice(i, 1); } });
    return common / Math.max(a.length, b.length) * 0.7;
  },

  // 부동산써브용 글: "평" 단위와 { } ; ? ^ < > & ' 는 쓸 수 없음
  serveText(t) {
    const m2 = (n) => Math.round(parseFloat(String(n).replace(/,/g, '')) * 3.3058) + '㎡';
    return String(t || '')
      .replace(/(㎡|m²|m2)\s*[(/]\s*(?:약\s*)?[\d,.]+\s*(?:평형?|py)\s*\)?/gi, '$1') // 133㎡ (40.2평) → 133㎡
      .replace(/평당/g, '3.3㎡당').replace(/평단가/g, '단가').replace(/(\d)\s*평형/g, '$1평')
      .replace(/(\d[\d,.]*)\s*(?:평(?![가-힣])|평(?=[은는이가을를의에으로과와도대])|py\b)/gi, (all, n) => m2(n))
      .replace(/전용평(?=\s*[:：])/g, '전용면적').replace(/계약평(?=\s*[:：])/g, '계약면적').replace(/평수/g, '면적').replace(/평형/g, '면적')
      .replace(/\s*&\s*/g, ', ').replace(/[;{}^<>'?]/g, '');
  },

  normName(s) {
    return String(s || '').replace(/\s|\(.*?\)|아파트$/g, '').toLowerCase();
  },

  // 관리비 → 원 단위 숫자 ("25만원" / 250000 / "25" → 250000). 글자만 있으면 ''
  manageWon(v) {
    if (v == null || v === '') return '';
    const s = String(v).replace(/[\s,]/g, '');
    const m = s.match(/([\d.]+)(만)?/);
    if (!m) return '';
    const n = parseFloat(m[1]);
    if (isNaN(n)) return '';
    if (m[2]) return Math.round(n * 10000);
    return n < 1000 ? Math.round(n * 10000) : Math.round(n);
  },

  // 만원 → "1억 5000만원" / "3000만원"
  priceText(v) {
    const n = Number(v);
    if (v === '' || v == null || isNaN(n)) return '';
    if (n === 0) return '0원';
    const eok = Math.floor(n / 10000), rest = n % 10000;
    return (eok ? eok + '억' : '') + (eok && rest ? ' ' : '') + (rest ? rest + '만원' : '원');
  },

  // ---------- 매물설명 템플릿 ----------
  TEMPLATE_KEYS: ['매물종류', '건축물유형', '거래유형', '가격', '매매가', '보증금', '월세', '전용면적', '전용평', '계약면적', '계약평',
    '해당층', '총층', '방향', '관리비', '입주가능일', '주차', '사용승인일', '건축물용도', '동', '단지명', '매물특징', '태그', '반복문구',
    '소재지', '매물정보', '평단가', '공급면적', '대지면적', '연면적', '건축면적', '용도지역', '융자금', '지상지하', '화장실', '난방'],

  DEFAULT_TEMPLATE:
    '✅ 지금 이 매물, 딱 한 분만 계약하실 수 있습니다. 서두르세요! \n' +
    '⭐제니\'s PICK {매물특징}⭐\n\n' +
    ' ❤️ 주요 매물 정보 ❤️\n' +
    '✅ 건축물유형: {건축물유형}\n' +
    '✅ 보증금: {보증금}\n' +
    '✅ 월세: {월세}\n' +
    '✅ 전용평: 전용 {전용평}\n' +
    '✅ 해당층: {해당층}\n' +
    '✅ 방향: {방향}\n' +
    '✅ 관리비: {관리비|건물내규에 따름}\n' +
    '✅ 입주가능일: {입주가능일}\n\n' +
    '{반복문구}',

  // 매물종류별 기본 템플릿. {매물정보}는 네이버 "기본 정보" 항목을 종류에 맞게 모두 넣음
  // 사무실·상가용은 월세 항목으로 적어 두며, 매매 매물이면 saleTemplate이 매매 항목으로 바꿈
  KIND_TEMPLATES: [
    { kind: 'office', name: '사무실용', body:
      '🏢 {동} 사무실을 찾으신다면 꼭 확인해보세요!\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n' +
      '✅ 위치: {소재지}\n✅ 건축물유형: {건축물유형}\n✅ 보증금: {보증금}\n✅ 월세: {월세}\n✅ 관리비: {관리비|건물내규에 따름}\n' +
      '✅ 전용면적: {전용면적} ({전용평})\n✅ 계약면적: {계약면적} ({계약평})\n✅ 해당층: {해당층}\n✅ 총층: {총층}\n✅ 방향: {방향}\n' +
      '✅ 주차: {주차}\n✅ 입주가능일: {입주가능일}\n✅ 사용승인일: {사용승인일}\n\n{반복문구}' },
    { kind: 'shop', name: '상가용', body:
      '🏪 {동} 상가 자리를 찾으신다면 꼭 확인해보세요!\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n' +
      '✅ 위치: {소재지}\n✅ 건축물용도: {건축물유형}\n✅ 보증금: {보증금}\n✅ 월세: {월세}\n✅ 관리비: {관리비|건물내규에 따름}\n' +
      '✅ 해당층: {해당층}\n✅ 총층: {총층}\n✅ 전용면적: {전용면적} ({전용평})\n✅ 계약면적: {계약면적} ({계약평})\n✅ 주출입구 방향: {방향}\n' +
      '✅ 주차: {주차}\n✅ 입주가능일: {입주가능일}\n✅ 사용승인일: {사용승인일}\n\n' +
      '{반복문구}' },
    { kind: 'building', name: '빌딩용', body:
      '🏙️ {동} 빌딩·건물 {거래유형} 매물입니다.\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n✅ 위치: {소재지}\n{매물정보}\n\n{반복문구}' },
    { kind: 'home', name: '아파트용', body:
      '🏠 {단지명} {거래유형} 매물입니다.\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n✅ 위치: {소재지}\n{매물정보}\n\n{반복문구}' },
    { kind: 'land', name: '토지용', body:
      '🌳 {동} 토지 {거래유형} 매물입니다.\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n✅ 위치: {소재지}\n{매물정보}\n\n' +
      '{반복문구}' },
    // 통임대·한 층 임대·매매를 한 템플릿으로: 값이 없는 줄은 renderTemplate이 뺌
    { kind: 'factory', name: '공장창고용', body:
      '🏭 {동} 공장·창고 {거래유형} 매물입니다.\n⭐ {매물특징}\n\n ❤️ 주요 매물 정보 ❤️\n' +
      '✅ 위치: {소재지}\n✅ 건축물용도: {건축물유형}\n✅ 매매가: {매매가}\n✅ 평단가: {평단가}\n✅ 보증금: {보증금}\n✅ 월세: {월세}\n✅ 관리비: {관리비|별도 문의}\n' +
      '✅ 대지면적: {대지면적}\n✅ 연면적: {연면적}\n✅ 건축면적: {건축면적}\n✅ 계약면적: {계약면적} ({계약평})\n✅ 전용면적: {전용면적} ({전용평})\n' +
      '✅ 건물층수: {지상지하}\n✅ 해당층: {해당층}\n✅ 총층: {총층}\n✅ 방향: {방향}\n✅ 화장실: {화장실}\n✅ 주차: {주차}\n✅ 난방: {난방}\n' +
      '✅ 용도지역: {용도지역}\n✅ 융자금: {융자금}\n✅ 입주가능일: {입주가능일}\n✅ 사용승인일: {사용승인일}\n\n{반복문구}' },
  ],
  // 저장된 템플릿에서 {태그}(네이버 설명 원문)와 1.5.4가 그 아래 넣은 안내 줄을 뺌
  dropTag(body) {
    return String(body || '').replace(/\r\n/g, '\n').split('\n')
      .filter((l) => !/^※ (업종별 인허가와 권리금은 상담 때|건축 가능 여부는 토지이용계획과 관할 관청에서) 확인해주세요\.$/.test(l))
      .map((l) => {
        if (!/\{태그[|}]/.test(l)) return l;
        const rest = l.replace(/\{태그(\|[^{}]*)?\}/g, '');
        return /\{/.test(rest) ? rest : null;
      }).filter((l) => l !== null).join('\n').replace(/\n{3,}/g, '\n\n');
  },
  templateKind(g, trade) {
    if (['SM', 'JC'].includes(g)) return 'office';
    if (g === 'SP') return 'shop';
    if (g === 'TJ') return 'land';
    if (['BD', 'SG'].includes(g)) return 'building';
    if (g === 'GJ') return 'factory';
    if (['DD', 'SJ'].includes(g)) return trade === 'S' ? 'building' : g === 'DD' ? 'home' : 'shop';
    return g ? 'home' : '';
  },

  DEFAULT_FOOTER:
    '전화 한 통으로 상세 조건을 확인하실 수 있습니다.\n\n' +
    '✅ 전자계약이 가능하며 이자율이 대폭 낮아집니다.\n' +
    '✅ 국가 바우처 한시 제공 혜택으로 10만원을 받으실 수 있어요.\n' +
    '✅ 스마트폰으로 계약서 서명이 가능해 정말 편리합니다.\n \n' +
    '❤️ 제니 공인중개사사무소 ❤️\n' +
    ' ☎ ️010-2459-3588\n\n' +
    '✅ 성수동 전문 빌딩, 사무소, 지식산업센터\n' +
    '매매, 월세, 기업이전 전문',

  // 평단가(만원/3.3㎡). 네이버 표시값 우선(팝업에서 매매가를 고치면 비율대로), 없으면 대지/공급면적으로 계산
  unitPrice(L) {
    const price = Number(String(L.dealPrice || '').replace(/,/g, ''));
    if (L.offerGbn !== 'S' || !price) return '';
    if (+L.unitPrice && +L.unitPriceFor) return Math.round(L.unitPrice * price / L.unitPriceFor);
    const byLand = ['BD', 'TJ', 'DD', 'JW', 'SJ', 'SG', 'GJ'].includes(L.offeringsGbn) && +L.landSpace;
    const a = byLand || +L.supplySpace;
    return a ? Math.round(price / (a / 3.3058)) : '';
  },

  areaText(v) { return Number(v) ? `${Number(v)}㎡ (${(Number(v) / 3.3058).toFixed(1)}평)` : ''; },

  floorsText(L) {
    const g = String(L.groundFloors || ''), u = String(L.underFloors || '');
    return [g && `지상 ${g}층`, u && `지하 ${u}층`].filter(Boolean).join(' / ');
  },

  // 매물 종류에 맞는 항목 [[이름, 값]]: 네이버 "기본 정보" 순서대로. 팝업에서 고친 값이 있으면 그 값을 사용
  infoItems(L) {
    const v = N2M.templateValues(L, '', true);
    const out = [];
    const add = (k, x) => { x = String(x || '').trim(); if (x && x !== '-' && !out.some((r) => r[0] === k)) out.push([k, x]); };
    const floors = [v.해당층, v.총층].filter(Boolean).join(' / ');
    const land = L.offeringsGbn === 'TJ';
    if (land) add('매물종류', v.매물종류); else add('건축물유형', v.건축물유형);
    if (L.offerGbn === 'S') { add('매매가', v.매매가); add('평단가', v.평단가); }
    else if (L.offerGbn === 'L') add('전세가', v.보증금);
    else { add('보증금', v.보증금); add('월세', v.월세); }
    const info = Array.isArray(L.info) ? L.info : [];
    info.forEach(([k, x]) => {
      if (/^(매매가|전세가?|전세금|보증금|월세|단기|가격)/.test(k)) return;
      if (k === '공급면적' || k === '계약면적') return add(k, N2M.areaText(L.supplySpace) || x);
      if (k === '전용면적') { const r = x.match(/전용률\s*\d+%/); return add(k, (N2M.areaText(L.exclusiveSpace) || x.replace(/\s*\(전용률.*/, '')) + (r ? `, ${r[0]}` : '')); }
      // 팝업에서 고칠 수 있는 건물·토지 항목
      const edit = { 대지면적: N2M.areaText(L.landSpace), 연면적: N2M.areaText(L.totalArea), 건축면적: N2M.areaText(L.buildArea),
        '지상층/지하층': N2M.floorsText(L), 융자금: L.loanText, 용도지역: L.useArea,
        '위반건축물 여부': L.illegal === 'Y' ? '위반건축물' : L.illegal === 'N' ? '해당없음' : '' }[k];
      if (edit) return add(k, edit);
      if (/면적$/.test(k)) return add(k, N2M.areaText(N2M.num((x.match(/^[\d.,]+/) || [])[0])) || x);
      if (k === '해당층/총층') return add(k, /^-?\d+$/.test(String(L.floor || '')) ? floors : x);
      if (k === '향' || k === '방향') return add('방향', v.방향 && !x.split(' ').includes(v.방향) ? v.방향 : x);
      if (k === '관리비') return add(k, v.관리비 || x);
      if (k === '총주차대수') return add(k, L.totalParking ? `${L.totalParking}대` : x);
      if (k === '입주가능일') return add(k, v.입주가능일 || x);
      add(k, x);
    });
    if (!info.length) {
      if (+L.landSpace) add('대지면적', N2M.areaText(L.landSpace));
      add('공급면적', N2M.areaText(L.supplySpace)); add('전용면적', N2M.areaText(L.exclusiveSpace));
      if (!land) { add('해당층/총층', floors); add('방향', v.방향); }
    }
    if (!land) add('관리비', v.관리비);
    if (!land && !info.some((r) => /주차/.test(r[0]))) add('주차', v.주차);
    add('입주가능일', v.입주가능일);
    if (!land) add('사용승인일', v.사용승인일);
    return out;
  },

  // 월세용 템플릿({보증금}·{월세} 줄)을 매매 매물에 쓰면 그 목록을 매매 항목으로 바꿈. {매매가}나 {매물정보}가 있는 템플릿은 그대로
  saleTemplate(body, L) {
    if (L.offerGbn !== 'S' || /\{(매매가|매물정보|가격)/.test(body)) return body;
    const lines = body.replace(/\r/g, '').split('\n');
    const isItem = (l) => l != null && /^[^{:：]*[:：]/.test(l);
    const at = lines.findIndex((l) => isItem(l) && /\{(보증금|월세)/.test(l));
    if (at < 0) return body;
    let a = at, b = at;
    while (isItem(lines[a - 1])) a--;
    while (isItem(lines[b + 1])) b++;
    const mark = lines[at].match(/^[^가-힣A-Za-z0-9]*/)[0];
    // 태그·매물특징·고정 글처럼 항목 표에 없는 줄은 그대로 둠
    const keep = lines.slice(a, b + 1).filter((l) => !/\{/.test(l) || /\{(태그|매물특징|단지명|동|소재지)[|}]/.test(l));
    return lines.slice(0, a).concat(N2M.infoItems(L).map(([k, x]) => `${mark}${k}: ${x}`), keep, lines.slice(b + 1)).join('\n');
  },

  // 네이버 설명 원문에서 중개업소 이름·담당자·전화번호와 구분선(=====)을 뺌. names: 그 광고의 업소명·담당자명
  stripOffice(text, names) {
    const PHONE = /(?<![\d,.])(?:(?:\+82[-\s.]?|\(?0)\d{1,2}\)?[\s.\-–]*\d{3,4}[\s.\-–]*\d{4}|1[5-9]\d{2}[\s.\-–]\d{4})(?!\d)/g;
    const OFFICE = /공인\s*중개|중개\s*법인|중개\s*사무소|부동산\s*중개|[가-힣A-Za-z0-9](?<![용형])부동산(?=$|[\s,)\]☎:])/;
    const bare = (s) => String(s || '').replace(/\s|\(주\)|㈜|주식회사/g, '');
    const list = (names || []).map(bare).filter((n) => n.length >= 2);
    const bad = (s) => OFFICE.test(s) || list.some((n) => bare(s).includes(n));
    const letters = (s) => (s.match(/[가-힣A-Za-z0-9]/g) || []).length;
    const out = [];
    String(text || '').replace(/\r/g, '').split('\n').forEach((line) => {
      if (/^\s*([=\-_*~─━])(\s*\1){4,}\s*$/.test(line)) return;
      // "담당자", "문의" 같은 제목만 있는 줄
      if (/^[^가-힣A-Za-z0-9]*(매물\s*)?(담당자?|문의처?|연락처|상담)[^가-힣A-Za-z0-9]*$/.test(line)) return;
      if (!bad(line) && line.search(PHONE) < 0) { out.push(line); return; }
      // 한 줄에 여러 문장이면 업소 정보가 든 문장만 뺌
      const left = line.split(bad(line) ? /(?<=[.!?])\s+/ : /(?<=[.!?])\s+|\s+[\/|]\s+/).map((s) => {
        if (bad(s)) return '';
        if (s.search(PHONE) < 0) return s;
        const r = s.replace(PHONE, '').replace(/담당자?|직통|문의(처|전화)?|연락처|전화(번호)?|상담|휴대폰|핸드폰|TEL|H\.?P|[☎☏📞📱]/gi, '').replace(/[\s:：,/\-]+$/, '');
        return letters(r) >= 6 ? r : '';
      }).filter((s) => letters(s)).join(' ').trim();
      if (left) out.push(left);
    });
    return out.join('\n').replace(/\n\s*\n(\s*\n)+/g, '\n\n').trim();
  },

  templateValues(L, footer, noInfo) {
    const py = (v) => (Number(v) ? '약' + Math.round(Number(v) / 3.3058) + '평' : '');
    const sqm = (v) => (Number(v) ? Number(v) + '㎡' : '');
    const fl = (v) => { const s = String(v || '').replace(/층$/, ''); if (!s) return ''; return /^-\d+$/.test(s) ? '지하' + s.slice(1) + '층' : /^B\d+$/i.test(s) ? '지하' + s.slice(1) + '층' : /^\d+$/.test(s) ? s + '층' : s; };
    const date = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}` : d.length === 6 ? `${d.slice(0, 4)}.${d.slice(4, 6)}` : ''; };
    const mv = String(L.moveIn || '');
    const mvD = mv.replace(/\D/g, '');
    const move = /즉시/.test(mv) ? '즉시입주' + (/협의/.test(mv) || L.moveInNegotiable === true ? ' (협의 가능)' : '') : mvD.length >= 8 ? date(mvD) + ' 이후' : mv;
    const fee = N2M.manageWon(L.managementFee);
    const og = L.offerGbn;
    const price = og === 'S' ? '매매 ' + N2M.priceText(L.dealPrice) : og === 'L' ? '전세 ' + N2M.priceText(L.deposit)
      : (og === 'M' || og === 'T') ? `보증금 ${N2M.priceText(L.deposit)} / 월세 ${N2M.priceText(L.rent)}` : '';
    const infoVal = (k) => ((Array.isArray(L.info) ? L.info : []).find((r) => r[0] === k) || [])[1] || '';
    const infoArea = (k) => N2M.areaText(N2M.num((infoVal(k).match(/^[\d.,]+/) || [])[0]));
    const unit = N2M.unitPrice(L);
    return {
      매물정보: noInfo ? '' : N2M.infoItems(L).map(([k, x]) => `✅ ${k}: ${x}`).join('\n'),
      평단가: unit ? `3.3㎡당 ${N2M.priceText(unit)}` : '', 공급면적: sqm(L.supplySpace),
      대지면적: N2M.areaText(L.landSpace) || infoArea('대지면적'), 연면적: N2M.areaText(L.totalArea) || infoArea('연면적'), 건축면적: N2M.areaText(L.buildArea) || infoArea('건축면적'),
      지상지하: N2M.floorsText(L), 용도지역: L.useArea || infoVal('용도지역'), 융자금: L.loanText || infoVal('융자금') || (+L.loan ? N2M.priceText(L.loan) : ''),
      매물종류: N2M.OFFERINGS[L.offeringsGbn] || '', 건축물유형: L.buildingUse || N2M.OFFERINGS[L.offeringsGbn] || '',
      거래유형: N2M.TRADE[og] || '', 가격: price, 
      // 거래유형에 없는 금액이 0이면 "0원" 대신 빈 값
      매매가: og === 'S' || +L.dealPrice ? N2M.priceText(L.dealPrice) : '', 보증금: og !== 'S' || +L.deposit ? N2M.priceText(L.deposit) : '',
      월세: (og !== 'S' && og !== 'L') || +L.rent ? N2M.priceText(L.rent) : '',
      전용면적: sqm(L.exclusiveSpace), 전용평: py(L.exclusiveSpace), 계약면적: sqm(L.supplySpace), 계약평: py(L.supplySpace),
      해당층: fl(L.floor), 총층: fl(L.totalFloor), 방향: N2M.DIRECTION[L.direction] ? N2M.DIRECTION[L.direction] + '향' : '',
      관리비: fee ? Math.round(fee / 10000 * 10) / 10 + '만원' : (/\d/.test(String(L.managementFee || '')) ? '' : String(L.managementFee || '').replace(/^[-\s]+$/, '')),
      입주가능일: move, 주차: L.totalParking ? '총 ' + L.totalParking + '대' : (L.parkingPossible === 'Y' ? '주차 가능' : ''),
      사용승인일: date(L.buildDate), 건축물용도: L.buildingUse || '', 소재지: [L.city && N2M.cityShort(L.city), L.gu, L.dongArea].filter(Boolean).join(' '), 동: L.dongArea || '', 단지명: L.complexName || '',
      화장실: +L.baths ? +L.baths + '개' : infoVal('화장실 수').replace(/^-.*/, ''), 난방: L.heating || '',
      매물특징: L.feature || '', 태그: N2M.stripOffice(L.naverDescription || L.description, L.adOffice) || L.feature || '', 반복문구: footer || ''
    };
  },

  // {키} 또는 {키|값이 없을 때 쓸 글}. 템플릿에 {반복문구}가 없으면 맨 끝에 붙임
  renderTemplate(tpl, L, footer) {
    const vals = N2M.templateValues(L, footer);
    let body = N2M.saleTemplate(String(tpl || ''), L);
    const hasFooter = body.includes('{반복문구');
    // "✅ 방향: {방향}"처럼 값이 하나도 없는 줄은 뺌 (대신 쓸 글을 적은 줄은 그대로)
    body = body.split('\n').filter((l) => {
      const ks = [...l.matchAll(/\{([^{}|]+)(\|[^{}]*)?\}/g)];
      if (!ks.length || !/^[^{]*[:：⭐]/.test(l)) return true;
      return ks.some((m) => m[2] || !(m[1].trim() in vals) || String(vals[m[1].trim()] || '').trim());
    }).join('\n');
    body = body.replace(/\{([^{}|]+)(?:\|([^{}]*))?\}/g, (all, k, def) => {
      k = k.trim();
      if (!(k in vals)) return all;
      const v = String(vals[k] || '').trim();
      return v || (def != null ? def : '');
    });
    if (!hasFooter && footer) body = body.replace(/\s*$/, '') + '\n\n' + footer;
    return body.replace(/\r\n/g, '\n');
  },

  // 사용할 수 없는 이유 (승인 대기 · 기간 만료 · 관리자 중지). u = 저장된 n2mUsage
  // 대리점의 한 달 사용 한도
  fullText: (u) => u.quota.notice || `이번 달 사용 한도 ${u.quota.n}건을 모두 썼습니다. 계속 사용하려면 관리자에게 문의해주세요.`,
  blockReason(u) {
    if (u && u.expired) return { title: '⛔ 사용 기간이 끝났습니다', text: `사용 기간이 ${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해주세요.` };
    if (u && u.pending) return { title: '⏳ 관리자 승인을 기다리고 있습니다', text: '등록이 접수되었습니다. 관리자가 승인한 뒤 이 창을 다시 열면 사용할 수 있습니다.' };
    if (u && u.pcs) return { title: '⛔ 사용할 수 있는 PC 수를 넘었습니다', text: `관리자가 허용한 PC ${u.pcs}대를 이미 쓰고 있어 이 PC에서는 사용할 수 없습니다. PC를 바꾸려면 관리자에게 문의해주세요.` };
    return { title: '⛔ 사용이 중지된 기기입니다', text: '관리자가 이 기기(또는 등록 이메일)의 사용을 중지했습니다. 관리자에게 문의해주세요.' };
  },

  // 네이버 Maps 키. 사용자가 팝업에 넣은 키 → 확장 폴더의 naver_key.txt 순서 (팝업·background 공용)
  async ncpKey() {
    const o = await chrome.storage.local.get(['n2mNcpId', 'n2mNcpSecret']);
    if (o.n2mNcpId && o.n2mNcpSecret) return { id: o.n2mNcpId, secret: o.n2mNcpSecret, from: 'user' };
    try {
      const t = await (await fetch(chrome.runtime.getURL('naver_key.txt'))).text();
      const v = (name) => ((t.match(new RegExp('^\\uFEFF?[ \\t]*' + name + '[ \\t]*[=:][ \\t]*([^\\s#]+)', 'im')) || [])[1] || '').replace(/^["']|["']$/g, '');
      const id = v('Client ID'), secret = v('Client Secret');
      if (id && secret) return { id, secret, from: 'file' };
    } catch (e) { /* 파일이 없으면 키 없음 */ }
    return { id: '', secret: '', from: '' };
  },

  // 네이버 API(→카카오) 좌표→지번 (사용자가 팝업에 키를 저장한 경우만). x=경도, y=위도
  apiGeo(x, y) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ type: 'N2M_GEO_API', x, y }, (r) => {
          if (chrome.runtime.lastError) resolve({ error: chrome.runtime.lastError.message });
          else resolve(r || { error: '응답 없음' });
        });
      } catch (e) { resolve({ error: String(e) }); }
    });
  },

  // 매물설명 최대 글자 수 (이실장 1000자 제한, 여유 20자)
  DESC_MAX: 980,
  // 980자를 넘으면 자름. 반복문구(footer)로 끝나면 반복문구는 지키고 앞 내용을 줄임. 이모지가 반쪽으로 잘리지 않게 처리
  clipDesc(text, footer) {
    const max = N2M.DESC_MAX;
    let s = String(text || '');
    if (s.length <= max) return s;
    const cut = (t, n) => { let r = t.slice(0, n); if (/[\uD800-\uDBFF]$/.test(r)) r = r.slice(0, -1); return r; };
    const f = String(footer || '').trim();
    if (f && f.length < max - 50 && s.trimEnd().endsWith(f)) {
      const head = s.trimEnd().slice(0, -f.length).trimEnd();
      return cut(head, max - f.length - 2).trimEnd() + '\n\n' + f;
    }
    return cut(s, max);
  },

  jibunText(g) {
    return g && g.bun ? (g.mountain ? '산 ' : '') + g.bun + (g.ji ? '-' + g.ji : '') : '';
  }
};
