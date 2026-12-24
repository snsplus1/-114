// 툴바 아이콘을 누르면 목록 화면을 새 탭으로 연다.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") });
});

// 유튜브 플레이어는 어느 앱에서 재생하는지 Referer로 밝혀야 한다(없으면 오류 153).
// 확장 화면은 Referer가 비어 있으므로, 이 확장이 여는 플레이어에만 확장 ID 주소를 넣는다.
chrome.declarativeNetRequest.updateDynamicRules({
  removeRuleIds: [1],
  addRules: [{
    id: 1,
    action: {
      type: "modifyHeaders",
      requestHeaders: [{ header: "referer", operation: "set", value: `https://${chrome.runtime.id}.chromiumapp.org/` }],
    },
    condition: {
      initiatorDomains: [chrome.runtime.id],
      urlFilter: "||www.youtube.com/embed/",
      resourceTypes: ["sub_frame"],
    },
  }],
});
