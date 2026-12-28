/* 직원 서약서: 관리자의 직원관리와 직원의 ‘오늘 할 일’에서 보기. 서명은 휴대폰에서만 받고, 문구와 보관은 서버가 맡는다 */
globalThis.Pledge = (() => {
  const KINDS = { info: ['개인정보', '개인정보 외부유출 금지 서약서'], prog: ['프로그램 사용', '프로그램 사용 및 외부유출 금지 서약서'] };
  let all = null, sending = false; const old = () => Gate.me.hosted && Gate.me.pledge === undefined, when = t => new Date(t + 9 * 3600000).toISOString().slice(0, 10);
  async function read() { all = null; if (!Gate.me.hosted || old()) return; const r = await Gate.call('pledge'); if (r.ok) all = r; send(); }
  const see = (d, t) => `<button type="button" data-act="plView" data-id="${d.id}">${t}</button>`;
  // 직원 표의 ‘서약서’ 칸
  const cell = s => (s.docs?.length ? s.docs.map(k => { const d = all?.done.find(x => x.code === s.code && x.kind === k && !x.gone); return `<div class="row"><span>${KINDS[k][0]}</span>${d ? see(d, `${when(d.at)} 서명 보기`) : '<b>서명 전</b>'}</div>`; }).join('') : '받지 않음');
  function rest() { const l = (all?.done || []).filter(d => d.gone); return l.length ? `<details><summary>그만둔 직원의 서약서 ${l.length}건</summary>${table(['직원', '서류', '서명한 날', ''], l.map(d => `<tr>${td(`${d.name} (${d.code})`)}${td(d.title)}${td(when(d.at))}<td><div class="row">${see(d, '보기')}<button type="button" data-act="plDel" data-id="${d.id}">삭제</button></div></td></tr>`), '')}</details>` : ''; }
  function fields(s) {
    if (!Gate.me.hosted && Gate.LIVE) return '<p class="help">서약서는 관리자 서버를 연결하면 직원 휴대폰에서 받을 수 있습니다.</p>'; if (old()) return '<p class="help">관리자 서버가 아직 새 버전이 아니라 서약서를 받을 수 없습니다.</p>';
    return `<h3>휴대폰에서 받을 서류</h3>${Object.entries(KINDS).map(([k, t]) => `<label class="inline"><input type="checkbox" name="doc_${k}"${s?.docs?.includes(k) ? ' checked' : ''}> ${t[1]}</label>`).join('')}<label>계약 형태<select name="job"><option value="">고르세요</option><option value="free"${s?.job === 'free' ? ' selected' : ''}>위임·위촉(프리랜서): 위약금 300만원</option><option value="work"${s?.job === 'work' ? ' selected' : ''}>근로자(근로계약): 실제 손해 배상</option></select></label><p class="help">근로자와 위약금을 미리 정하면 근로기준법 제20조 위반이 될 수 있어, 근로자의 서약서에는 300만원을 넣지 않습니다. 이름만 프리랜서이고 실제로는 근로자처럼 일하면 근로자로 볼 수 있습니다.</p>`;
  }
  // 직원 저장에 함께 보낼 값. 칸이 없으면 보내지 않는다
  function values() { const b = n => document.querySelector(`dialog.gate [name=${n}]`); if (!b('job')) return {}; const docs = Object.keys(KINDS).filter(k => b(`doc_${k}`).checked); if (docs.length && Gate.LIVE && !DB.shop.name) throw Error('먼저 설정의 사무소 정보에 사무소 이름을 넣어 주세요. 서약서에 들어갑니다'); return { docs, job: b('job').value }; }
  // 드라이브에 아직 없는 서약서를 직원 폴더에 넣는다
  async function send() {
    if (sending || !Gate.me.admin || !Gate.me.drive || !all) return; sending = true;
    try { for (const d of all.done.filter(x => !x.drive).slice(0, 10)) { const g = await Gate.call('pledgeGet', { id: d.id }); if (!g.ok) continue; const r = await Gate.call('pledgeFile', { id: d.id, pages: (await Paper.pledge(g.doc)).map(c => c.toDataURL('image/jpeg', .85).split(',')[1]) }); if (r.error) break; d.drive = true; } } catch { /* 다음에 직원관리를 열 때 다시 보낸다 */ } finally { sending = false; }
  }
  async function view1(id) {
    const r = await Gate.call('pledgeGet', { id }); if (r.error) return say(r.error + '.'); const l = await Paper.pledge(r.doc);
    paper(l.map((c, i) => `<img src="${c.toDataURL('image/jpeg', .9)}" alt="${esc(r.doc.title)} ${i + 1}쪽">`).join('')); const el = $('#paper'); el.className = 'pledge'; el.contentEditable = 'false'; $('#paperNote').textContent = '서명한 때의 내용 그대로입니다. 고칠 수 없습니다.';
  }
  async function act(a, id) {
    if (a === 'plView') return view1(id); const d = all?.done.find(x => x.id === id);
    if (await Gate.form(`<h2>서약서를 지울까요?</h2><p>${esc(d.name)} 직원의 ${esc(d.title)}입니다. 서버에서 지우면 되돌릴 수 없습니다. 구글 드라이브에 넣은 파일은 그대로 남습니다.</p>`, () => Gate.call('pledgeDel', { id }), true)) { await admin(); say('서약서를 지웠습니다.'); }
  }
  // 직원의 ‘오늘 할 일’ 아래에 두는 자기 서류
  async function mine(el) {
    if (!el || !Gate.me.hosted || (Gate.me.admin && !Gate.me.boss) || old()) return; const r = await Gate.call('pledge'); if (r.ok && Gate.me.boss) r.done = r.done.filter(d => d.code === Gate.me.code && !d.gone); if (!r.ok || !el.isConnected || !(r.need.length + r.done.length)) return;
    el.innerHTML = `<h2>내 서류</h2>${r.need.length ? `<p><b>서명할 서류가 ${r.need.length}건 있습니다.</b> 화면 위쪽의 ‘휴대폰 연결’로 휴대폰을 연결해 서명해 주세요.</p>` : ''}${r.done.map(d => `<div class="row"><span>${esc(d.title)} (${when(d.at)} 서명)</span>${see(d, '보기')}</div>`).join('')}`;
  }
  // 휴대폰의 보고서와 서약서에 넣을 사무소 정보
  async function shop() { const me = Gate.me, s = Object.fromEntries(['name', 'owner', 'reg', 'tel', 'addr', 'sub'].map(k => [k, String(DB.shop[k] || '')])); if (!Gate.LIVE || !me.hosted || !me.admin || me.boss || !me.consent || old() || !s.name || JSON.stringify(me.shop) === JSON.stringify(s)) return; const r = await Gate.call('shopSave', s); if (r.ok) me.shop = s; }
  return { read, cell, rest, fields, values, act, mine, shop };
})();
