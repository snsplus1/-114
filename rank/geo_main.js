/* 가져오기.py가 만든 파일입니다. 직접 고치지 마세요. */
// 페이지(MAIN world)에서 실행: 좌표(경도 x, 위도 y) → 지번 변환
// 페이지에 이미 있는 네이버 지도 기능을 사용합니다. 변환 기능(geocoder)이 없으면 같은 지도 스크립트에 geocoder를 붙여 불러옵니다.
(() => {
  if (window.__nrankGeoReady) return;
  window.__nrankGeoReady = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const hasSvc = () => !!(window.naver && window.naver.maps && window.naver.maps.Service && window.naver.maps.Service.reverseGeocode);
  let loading = null;

  function loadGeocoder() {
    if (hasSvc()) return Promise.resolve(true);
    if (loading) return loading;
    loading = (async () => {
      const src = [...document.scripts].map((s) => s.src).find((u) => /oapi\.map\.naver\.com\/openapi\/v3\/maps\.js/.test(u));
      if (src) {
        const u = new URL(src);
        const subs = (u.searchParams.get('submodules') || '').split(',').filter(Boolean);
        if (!subs.includes('geocoder')) subs.push('geocoder');
        u.searchParams.set('submodules', subs.join(','));
        const el = document.createElement('script');
        el.src = u.toString();
        document.head.appendChild(el);
      } else if (window.naver && window.naver.maps) { // 지도는 있는데 불러온 스크립트를 찾지 못할 때
        document.head.appendChild(Object.assign(document.createElement('script'), { src: 'https://oapi.map.naver.com/openapi/v3/maps-geocoder.js' }));
      }
      for (let i = 0; i < 40 && !hasSvc(); i++) await sleep(150);
      return hasSvc();
    })();
    return loading;
  }

  function reverse(x, y) {
    return new Promise((resolve) => {
      try {
        window.naver.maps.Service.reverseGeocode({
          coords: new window.naver.maps.LatLng(+y, +x),
          orders: [window.naver.maps.Service.OrderType.ADDR, window.naver.maps.Service.OrderType.LEGAL_CODE, window.naver.maps.Service.OrderType.ROAD_ADDR].join(',')
        }, (status, res) => {
          try {
            const list = (res && res.v2 && res.v2.results) || [];
            const a = list.find((r) => r.name === 'addr') || {};
            const land = a.land || {};
            const reg = a.region || {};
            const legal = list.find((r) => r.name === 'legalcode') || {};
            // 도로명주소와 건물 이름. 없는 곳도 많다
            const rd = list.find((r) => r.name === 'roadaddr') || {}, rl = rd.land || {}, rr = rd.region || {};
            const n = (k) => (rr[k] && rr[k].name) || '';
            const road = rl.name && rl.number1 ? [n('area1'), n('area2'), /[읍면]$/.test(n('area3')) ? n('area3') : '', rl.name, rl.number1 + (rl.number2 && rl.number2 !== '0' ? '-' + rl.number2 : '')].filter(Boolean).join(' ') : '';
            if (!land.number1) { resolve({ error: `지도 응답에 지번 없음 (상태 ${status})` }); return; }
            resolve({
              mountain: String(land.type) === '2',
              bun: String(land.number1),
              ji: land.number2 && land.number2 !== '0' ? String(land.number2) : '',
              code: (a.code && a.code.id) || (legal.code && legal.code.id) || '',
              si: (reg.area1 && reg.area1.name) || '', gu: (reg.area2 && reg.area2.name) || '',
              dong: (reg.area3 && reg.area3.name) || '', road, building: String((rl.addition0 && rl.addition0.value) || ''), via: '네이버지도 좌표변환'
            });
          } catch (e) { resolve({ error: '지도 응답 해석 실패' }); }
        });
      } catch (e) { resolve({ error: '지도 변환 호출 실패: ' + e.message }); }
    });
  }

  window.addEventListener('message', async (e) => {
    if (e.source !== window || !e.data || !e.data.__nrankGeo) return;
    const { reqId, x, y } = e.data;
    let result = null;
    try {
      if (await loadGeocoder()) result = await reverse(x, y);
      else result = { error: '이 페이지의 네이버 지도에 주소변환 기능이 없음' };
    } catch (err) { result = { error: String(err) }; }
    window.postMessage({ __nrankGeoRes: true, reqId, result }, '*');
  });
})();
