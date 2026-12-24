// 드라이브가 파일을 받는 도중에 패널을 열면 화면 코드가 깨져 있을 수 있다. 그때 빈 화면 대신 안내를 보여 준다.
const wait = async () => {
  if (globalThis.nabReady) return;
  const box = document.getElementById('update'), text = document.getElementById('updateText'), go = document.getElementById('updateGo');
  const u = await import('./update.js').then(m => m.findUpdate()).catch(() => ({ ready: false }));
  const ready = !u || u.ready;
  text.textContent = ready ? '파일을 모두 받았습니다. [지금 적용]을 누른 뒤 확장 아이콘을 눌러 다시 열어 주세요.' : '새 버전의 파일을 받는 중입니다. 다 받으면 [지금 적용]을 누를 수 있습니다.';
  go.disabled = !ready;
  go.onclick = () => chrome.runtime.reload();
  box.hidden = false;
  if (!ready) setTimeout(wait, 10000);
};
setTimeout(wait, 3000);
