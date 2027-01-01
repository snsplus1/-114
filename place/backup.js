// 설정을 파일 하나로 저장하고 되돌린다. 파일은 이 PC에만 만들어지며 어디로도 보내지 않는다.
const { APP, USER, PHOTOS, store, clean, collect, day } = Backup; // backup-core.js
const $ = (id) => document.getElementById(id);
const say = (t, err) => { $('msg').textContent = t; $('msg').className = err ? 'err' : ''; };

const toFile = async (x) => {
  if (!/^data:/.test(x.data)) throw new Error('사진 내용이 올바르지 않습니다.');
  return new File([await (await fetch(x.data)).blob()], x.name, { type: x.type });
};

const later = (a, b) => { // a가 b보다 높은 버전인지
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

$('save').onclick = async () => {
  $('save').disabled = true;
  try {
    const local = clean(await chrome.storage.local.get(null));
    if (!Object.keys(local).length) { say('아직 저장된 설정이 없습니다.', true); return; }
    const d = new Date(), z = (n) => String(n).padStart(2, '0');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([await collect(local)], { type: 'application/json' }));
    a.download = `${APP.replace(/\s/g, '')}_백업_${day()}_${z(d.getHours())}${z(d.getMinutes())}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    say(`백업 파일을 만들었습니다: 다운로드 폴더의 ${a.download}`);
  } catch (e) { say('백업하지 못했습니다: ' + e.message, true); } finally { $('save').disabled = false; }
};

let picked = null;
$('file').onchange = async () => {
  picked = null; $('restore').disabled = true; $('info').textContent = ''; say('');
  const f = $('file').files[0];
  if (!f) return;
  let b;
  try { b = JSON.parse(await f.text()); } catch { say('백업 파일이 아닙니다.', true); return; }
  if (!b || b.backup !== 1 || !b.local || typeof b.local !== 'object') { say('백업 파일이 아닙니다.', true); return; }
  if (b.app !== APP) { say(`이 파일은 "${b.app}"의 백업입니다. ${APP}의 백업 파일을 골라 주세요.`, true); return; }
  if (later(b.version, chrome.runtime.getManifest().version)) { say(`더 새로운 버전(${b.version})에서 만든 백업입니다. 먼저 새 버전을 적용해 주세요.`, true); return; }
  const n = Object.values(b.photos || {}).flat().length;
  $('info').textContent = `백업한 날 ${b.date} · 사용자 ${b.local[USER]?.email || '(없음)'}${n ? ` · 사진과 파일 ${n}개` : ''}. 복구하면 지금 설정이 백업 내용으로 바뀝니다.`;
  picked = b; $('restore').disabled = false;
};
$('restore').onclick = async () => {
  if (!picked) return;
  const others = chrome.extension.getViews().filter((w) => w !== window);
  if (others.some((w) => w.updateBusy?.())) { say('지금 하는 작업이 끝난 뒤에 복구해 주세요.', true); return; }
  $('restore').disabled = true;
  try {
    const local = clean(picked.local), files = [];
    if (PHOTOS) for (const [k, list] of Object.entries(picked.photos || {})) files.push([k, await Promise.all(list.map(toFile))]);
    if (local[USER]) local[USER] = { ...local[USER], lastReported: '' }; // 옮긴 PC에서 다시 한 번 보고한다
    if (files.length) await store('readwrite', (s) => { for (const [k, v] of files) s.put(v, k); });
    await chrome.storage.local.set(local);
    others.forEach((w) => w.location.reload()); // 열려 있는 화면이 예전 설정으로 덮어쓰지 않게 한다
    picked = null; $('file').value = ''; $('info').textContent = '';
    say('복구했습니다. 확장 아이콘을 눌러 확인해 주세요.');
  } catch (e) { say('복구하지 못했습니다: ' + e.message, true); $('restore').disabled = false; }
};

// 자동 백업 켜기와 끄기
async function showAuto() {
  const { autoBackup: a, autoBackupOff: off } = await chrome.storage.local.get(['autoBackup', 'autoBackupOff']);
  $('auto').checked = !off;
  $('autoInfo').textContent = a?.error || (a?.at ? `마지막 자동 백업: ${a.at} · ${a.path}` : '아직 자동 백업한 적이 없습니다.');
}
$('auto').onchange = async () => { await chrome.storage.local.set({ autoBackupOff: !$('auto').checked }); showAuto(); };
chrome.storage.onChanged.addListener(showAuto);
showAuto();
