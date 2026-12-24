// 툴바 아이콘을 누르면 사이드패널을 연다. 실제 작업은 모두 사이드패널에서 실행된다.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
