/* 가져오기.py가 만든 파일입니다. 직접 고치지 마세요. */
// 네이버 응답을 공통 모양으로 바꾸고 순위와 미등록 매물을 계산한다. 확장, 홈페이지 데모, 테스트가 같이 쓴다.
globalThis.RankCore = (() => {
  const TYPES = ['아파트', '주상복합', '오피스텔', '분양권', '재건축/재개발', '빌라/연립', '단독/다가구', '원룸', '상가주택', '상가', '사무실', '지식산업센터', '공장/창고', '건물', '토지', '기타'];
  const TRADES = ['매매', '전세', '월세'];
  const TYPE_CODE = { A01: '아파트', APT: '아파트', A02: '오피스텔', OPST: '오피스텔', JSHB: '주상복합', B01: '분양권', ABYG: '분양권', B02: '분양권', OBYG: '분양권', JBYG: '분양권', A04: '재건축/재개발', JGC: '재건축/재개발', F01: '재건축/재개발', JGB: '재건축/재개발',
    C02: '빌라/연립', VL: '빌라/연립', YR: '빌라/연립', DSD: '빌라/연립', C03: '단독/다가구', C04: '단독/다가구', DDDGG: '단독/다가구', JWJT: '단독/다가구', HOJT: '단독/다가구', C01: '원룸', OR: '원룸', D05: '상가주택', SGJT: '상가주택', D02: '상가', SG: '상가', D01: '사무실', SMS: '사무실',
    E04: '지식산업센터', APTHGJ: '지식산업센터', E02: '공장/창고', GJCG: '공장/창고', D03: '건물', GM: '건물', E03: '토지', TJ: '토지' };
  const TYPE_WORD = [['분양권', '분양권'], ['주상복합', '주상복합'], ['지식산업', '지식산업센터'], ['재건축', '재건축/재개발'], ['재개발', '재건축/재개발'], ['오피스텔', '오피스텔'], ['상가주택', '상가주택'], ['상가', '상가'], ['사무실', '사무실'], ['공장', '공장/창고'], ['창고', '공장/창고'], ['단독', '단독/다가구'], ['다가구', '단독/다가구'], ['전원', '단독/다가구'], ['빌라', '빌라/연립'], ['연립', '빌라/연립'], ['다세대', '빌라/연립'], ['원룸', '원룸'], ['토지', '토지'], ['임야', '토지'], ['건물', '건물'], ['빌딩', '건물'], ['아파트', '아파트']];
  // 단지형 주택은 네이버의 묶음을 그대로 쓴다. 나머지는 같은 건물, 같은 금액이면 다시 묶는다.
  const COMPLEX = ['아파트', '주상복합', '오피스텔', '분양권', '재건축/재개발', '빌라/연립'];
  const NO = ['articleNumber', 'articleNo', 'atclNo'];
  const isNo = v => /^\d{8,12}$/.test(String(v ?? ''));
  const obj = o => o && typeof o === 'object' && !Array.isArray(o);
  const noOf = o => { const k = NO.find(x => isNo(o[x])); return k ? String(o[k]) : ''; };
  // 매물 하나 안에서만 값을 찾는다. 배열(다른 매물 목록)로는 들어가지 않는다.
  function deep(o, keys, d = 0) {
    if (!obj(o) || d > 4) return '';
    for (const k of keys) if ((typeof o[k] === 'string' && o[k].trim()) || typeof o[k] === 'number') return o[k];
    for (const [k, v] of Object.entries(o)) if (obj(v) && !/^(duplicated|representative)ArticleInfo$/.test(k)) { const r = deep(v, keys, d + 1); if (r !== '') return r; }
    return '';
  }
  const typeOf = (code, name) => TYPE_CODE[String(code).toUpperCase()] || (TYPE_WORD.find(([w]) => (String(name) + String(code)).replace(/\s/g, '').includes(w)) || [])[1] || '기타';
  function tradeOf(code, name) {
    const t = String(name) + String(code);
    return { A1: '매매', B1: '전세', B2: '월세', B3: '단기' }[code] || ['매매', '전세', '단기', '월세'].find(x => t.includes(x)) || '';
  }
  // 만원 단위 숫자를 '12억 5,000'처럼 쓴다.
  function money(man) {
    const n = Math.round(Number(man));
    if (!n) return '';
    const uk = Math.floor(n / 10000), rest = n % 10000;
    return uk ? `${uk}억${rest ? ' ' + rest.toLocaleString('ko-KR') : ''}` : n.toLocaleString('ko-KR') + '만';
  }
  function priceOf(o, trade) {
    const p = obj(o.priceInfo) ? o.priceInfo : null;
    if (p) { // fin.land: 원 단위
      const won = k => Number(p[k]) / 10000 || 0;
      if (trade === '매매') return money(won('dealPrice'));
      return trade === '전세' ? money(won('warrantyPrice')) : `${money(won('warrantyPrice')) || 0}/${money(won('rentPrice'))}`;
    }
    const a = deep(o, ['dealOrWarrantPrc', 'leasePrc']), b = deep(o, ['rentPrc']) || '';
    if (a) return trade === '월세' && b && b !== '0' ? `${a}/${b}` : String(a);
    const c = deep(o, ['prcInfo']);
    return /^\d+$/.test(c) ? money(c) : String(c);
  }
  // 네이버는 상가·사무실의 매물명에 건물 이름 대신 종류를 적는다. 이런 이름은 건물명으로 쓰지 않는다
  const PLAIN = /^(일반|대형|중대형|중소형|소형|복합|단지내|상업용|업무용|통|꼬마|근린)*(상가|점포|상가점포|상가건물|사무실|오피스|빌딩|건물|빌딩건물|원룸|투룸|단독|다가구|단독다가구|주택|상가주택|전원주택|한옥주택|빌라|연립|다세대|아파트|오피스텔|지식산업센터|공장|창고|공장창고|토지|임야|대지|재개발|재건축|기타)$/;
  const proper = t => (PLAIN.test(String(t || '').replace(/[\s/·,]/g, '')) ? '' : String(t || '').trim());
  function article(o) {
    const no = noOf(o);
    if (!no) return null;
    const trade = tradeOf(deep(o, ['tradeType', 'tradeTypeCode', 'tradTpCd']), deep(o, ['tradeTypeName', 'tradTpNm']));
    const b = String(deep(o, ['buildingName'])), isDong = /^[\dA-Za-z가-힣]{1,4}동$|^\d+$/.test(b); // 옛 화면은 여기에 동 이름을 적는다
    return { no, trade, type: typeOf(deep(o, ['realEstateType', 'realEstateTypeCode', 'rletTpCd']), deep(o, ['realEstateTypeName', 'atclRletTpNm', 'rletTpNm'])),
      name: String(deep(o, ['articleName', 'atclNm', 'complexName'])), dong: String(deep(o, ['dongName']) || (isDong ? b : '') || deep(o, ['bildNm'])), building: isDong ? '' : proper(b), feature: String(deep(o, ['articleFeatureDescription', 'articleFeatureDesc', 'atclFetrDesc'])).trim(), jibun: String(deep(o, ['jibun'])), floor: String(deep(o, ['floorInfo', 'flrInfo'])),
      area: String(deep(o, ['exclusiveSpace', 'area2', 'spc2'])), price: priceOf(o, trade), code: String(deep(o, ['legalDivisionNumber', 'cortarNo'])), area0: [deep(o, ['city']), deep(o, ['division']), deep(o, ['sector'])].filter(Boolean).join(' '),
      lat: Number(deep(o, ['yCoordinate', 'latitude', 'lat'])) || 0, lng: Number(deep(o, ['xCoordinate', 'longitude', 'lng'])) || 0,
      broker: String(deep(o, ['brokerageName', 'realtorName', 'rltrNm'])), brokerId: String(deep(o, ['realtorMemberId', 'realtorId', 'rltrMbrId'])) };
  }
  const COUNT = ['realtorCount', 'sameAddrCnt', 'articleCount'];
  // 응답 하나에서 묶음과 중개사 이름을 꺼낸다.
  function extract(url, data) {
    const groups = [], realtors = {};
    // 묶음을 펼칠 때 온 목록: 주소에 대표 매물번호가 들어 있다
    const opened = /same|duplicat|represent/i.test(url) ? (String(url).match(/(?:article(?:No|Number|Id)|atclNo)=(\d{8,12})/i) || [])[1] : '';
    const flat = [];
    (function walk(o, d) {
      if (!o || typeof o !== 'object' || d > 12) return;
      if (Array.isArray(o)) return o.forEach(v => walk(v, d + 1));
      if (o.realtorMemberId && o.realtorName) realtors[o.realtorMemberId] = o.realtorName;
      if (obj(o.duplicatedArticleInfo) || obj(o.representativeArticleInfo)) {
        const rep = obj(o.representativeArticleInfo) ? article(o.representativeArticleInfo) : null, dup = o.duplicatedArticleInfo || {};
        const list = Object.values(dup).find(v => Array.isArray(v) && v.some(x => obj(x) && noOf(x))) || [];
        const members = list.map(article).filter(Boolean).map(m => fill(m, rep));
        if (!members.length && rep) members.push(rep);
        if (members.length) groups.push({ members, count: Math.max(members.length, ...COUNT.map(k => Number(dup[k]) || 0)) });
        return;
      }
      if (noOf(o)) { flat.push([article(o), Math.max(0, ...COUNT.map(k => Number(o[k]) || 0))]); return; }
      Object.values(o).forEach(v => walk(v, d + 1));
    })(data, 0);
    if (opened && flat.length) groups.push({ rep: opened, members: flat.map(x => x[0]), count: flat.length });
    // 묶음 수가 없는 응답(매물 상세, 중개사 목록)으로는 단독 매물인지 알 수 없어 쓰지 않는다
    else for (const [a, n] of flat) if (n) groups.push({ members: [a], count: n });
    return { groups, realtors };
  }
  // 묶음 안의 매물에 빠진 주소 정보는 대표 매물에서 채운다. 중개사와 가격은 채우지 않는다.
  function fill(m, rep) {
    if (!rep) return m;
    const out = { ...m };
    for (const k of ['trade', 'name', 'dong', 'floor', 'area', 'code', 'area0', 'lat', 'lng', 'building', 'jibun']) out[k] ||= rep[k];
    if (m.no === rep.no) out.feature ||= rep.feature; // 특징은 올린 업체마다 다르다
    if (out.type === '기타') out.type = rep.type;
    return out;
  }
  // 페이지에 심어진 글자에서 "queries":[...] 부분을 꺼낸다.
  function queries(text) {
    const out = [];
    for (let at = text.indexOf('"queries":['); at >= 0; at = text.indexOf('"queries":[', at + 10)) {
      let depth = 0, str = false;
      for (let i = at + 10; i < text.length; i++) {
        const c = text[i];
        if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
        if (c === '"') str = true;
        else if (c === '[' || c === '{') depth++;
        else if ((c === ']' || c === '}') && !--depth) { try { out.push(...JSON.parse(text.slice(at + 10, i + 1)).filter(obj)); } catch { /* 형식이 다름 */ } break; }
      }
    }
    return out;
  }
  // 진단용 기록: 주소와 항목 이름만 남기고 값(상호, 주소, 가격)은 남기지 않는다.
  function shape(v, d = 0) {
    if (Array.isArray(v)) return v.length ? `[${v.length}개 ${d > 7 ? '' : shape(v[0], d + 1)}]` : '[]';
    if (!v || typeof v !== 'object') return v === null ? 'null' : typeof v === 'string' ? '글' : typeof v === 'number' ? '수' : typeof v;
    if (d > 7) return '{}';
    return `{${Object.entries(v).slice(0, 45).map(([k, x]) => `${/\d{5}/.test(k) ? '#' : k}:${shape(x, d + 1)}`).join(',')}}`;
  }
  function note(url, data, b) {
    const [path, q = ''] = String(url).replace(/^https?:\/\//, '').split('?');
    const name = path.startsWith('embedded/') ? path.replace(/:\s*("[^"]*"|[\d.]+)/g, ':_') : path;
    return { url: (name.replace(/\d{5,}/g, '#') + (q ? '?' + q.split('&').map(x => x.split('=')[0]).join('&') : '')).slice(0, 300), found: b.groups.length, shape: data == null ? '' : shape(data).slice(0, 4000) };
  }
  // 개별 매물 목록을 보내는 주소인지. 지도 핀, 개수, 단지 목록은 아니다.
  const isList = url => /\/article\/(?!map\/|auth\/|counts\/|stats|boundedArticlesCount)/.test(url) || /articleList|\/api\/articles|SameAddr/i.test(url);
  const isComplexList = url => /boundedComplexes/.test(url);
  const empty = () => ({ groups: {}, index: {}, realtors: {}, geo: {}, next: 1 });
  function merge(state, batch) {
    Object.assign(state.realtors, batch.realtors);
    for (const g of batch.groups) {
      const nos = [...g.members.map(m => m.no), g.rep].filter(Boolean);
      const ids = [...new Set(nos.map(n => state.index[n]).filter(Boolean))], id = ids[0] || state.next++;
      let now = g;
      for (const x of ids) {
        const old = state.groups[x];
        // 더 많이 읽은 목록의 순서를 쓴다. 같은 수면 새로 읽은 순서를 쓴다.
        const [keep, other] = now.members.length >= old.members.length ? [now, old] : [old, now];
        const members = keep.members.map(m => fill(m, other.members.find(o => o.no === m.no) || other.members[0]));
        now = { members, count: Math.max(members.length, g.rep ? g.count : Math.max(now.count, old.count)) };
        delete state.groups[x];
      }
      state.groups[id] = { members: now.members, count: now.count };
      for (const n of [...nos, ...now.members.map(m => m.no)]) state.index[n] = id;
    }
    return state;
  }
  const spot = a => (a.lat && a.lng ? `${a.lat.toFixed(6)},${a.lng.toFixed(6)}` : '');
  // 호실을 다르게 적어 묶이지 않은 매물: 좌표, 거래, 금액이 모두 같으면 한 물건으로 본다. 순서는 목록에 나온 순서다.
  function buildings(state) {
    const out = [], by = {};
    for (const g of Object.values(state.groups)) {
      const h = g.members[0], at = spot(h), key = !COMPLEX.includes(h.type) && at && h.price && h.trade ? [at, h.trade, h.price].join('|') : '';
      const same = key && by[key];
      if (!same) { const n = { members: [...g.members], count: g.count, joined: 1 }; out.push(n); if (key) by[key] = n; continue; }
      same.members.push(...g.members); same.count += g.count; same.joined++;
    }
    return out;
  }
  const squeeze = t => String(t || '').replace(/\s/g, '');
  /* opt: { id, office, own: [내 매물] 또는 null, sigungu, dongs: [8자리 코드], join: 건물로 묶기, types, trades, min: {매매, 전세, 월세} } */
  function analyze(state, opt) {
    const mineNos = opt.own ? new Set(opt.own.map(a => a.no)) : null, office = squeeze(opt.office || state.realtors[opt.id]);
    // 이름이 같은 다른 사무소가 있으므로 ID, 매물번호, 이름 순으로 판단한다.
    const mine = m => (mineNos?.has(m.no)) || (m.brokerId ? m.brokerId === opt.id : !mineNos && !!office && squeeze(m.broker) === office);
    const wanted = m => opt.types.includes(m.type) && opt.trades.includes(m.trade);
    const row = () => ({ first: 0, second: 0, third: 0, low: 0, solo: 0, unread: 0, total: 0 });
    const out = { ranks: [], gaps: [], check: [], all: [], byType: {}, sum: row(), others: { listings: 0, groups: 0 }, noRegion: 0 };
    const seen = new Set();
    const add = (type, k) => { for (const r of [out.byType[type] ||= row(), out.sum]) { r[k]++; r.total++; } };
    for (const g of opt.join === false ? Object.values(state.groups) : buildings(state)) {
      const at = g.members.findIndex(mine), head = g.members[Math.max(at, 0)];
      g.members.filter(mine).forEach(m => seen.add(m.no));
      if (!wanted(head)) continue;
      const code = g.members.map(m => m.code).find(Boolean) || '';
      if (opt.sigungu) { if (!code) out.noRegion++; else if (!code.startsWith(opt.sigungu)) continue; }
      if (opt.dongs?.length && code && !opt.dongs.some(d => code.startsWith(d))) continue;
      const rest = g.members.filter(m => !mine(m)), left = Math.max(0, g.count - g.members.length);
      const brokers = [...new Set(rest.map(m => m.brokerId || squeeze(m.broker) || m.no))].length;
      const item = { ...head, brokers, joined: g.joined || 1, count: g.count, nos: g.members.map(m => m.no), read: g.members.length, names: [...new Set(rest.map(m => m.broker).filter(Boolean))], prices: [...new Set(g.members.map(m => m.price).filter(Boolean))], features: [...new Set([head, ...g.members].map(m => m.feature).filter(Boolean))] };
      out.others.listings += rest.length + left;
      if (at >= 0) {
        const alone = !rest.length && !left, rank = at + 1;
        // 대표 매물 하나만 읽은 묶음에서도 맨 앞은 1등이다.
        out.ranks.push({ ...item, rank: alone ? 0 : rank });
        out.all.push({ ...item, rank: alone ? 0 : rank });
        add(head.type, alone ? 'solo' : ['first', 'second', 'third'][at] || 'low');
        continue;
      }
      out.others.groups++;
      out.all.push({ ...item, rank: null });
      const min = Number(opt.min[head.trade]) || 1;
      if (left) { if (Math.max(brokers, g.count) >= min) out.check.push(item); } // 다 읽지 못한 묶음에는 내 매물이 있을 수 있다
      else if (brokers >= min) out.gaps.push(item);
    }
    for (const a of opt.own || []) if (!seen.has(a.no) && wanted(a)) { out.ranks.push({ ...a, rank: -1, brokers: 0, count: 0, prices: [a.price] }); add(a.type, 'unread'); }
    out.gaps.sort((a, b) => b.brokers - a.brokers);
    out.check.sort((a, b) => b.count - a.count);
    const order = r => (r.rank === 0 ? 1e6 : r.rank < 0 ? 1e7 : r.rank);
    out.ranks.sort((a, b) => order(b) < 1e6 && order(a) < 1e6 ? b.rank - a.rank : order(a) - order(b));
    return out;
  }
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const pyeong = m2 => (Number(m2) > 0 ? Math.round(Number(m2) / 3.305785 * 10) / 10 : '');
  const place = a => [a.name, a.dong, a.floor && `${a.floor}층`.replace('층층', '층'), a.area && `전용 ${a.area}㎡${pyeong(a.area) ? `(${pyeong(a.area)}평)` : ''}`].filter(Boolean).join(' ');
  const link = no => `https://fin.land.naver.com/articles/${no}`;
  const rankText = r => (r.rank > 0 ? `${r.rank}등` : r.rank === 0 ? '단독' : '미확인');
  const COLS = [['first', '1등'], ['second', '2등'], ['third', '3등'], ['low', '무순위(4등 이하)'], ['solo', '단독'], ['unread', '미확인'], ['total', '합계']];
  function mail(rep, where, date) {
    const td = 'style="border:1px solid #ccc;padding:6px 10px;text-align:left"', s = rep.sum;
    const table = (head, rows) => `<table style="border-collapse:collapse;font-size:14px"><tr>${head.map(h => `<th ${td}>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td ${td}>${c}</td>`).join('')}</tr>`).join('')}</table>`;
    const a = x => `<a href="${link(x.no)}">${esc(place(x) || x.no)}</a>`;
    const html = `<p>${esc(date)} · ${esc(where)}</p><h3>내 매물 순위</h3>` +
      table(['물건종류', ...COLS.map(c => c[1])], [...Object.entries(rep.byType), ['전체', s]].map(([t, r]) => [esc(t), ...COLS.map(c => r[c[0]])])) +
      `<h3>등록하면 좋은 매물 ${rep.gaps.length}건</h3><p>다른 업체는 올렸지만 내 매물에는 없는 물건입니다.</p>` +
      (rep.gaps.length ? table(['매물', '종류', '거래', '가격', '올린 업체'], rep.gaps.slice(0, 100).map(g => [a(g), esc(g.type), esc(g.trade), esc(g.prices.join(', ')), `${g.brokers}곳`])) : '<p>조건에 맞는 매물이 없습니다.</p>') +
      (rep.gaps.length > 100 ? `<p>나머지 ${rep.gaps.length - 100}건은 프로그램에서 볼 수 있습니다.</p>` : '') +
      (rep.check.length ? `<p>묶음을 다 읽지 못해 판단하지 못한 매물이 ${rep.check.length}건 있습니다.</p>` : '');
    return { subject: `[매물 순위] 1등 ${s.first} · 2등 ${s.second} · 3등 ${s.third} · 무순위 ${s.low} / 등록 추천 ${rep.gaps.length}건`, html };
  }
  const jibunOf = (state, a) => state.geo[spot(a)] || null;
  function address(state, a) {
    const g = jibunOf(state, a);
    return g ? [g.si, g.gu, g.dong, g.jibun].filter(Boolean).join(' ') : [a.area0, a.jibun].filter(Boolean).join(' ');
  }
  const road = (state, a) => jibunOf(state, a)?.road || '';
  // 단지는 단지 이름, 나머지는 네이버 지도가 알려 준 그 번지의 건물 이름
  const building = (state, a) => (COMPLEX.includes(a.type) && proper(a.name)) || a.building || proper(jibunOf(state, a)?.building) || proper(a.name);
  const meters = (a, b) => { const k = Math.PI / 180, x = (b.lng - a.lng) * k * Math.cos((a.lat + b.lat) / 2 * k), y = (b.lat - a.lat) * k; return Math.round(6371000 * Math.hypot(x, y)); };
  const bunji = t => { const m = String(t || '').match(/(산\s*)?(\d+)(?:-(\d+))?\s*$/); return m ? (m[1] ? 1e9 : 0) + m[2] * 1e4 + Number(m[3] || 0) : Infinity; };
  /* 답사 순서: 읍면동별로 가장 낮은 번지에서 시작해 가장 가까운 곳으로 이어 간다. 좌표가 없으면 번지 순으로 뒤에 둔다.
     rows: [{ address, lat, lng, code }] → 같은 배열에 move(앞 물건에서의 직선거리 m)를 붙여 돌려준다. */
  function route(rows) {
    const dong = r => String(r.code || '').slice(0, 8) || String(r.address).replace(/\s*(산\s*)?\d+(-\d+)?\s*$/, '');
    const low = (a, b) => bunji(a.address) - bunji(b.address) || 0, out = [], sets = {};
    for (const r of rows) (sets[dong(r)] ||= []).push(r);
    for (const k of Object.keys(sets).sort()) {
      const left = sets[k].filter(r => r.lat && r.lng).sort(low);
      let now = null;
      while (left.length) {
        let i = 0;
        if (now) for (let j = 1, best = meters(now, left[0]); j < left.length; j++) { const d = meters(now, left[j]); if (d < best) { best = d; i = j; } }
        const [r] = left.splice(i, 1);
        out.push({ ...r, move: now ? meters(now, r) : '' }); now = r;
      }
      out.push(...sets[k].filter(r => !(r.lat && r.lng)).sort(low).map(r => ({ ...r, move: '' })));
    }
    return out;
  }
  return { spot, pyeong, address, road, building, route, bunji, TYPES, TRADES, COLS, queries, note, isList, isComplexList, extract, merge, empty, analyze, article, mail, esc, place, link, rankText };
})();
