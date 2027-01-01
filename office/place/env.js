// ‘지도 상위노출’ 메뉴와 세븐매물관리프로그램을 잇는다. 기록은 이름 앞에 pl_을 붙여 물건, 고객 자료와 섞이지 않게 한다
globalThis.ENV = (() => {
  const P = 'pl_', wrap = a => ({
    get: async k => { if (k == null) return Object.fromEntries(Object.entries(await a.get(null)).filter(([n]) => n.startsWith(P)).map(([n, v]) => [n.slice(3), v])); const r = await a.get([].concat(k).map(n => P + n)); return Object.fromEntries(Object.entries(r).map(([n, v]) => [n.slice(3), v])); },
    set: o => a.set(Object.fromEntries(Object.entries(o).map(([n, v]) => [P + n, v]))), remove: k => a.remove([].concat(k).map(n => P + n)),
  });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  return {
    app: '중개업 프로그램', title: '지도 상위노출', tag: P, alarm: 'place', sample: true, // app은 승인받은 사용자 시트의 이름이다
    box: wrap(chrome.storage.local), ses: wrap(chrome.storage.session), changed: f => chrome.storage.onChanged.addListener(c => { if (Object.keys(c).some(k => k.startsWith(P) || k === 'n2mUsage')) f(); }),
    ask: m => chrome.runtime.sendMessage(m), version: chrome.runtime.getManifest().version,
    usage: async () => { const u = (await chrome.storage.local.get('n2mUsage')).n2mUsage || {}; return { email: u.email, deviceId: u.deviceId, blocked: !(u.email && u.blocked === false), expired: u.expired, pending: u.pending, endDate: u.endDate }; },
    backup: '<section><h3>백업</h3><p>순위 기록은 이 PC에만 400일 동안 저장합니다. 물건, 고객 자료와 함께 프로그램의 설정 메뉴에서 백업됩니다.</p></section>',
    // 카카오 동의 화면을 작은 창으로 열고, 끝나면 돌아온 주소를 읽는다
    auth: async home => {
      const w = await chrome.windows.create({ url: home + '/login?app=seven', type: 'popup', width: 520, height: 760, focused: true }), id = w.tabs[0].id;
      for (const end = Date.now() + 240000; Date.now() < end;) { await wait(600); const t = await chrome.tabs.get(id).catch(() => null); if (!t) return null; if (t.url?.startsWith(home + '/linked#')) { await chrome.tabs.remove(id).catch(() => {}); return t.url; } }
      await chrome.tabs.remove(id).catch(() => {}); return null;
    },
    open: async () => {
      const url = chrome.runtime.getURL('office.html'), c = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find(x => x.documentUrl?.split(/[?#]/)[0] === url); if (!c) return void await chrome.tabs.create({ url: url + '#place' });
      await chrome.tabs.update(c.tabId, { active: true }); await chrome.windows.update(c.windowId, { focused: true }); await chrome.runtime.sendMessage({ type: 'PLACE_OPEN' }).catch(() => {});
    },
  };
})();
if (globalThis.document) chrome.storage.local.get('biz_shop').then(r => { ENV.shop = r.biz_shop?.name || ''; }); // 처음 등록할 때 사무소 이름을 미리 넣는다
