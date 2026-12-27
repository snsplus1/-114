/* 좌표 → 구주소(지번), 도로명주소, 건물명. 네이버 화면의 지도 기능(geo_main.js)이 답하지 않을 때 쓴다.
   개발자가 서버에 한 번 넣은 네이버 지도 키로 서버가 대신 묻는다. 사용자는 키를 넣지 않는다. 순위체크는 그다음에 서버의 브이월드 키로도 묻는다(app.js). */
globalThis.Geo = (() => {
  const store = k => chrome.storage.local.get(k);
  // 관리자 서버에 묻는다. 확장의 화면과 뒤에서 도는 쪽(background.js)이 함께 쓰므로 저장된 연결을 직접 읽는다
  async function server(x, y) {
    const { conn } = await store('conn'), { tok } = await chrome.storage.session.get('tok'); if (!conn || !tok) return { error: '네이버 지도 키 없음' };
    try {
      const r = await (await fetch(conn.url, { method: 'POST', body: JSON.stringify({ action: 'geo', x, y, tok, token: conn.token }) })).json();
      return r.results ? fromNaver(r.results) : { error: /키/.test(r.error) ? r.error : '네이버 지도 키 없음' };
    } catch { return { error: '관리자 서버에 연결하지 못했습니다' }; }
  }
  // 예전에 이 PC에 저장한 키, 없으면 이 폴더의 naver_key.txt(매경 자동등록과 같은 파일)
  async function ncpKey() {
    const o = await store(['n2mNcpId', 'n2mNcpSecret']);
    if (o.n2mNcpId && o.n2mNcpSecret) return { id: o.n2mNcpId, secret: o.n2mNcpSecret };
    try {
      const t = await (await fetch(chrome.runtime.getURL('naver_key.txt'))).text(), v = n => ((t.match(new RegExp('^\\uFEFF?[ \\t]*' + n + '[ \\t]*[=:][ \\t]*([^\\s#]+)', 'im')) || [])[1] || '').replace(/^["']|["']$/g, '');
      return { id: v('Client ID'), secret: v('Client Secret') };
    } catch { return { id: '', secret: '' }; }
  }
  const ji = v => (v && String(v) !== '0' ? String(v) : ''), bare = t => String(t || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
  function fromNaver(list) {
    const pick = n => list.find(r => r.name === n) || {}, a = pick('addr'), land = a.land || {}, reg = a.region || {}, rd = pick('roadaddr'), rl = rd.land || {}, n = k => rd.region?.[k]?.name || '';
    if (!land.number1) return { error: '네이버 지도에서 지번을 찾지 못했습니다' };
    return { mountain: String(land.type) === '2', bun: String(land.number1), ji: ji(land.number2), code: a.code?.id || pick('legalcode').code?.id || '', si: reg.area1?.name || '', gu: reg.area2?.name || '', dong: [reg.area3?.name, reg.area4?.name].filter(Boolean).join(' '),
      road: rl.name && rl.number1 ? [n('area1'), n('area2'), /[읍면]$/.test(n('area3')) ? n('area3') : '', rl.name, rl.number1 + (ji(rl.number2) && `-${rl.number2}`)].filter(Boolean).join(' ') : '', building: rl.addition0?.value || '', via: '네이버 지도 API' };
  }
  async function naver(x, y) {
    const k = await ncpKey(); if (!k.id || !k.secret) return { error: '네이버 지도 키 없음' };
    let error = '';
    for (const host of ['https://maps.apigw.ntruss.com', 'https://naveropenapi.apigw.ntruss.com']) {
      try {
        const r = await fetch(`${host}/map-reversegeocode/v2/gc?coords=${encodeURIComponent(x)},${encodeURIComponent(y)}&orders=addr,legalcode,roadaddr&output=json`, { headers: { 'x-ncp-apigw-api-key-id': k.id, 'x-ncp-apigw-api-key': k.secret } });
        if (!r.ok) { error = `네이버 지도 키 오류 ${r.status}`; continue; }
        const g = fromNaver((await r.json()).results || []); if (g.bun) return g; error = g.error;
      } catch (e) { error = String(e.message || e); }
    }
    return { error };
  }
  async function kakao(x, y) {
    const { n2mKakaoKey: key } = await store('n2mKakaoKey'); if (!key) return { error: '' };
    const r = await fetch(`https://dapi.kakao.com/v2/local/geo/coord2address.json?x=${encodeURIComponent(x)}&y=${encodeURIComponent(y)}&input_coord=WGS84`, { headers: { Authorization: 'KakaoAK ' + key } });
    if (!r.ok) return { error: `카카오 응답 오류 ${r.status}` };
    const d = (await r.json()).documents?.[0], a = d?.address, b = d?.road_address;
    return a?.main_address_no ? { mountain: a.mountain_yn === 'Y', bun: String(a.main_address_no), ji: ji(a.sub_address_no), si: a.region_1depth_name, gu: a.region_2depth_name, dong: a.region_3depth_name, road: b?.address_name || '', building: b?.building_name || '', via: '카카오' } : { error: '카카오에서 지번을 찾지 못했습니다' };
  }
  async function api(x, y) {
    const s = await server(x, y); if (s.bun || !/키/.test(s.error)) return s;
    const own = await naver(x, y), n = own.bun || own.error !== '네이버 지도 키 없음' ? own : s; if (n.bun) return n;
    const k = await kakao(x, y).catch(e => ({ error: String(e.message || e) }));
    return k.bun ? k : { error: [n.error, k.error].filter(Boolean).join(' / ') };
  }
  // 브이월드 주소 변환 응답 → 같은 모양
  function fromVworld(d) {
    const root = d?.response?.result, list = [root?.item || root || []].flat(), of = t => list.find(r => String(r?.type).toLowerCase() === t), p = of('parcel')?.structure, rd = of('road'), m = String(p?.level5 || '').match(/^(산)?\s*(\d+)(?:-(\d+))?/) || bare(of('parcel')?.text).match(/(산)?\s*(\d+)(?:-(\d+))?$/);
    if (!m) return { error: '브이월드에서 지번을 찾지 못했습니다' };
    const lv3 = p?.level3 && !String(p.level2).includes(p.level3) ? p.level3 : '';
    return { mountain: !!m[1], bun: m[2], ji: ji(m[3]), si: p?.level1 || '', gu: p?.level2 || '', dong: [lv3, p?.level4L].filter((x, i, a) => x && a.indexOf(x) === i).join(' '), road: bare(rd?.text), building: /[가-힣A-Za-z]/.test(rd?.structure?.detail || '') ? rd.structure.detail : String(rd?.text || '').match(/\([^(),]*,\s*([^()]+)\)\s*$/)?.[1]?.trim() || '', via: '브이월드' };
  }
  const entry = g => ({ si: g.si, gu: g.gu, dong: g.dong, jibun: (g.mountain ? '산 ' : '') + g.bun + (g.ji ? '-' + g.ji : ''), road: g.road || '', building: g.building || '' });
  return { api, ncpKey, fromNaver, fromVworld, entry };
})();
