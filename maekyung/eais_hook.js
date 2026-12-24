// 세움터 전유부 목록 응답(BCIAAA02R04)을 읽어 확장 스크립트에 전달 (요청을 바꾸거나 새로 보내지 않음)
(() => {
  if (window.__n2mEais) return;
  window.__n2mEais = true;
  const push = (d) => {
    const list = d && Array.isArray(d.findExposList) ? d.findExposList : null;
    if (!list || !list.length) return;
    window.postMessage({ __n2mExpos: true, items: list.map((x) => ({ dong: x.dongNm || '', ho: x.hoNm || '', area: x.totArea || '' })) }, location.origin);
  };
  // 열람 창이 막혔는지 알려주고, [열람]은 페이지 쪽에서 누름 (확장 쪽 클릭은 javascript: 링크가 막힐 수 있음)
  const wopen = window.open;
  window.open = function (url) {
    const w = wopen.apply(this, arguments);
    window.postMessage({ __n2mOpen: true, blocked: !w, url: String(url || '') }, location.origin);
    return w;
  };
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__n2mClick !== true) return;
    // 목록이 다시 그려져 표시가 사라졌으면 첫 줄의 [열람]을 다시 찾음
    const el = document.querySelector('[data-n2m-view]') || document.querySelector('.bbsWrap table > tbody > tr a[title="열람"]');
    if (!el) return;
    el.removeAttribute('data-n2m-view');
    if (e.data.full) ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
    el.click();
  });
  // 대장 문서가 그림(canvas)으로 그려지는 경우: 그려진 글자와 위치를 기억했다가 확장이 물어보면 알려줌
  if (/\/report/.test(location.pathname) || window !== window.top) {
    const drawn = [];
    const pairs = []; // 문서 데이터(JSON) 속 { 이름, 등록번호 }
    const REG = /^\d{6}-?[\d*]{7}$/;
    const scan = (text) => {
      if (typeof text !== 'string' || !/\d{6}-?[\d*]{7}/.test(text) || text.length > 5e6) return;
      let root; try { root = JSON.parse(text); } catch (e) { return; }
      (function walk(o, d) {
        if (!o || typeof o !== 'object' || d > 12 || pairs.length > 50) return;
        if (!Array.isArray(o)) {
          const es = Object.entries(o).filter(([, v]) => typeof v === 'string');
          const reg = es.find(([, v]) => REG.test(v.trim()));
          const nm = reg && (es.find(([k, v]) => /ow?ne?r.*n(a)?m|^(nm|name)$/i.test(k) && /[가-힣A-Za-z]/.test(v)) || es.find(([k, v]) => /nm$|name$/i.test(k) && /[가-힣]/.test(v)));
          if (nm) pairs.push({ name: nm[1].trim(), reg: reg[1].trim() });
        }
        Object.values(o).forEach((v) => walk(v, d + 1));
      })(root, 0);
    };
    const xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function () {
      this.addEventListener('load', () => { try { if (!this.responseType || this.responseType === 'text') scan(this.responseText); else if (this.responseType === 'json') scan(JSON.stringify(this.response)); } catch (e) { /* 무시 */ } });
      return xs.apply(this, arguments);
    };
    const wrap = (P, name) => {
    const ft = P.prototype[name];
    P.prototype[name] = function (t, x, y) {
      try {
        if (drawn.length < 20000) {
          const k = this.getTransform(), w = this.measureText(t).width, h = parseFloat((this.font.match(/([\d.]+)px/) || [])[1]) || 12;
          const left = x - (this.textAlign === 'center' ? w / 2 : /right|end/.test(this.textAlign) ? w : 0);
          drawn.push({ t: String(t), x: k.a * left + k.e, y: k.d * y + k.f, w: w * k.a, h: h * Math.abs(k.d) });
        }
      } catch (e) { /* 무시 */ }
      return ft.apply(this, arguments);
    };
    };
    wrap(CanvasRenderingContext2D, 'fillText'); wrap(CanvasRenderingContext2D, 'strokeText');
    if (window.OffscreenCanvasRenderingContext2D) wrap(OffscreenCanvasRenderingContext2D, 'fillText');
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || e.data.__n2mTextReq !== true) return;
      try { window.top.postMessage({ __n2mText: true, items: drawn, pairs }, location.origin); } catch (x) { /* 무시 */ }
    });
  }
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (m, url) {
    if (String(url).includes('BCIAAA02R04')) {
      this.addEventListener('load', () => {
        try { push(typeof this.response === 'string' ? JSON.parse(this.response) : this.response); } catch (e) { /* 무시 */ }
      });
    }
    return open.apply(this, arguments);
  };
})();
