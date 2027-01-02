/* 가져오기.py가 만든 파일입니다. 직접 고치지 마세요. */
// 네이버 부동산 화면(MAIN): 화면이 스스로 불러온 매물 응답을 복사해 read.js에 넘긴다. 따로 요청하지 않는다.
(() => {
  if (window.__nrankHook) return;
  window.__nrankHook = true;
  const RX = /article|atcl|front-api|cluster|agency/i, kept = [];
  const post = (url, data) => { const m = { __nrank: true, url: String(url), data }; kept.push(m); if (kept.length > 300) kept.shift(); window.postMessage(m, '*'); };
  window.addEventListener('message', e => { if (e.source === window && e.data?.__nrankReplay) kept.forEach(m => window.postMessage(m, '*')); });
  // 이름이 다른 요청과 JSON이 아닌 응답은 주소만 넘겨 원인 진단에 쓴다.
  const old = window.fetch;
  window.fetch = async function (...a) {
    const res = await old.apply(this, a), url = String(a[0]?.url || a[0]);
    if (RX.test(url)) res.clone().json().then(d => post(url, d)).catch(() => post(url, null));
    else if (/land\.naver\.com|^\//.test(url)) post(url, null);
    return res;
  };
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) {
    if (RX.test(String(url))) this.addEventListener('load', () => { try { post(url, this.responseType === 'json' ? this.response : JSON.parse(this.responseText)); } catch { post(url, null); } });
    return open.apply(this, arguments);
  };
})();
