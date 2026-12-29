// 새 버전 알림. 드라이브 공유 폴더로 배포하면 파일은 저절로 바뀌고, 크롬에는 다시 불러와야 적용된다.
// 화면 코드가 받는 도중이라 깨져 있어도 알림이 나오도록 다른 파일을 쓰지 않는다. 화면 코드는 다 읽히면 globalThis.appReady를 켠다.
const NOTE = '매경·써브 자동 입력이나 건축물대장 열람이 진행 중이면 끝난 뒤에 누르세요. 적용하면 이 창이 닫힙니다. 확장 아이콘을 다시 누르고, 열려 있던 네이버·매경·써브 화면은 새로고침(F5)해 주세요. 설정은 그대로 남습니다.';
const read = async (f) => {
  const r = await fetch(chrome.runtime.getURL(f.split('/').map(encodeURIComponent).join('/')), { cache: 'no-store' });
  if (!r.ok) throw new Error(f);
  return r;
};
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

// 새 버전이 없으면 null. ready가 false면 아직 받는 중인 파일이 있다.
async function findUpdate() {
  const now = chrome.runtime.getManifest().version;
  let next;
  try { next = JSON.parse(await (await read('manifest.json')).text()).version; } catch { return null; }
  if (!next || next === now) return null;
  let list;
  try { list = await (await read('files.json')).json(); } catch { return { now, next, ready: true }; } // 개발 폴더에는 목록이 없다
  if (list.version !== next) return { now, next, ready: false };
  const ok = await Promise.all(Object.entries(list.files).map(async ([f, sum]) => {
    try { return hex(await crypto.subtle.digest('SHA-256', await (await read(f)).arrayBuffer())) === sum; } catch { return false; }
  }));
  return { now, next, ready: ok.every(Boolean) };
}

// 세븐프로그램 업데이터로 받을 새 버전이 인터넷에 있는지 확인한다. 있으면 버전, 없거나 확인하지 못하면 null. 10분에 한 번만 받아 온다.
const LIST = 'https://raw.githubusercontent.com/snsplus1/-114/main/programs.json';
const newer = (a, b) => { // a가 b보다 높은 버전인가
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
let seen = null, seenAt = 0;
async function findOnline() {
  const now = chrome.runtime.getManifest().version;
  if (Date.now() - seenAt > 590000) {
    try {
      const r = await fetch(LIST, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
      if (!r.ok) return null;
      seen = (await r.json()).programs.find(p => p.id === chrome.runtime.id)?.version || null; // 개발 폴더는 번호가 달라 알리지 않는다
      seenAt = Date.now();
    } catch { return null; }
  }
  return seen && newer(seen, now) ? { now, next: seen, online: true, ready: false } : null;
}

const box = document.createElement('section'), title = document.createElement('b'), text = document.createElement('p'), go = document.createElement('button');
box.id = 'update'; box.hidden = true;
box.style.cssText = 'margin:10px 12px;padding:10px 12px;border:1px solid #2f63e6;border-radius:6px;background:#eef3ff;color:#1b2a4a';
title.textContent = '새 버전이 있습니다';
text.id = 'updateText'; text.setAttribute('role', 'status'); text.style.cssText = 'margin:4px 0 8px;font-size:13px';
go.id = 'updateGo'; go.type = 'button'; go.textContent = '지금 적용';
go.style.cssText = 'width:auto;margin:0;padding:7px 16px;border:0;border-radius:6px;background:#2f63e6;color:#fff;font-weight:bold';
box.append(title, text, go);
document.body.prepend(box);

const started = Date.now();
let timer;
async function show() {
  const got = await findUpdate().catch(() => null), busy = !!globalThis.updateBusy?.();
  const broken = !got && !globalThis.appReady && Date.now() - started > 2500; // 버전은 같은데 화면 코드가 읽히지 않는다
  const u = got || (broken ? null : await findOnline()); // PC에 받은 새 버전이 먼저, 없으면 인터넷에 나온 새 버전
  box.hidden = !u && !broken;
  const ready = u ? u.ready : broken;
  go.style.display = u?.online ? 'none' : '';
  text.textContent = u?.online ? `지금 ${u.now} → 새 버전 ${u.next}. 세븐프로그램 업데이터를 열어 매경 자동등록의 [업데이트]를 누른 뒤, 이 화면을 다시 열어 [지금 적용]을 눌러 주세요. 설정은 그대로 남습니다.`
    : u && !u.ready ? `새 버전 ${u.next}의 파일을 받는 중입니다. 잠시 뒤 자동으로 다시 확인합니다.`
    : u ? `지금 ${u.now} → 새 버전 ${u.next}. ${NOTE}` : '파일을 새로 읽어야 합니다. [지금 적용]을 누른 뒤 확장 아이콘을 눌러 다시 열어 주세요.';
  if (ready && busy) text.textContent += ' 지금 하는 작업이 끝나면 누를 수 있습니다.';
  go.disabled = !ready || busy;
  go.style.opacity = go.disabled ? '.5' : '1';
  clearTimeout(timer);
  timer = setTimeout(show, Date.now() - started < 3000 ? 3000 : u && !u.online && (!u.ready || busy) ? 10000 : 600000);
  return ready && !busy;
}
go.onclick = async () => { if (await show()) chrome.runtime.reload(); };
show();
window.addEventListener('focus', show); // 업데이터를 쓰고 돌아오면 바로 [지금 적용]을 보여 준다
