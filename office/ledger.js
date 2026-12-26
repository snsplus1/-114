/* 공적장부 → 중개대상물 확인·설명서.
   조회는 서버(office.php)가 공공데이터포털과 브이월드에 대신 묻고, 여기서는 지번을 고유번호(PNU)로 바꾸고 받은 값을 항목에 맞춘다.
   장부에 없는 것은 채우지 않고 확인할 일로 알려 준다. */
globalThis.Ledger = (() => {
  const SIDO = { 충북: '충청북도', 충남: '충청남도', 전북: '전라북도', 전남: '전라남도', 경북: '경상북도', 경남: '경상남도' };
  const short = s => Object.keys(SIDO).find(k => s.startsWith(SIDO[k])) || s.slice(0, 2); // 서울특별시, 서울시, 서울 → 서울
  const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
  const txt = v => String(v ?? '').replace(/\s+/g, ' ').trim();
  const comma = v => num(v).toLocaleString('ko-KR');
  const bare = v => txt(v).replace(/^제/, '').replace(/[\s동호]/g, '').replace(/^0+(?=\d)/, '').toUpperCase(); // 101동, 제101동 → 101

  // ‘서울 성동구 성수동2가 317-23’ → { pnu } 또는 { error }
  function pnu(addr, regions) {
    const a = txt(addr), flat = a.replace(/\s/g, ''), first = a.split(' ')[0], hits = [];
    if (!flat) return { error: '소재지가 없습니다' };
    const sidos = new Set(Object.values(regions).map(r => short(r[0].split(' ')[0]))), sido = sidos.has(short(first)) && !/[구군동읍면리]$/.test(first) ? short(first) : '';
    for (const [code, [name, dongs]] of Object.entries(regions)) {
      const [s, ...rest] = name.split(' '), gu = rest.join('');
      if (sido && short(s) !== sido) continue;
      const at = gu ? flat.indexOf(gu) : 0; if (at < 0) continue;
      const tail = flat.slice(at + gu.length);
      for (const [d, dong] of Object.entries(dongs)) {
        const n = dong.replace(/\s/g, ''), i = tail.indexOf(n); if (i < 0) continue;
        const m = tail.slice(i + n.length).match(/^(산)?(\d{1,4})(?:-(\d{1,4}))?/); if (!m) continue;
        hits.push({ size: gu.length * 100 + n.length, pnu: code + d + (m[1] ? '2' : '1') + m[2].padStart(4, '0') + (m[3] || '').padStart(4, '0') });
      }
    }
    const top = Math.max(0, ...hits.map(h => h.size)), best = [...new Set(hits.filter(h => h.size === top).map(h => h.pnu))];
    if (best.length === 1) return { pnu: best[0] };
    return { error: best.length ? '같은 이름의 지역이 여러 곳입니다. 시·도부터 넣어 주세요' : /(로|길)\s*\d/.test(a) ? '도로명 주소로는 찾을 수 없습니다. 지번 주소로 바꿔 주세요' : '지번 주소를 찾지 못했습니다. ‘서울특별시 성동구 성수동2가 317-23’처럼 넣어 주세요' };
  }

  const latest = (rows, ...by) => [...(rows || [])].sort((a, b) => (txt(b.stdrYear) + txt(b.stdrMt).padStart(2, '0')).localeCompare(txt(a.stdrYear) + txt(a.stdrMt).padStart(2, '0')))[0];
  const day = v => { const d = txt(v).replace(/\D/g, ''); return d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}` : ''; };
  const both = (a, b) => { a = txt(a); b = txt(b); return !b || a === b ? a : !a ? b : `${a} (${b})`; };

  /* d: 서버가 준 자료, p: 물건 → { v: 채울 값, todo: 직접 확인할 일, from: 가져온 장부 } */
  function fill(d, p, today) {
    const v = {}, todo = [], from = [], s = d.data || {}, put = (k, x) => { if (txt(x)) v[k] = txt(x); };
    for (const [k, e] of Object.entries(d.errors || {})) todo.push(`${k}: ${e}`);

    // 건축물대장: 한 필지에 여러 동이면 물건의 동을 찾고, 없으면 고르지 않고 알린다
    const main = (s.title || []).filter(t => txt(t.mainAtchGbCdNm) !== '부속건축물'), want = bare(p.dong);
    let b = want ? main.find(t => bare(t.dongNm) === want) : null;
    if (!b && main.length === 1) b = main[0];
    if (!b && main.length) todo.push(`이 지번에 건물이 ${main.length}동 있습니다(${main.slice(0, 5).map(t => txt(t.dongNm) || txt(t.bldNm) || '이름 없음').join(', ')}). 물건의 ‘동’을 맞게 넣고 다시 가져오세요.`);
    if (b) {
      from.push('건축물대장');
      const units = (s.unit || []).filter(u => txt(u.exposPubuseGbCdNm) === '전유' && bare(u.hoNm) === bare(p.ho) && (!want || !txt(u.dongNm) || bare(u.dongNm) === want)), own = p.ho && units.length ? units : [];
      put('useDoc', own.length ? [...new Set(own.map(u => both(u.mainPurpsCdNm, u.etcPurps)))].join(', ') : both(b.mainPurpsCdNm, b.etcPurps));
      const m2 = Math.round(own.reduce((n, u) => n + num(u.area), 0) * 100) / 100;
      if (own.length && num(p.area) && Math.abs(num(p.area) - m2) > 0.1) todo.push(`전용면적이 다릅니다. 물건에는 ${p.area}㎡, 건축물대장에는 ${m2}㎡입니다.`);
      if (!own.length && p.ho && s.unit) todo.push(`건축물대장에서 ${p.ho}호를 찾지 못해 건물 전체의 용도를 넣었습니다.`);
      put('struct', both(b.strctCdNm, b.etcStrct));
      const ok = day(b.useAprDay); if (ok) put('built', `${ok.slice(0, 4)}년 (사용승인 ${ok})`);
      const q = { Y: '적용', N: '미적용', 1: '적용', 0: '미적용' }[txt(b.rserthqkDsgnApplyYn).toUpperCase()];
      if (q) { put('quake', q); put('quakeAb', b.rserthqkAblty); } else todo.push('건축물대장에 내진설계 여부가 없습니다.');
      const cars = x => ['indrMechUtcnt', 'oudrMechUtcnt', 'indrAutoUtcnt', 'oudrAutoUtcnt'].reduce((n, k) => n + num(x[k]), 0), r = (s.recap || [])[0], total = r ? num(r.totPkngCnt) || cars(r) : cars(b);
      if (total) todo.push(`대장의 주차 대수는 ${comma(total)}대입니다. 주차장이 전용인지 공동인지 표시하세요.`);
      const lift = num(b.rideUseElvtCnt), em = num(b.emgenUseElvtCnt); put(lift || em ? 'lift.yes' : 'lift.no', 1); if (lift || em) todo.push(`대장의 승강기는 승용 ${lift}대, 비상용 ${em}대입니다. 양호한지 표시하세요.`);
      if (num(b.bcRat) || num(b.vlRat)) todo.push(`건폐율·용적률 상한은 조례로 확인하세요. 대장의 현재 값은 건폐율 ${num(b.bcRat)}%, 용적률 ${num(b.vlRat)}%입니다.`);
      todo.push('위반건축물 여부는 공개 자료에 없습니다. 건축물대장 발급본 첫 장의 표시를 확인하세요.');
    } else if (s.title && !main.length) todo.push('이 지번의 건축물대장이 없습니다.');

    // 토지
    const land = latest(s.land), price = latest(s.landPrice);
    if (land) {
      from.push('토지특성');
      put('landArea', num(land.lndpclAr) ? String(num(land.lndpclAr)) : ''); put('jimokDoc', land.lndcgrCodeNm);
      if (txt(land.roadSideCodeNm) && !/지정되지/.test(land.roadSideCodeNm)) todo.push(`토지특성의 도로접면은 ‘${txt(land.roadSideCodeNm)}’입니다. 도로 폭과 포장 여부를 적으세요.`);
      todo.push('지목의 실제 이용 상태와 도로 폭은 현장에서 확인하세요.');
    } else if (s.land) todo.push('이 지번의 토지 자료가 없습니다.');
    const lp = price || land; if (lp && num(lp.pblntfPclnd)) { put('landPrice', `${comma(lp.pblntfPclnd)}원 (${txt(lp.stdrYear)}년)`); if (price) from.push('개별공시지가'); }

    // 토지이용계획
    if (s.use?.length) {
      from.push('토지이용계획');
      const g = { zone: [], dist: [], sect: [], facil: [], plan: [], limit: [] }; let permit = false;
      for (const u of s.use) {
        const n = txt(u.prposAreaDstrcCodeNm); if (!n) continue;
        const how = txt(u.cnflcAtNm), name = how && how !== '포함' ? `${n}(${how})` : n;
        const mark = /토지거래/.test(n) ? 'permit' : /투기과열/.test(n) ? 'spec3' : /토지투기/.test(n) ? 'spec1' : /주택투기|^투기지역/.test(n) ? 'spec2' : '';
        if (mark) { permit = true; put(mark, 1); continue; }
        const k = /지구단위|정비|재개발|재건축|촉진/.test(n) ? 'plan' : /개발제한구역|시가화조정|수산자원보호|도시자연공원구역|입지규제최소|도시혁신구역|복합용도구역/.test(n) ? 'sect' : /(도로|[대중소]로\d류|광로\d류|광장|공원|녹지$|주차장|철도|하천|학교)/.test(n) && !/보호구역|녹지지역/.test(n) ? 'facil' : /(주거|상업|공업|녹지|관리|농림|보전)지역$/.test(n) ? 'zone' : /지구$/.test(n) ? 'dist' : 'limit';
        if (!g[k].includes(name)) g[k].push(name);
      }
      for (const k in g) put(k, g[k].join(', '));
      if (!permit) todo.push('토지거래허가구역과 투기과열지구 표시가 없습니다. 최근 지정되었을 수 있으니 토지이음에서 확인하세요.');
    } else if (s.use) todo.push('토지이용계획 자료가 없습니다. 토지이음에서 확인하세요.');

    // 공시가격: 공동주택은 동과 호가 맞을 때만
    const apt = latest((s.apt || []).filter(x => p.ho && bare(x.hoNm) === bare(p.ho) && (!txt(x.dongNm) || bare(x.dongNm) === want || (!want && new Set(s.apt.map(y => bare(y.dongNm))).size === 1))));
    if (apt && num(apt.pblntfPc)) { put('housePrice', `${comma(apt.pblntfPc)}원 (${txt(apt.stdrYear)}년 공동주택)`); from.push('공동주택가격'); }
    else { const h = latest(s.house); if (h && num(h.housePc)) { put('housePrice', `${comma(h.housePc)}원 (${txt(h.stdrYear)}년 개별주택)`); from.push('개별주택가격'); } }
    if (from.length) todo.push('근거자료 칸에는 실제로 보여 준 발급본만 표시하세요. 이번 조회는 발급본이 아닙니다.');
    return { v, todo, from };
  }

  /* 등기사항증명서 끝의 ‘주요 등기사항 요약’을 붙여 넣은 글에서 권리관계를 찾는다. 주민등록번호 뒷자리는 남기지 않는다. */
  function registry(text, isLand) {
    const all = String(text || '').replace(/\r/g, '').replace(/(\d{6})\s*-\s*[\d*]{7}/g, (m, a) => `${a}-*******`), v = {};
    const share = all.replace(/\s+/g, ' ').match(/(\d[\d,.]*)\s*분의\s*(\d[\d,.]*)/); if (share && /대지권/.test(all)) v.share = `${share[1]}분의 ${share[2]}`;
    const cut = (from, ...to) => { const m = from.exec(all); if (!m) return null; let s = all.slice(m.index + m[0].length); for (const t of to) { const i = s.search(t); if (i >= 0) s = s.slice(0, i); }
      return s.split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(x => x && !/^(등기명의인|순위번호|\(주민\)|등록번호|열람일시|출력일시|고유번호|주요 등기사항|\d+\/\d+$|\[ ?주 ?의)/.test(x)).join('\n'); };
    const H1 = /1\.\s*소유지분현황[^\n]*/, H2 = /2\.\s*소유지분을 제외한[^\n]*/, H3 = /3\.\s*\(근\)저당권[^\n]*/, END = /\[\s*참\s*고\s*사\s*항\s*\]/;
    const own = cut(H1, H2, H3, END), etc = cut(H2, H3, END), lien = cut(H3, END);
    if (own === null && etc === null && lien === null) return { error: '‘주요 등기사항 요약’을 찾지 못했습니다. 등기사항증명서 마지막의 요약 부분까지 모두 복사해 주세요' };
    const none = s => !s || /^-?\s*기록사항\s*없음\.?$/.test(s);
    const L = isLand || /\[\s*토지\s*\]|증명서[^\n]{0,30}-\s*토지/.test(all) ? 'L' : 'B';
    if (own) v['own' + L] = own + (none(etc) ? '' : `\n그 밖의 사항: ${etc}`);
    v['lien' + L] = none(lien) ? '기록사항 없음' : lien;
    return { v };
  }
  /* 토지, 공시가격, 토지이용계획. 브이월드가 해외 서버에는 답하지 않아 이 크롬이 직접 묻는다.
     신청할 때 적은 서비스 주소와 모양까지 같아야 해서 차례로 시도하고, 맞는 것을 기억한다. */
  const DOMAINS = ['https://jh1.nice314.com', 'jh1.nice314.com', 'http://jh1.nice314.com', 'https://jh1.nice314.com/', 'https://jh1.nice314.com/office.php', ''];
  const OPS = { land: ['getLandCharacteristics', '토지특성'], landPrice: ['getIndvdLandPriceAttr', '개별공시지가'], use: ['getLandUseAttr', '토지이용계획'], house: ['getIndvdHousingPriceAttr', '개별주택가격'], apt: ['getApartHousingPriceAttr', '공동주택가격'] };
  let domain = null;
  const rows = d => !d || typeof d !== 'object' ? [] : 'pnu' in d ? [d] : Object.values(d).flatMap(rows);
  function refused(t) {
    if (/INVALID_KEY/.test(t)) return '브이월드에 등록되지 않은 인증키입니다. 키를 다시 복사해 넣거나, 방금 발급받았다면 잠시 뒤 다시 해 주세요 (INVALID_KEY)';
    if (/INCORRECT_KEY/.test(t)) return '인증키를 신청할 때 적은 서비스 주소가 jh1.nice314.com과 다릅니다 (INCORRECT_KEY)';
    if (/UNAVAILABLE_KEY/.test(t)) return '브이월드가 이 인증키의 사용을 잠시 막아 두었습니다 (UNAVAILABLE_KEY)';
    if (/LIMITED_NUMBER|OVER_REQUEST/i.test(t)) return '하루 조회 한도를 넘었습니다';
    try { JSON.parse(t); } catch { return '브이월드가 알 수 없는 답을 보냈습니다. 잠시 뒤 다시 해 주세요'; }
    const m = t.match(/"(?:resultCode|error|code)"\s*:\s*"([A-Z][A-Z_]{4,40})"/);
    return m && !/NORMAL|NOT_FOUND|NODATA|NO_DATA/.test(m[1]) ? `조회하지 못했습니다 (${m[1]})` : '';
  }
  async function land(key, id, ho, get = globalThis.fetch) {
    const data = {}, errors = {}, unit = txt(ho).replace(/^제|호$/g, '');
    const ask = async (k, d) => {
      const q = new URLSearchParams({ key, ...(d ? { domain: d } : {}), pnu: id, format: 'json', numOfRows: 300, pageNo: 1, ...(k === 'apt' ? { hoNm: unit } : {}) });
      try { return await (await get(`https://api.vworld.kr/ned/data/${OPS[k][0]}?${q}`, { signal: AbortSignal.timeout(15000), credentials: 'omit' })).text(); } catch { return null; }
    };
    let use = null, first = null;
    for (const d of [...new Set([domain ?? DOMAINS[0], ...DOMAINS])]) { first = await ask('land', d); use = d; if (first === null || !/INCORRECT_KEY/.test(first)) break; }
    if (first !== null && !refused(first)) domain = use;
    const stop = first === null || /_KEY"/.test(first); // 첫 물음에서 막히면 나머지는 묻지 않는다
    await Promise.all(Object.keys(OPS).filter(k => k !== 'apt' || unit).map(async k => {
      const t = k === 'land' || stop ? first : await ask(k, use), e = t === null ? '브이월드에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요' : refused(t);
      if (e) errors[OPS[k][1]] = e; else data[k] = rows(JSON.parse(t));
    }));
    return { data, errors };
  }
  // 좌표로 구주소, 도로명주소, 건물명을 묻는다. x=경도, y=위도
  async function place(key, x, y, get = globalThis.fetch) {
    let t = null;
    for (const d of [...new Set([domain ?? DOMAINS[0], ...DOMAINS])]) {
      const q = new URLSearchParams({ service: 'address', request: 'getAddress', version: '2.0', crs: 'epsg:4326', point: `${x},${y}`, format: 'json', type: 'both', simple: 'false', key, ...(d ? { domain: d } : {}) });
      try { t = await (await get(`https://api.vworld.kr/req/address?${q}`, { signal: AbortSignal.timeout(15000), credentials: 'omit' })).text(); } catch { return { error: '브이월드에 연결하지 못했습니다' }; }
      if (!/INCORRECT_KEY/.test(t)) { domain = d; break; }
    }
    const e = refused(t); return e ? { error: e } : Geo.fromVworld(JSON.parse(t));
  }
  return { pnu, fill, registry, land, place };
})();
