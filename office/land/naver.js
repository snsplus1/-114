/* 네이버 부동산 매물 한 건을 매물번호로 읽는다. 물건관리의 보고서, 휴대폰 부탁(background.js), 부동산서브 가져오기(market.js)가 함께 쓴다.
   네이버 화면을 탭으로 열어 그 화면이 받은 내용만 읽고 바로 닫는다. */
globalThis.NaverLand = (() => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  async function waitFor(fn, timeout, step = 400) { const end = Date.now() + timeout; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }
  // 매물번호나 네이버 부동산 주소에서 번호만 꺼낸다
  const number = t => { const s = String(t ?? '').trim(); return (s.match(/articles?\/(?:info\/)?(\d{8,12})(?!\d)|[?&](?:articleNo|articleId|atclNo)=(\d{8,12})(?!\d)/) || []).slice(1).find(Boolean) || s.replace(/[\s-]/g, '').match(/^(?:매물번호:?)?(\d{8,12})$/)?.[1] || ''; };
  let regions = null;
  async function region(L) {
    regions ??= await (await fetch(chrome.runtime.getURL('land/regions.json'))).json();
    const code = String(L.cortarNo || ''), r = regions[code.slice(0, 5)], dong = r?.[1][code.slice(5, 10)];
    if (dong) Object.assign(L, { city: r[0], gu: '', dongArea: dong });
  }
  const SCRIPTS = [{ id: 'nbl-hook', js: ['land/hook.js', 'geo_main.js'], world: 'MAIN' }, { id: 'nbl-read', js: ['land/common.js', 'land/extract.js', 'land/list.js'], world: 'ISOLATED' }];
  /* 읽을 탭을 연다. how: 'tab' 앞에 띄운 탭, 'quiet' 뒤에 둔 탭, 'window' 작은 창. 다 쓰면 close */
  async function open(how = 'quiet') {
    const tag = '-' + Math.random().toString(36).slice(2, 10), list = SCRIPTS.map(x => ({ ...x, id: x.id + tag, matches: ['https://*.land.naver.com/*', 'https://land.naver.com/*'], runAt: 'document_start', persistAcrossSessions: false })), ids = list.map(x => x.id);
    await chrome.scripting.registerContentScripts(list);
    let tab;
    try { tab = how === 'window' ? (await chrome.windows.create({ url: 'about:blank', focused: false, type: 'popup', width: 1100, height: 800 })).tabs[0].id : (await chrome.tabs.create({ url: 'about:blank', active: how === 'tab' })).id; } catch (e) { chrome.scripting.unregisterContentScripts({ ids }).catch(() => {}); throw e; }
    const ask = msg => chrome.tabs.sendMessage(tab, msg, { frameId: 0 }).catch(async () => { await chrome.tabs.get(tab).catch(() => { throw new Error('네이버 부동산 탭이 닫혔습니다'); }); return null; });
    async function get(no) {
      await chrome.tabs.update(tab, { url: `https://fin.land.naver.com/articles/${no}` });
      await sleep(1200);
      const read = async () => { const r = await ask({ type: 'NBL_EXTRACT' }), x = r?.ok && r.listing; return x && String(x.articleNo) === no && x.offerGbn && (x.dealPrice || x.deposit || x.rent) ? x : null; };
      let L = await waitFor(read, 20000, 800);
      if (!L) throw new Error('네이버에서 상세를 읽지 못했습니다');
      // 사진은 글보다 늦게 온다. 사진 보기를 한 번 열고, 수가 더 늘지 않을 때까지 기다린다
      for (let k = 0, same = 0, opened = false; k < 40 && same < (L.hasPhotos && (L.photos || []).length < 2 ? 12 : 5); k++) {
        await sleep(500);
        const now = await read(); if (!now) continue;
        same = (now.photos || []).length > (L.photos || []).length ? 0 : same + 1; L = now;
        if (!opened && same === 4) { opened = await ask({ type: 'NBL_GALLERY' }); if (opened) same = 0; }
      }
      await region(L);
      return L;
    }
    return { get, close() { chrome.tabs.remove(tab).catch(() => {}); chrome.scripting.unregisterContentScripts({ ids }).catch(() => {}); } };
  }
  async function one(no, how) { const s = await open(how); try { return await s.get(no); } finally { s.close(); } }

  const text = v => String(v ?? '').trim(), pos = v => (Number(v) > 0 ? Number(v) : ''), won = v => (Number(v) > 0 ? Math.round(Number(v) * 10000) : '');
  // 네이버 매물 → 보고서가 쓰는 물건 모양. 번지를 감춘 매물은 동까지만 적는다
  function prop(L, no) {
    const kind = N2M.TRADE[L.offerGbn] || '', trade = kind === '단기임대' ? '월세' : kind, area = v => pos((text(v).match(/^[\d.,]+(?=㎡)/) || text(v).match(/약 ([\d.,]+)㎡/)?.slice(1) || [''])[0].replace(/,/g, ''));
    return { naver: no, type: N2M.OFFERINGS[L.offeringsGbn] || '', trade, price: won(trade === '매매' ? L.dealPrice : L.deposit), rent: trade === '월세' ? won(L.rent) : '', fee: N2M.manageWon(L.managementFee) || '',
      addr: [L.city, L.gu, L.dongArea, L.addressHidden ? '' : L.jibun].map(text).filter(Boolean).join(' '), name: text(L.complexName), floor: [L.floor, L.totalFloor].map(text).join('/').replace(/^\/$|\/$/g, ''), area: pos(L.exclusiveSpace), supply: pos(L.supplySpace), land: area(L.landArea),
      use: text(L.buildingUse), title: text(L.feature), lat: pos(L.lat), lng: pos(L.lng), images: (L.photos || []).filter(u => /^https:\/\/[\w.-]+\.pstatic\.net\//.test(u)).slice(0, 20),
      map: { desc: text(L.description), options: (L.facilities || []).map(text).filter(Boolean).slice(0, 10), direction: N2M.DIRECTION[L.direction] || '', rooms: pos(L.rooms), toilets: pos(L.baths), parking_count: pos(L.totalParking), move_in_date: text(L.moveIn), completion_date: text(L.buildDate) },
      office: { name: text(L.office?.name), owner: text(L.office?.owner), reg: text(L.office?.reg), tel: text(L.office?.tel) } };
  }
  return { number, open, one, prop };
})();
