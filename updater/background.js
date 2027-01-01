import { loadMine, badge, patch } from './lib.js';

// 아이콘을 누르면 옆 패널을 연다. 새 버전이 있으면 아이콘에 개수를 표시하고 PC 화면에 알림을 띄운다.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

// 같은 새 버전은 하루에 한 번만 알린다. 그사이 다른 새 버전이 나오면 바로 알린다.
const DAY = 86400000;
async function look() {
  let out = await badge(await loadMine(true));
  if (!out.length) return;
  const key = out.map(p => `${p.dir} ${p.version}`).sort().join(), { told } = await chrome.storage.local.get('told');
  if (told?.key === key && Date.now() - told.at < DAY) return;
  out = await badge(await loadMine()); // 알리기 전에 아직 허용된 프로그램인지 승인 서버에 확인한다
  if (!out.length) return;
  await chrome.notifications.create('new', {
    type: 'basic', iconUrl: 'icons/128.png', title: `세븐프로그램 새 버전이 ${out.length}개 있습니다`,
    message: out.map(p => `${p.name} ${p.version}`).join('\n') + '\n여기를 누르고 [업데이트]를 눌러 주세요.', requireInteraction: true,
  });
  await chrome.storage.local.set({ told: { key, at: Date.now() } });
}
let going = null; // 여러 신호가 한꺼번에 와도 한 번만 확인한다
const check = () => going ||= look().catch(() => {}).finally(() => { going = null; }); // 연결이 안 되면 다음에 다시 확인

// 한 시간마다 확인한다. 크롬이 예약을 지웠거나 예전 버전이 6시간으로 잡아 둔 것이면 다시 잡는다.
chrome.alarms.get('check').then(a => { if (a?.periodInMinutes !== 60) chrome.alarms.create('check', { delayInMinutes: 1, periodInMinutes: 60 }); });
// 크롬을 켠 직후에는 인터넷이 아직 연결되지 않았을 수 있어 1분 뒤에 한 번 더 확인한다
const soon = () => { check(); chrome.alarms.create('again', { delayInMinutes: 1 }); };
chrome.runtime.onInstalled.addListener(soon);
chrome.runtime.onStartup.addListener(soon);
chrome.alarms.onAlarm.addListener(check);
async function openPanel() {
  const url = chrome.runtime.getURL('panel.html'), [tab] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  if (tab) { await chrome.tabs.update(tab.tabId, { active: true }); await chrome.windows.update(tab.windowId, { focused: true }); }
  else await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).then(w => chrome.tabs.create({ url, windowId: w.id })).catch(() => chrome.windows.create({ url }));
  const w = await chrome.windows.getLastFocused(); chrome.windows.update(w.id, { focused: true });
}
chrome.notifications.onClicked.addListener(id => { chrome.notifications.clear(id); openPanel(); });
// 업데이터가 자신을 새 버전으로 바꾼 뒤에는 화면을 다시 열어 이어서 프로그램을 확인하게 한다
chrome.storage.local.get('reopen').then(async ({ reopen }) => { if (reopen) { await chrome.storage.local.remove('reopen'); await openPanel(); } });
chrome.management.onInstalled.addListener(x => patch(s => { delete s.wait[x.id]; }));
