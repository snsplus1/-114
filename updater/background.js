import { loadList, badge, patch } from './lib.js';

// 아이콘을 누르면 옆 패널을 연다. 새 버전이 있으면 아이콘에 개수를 표시한다.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);
const check = () => loadList().then(badge).catch(() => {}); // 연결이 안 되면 다음에 다시 확인
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('check', { periodInMinutes: 360 }); check(); });
chrome.runtime.onStartup.addListener(check);
chrome.alarms.onAlarm.addListener(check);
chrome.management.onInstalled.addListener(x => patch(s => { delete s.wait[x.id]; }));
