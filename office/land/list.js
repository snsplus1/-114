// 네이버 부동산 화면이 불러온 데이터에서 매물 목록을 모은다. (extract.js는 매물 한 건의 상세를 읽는다)
(() => {
  if (window.__nblList) return;
  window.__nblList = true;
  const items = new Map();
  const NO = ['articleNo', 'articleNumber', 'atclNo', 'articleId'];
  const deep = (o, keys, d = 0) => {
    if (!o || typeof o !== 'object' || d > 3) return '';
    for (const k of keys) if (typeof o[k] === 'string' && o[k]) return o[k];
    for (const v of Object.values(o)) if (v && typeof v === 'object' && !Array.isArray(v)) { const r = deep(v, keys, d + 1); if (r) return r; }
    return '';
  };
  function walk(o, d = 0) {
    if (!o || typeof o !== 'object' || d > 12) return;
    if (!Array.isArray(o)) {
      const no = NO.map(k => o[k]).find(v => /^\d{8,12}$/.test(String(v ?? '')));
      if (no) {
        const old = items.get(String(no)) || {};
        items.set(String(no), {
          no: String(no),
          name: old.name || deep(o, ['articleName', 'atclNm', 'complexName']),
          broker: old.broker || deep(o, ['realtorName', 'rltrNm', 'brokerageName', 'brokerName']),
        });
      }
    }
    for (const v of Object.values(o)) walk(v, d + 1);
  }
  window.addEventListener('message', e => {
    if (e.source === window && e.data?.__nbl === true) walk(e.data.data);
  });
  window.postMessage({ __nblReplay: true }, '*');

  function collect() {
    for (const a of document.querySelectorAll('a[href]')) {
      const no = (a.getAttribute('href').match(/articles?\/(?:info\/)?(\d{8,12})(?!\d)|[?&]articleNo=(\d{8,12})/) || []).slice(1).find(Boolean);
      if (no && !items.has(no)) items.set(no, { no, name: a.textContent.replace(/\s+/g, ' ').trim().slice(0, 60), broker: '' });
    }
    return [...items.values()];
  }
  // 목록을 끝까지 내려 다음 쪽을 불러오게 한다.
  function scrollDown() {
    for (const e of document.querySelectorAll('div,ul,section,main')) {
      if (e.scrollHeight > e.clientHeight + 40 && e.clientHeight > 150 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight;
    }
    scrollTo(0, document.documentElement.scrollHeight);
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (window.top !== window) return;
    if (msg?.type === 'NBL_LIST') { const list = collect(); scrollDown(); reply(list); }
    if (msg?.type === 'NBL_GALLERY') { // 사진 보기를 열어 나머지 사진을 불러오게 한다
      const b = document.querySelector('#article_detail button.thumbnail, button.thumbnail, #article_detail button:has(img[src*="landthumb"])');
      if (b) { // 사진 보기 화면은 주소만 읽으면 되므로 보이지 않게 가린다. 다음 매물로 넘어가면 저절로 풀린다.
        const css = document.createElement('style');
        css.textContent = 'html>body,dialog,[popover]{opacity:0!important}html{background:#fff!important}html::after{content:"매물 사진을 읽는 중입니다.";position:fixed;inset:45% 0 auto;text-align:center;font:16px sans-serif;color:#555}';
        document.documentElement.append(css);
        b.click();
      }
      reply(!!b);
    }
    if (msg?.type === 'NBL_VALUES') reply({ values: N2M.templateValues(msg.listing, ''), page: document.body.innerText });
  });
})();
