// 이 프로그램이 도는 곳에 맞춘 연결. 세븐매물관리프로그램 안에 들어가면 그쪽 place/env.js를 쓴다 (플레이스관리/세븐에넣기.py)
globalThis.ENV = {
  app: '플레이스 순위추적', title: '세븐플레이스 순위추적', tag: '', alarm: 'tick',
  box: chrome.storage.local, ses: chrome.storage.session, changed: f => chrome.storage.onChanged.addListener(f),
  ask: m => chrome.runtime.sendMessage(m), version: chrome.runtime.getManifest().version,
};
