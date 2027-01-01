/* 부동산서브 등록 리스트 화면(MAIN world)에서 실행한다. 내 매물의 목록과 상세를 서브 사이트에서만 읽는다. 네이버는 열지 않고, 저장이나 수정 요청도 보내지 않는다.
   서브 화면이 스스로 붙이는 로그인 확인 값을 그 화면 안에서만 다시 쓴다. 그 값은 밖으로 넘기거나 저장하지 않는다.
   상세에는 소유자 이름, 전화, 관리자메모도 들어 있다. 아래에서 고른 값만 넘긴다. */
(() => {
  if (window.__nblSv) return;
  const P = XMLHttpRequest.prototype, open = P.open, header = P.setRequestHeader, seen = new WeakMap(), API = '/good/v1/';
  let heads = null, listUrl = '';
  P.open = function (m, u) {
    try { const x = new URL(u, location.href); if (x.origin === location.origin && x.pathname.startsWith(API)) { seen.set(this, {}); if (x.pathname === `${API}agency/reg/list`) { listUrl = x.href; heads = seen.get(this); } } else seen.delete(this); } catch { /* 그대로 보낸다 */ }
    return open.apply(this, arguments);
  };
  P.setRequestHeader = function (k, v) { const h = seen.get(this); if (h) h[k] = v; return header.apply(this, arguments); };
  const get = url => new Promise((done, fail) => {
    const x = new XMLHttpRequest(); open.call(x, 'GET', url); for (const [k, v] of Object.entries(heads || {})) header.call(x, k, v);
    x.timeout = 20000; x.onerror = x.ontimeout = () => fail(new Error('부동산서브가 응답하지 않습니다'));
    x.onload = () => { let j; try { j = JSON.parse(x.responseText); } catch { /* 아래에서 알린다 */ } if (x.status === 401 || x.status === 403) fail(new Error('부동산서브 로그인이 풀렸습니다')); else if (!j?.data) fail(new Error('부동산서브에서 매물을 읽지 못했습니다')); else done(j.data); };
    x.send();
  });
  const text = v => String(v ?? '').replace(/\s+/g, ' ').trim(), pos = v => { const n = parseFloat(String(v ?? '').replace(/,/g, '')); return n > 0 ? n : ''; };
  const ready = () => !!listUrl;
  // 서비스 중인 매물만, 한 쪽에 30건씩
  async function page(n) {
    const u = new URL(listUrl); u.searchParams.set('atclStusType', '3'); u.searchParams.set('pageNum', n); u.searchParams.set('pageSize', '30');
    const d = await get(u.href); if (!Array.isArray(d.resultList)) throw new Error('부동산서브 목록을 읽지 못했습니다');
    return { pages: Number(d.pages) || 1, got: d.resultList.length, rows: d.resultList.filter(r => r.atclNo && String(r.atclStusCd) === '7').map(r => ({ no: String(r.atclNo), naver: /^\d{8,12}$/.test(r.naverAtclNo || '') ? String(r.naverAtclNo) : '', kind: text(r.atclKindNm), addr: text(r.plocAddr), area: text(r.plocArea), deal: text(r.dealKindNm), price: text(r.atclPrice), photo: text(r.atclPhotoYn) })) };
  }
  async function detail(no) {
    const d = await get(`${API}actl/detail?atclNo=${encodeURIComponent(no)}`), b = d.resultRegistBasic || {}, i = b.baseInfo || {}, t = d.resultRegistDetail || {}, e = b.etcInfo || {}, m = b.trade || {}, o = b.realtor || {};
    if (String(i.atclNo) !== String(no)) throw new Error('다른 매물이 열렸습니다');
    return {
      kindCd: text(i.atclKindCd), kind: text(i.atclKindNm), kindDtl: text(i.atclKindDtlNm), deal: text(i.dealKindCd), sido: text(i.sidoNm), sgg: text(i.sggNm), emd: text(i.emdNm), li: text(t.liAddr), lot: text(t.jinoAddr), lat: pos(i.laCrd), lng: pos(i.loCrd),
      amt: pos(m.bscTnthWuntAmt), rent: pos(m.addTnthWuntAmt), fee: pos(m.mmMcost), apt: text(t.aptNm), part: text(t.housTypeCd), exus: pos(t.exusArea), area: [t.area1, t.area2, t.area3, t.area4].map(pos), flr1: text(t.flr1), flr2: text(t.flr2), dir: text(t.drcCd), rooms: pos(t.roomNcnt), baths: pos(t.toilCnt), park: pos(t.parkCcnt), parkOk: text(t.parkPosblYn),
      usage: text(t.bldUsageCd || e.bldUsageCd), built: text(t.bldDt), move: text(e.mvnInfoCn), moveTalk: e.mvnDdConfrPosblYn === 'Y', feature: text(e.atclSfeCn), desc: String(e.dtlDesc ?? ''), office: text(o.mdiatBzestNm), tel: text(o.mdiatBzestRepTelno),
      photos: (d.resultPhotoList || []).filter(p => p.expsrYn !== 'N').sort((a, b) => a.sno - b.sno).map(p => String(p.atchFileWhlPath || '')).filter(u => /^https:\/\/[\w.-]+\.serve\.co\.kr\/.+\.(?:jpe?g|png|webp|gif)$/i.test(u)),
    };
  }
  window.__nblSv = { ready, page, detail };
})();
