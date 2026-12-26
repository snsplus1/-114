import { SOURCE } from './config.js';
import { loadMine, userOf, download, writeAll, jsonAt, loadRoot, saveRoot, state, patch, newer, badge } from './lib.js';

const $ = id => document.getElementById(id), me = chrome.runtime.getManifest();
let list = [], user = {}, root = null, busy = false, last = 0, retry = null;
const say = (text, bad) => { $('msg').textContent = text || ''; $('msg').className = bad ? 'bad' : ''; };
const eul = s => s + ((s.charCodeAt(s.length - 1) - 0xac00) % 28 ? '을' : '를');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

async function choose() {
  let h;
  try { h = await showDirectoryPicker({ id: 'seven', mode: 'readwrite', startIn: 'documents' }); }
  catch (e) { if (e.name === 'AbortError') return false; throw new Error('폴더를 열지 못했습니다: ' + e.message); }
  if (await jsonAt(h, 'manifest.json')) throw new Error(`프로그램이 들어 있는 폴더입니다. 한 단계 위의 [세븐프로그램] 폴더를 골라 주세요.`);
  const moved = root && !await root.isSameEntry(h);
  await saveRoot(root = h);
  if (moved) await patch(s => { s.saved = {}; s.wait = {}; }); // 새 폴더에는 아직 아무것도 없다
  const found = []; // 이미 들어 있는 프로그램은 다시 받지 않아도 되게 버전을 읽어 둔다
  for (const p of list) { const m = await h.getDirectoryHandle(p.folder).then(d => jsonAt(d, 'manifest.json'), () => null); if (m?.version) found.push([p.folder, m.version]); }
  await patch(s => found.forEach(([f, v]) => { s.saved[f] = v; }));
  return true;
}
// 크롬을 다시 켜면 폴더 사용을 다시 물을 수 있다. 버튼을 누른 직후에 불러야 한다.
async function allowed() {
  if (!root) return choose();
  if (await root.queryPermission({ mode: 'readwrite' }) !== 'granted' && await root.requestPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('폴더 사용을 허용해야 설치할 수 있습니다. 다시 눌러 [허용]을 골라 주세요.');
  try { for await (const _ of root.keys()) break; } catch { root = null; await saveRoot(undefined); throw new Error('세븐프로그램 폴더를 찾지 못했습니다. 폴더를 옮겼다면 다시 골라 주세요.'); }
  return true;
}

const work = fn => async () => {
  if (busy) return;
  busy = true; say(''); $('block').hidden = true; lock();
  try { await fn(); } catch (e) { say(e.message, true); if (e.blocked) help(e, fn); }
  busy = false; await draw();
};
// 백신이 막으면 해결 순서와 [다시 설치]를 보여 준다. 파일 위치는 보호 기록과 견줄 수 있게 폴더부터 적는다.
function help(e, fn) {
  const all = e.blocked.map(f => [root.name, e.folder, ...f.split('/')].join('\\'));
  $('blockFile').textContent = all.slice(0, 3).join(', ') + (all.length > 3 ? ` 외 ${all.length - 3}개` : '');
  retry = fn;
  $('block').hidden = false;
  $('msg').scrollIntoView({ block: 'start' });
}
$('blockRetry').onclick = () => work(retry)();
const lock = () => document.querySelectorAll('#list button, #choose, #refresh, #change, #loginForm button, #other').forEach(b => { b.disabled = busy; });

async function install(p, running) {
  if (!await allowed()) return;
  const self = p.id === chrome.runtime.id;
  if (self && (await root.getDirectoryHandle(p.folder).then(d => jsonAt(d, 'manifest.json'), () => null))?.key !== me.key) throw new Error('이 업데이터는 고른 폴더 밖에 있어 스스로 바꿀 수 없습니다. 설치 파일을 다시 받아 덮어써 주세요.');
  const first = !(await state()).saved[p.folder];
  const data = await download(p, (n, all) => say(`${p.name} 받는 중 ${n}/${all}`));
  say(`${eul(p.name)} 폴더에 넣는 중입니다.`);
  await writeAll(root, p, data).catch(e => { throw Object.assign(e, { folder: p.folder }); });
  await patch(s => { s.saved[p.folder] = p.version; if (!self && (!running || first)) s.wait[p.id] = true; });
  await badge(list);
  if (self) { say('업데이터를 새 버전으로 바꿨습니다. 아이콘을 눌러 다시 열어 주세요.'); await new Promise(r => setTimeout(r, 1500)); return chrome.runtime.reload(); }
  if (!running || first) { say(''); how(p); } else if (running.version === p.version) say('파일을 다시 넣었습니다. 프로그램이 이상하면 확장 관리 화면에서 새로고침(동그란 화살표)을 눌러 주세요.');
  else say(`${p.name}의 새 파일을 넣었습니다. 프로그램을 열어 [지금 적용]을 눌러 주세요.`);
}

let shown = '';
function how(p) {
  shown = p.id;
  $('howTitle').textContent = `파일을 넣었습니다. 이제 ${eul(p.name)} 크롬에 추가하세요`;
  $('how').hidden = false;
  sevenGuide($('guide'), { folder: p.folder, root: root?.name });
  $('how').scrollIntoView({ block: 'start' });
}
const closeHow = () => { shown = ''; $('how').hidden = true; $('guide').replaceChildren(); };
$('howClose').onclick = closeHow;
$('openExt').onclick = () => chrome.tabs.create({ url: 'chrome://extensions' });

async function draw() {
  const s = await state(), all = await chrome.management.getAll(), rows = [];
  if (shown && !s.wait[shown]) { const p = list.find(x => x.id === shown); closeHow(); say(`${eul(p?.name || '프로그램')} 크롬에 추가했습니다. 오른쪽 위 퍼즐 모양을 눌러 프로그램을 여세요.`); }
  for (const p of list) {
    const self = p.id === chrome.runtime.id, run = all.find(x => x.id === p.id), saved = self ? me.version : s.saved[p.folder], waiting = !self && saved && (s.wait[p.id] || !run);
    if (self && !newer(p.version, me.version)) continue; // 업데이터는 새 버전이 있을 때만 보인다
    const old = !self && all.find(x => x.id !== p.id && x.type === 'extension' && x.installType === 'development' && x.name === p.title);
    let now, label = '', note = '';
    if (!saved) { label = '설치'; now = run ? `다른 폴더에서 ${run.version} 버전을 쓰고 있습니다.` : '설치하지 않았습니다.'; if (run) note = '설치하면 세븐프로그램 폴더로 옮깁니다. 먼저 프로그램의 [백업과 복구]에서 백업 파일을 만들어 주세요.'; }
    else if (newer(p.version, saved)) { label = '업데이트'; now = `지금 ${saved} → 새 버전 ${p.version}`; }
    else if (waiting) now = '파일은 있습니다. 크롬에 추가하면 됩니다.';
    else if (newer(saved, run.version)) now = `새 버전 ${saved}을 넣었습니다. 프로그램을 열어 [지금 적용]을 눌러 주세요.`;
    else now = `최신 버전입니다 (${run.version})`;
    if (run && !run.enabled && !self) note = '크롬에서 꺼져 있습니다. 확장 관리 화면에서 켜 주세요.';
    if (old) note = '예전에 설치한 같은 프로그램이 따로 있습니다. 설정을 옮기기 전에는 삭제하지 말고 관리자에게 문의해 주세요.';
    const li = el('li', 'item'), top = el('div', 'top');
    li.dataset.dir = p.dir;
    top.append(el('b', '', p.name));
    if (label) { const b = el('button', '', label); b.type = 'button'; b.setAttribute('aria-label', `${p.name} ${label}`); b.onclick = work(() => install(p, run)); top.append(b); }
    li.append(top, el('p', 'desc', p.desc), el('p', 'now', now));
    if (note) li.append(el('p', 'note', note));
    if (waiting && !label) { const b = el('button', 'plain', '추가하는 방법 보기'); b.type = 'button'; b.onclick = () => how(p); li.append(b); }
    if (saved && !label && !self) { const b = el('button', 'plain', '파일 다시 넣기'); b.type = 'button'; b.onclick = work(() => install(p, run)); li.append(waiting ? ' ' : '', b); }
    rows.push(li);
  }
  $('list').replaceChildren(...rows);
  $('login').hidden = !!user.email;
  $('pick').hidden = !user.email || !!root || !list.some(p => p.id !== chrome.runtime.id);
  $('who').replaceChildren(...user.email ? [`이메일: ${user.email} `, Object.assign(el('button', 'plain', '바꾸기'), { id: 'other', type: 'button', onclick: work(other) })] : []);
  $('where').replaceChildren(...root ? [`저장 폴더: ${root.name} `, Object.assign(el('button', 'plain', '바꾸기'), { id: 'change', type: 'button', onclick: work(choose) })] : []);
  lock();
}

async function refresh() {
  if (!SOURCE) throw new Error('아직 배포하지 않은 개발용 폴더입니다.');
  say('프로그램 목록을 확인하는 중입니다.');
  user = await userOf();
  list = await loadMine(); last = Date.now();
  await badge(list);
  say('');
  if (user.email && !list.some(p => p.id !== chrome.runtime.id)) say(`${user.email} 이메일로 승인을 기다리고 있습니다. 관리자가 승인한 뒤 오른쪽 위 [다시 확인]을 누르면 프로그램이 나옵니다. 이메일이 틀렸으면 아래 [바꾸기]를 눌러 주세요.`);
}
const login = email => async () => { user = { email }; list = []; await chrome.storage.local.set({ user }); await refresh(); };
async function other() { user = {}; list = []; closeHow(); await chrome.storage.local.set({ user }); await refresh(); }
$('loginForm').onsubmit = e => { e.preventDefault(); work(login($('email').value.trim()))(); };
$('refresh').onclick = work(refresh);
$('choose').onclick = work(choose);
$('ver').textContent = `업데이터 ${me.version}`;
chrome.storage.onChanged.addListener(() => { if (!busy) draw(); });
for (const e of ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled']) chrome.management[e].addListener(() => { if (!busy) setTimeout(draw, 300); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && Date.now() - last > 600000) $('refresh').click(); });
root = await loadRoot().catch(() => null) || null;
await work(refresh)();
