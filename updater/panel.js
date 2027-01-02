import { SOURCE } from './config.js';
import { loadList, loadMine, mineOf, allowedFor, userOf, download, writeAll, jsonAt, loadRoot, saveRoot, state, patch, newer, badge } from './lib.js';

const $ = id => document.getElementById(id), me = chrome.runtime.getManifest();
let list = [], user = {}, root = null, busy = false, last = 0, retry = null;
let first = false, later = false; // first: 업데이터부터 바꿔야 한다, later: 사용자가 업데이터는 나중에 바꾸기로 했다
const say = (text, bad) => { $('msg').textContent = text || ''; $('msg').className = bad ? 'bad' : ''; };
const eul = s => s + ((s.charCodeAt(s.length - 1) - 0xac00) % 28 ? '을' : '를');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

// 폴더가 어디에 있든, 이름이 바뀌었든 업데이터나 프로그램이 들어 있으면 세븐프로그램 폴더로 본다. 바깥 폴더를 골랐으면 안의 세븐프로그램 폴더를 찾는다.
async function homeOf(h) {
  const has = async d => { for (const f of ['세븐업데이터', ...list.map(p => p.folder)]) if (await d.getDirectoryHandle(f).then(x => jsonAt(x, 'manifest.json'), () => null)) return true; return false; };
  if (h.name === '세븐프로그램' && !await h.getDirectoryHandle('세븐프로그램').then(has, () => false) || await has(h)) return h;
  const inner = [];
  for await (const d of h.values()) if (d.kind === 'directory' && d.name.startsWith('세븐프로그램') && await has(d)) inner.push(d);
  if (inner.length === 1) return inner[0];
  throw new Error(inner.length ? `세븐프로그램 폴더가 ${inner.length}개 있습니다(${inner.map(d => d.name).join(', ')}). 쓰던 폴더 하나를 골라 주세요.` : `[${h.name}] 폴더에는 세븐프로그램이 없습니다. 압축을 풀어 만든 [세븐프로그램] 폴더를, 없으면 [세븐업데이터] 폴더를 골라 주세요.`);
}
// 압축이 다운로드 폴더에 바로 풀리면 세븐프로그램 폴더 없이 세븐업데이터만 있고, 다운로드는 크롬이 고르지 못하게 막는다. 그때는 업데이터 폴더 안에 프로그램을 넣는다.
const isMine = async h => { const m = await jsonAt(h, 'manifest.json'); return !!m?.key && m.key === me.key; };
async function insideOk(h) {
  const all = await chrome.management.getAll();
  for (const p of list) if (p.id !== chrome.runtime.id && all.some(x => x.id === p.id) && !await h.getDirectoryHandle(p.folder).then(d => jsonAt(d, 'manifest.json'), () => null))
    throw new Error(`지금 쓰는 프로그램(${p.name})이 이 폴더 밖에 있습니다. 쓰던 [세븐프로그램] 폴더를 골라 주세요. 그런 폴더가 없으면 폴더 고르는 창에서 [새 폴더]를 눌러 [세븐프로그램] 폴더를 만들고 그 폴더를 고르세요.`);
}
async function choose() {
  let h;
  try { h = await showDirectoryPicker({ id: 'seven', mode: 'readwrite', startIn: 'downloads' }); }
  catch (e) {
    if (e.name === 'AbortError') { // 취소했거나, 크롬이 폴더 사용을 허용받지 못했다. 옆 패널에서 안 되면 새 탭에서 다시 고르게 한다.
      if (root) return false;
      const tab = !!await chrome.tabs.getCurrent();
      $('openTab').hidden = tab;
      throw new Error('폴더를 고르지 못했습니다. [세븐프로그램] 폴더를, 없으면 [세븐업데이터] 폴더를 한 번 눌러 [폴더 선택]을 눌러 주세요. 다운로드나 바탕 화면 자체는 크롬이 막아서 고를 수 없습니다. 크롬이 물으면 [허용]을 눌러 주세요.' + (tab ? ' 그래도 안 되면 이 화면을 찍어 관리자에게 보내 주세요.' : ' 그렇게 했는데도 이 글이 나오면 위의 [새 탭에서 고르기]를 눌러 주세요.'));
    }
    throw new Error('폴더를 열지 못했습니다: ' + e.message);
  }
  if (await isMine(h)) await insideOk(h);
  else if (await jsonAt(h, 'manifest.json')) throw new Error(`프로그램이 들어 있는 폴더입니다. 한 단계 위의 [세븐프로그램] 폴더를 골라 주세요.`);
  else h = await homeOf(h);
  const moved = root && !await root.isSameEntry(h);
  await saveRoot(root = h);
  if (moved) await patch(s => { s.saved = {}; s.wait = {}; }); // 새 폴더에는 아직 아무것도 없다
  const found = []; // 이미 들어 있는 프로그램은 다시 받지 않아도 되게 버전을 읽어 둔다
  for (const p of list) { const m = await h.getDirectoryHandle(p.folder).then(d => jsonAt(d, 'manifest.json'), () => null); if (m?.version) found.push([p.folder, m.version]); }
  await patch(s => found.forEach(([f, v]) => { s.saved[f] = v; }));
  // 이미 쓰던 프로그램이 이 폴더에 있는지, 다른 폴더에 있는지 알려 준다
  const name = f => list.find(p => p.folder === f).name, here = found.filter(([f]) => list.find(p => p.folder === f).id !== chrome.runtime.id);
  const all = await chrome.management.getAll(), away = list.filter(p => p.id !== chrome.runtime.id && all.some(x => x.id === p.id) && !here.some(([f]) => f === p.folder));
  const notice = [here.length && `이 폴더에서 쓰던 프로그램을 찾았습니다: ${here.map(([f, v]) => `${name(f)} ${v}`).join(', ')}. 다시 설치하지 않고 그대로 이어서 씁니다.`,
    away.length && `지금 쓰는 프로그램이 다른 폴더에 있습니다: ${away.map(p => p.name).join(', ')}. 쓰던 세븐프로그램 폴더를 알면 아래 [바꾸기]를 눌러 그 폴더를 고르세요.`].filter(Boolean).join(' ');
  say(notice);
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
  busy = true; say(''); $('block').hidden = $('clash').hidden = true; lock();
  try { await fn(); } catch (e) { say(korean(e), true); if (e.blocked || e.clash) help(e, fn); }
  busy = false; await draw();
};
// 백신이 막으면 해결 순서와 [다시 설치]를 보여 준다. 파일 위치는 보호 기록과 견줄 수 있게 폴더부터 적는다.
function help(e, fn) {
  const box = e.clash ? 'clash' : 'block', all = e[e.clash ? 'clash' : 'blocked'].map(f => [root.name, e.folder, ...f.split('/')].filter(Boolean).join('\\'));
  $(box + 'File').textContent = all.slice(0, 3).join(', ') + (all.length > 3 ? ` 외 ${all.length - 3}개` : '');
  retry = fn;
  $('clashCode').textContent = e.code ? `(오류: ${e.code})` : '';
  $(box).hidden = false;
  $('msg').scrollIntoView({ block: 'start' });
}
$('blockRetry').onclick = $('clashRetry').onclick = () => work(retry)();
// 크롬이 준 영어 오류는 무엇을 하면 되는지 한글로 먼저 적고, 원래 문구를 뒤에 붙인다
const korean = e => /[가-힣]/.test(e.message) ? e.message : `작업을 끝내지 못했습니다. 다시 눌러 보고, 또 나오면 이 화면을 찍어 관리자에게 보내 주세요. (${e.name}: ${e.message})`;
const lock = () => document.querySelectorAll('#list button, #choose, #openTab, #refresh, #change, #loginForm button, #other').forEach(b => { b.disabled = busy; });

async function install(p, running) {
  if (!await allowed()) return;
  const self = p.id === chrome.runtime.id, at = self && await isMine(root) ? root : null;
  if (self && !at && (await root.getDirectoryHandle(p.folder).then(d => jsonAt(d, 'manifest.json'), () => null))?.key !== me.key) throw new Error('이 업데이터는 고른 폴더 밖에 있어 스스로 바꿀 수 없습니다. 설치 파일을 다시 받아 덮어써 주세요.');
  const first = !(await state()).saved[p.folder];
  const data = await download(p, (n, all) => say(`${p.name} 받는 중 ${n}/${all}`));
  say(`${eul(p.name)} 폴더에 넣는 중입니다.`);
  await writeAll(root, p, data, at).catch(e => { throw Object.assign(e, { folder: at ? '' : p.folder }); });
  await patch(s => { s.saved[p.folder] = p.version; if (!self && (!running || first)) s.wait[p.id] = true; });
  await badge(list);
  if (self) { say('업데이터를 새 버전으로 바꿨습니다. 잠시 뒤 새 탭에서 다시 열고 프로그램을 확인합니다.'); await chrome.storage.local.set({ reopen: true }); await new Promise(r => setTimeout(r, 1500)); return chrome.runtime.reload(); }
  if (!running || first) { say(''); how(p); } else if (running.version === p.version) say('파일을 다시 넣었습니다. 프로그램이 이상하면 확장 관리 화면에서 새로고침(동그란 화살표)을 눌러 주세요.');
  else say(`${p.name}의 새 파일을 넣었습니다. 프로그램을 열어 [지금 적용]을 눌러 주세요.`);
}

let shown = '';
function how(p) {
  shown = p.id;
  $('howTitle').textContent = `파일을 넣었습니다. 이제 ${eul(p.name)} 크롬에 추가하세요`;
  $('how').hidden = false;
  $('backup').replaceChildren();
  sevenGuide($('guide'), { folder: p.folder, root: root?.name });
  $('how').scrollIntoView({ block: 'start' });
}
// 다운로드 기록에서 이 프로그램의 백업 파일을 찾는다. 파일 내용은 읽지 않는다.
$('findBackup').onclick = async () => {
  const p = list.find(x => x.id === shown), box = $('backup'), show = (...x) => box.replaceChildren(...x);
  if (!p) return;
  try {
    if (!await chrome.permissions.request({ permissions: ['downloads'] })) return show(el('p', '', '허용하지 않아 찾지 못했습니다. 다운로드 폴더의 [확장백업] 폴더를 직접 확인해 주세요.'));
    const own = p.dir === 'office', dir = own ? '중개업백업' : '확장백업', key = own ? '중개업백업_' : p.folder.replace(/\s/g, '') + '_(자동)?백업_';
    const all = await chrome.downloads.search({ filenameRegex: key, orderBy: ['-startTime'], limit: 50 });
    const f = all.find(x => x.state === 'complete' && x.exists !== false);
    if (!f) return show(el('p', '', `이 PC의 다운로드 기록에는 백업 파일이 없습니다. 다른 PC에서 썼다면 그 PC의 다운로드 폴더에 있는 [${dir}] 폴더에서 파일을 가져오세요. 처음 쓰는 분은 그냥 이메일을 등록하면 됩니다.`));
    const open = el('button', 'plain', '파일 있는 폴더 열기'), ol = el('ol');
    open.type = 'button'; open.onclick = () => chrome.downloads.show(f.id);
    for (const t of own ? ['위 그림대로 크롬에 추가하고 프로그램을 엽니다.', '이메일 등록과 시작 설정을 마친 뒤 [물건·계약 관리]의 [직원·설정]을 엽니다.', '[파일에서 복구]를 눌러 이 파일을 고르고, 백업 비밀번호를 넣습니다.'] : ['위 그림대로 크롬에 추가하고 프로그램을 엽니다.', '이메일을 등록하지 말고 [복구하기]를 누릅니다.', '이 파일을 고르고 [복구하기]를 누릅니다.']) ol.append(el('li', '', t));
    show(el('p', '', `백업 파일을 찾았습니다 (${new Date(f.startTime).toLocaleDateString('ko-KR')} 저장)`), el('p', '', f.filename), ol, open);
  } catch (e) { show(el('p', '', '백업 파일을 찾지 못했습니다: ' + e.message)); }
};
const closeHow = () => { shown = ''; $('how').hidden = true; $('guide').replaceChildren(); };
$('howClose').onclick = closeHow;
// 크롬은 chrome:// 주소를 링크로 열지 못하게 막으므로 확장 기능으로 새 탭을 연다
$('openExt').onclick = $('extLink').onclick = e => { e.preventDefault(); chrome.tabs.create({ url: 'chrome://extensions' }); };

async function draw() {
  root ||= await loadRoot().catch(() => null) || null; // 새 탭에서 고른 폴더를 옆 패널도 바로 쓴다
  const s = await state(), all = await chrome.management.getAll(), rows = [];
  if (shown && !s.wait[shown]) { const p = list.find(x => x.id === shown); closeHow(); say(`${eul(p?.name || '프로그램')} 크롬에 추가했습니다. 오른쪽 위 퍼즐 모양을 눌러 프로그램을 여세요.`); }
  for (const p of list) {
    const self = p.id === chrome.runtime.id, run = all.find(x => x.id === p.id), saved = self ? me.version : s.saved[p.folder], waiting = !self && saved && (s.wait[p.id] || !run);
    if (self && !newer(p.version, me.version)) continue; // 업데이터는 새 버전이 있을 때만 보인다
    if (first && !self) continue; // 업데이터를 먼저 바꾼 뒤에 프로그램을 보여 준다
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
    if (self && first) note = '업데이터를 먼저 바꿔 주세요. 바꾸면 화면이 다시 열리고, 이어서 프로그램의 새 버전을 확인합니다.';
    if (note) li.append(el('p', 'note', note));
    if (self && first) { const b = el('button', 'plain', '나중에 하고 프로그램 보기'); b.type = 'button'; b.id = 'later'; b.onclick = () => { if (busy) return; later = true; first = false; say(''); work(refresh)(); }; li.append(b); }
    if (waiting && !label) { const b = el('button', 'plain', '추가하는 방법 보기'); b.type = 'button'; b.onclick = () => how(p); li.append(b); }
    if (saved && !label && !self) { const b = el('button', 'plain', '파일 다시 넣기'); b.type = 'button'; b.onclick = work(() => install(p, run)); li.append(waiting ? ' ' : '', b); }
    rows.push(li);
  }
  $('list').replaceChildren(...rows);
  $('login').hidden = first || !!user.email;
  $('pick').hidden = first || !user.email || !!root || !list.some(p => p.id !== chrome.runtime.id);
  $('who').replaceChildren(...user.email ? [`이메일: ${user.email} `, Object.assign(el('button', 'plain', '바꾸기'), { id: 'other', type: 'button', onclick: work(other) })] : []);
  $('where').replaceChildren(...root ? [`저장 폴더: ${root.name} `, Object.assign(el('button', 'plain', '바꾸기'), { id: 'change', type: 'button', onclick: work(choose) })] : []);
  lock();
}

async function refresh() {
  if (!SOURCE) throw new Error('아직 배포하지 않은 개발용 폴더입니다.');
  // 업데이터 자신의 버전을 먼저 확인하고, 최신일 때만 프로그램을 확인해 보여 준다
  say('업데이터 버전을 확인하는 중입니다.');
  user = await userOf();
  const got = loadList(), asked = user.email ? allowedFor(user.email) : null; // 승인 서버는 2초쯤 걸리므로 목록과 동시에 묻는다
  const all = await got, self = all.find(p => p.id === chrome.runtime.id), old = !!self && newer(self.version, me.version);
  first = old && !later;
  $('ver').textContent = `업데이터 ${me.version}${old ? ` (새 버전 ${self.version})` : ' (최신 버전)'}`;
  // 지난번에 허용된 프로그램의 새 버전을 먼저 보여 준다. 버튼은 승인 서버의 답이 온 뒤에 눌린다.
  list = mineOf(all, user.names);
  if (!first) say(user.names ? '승인을 확인하는 중입니다. 잠시 뒤 버튼을 누를 수 있습니다.' : '프로그램의 새 버전을 확인하는 중입니다.');
  if (first || user.names) await draw();
  if (!first || !user.names && user.email) try { list = await loadMine(false, all, asked); } catch (e) { if (!first) throw e; list = [self]; } // 승인 서버가 안 돼도 업데이터는 바꿀 수 있다
  last = Date.now();
  await badge(list);
  say('');
  if (!first && user.email && !list.some(p => p.id !== chrome.runtime.id)) say(`${user.email} 이메일로 승인을 기다리고 있습니다. 관리자가 승인한 뒤 오른쪽 위 [다시 확인]을 누르면 프로그램이 나옵니다. 이메일이 틀렸으면 아래 [바꾸기]를 눌러 주세요.`);
}
const login = email => async () => { user = { email }; list = []; await chrome.storage.local.set({ user }); await refresh(); };
async function other() { user = {}; list = []; closeHow(); await chrome.storage.local.set({ user }); await refresh(); }
$('loginForm').onsubmit = e => { e.preventDefault(); work(login($('email').value.trim()))(); };
$('refresh').onclick = work(refresh);
$('choose').onclick = work(choose);
$('openTab').onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
$('ver').textContent = `업데이터 ${me.version}`;
chrome.storage.onChanged.addListener(() => { if (!busy) draw(); });
for (const e of ['onInstalled', 'onUninstalled', 'onEnabled', 'onDisabled']) chrome.management[e].addListener(() => { if (!busy) setTimeout(draw, 300); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && !busy && $('how').hidden && Date.now() - last > 60000) $('refresh').click(); });
// 옆 패널을 계속 열어 둬도 새 버전이 보이게 한다. 안내나 오류를 읽는 중이면 지우지 않는다.
setInterval(() => { if (!document.hidden && !busy && !$('msg').textContent && $('how').hidden && Date.now() - last > 600000) $('refresh').click(); }, 60000);
root = await loadRoot().catch(() => null) || null;
await work(refresh)();
