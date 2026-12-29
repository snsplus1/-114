// href="javascript:..." 링크를 확장 쪽에서 누르면 크롬 보안 정책(CSP)이 막고 오류를 남김 → 페이지 쪽(click_main.js)에서 누르게 함
(() => {
  const click = HTMLElement.prototype.click;
  HTMLElement.prototype.click = function () {
    const a = this.isConnected && this.closest('a[href]');
    if (a && /^\s*javascript:/i.test(a.getAttribute('href')) && !this.dispatchEvent(new CustomEvent('n2m-click', { bubbles: true, cancelable: true, composed: true }))) return;
    click.call(this);
  };
})();
