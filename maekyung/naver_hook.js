// 네이버 부동산 페이지(MAIN world)에서 실행: 사이트가 불러오는 매물 JSON 응답을 가로채 확장에 전달
(() => {
  if (window.__n2mHooked) return;
  window.__n2mHooked = true;

  const RX = /article|complex|atcl|front-api/i;
  const buf = [];
  const post = (url, data) => {
    try {
      const item = { __n2m: true, url: String(url || ''), data };
      buf.push(item);
      if (buf.length > 80) buf.shift();
      window.postMessage(item, '*');
    } catch (e) { /* ignore */ }
  };

  // 콘텐츠 스크립트가 늦게 붙었을 때 버퍼 재전송
  window.addEventListener('message', (e) => {
    if (e.source === window && e.data && e.data.__n2mReplay) {
      buf.forEach((item) => window.postMessage(item, '*'));
    }
  });

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const res = await origFetch.apply(this, args);
    try {
      const url = (args[0] && args[0].url) || args[0];
      if (RX.test(String(url))) {
        res.clone().json().then((d) => post(url, d)).catch(() => {});
      }
    } catch (e) { /* ignore */ }
    return res;
  };

  const oOpen = XMLHttpRequest.prototype.open;
  const oSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u) {
    this.__n2mUrl = u;
    return oOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function () {
    this.addEventListener('load', () => {
      try {
        if (!RX.test(String(this.__n2mUrl))) return;
        const d = this.responseType === 'json' ? this.response : JSON.parse(this.responseText);
        post(this.__n2mUrl, d);
      } catch (e) { /* ignore */ }
    });
    return oSend.apply(this, arguments);
  };
})();
