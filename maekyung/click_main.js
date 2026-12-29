// 페이지(MAIN world)에서 실행: 확장이 부탁한 클릭을 페이지 쪽에서 대신 누름 (click.js와 한 쌍)
window.addEventListener('n2m-click', (e) => {
  e.preventDefault(); // 받았다는 표시
  e.stopImmediatePropagation();
  e.target.click();
}, true);
