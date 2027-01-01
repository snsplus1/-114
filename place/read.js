/* 네이버 지도 화면 안에서 실행되는 함수. 화면에 이미 받아 놓은 자료만 읽고 네이버에 따로 요청하지 않는다.
   돌려주는 값: {kind:'list'|'detail'|'captcha'} 또는 null(이 프레임에는 읽을 것이 없음) */
function readFrame() {
  const captcha = document.querySelector('#wtm-captcha-root')?.childElementCount > 0 || /captcha/i.test(location.pathname);
  if (captcha) return { kind: 'captcha' };
  const a = window.__APOLLO_STATE__, q = a?.ROOT_QUERY;
  if (!q) return null;
  const see = v => (v?.__ref ? a[v.__ref] : v), num = v => { const m = String(v ?? '').replace(/,/g, '').match(/\d+(\.\d+)?/); return v == null || !m ? null : Math.round(+m[0] * (/만/.test(v) ? 10000 : /천/.test(v) ? 1000 : 1)); };
  // 업체 상세
  const dk = Object.keys(q).find(k => k.startsWith('placeDetail('));
  if (dk) {
    const d = q[dk], b = see(d.base), get = n => { const k = Object.keys(d).find(x => x === n || x.startsWith(n + '(')); return k && d[k]; };
    if (!b?.id) return null;
    const info = get('informationTab'), home = get('homepages'), feed = get('hasFeed'), book = get('naverBooking'), menus = get('menus') || [], tool = get('businessTools')?.tools?.find(t => t.type === 'smartCall'), hours = get('newBusinessHours'), top = get('topPhotos'), pics = get('images');
    const miss = b.missingInfo || {};
    return { kind: 'detail', detail: {
      id: b.id, name: b.name, category: b.category, address: [b.address, b.roadAddress].filter(Boolean).join(' '), photo: see(top?.items?.[0])?.originalUrl || pics?.images?.[0]?.origin || null,
      photos: num(top?.total ?? pics?.totalImages), desc: get('description') || '', hours: !!(hours?.length || b.openingHours || get('businessHours')), phone: !!(b.phone || b.virtualPhone || get('phoneInfo')?.phone),
      menu: !!(menus.length || get('menuImages')?.length), menus: menus.map(m => see(m)?.name).filter(Boolean).join(' ').slice(0, 500), site: !!(home?.repr?.url || home?.etc?.length || b.naverBlog || feed?.blogExist), way: !!b.road,
      amenity: !!(b.conveniences?.length || info?.facilities?.length || info?.parkingInfo) || (miss.isConveniencesMissing === false), tags: info ? info.keywordList || [] : null,
      visitor: num(b.visitorReviewsTotal) ?? 0, blog: num(b.cafeBlogReviewsTotal) ?? 0, score: +b.visitorReviewsScore || null, booking: !!(book?.naverBookingUrl || book?.bookingBusinessId || b.talktalkUrl), call: tool ? !!tool.using : null, clips: num(get('photoTabInfo')?.clipTotal),
      stations: (get('subwayStations') || []).map(s => see(s.station)?.displayName || see(s.station)?.name).filter(Boolean),
    } };
  }
  // 검색 목록. 업종에 따라 이름이 달라서(placeList, restaurantList …) 모양으로 찾는다. 광고 목록은 뺀다
  let best = null;
  for (const [k, v] of Object.entries(q)) {
    if (/^ad/i.test(k) || !/list|places|businesses|hospitals|hairshops/i.test(k) || !v || typeof v !== 'object') continue;
    const box = v.businesses?.items ? v.businesses : v; if (!Array.isArray(box.items)) continue;
    const items = box.items.map(see).filter(i => i?.id && i.name && !i.adId), first = /"start":(\d+)/.exec(k)?.[1];
    if (first && first !== '1') continue;
    if (!best || items.length > best.items.length) best = { total: num(box.total), query: /"query":"((?:[^"\\]|\\.)*)"/.exec(k)?.[1] || '', items };
  }
  if (!best) return null;
  return { kind: 'list', total: best.total, query: best.query, items: best.items.map((i, n) => ({ rank: n + 1, id: String(i.id), name: i.name, category: i.category || '', address: [i.fullAddress || i.address, i.roadAddress].filter(x => typeof x === 'string').join(' '), visitor: num(i.visitorReviewCount), blog: num(i.blogCafeReviewCount), photos: num(i.imageCount) })) };
}
if (typeof module !== 'undefined') module.exports = readFrame;
