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
      A01: 'AP', A02: 'OP', D01: 'SM'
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
    '해당층', '총층', '방향', '관리비', '입주가능일', '주차', '사용승인일', '건축물용도', '동', '단지명', '매물특징', '태그', '반복문구'],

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
    '✅ 입주가능일: {입주가능일}\n' +
    '✅ 태그: {태그}\n\n' +
    '{반복문구}',

  DEFAULT_FOOTER:
    '전화 한 통으로 상세 조건을 확인하실 수 있습니다.\n\n' +
    '✅ 전자계약이 가능하며 이자율이 대폭 낮아집니다.\n' +
    '✅ 국가 바우처 한시 제공 혜택으로 10만원을 받으실 수 있어요.\n' +
    '✅ 스마트폰으로 계약서 서명이 가능해 정말 편리합니다.\n \n' +
    '❤️ {중개사무소} ❤️\n' +
    ' ☎ ️{전화번호}\n\n' +
    '✅ 성수동 전문 빌딩, 사무소, 지식산업센터\n' +
    '매매, 월세, 기업이전 전문',

  templateValues(L, footer) {
    const py = (v) => (Number(v) ? '약' + Math.round(Number(v) / 3.3058) + '평' : '');
    const sqm = (v) => (Number(v) ? Number(v) + '㎡' : '');
    const fl = (v) => { const s = String(v || '').replace(/층$/, ''); if (!s) return ''; return /^-\d+$/.test(s) ? '지하' + s.slice(1) + '층' : /^B\d+$/i.test(s) ? '지하' + s.slice(1) + '층' : /^\d+$/.test(s) ? s + '층' : s; };
    const date = (v) => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 8 ? `${d.slice(0, 4)}.${d.slice(4, 6)}.${d.slice(6, 8)}` : d.length === 6 ? `${d.slice(0, 4)}.${d.slice(4, 6)}` : ''; };
    const mv = String(L.moveIn || '');
    const mvD = mv.replace(/\D/g, '');
    const move = /즉시/.test(mv) ? '즉시입주' + (/협의/.test(mv) || L.moveInNegotiable === true ? ' (협의 가능)' : '') : mvD.length >= 8 ? date(mvD) + ' 이후' + (/협의/.test(mv) || L.moveInNegotiable === true ? ' (협의 가능)' : '') : mv;
    const fee = N2M.manageWon(L.managementFee);
    const og = L.offerGbn;
    const price = og === 'S' ? '매매 ' + N2M.priceText(L.dealPrice) : og === 'L' ? '전세 ' + N2M.priceText(L.deposit)
      : (og === 'M' || og === 'T') ? `보증금 ${N2M.priceText(L.deposit)} / 월세 ${N2M.priceText(L.rent)}` : '';
    return {
      매물종류: N2M.OFFERINGS[L.offeringsGbn] || '', 건축물유형: L.buildingUse || N2M.OFFERINGS[L.offeringsGbn] || '',
      거래유형: N2M.TRADE[og] || '', 가격: price, 매매가: N2M.priceText(L.dealPrice), 보증금: N2M.priceText(L.deposit), 월세: N2M.priceText(L.rent),
      전용면적: sqm(L.exclusiveSpace), 전용평: py(L.exclusiveSpace), 계약면적: sqm(L.supplySpace), 계약평: py(L.supplySpace),
      해당층: fl(L.floor), 총층: fl(L.totalFloor), 방향: N2M.DIRECTION[L.direction] ? N2M.DIRECTION[L.direction] + '향' : '',
      관리비: fee ? Math.round(fee / 10000 * 10) / 10 + '만원' : (/\d/.test(String(L.managementFee || '')) ? '' : String(L.managementFee || '')),
      입주가능일: move, 주차: L.totalParking ? '총 ' + L.totalParking + '대' : (L.parkingPossible === 'Y' ? '주차 가능' : ''),
      사용승인일: date(L.buildDate), 건축물용도: L.buildingUse || '', 동: L.dongArea || '', 단지명: L.complexName || '',
      매물특징: L.feature || '', 태그: L.naverDescription || L.description || L.feature || '', 반복문구: footer || ''
    };
  },

  // {키} 또는 {키|값이 없을 때 쓸 글}. 템플릿에 {반복문구}가 없으면 맨 끝에 붙임
  renderTemplate(tpl, L, footer) {
    const vals = N2M.templateValues(L, footer);
    let body = String(tpl || '');
    const hasFooter = body.includes('{반복문구');
    body = body.replace(/\{([^{}|]+)(?:\|([^{}]*))?\}/g, (all, k, def) => {
      k = k.trim();
      if (!(k in vals)) return all;
      const v = String(vals[k] || '').trim();
      return v || (def != null ? def : '');
    });
    if (!hasFooter && footer) body = body.replace(/\s*$/, '') + '\n\n' + footer;
    return body.replace(/\r\n/g, '\n');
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
