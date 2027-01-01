const $ = (s, r = document) => r.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), n = v => v == null ? '-' : Number(v).toLocaleString();
const ask = (type, d = {}) => chrome.runtime.sendMessage({ type, ...d }).then(r => r || { error: '응답이 없습니다. 다시 눌러 주세요.' }, () => ({ error: '프로그램과 연결이 끊겼습니다. 이 화면을 새로고침해 주세요.' }));
let toastT; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 4200); };
let D = {}, S = {}, cur = localStorage.cur || '', gate = null, found = null;
const z = x => String(x).padStart(2, '0'), key = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const set = () => ({ at: '09:00', on: true, kakao: true, chrome: true, ...D.set }), places = () => D.places || [], place = () => places().find(p => p.id === cur) || places()[0];
globalThis.updateBusy = () => !!S.state?.busy;
const load = async () => { D = await chrome.storage.local.get(null); S = await chrome.storage.session.get(null); };

/* ---------- 표 ---------- */
const vol = q => !q ? null : q.map(x => Math.max(0, x)), few = q => q && q.every(x => x < 0);
const volText = q => !q ? '-' : few(q) ? '< 20' : n(vol(q)[0] + vol(q)[1]), one = x => x < 0 ? '< 10' : n(x);
function dates(h) { // 오늘부터 거꾸로. 처음 기록한 날까지, 적어도 14일
  const first = Object.keys(h).sort()[0], out = [], d = new Date();
  while (out.length < 90 && (out.length < 14 || (first && key(d) >= first))) { out.push(key(d)); d.setDate(d.getDate() - 1); }
  return out;
}
const diff = (a, b, good) => a == null || b == null || a === b ? '' : `<i class="${(a < b) === good ? 'up' : 'down'}"><span aria-hidden="true">${(a < b) === good ? '▲' : '▼'}</span>${n(Math.abs(a - b))}</i>`;
const last = (h, k, get) => { for (const d of Object.keys(h).sort().reverse()) if (d < k) { const v = get(h[d]); if (v !== undefined && v !== null) return v; } };
const sumQ = (d, p) => { const l = p.words.map(w => d?.q?.[w]).filter(Boolean); return l.length ? l.reduce((a, b) => few(a) && few(b) ? a : [vol(a)[0] + vol(b)[0], vol(a)[1] + vol(b)[1]]) : null; };
const headRow = (ds, name) => `<thead><tr><th scope="col">${name}</th>${ds.map((d, i) => `<th scope="col"${i ? '' : ' class="on"'}>${i ? '' : '오늘 '}${d.slice(5)}</th>`).join('')}</tr></thead>`;
function rankTable(p, h, ds) {
  return `<div class="scroll" tabindex="0" role="region" aria-label="키워드별 날짜별 순위"><table style="--n:${ds.length}">${headRow(ds, '키워드')}<tbody>${p.words.map(w => `<tr><th scope="row"><div class="kw"><button class="word" data-act="top" data-w="${esc(w)}">${esc(w)}<small>${(q => q ? `월 검색 ${volText(q)}회` : '상위 업소 보기')(last(h, '9', d => d.q?.[w]))}</small></button><button class="x" data-act="cutword" data-w="${esc(w)}" aria-label="${esc(w)} 지우기">지우기</button></div></th>${ds.map((d, i) => {
    const r = h[d]?.r?.[w], c = i ? '' : ' now'; if (!r) return `<td class="none${c}">-</td>`;
    const y = last(h, d, x => x.r?.[w]);
    return r[0] ? `<td class="${c}"><b>${r[0]}</b>${y?.[0] ? diff(r[0], y[0], true) : ''}</td>` : `<td class="out${c}">${r[1]}위 밖</td>`;
  }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function factTable(p, h, ds) {
  const rows = [['방문자 리뷰', d => d?.v], ['블로그 리뷰', d => d?.b], ['별점', d => d?.s]];
  return `<div class="scroll" tabindex="0" role="region" aria-label="날짜별 리뷰 수와 검색량"><table style="--n:${ds.length}">${headRow(ds, '지표')}<tbody>${rows.map(([t, get]) => `<tr><th scope="row"><b>${t}</b></th>${ds.map((d, i) => { const v = get(h[d]); return v == null ? `<td class="none${i ? '' : ' now'}">-</td>` : `<td class="${i ? '' : 'now'}">${n(v)}${t === '별점' ? '' : diff(v, last(h, d, get), false)}</td>`; }).join('')}</tr>`).join('')}<tr><th scope="row"><b>검색량</b> <span class="soft">키워드 합계</span></th>${ds.map((d, i) => { const q = sumQ(h[d], p); return `<td class="${q ? '' : 'none'}${i ? '' : ' now'}">${volText(q)}</td>`; }).join('')}</tr></tbody></table></div>`;
}

/* ---------- 화면 ---------- */
function draw() {
  const u = D.usage, root = $('#root'), keep = document.activeElement?.id === 'word' ? $('#word').value : null;
  if (!u?.email || gate === 'change') { root.innerHTML = `<div class="gate"><div><h1>세븐플레이스 순위추적</h1><p>처음 한 번만 이메일을 등록합니다. 카카오 로그인은 필요 없습니다.</p><form data-do="register"><label>이메일<input name="email" type="email" required placeholder="name@example.com" value="${esc(u?.email)}"></label><button class="main">등록</button></form><p class="soft">사용 승인을 위해 이메일, 기기 번호, 처음 사용일, 버전을 관리자에게 보냅니다. 쓰던 백업 파일이 있으면 <a href="backup.html">복구하기</a>를 누르세요.</p></div></div>`; return; }
  if (u.blocked) { const [t, b] = u.expired ? ['사용 기간이 끝났습니다', `${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.`] : u.pending ? ['관리자 승인을 기다리고 있습니다', '승인되면 아래 단추를 눌러 바로 시작하세요.'] : ['사용이 중지되었습니다', '관리자에게 문의해 주세요.']; root.innerHTML = `<div class="gate"><div><h1>${t}</h1><p>${b}</p><p class="soft">이메일 ${esc(u.email)}<br>기기 번호 ${esc(u.deviceId)}</p><button class="main" data-act="recheck">다시 확인</button><button data-act="email">이메일 고치기</button></div></div>`; return; }
  const p = place(), h = p ? D['h:' + p.id] || {} : {}, st = S.state || {}, s = set();
  const lastDay = Object.keys(h).sort().pop(), now = h[lastDay] || {}, ds = dates(h), q = p && last(h, '9', d => sumQ(d, p));
  const side = `<aside class="side"><header><h1>세븐플레이스 순위추적</h1></header><ul>${places().map(x => `<li><button data-act="go" data-id="${x.id}"${x.id === p?.id ? ' aria-current="page"' : ''}>${esc(x.name)}<small>${x.words.length ? `키워드 ${x.words.length}개` : '키워드를 넣어 주세요'}</small></button></li>`).join('')}</ul><footer><button class="main" data-act="new">새 플레이스</button><button class="dark" data-act="settings">설정과 카톡 알림</button></footer></aside>`;
  const top = $('.scroll')?.scrollLeft || 0, listTop = $('.side ul')?.scrollTop || 0;
  root.innerHTML = `<div class="shell">${side}<main class="body">${!p ? `<div class="empty"><h2>내 업소를 등록해 주세요</h2><p style="margin:8px 0 16px">네이버 지도 주소를 붙여 넣거나 업소 이름으로 찾으면 됩니다.</p><button class="main" data-act="new">새 플레이스</button></div>` : `
  <div class="top"><div><h2>${esc(p.name)}</h2><p class="soft">${[p.category, p.address].filter(Boolean).map(esc).join(' · ')} · <a href="https://map.naver.com/p/entry/place/${p.placeId}" target="_blank" rel="noopener">번호 ${p.placeId}</a></p></div><div class="acts">${st.busy ? '<button data-act="stop">멈추기</button>' : `<button class="main" data-act="read"${p.words.length ? '' : ' disabled'}>지금 순위 읽기</button>`}<button data-act="csv">엑셀로 저장</button><button data-act="drop">업소 지우기</button></div></div>
  ${st.busy ? `<div class="state" role="status"><span><b>읽는 중</b> ${esc(st.text)}${st.left ? ` · 남은 키워드 ${st.left}개` : ''}</span><span class="soft">뒤쪽에 탭이 잠깐 열렸다 닫힙니다</span></div>` : st.error ? `<div class="state bad" role="alert"><span>${esc(st.error)}</span>${st.captcha ? '<a class="btn" href="https://map.naver.com/p/" target="_blank" rel="noopener">네이버 지도 열기</a>' : ''}</div>` : st.warn ? `<div class="state bad" role="status">${esc(st.text)}</div>` : ''}
  <dl class="facts"><div><dt>별점</dt><dd>${now.s ?? '-'}</dd></div><div><dt>방문자 리뷰</dt><dd>${n(now.v)}</dd></div><div><dt>블로그 리뷰</dt><dd>${n(now.b)}</dd></div><div><dt>월 검색량 (PC / 모바일)</dt><dd>${q ? `${one(q[0])} / ${one(q[1])}` : s.ad ? '-' : '<button class="link" data-act="settings">연결하면 보입니다</button>'}</dd></div></dl>
  <section class="sec"><div class="bar"><h3>키워드별 순위</h3><form data-do="word"><input id="word" name="w" maxlength="30" required aria-label="더할 키워드" placeholder="예) 원흥 공유오피스"><button>키워드 더하기</button></form></div>${p.words.length ? rankTable(p, h, ds) + `<p class="soft" style="margin-top:8px">${lastDay ? `마지막 읽은 때 ${lastDay.slice(5)} ${now.at}. ` : ''}${s.on ? `매일 ${s.at}에 자동으로 읽습니다. 그때 크롬이 꺼져 있으면 켠 뒤에 읽습니다.` : '자동 읽기가 꺼져 있습니다.'} 키워드를 누르면 상위 업소가 보입니다.</p>` : '<div class="empty">손님이 찾을 만한 말을 키워드로 넣어 주세요. 예) 원흥동 비상주, 덕양구 공유오피스</div>'}</section>
  <section class="sec"><div class="bar"><h3>리뷰와 검색량</h3></div>${factTable(p, h, ds)}</section>`}</main></div>`;
  document.querySelectorAll('.scroll').forEach(x => { x.scrollLeft = top; }); if ($('.side ul')) $('.side ul').scrollTop = listTop;
  if (keep != null) { $('#word').value = keep; $('#word').focus(); }
  document.title = (p ? p.name + ' - ' : '') + '세븐플레이스 순위추적';
}
// 두 표를 같은 날짜에 맞춘다
document.addEventListener('scroll', e => { if (e.target.classList?.contains('scroll')) document.querySelectorAll('.scroll').forEach(x => { if (x !== e.target && Math.abs(x.scrollLeft - e.target.scrollLeft) > 1) x.scrollLeft = e.target.scrollLeft; }); }, true);

/* ---------- 창 ---------- */
const dlg = $('#dlg'), show = (title, body) => { dlg.innerHTML = `<div class="in"><div class="hd"><h2 id="dlgT">${esc(title)}</h2><button data-act="close">닫기</button></div>${body}</div>`; if (!dlg.open) dlg.showModal(); };
const rows = (items, me, pick) => `<ul class="list">${items.map((i, k) => `<li${i.id === me ? ' class="me"' : ''}><b>${i.rank}위</b><span>${esc(i.name)}<small>${[esc(i.category), i.visitor != null && `방문자 리뷰 ${n(i.visitor)}`, i.blog != null && `블로그 리뷰 ${n(i.blog)}`].filter(Boolean).join(' · ')}</small></span>${pick ? `<button data-act="pick" data-k="${k}">내 업소</button>` : i.id === me ? '<b>내 업소</b>' : ''}</li>`).join('')}</ul>`;
const newPlace = (msg = '') => show('새 플레이스', `<form data-do="find"><label>네이버 지도 주소 또는 업소 이름<input name="q" required maxlength="300" placeholder="예) https://naver.me/… 또는 타이탄 비상주 공유오피스"></label><p class="soft">지도 앱이나 지도 홈페이지에서 업소를 열고 ‘공유’를 누르면 주소를 복사할 수 있습니다.</p><p class="err" role="alert">${esc(msg)}</p><button class="main">찾기</button></form>`);
function settings() {
  const s = set(), t = D.talk;
  show('설정과 카톡 알림', `<form data-do="set"><div class="three"><label>매일 읽을 시각<input name="at" type="time" required value="${s.at}"></label></div><label class="tick"><input type="checkbox" name="on"${s.on ? ' checked' : ''}> 매일 자동으로 순위 읽기</label><label class="tick"><input type="checkbox" name="chrome"${s.chrome ? ' checked' : ''}> 다 읽으면 이 PC에 알림 띄우기</label><label class="tick"><input type="checkbox" name="kakao"${s.kakao ? ' checked' : ''}> 다 읽으면 카카오톡으로 보내기</label><button class="main">저장</button></form>
  <section><h3>카카오톡 알림</h3>${t ? `<p><b>${esc(t.nick)}</b> 님의 카카오톡으로 보냅니다.${D.talkLast ? `<br><span class="soft">마지막: ${esc(D.talkLast)}</span>` : ''}</p><div class="row"><button data-act="send">지금 순위를 카톡으로 보내기</button><button class="link" data-act="talkcut">연결 끊기</button></div>` : `<p>처음 한 번 카카오 동의 화면에서 ‘카카오톡 메시지 전송’에 동의하면, 그 뒤로는 로그인 없이 계속 받습니다. 연결하지 않아도 순위추적은 모두 쓸 수 있습니다.</p><div class="row"><button class="main" data-act="talk">카카오톡 연결</button></div>`}<div class="row"><button data-act="report">알림 글 복사</button></div></section>
  <section><h3>월 검색량 (선택)</h3>${s.ad ? '<p>네이버 검색광고가 연결되어 있습니다.</p><div class="row"><button data-act="adcut">연결 끊기</button></div>' : `<p class="soft">네이버 <a href="https://searchad.naver.com" target="_blank" rel="noopener">검색광고</a>에 무료로 가입한 뒤 [도구] → [API 사용 관리]에 나오는 세 가지를 넣으면 키워드의 월 검색량이 보입니다. 이 PC에만 저장합니다.</p><form data-do="ad" autocomplete="off"><label>CUSTOMER_ID<input name="customer" required inputmode="numeric"></label><label>엑세스라이선스<input name="key" type="password" required autocomplete="off"></label><label>비밀키<input name="secret" type="password" required autocomplete="off"></label><p class="err" role="alert"></p><button>확인하고 저장</button></form>`}</section>
  <section><h3>자료와 사용자</h3><div class="row"><a class="btn" href="backup.html" target="_blank">백업과 복구</a></div><p class="soft">순위 기록은 이 PC의 크롬에만 400일 동안 저장합니다. 이 확장프로그램을 지우면 기록도 지워지니 먼저 백업하세요.<br>${esc(D.usage.email)}${D.usage.endDate ? ` · ${esc(D.usage.endDate)}까지` : ''} · 버전 ${chrome.runtime.getManifest().version}</p></section>`);
}
async function addPlace(d) { const r = await ask('add', { place: d }); if (r.id) { cur = localStorage.cur = r.id; } if (r.error) toast(r.error); else toast('등록했습니다. 이제 키워드를 더해 주세요.'); dlg.close(); await load(); draw(); $('#word')?.focus(); }

const ACT = {
  close: () => dlg.close(), new: () => newPlace(), settings, email: () => { gate = 'change'; draw(); },
  go: b => { cur = localStorage.cur = b.dataset.id; draw(); },
  recheck: async () => { const r = await ask('check'); if (r.offline) toast('승인 서버에 연결하지 못했습니다. 인터넷을 확인해 주세요.'); else if (r.blocked) toast('아직 승인되지 않았습니다.'); },
  read: async () => { const r = await ask('read', { ids: [place().id] }); if (r.error) toast(r.error); }, stop: () => ask('stop'),
  cutword: async b => { const p = place(), w = b.dataset.w; if (confirm(`‘${w}’ 키워드를 지울까요? 지난 기록은 남아 있어 다시 더하면 보입니다.`)) await ask('words', { id: p.id, words: p.words.filter(x => x !== w) }); },
  drop: async () => { const p = place(); if (!confirm(`‘${p.name}’과 모든 순위 기록을 지울까요? 되돌릴 수 없습니다.`)) return; const r = await ask('drop', { id: p.id }); toast(r.error || '지웠습니다.'); },
  top: b => { const p = place(), t = D['t:' + p.id]?.[b.dataset.w]; if (!t) return toast('아직 읽지 않은 키워드입니다.'); show(b.dataset.w, `<p class="soft">${esc(t.at)}에 읽은 네이버 지도 순서입니다. 광고는 뺐습니다.</p>${rows(t.items, p.placeId)}`); },
  pick: b => { const i = found[b.dataset.k]; addPlace({ id: i.id, name: i.name, category: i.category }); },
  talk: async b => { b.textContent = '카카오 화면에서 동의해 주세요'; const r = await ask('talk'); toast(r.error || '카카오톡을 연결했습니다.'); await load(); settings(); },
  talkcut: async () => { await ask('talkCut'); await load(); settings(); },
  send: async () => { const r = await ask('send'); toast(r.error || '카카오톡으로 보냈습니다.'); await load(); settings(); },
  report: async () => { const { text } = await ask('report'); await navigator.clipboard.writeText(text).then(() => toast('복사했습니다. 카카오톡에 붙여 넣으세요.'), () => toast('복사하지 못했습니다.')); },
  adcut: async () => { await ask('ad', { ad: null }); await load(); settings(); },
  csv: () => { // 엑셀이 바로 여는 파일
    const p = place(), h = D['h:' + p.id] || {}, ds = Object.keys(h).sort().reverse(), cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const line = [['항목', ...ds], ...p.words.map(w => [w, ...ds.map(d => (r => r ? r[0] || `${r[1]}위 밖` : '')(h[d].r?.[w]))]), ['방문자 리뷰', ...ds.map(d => h[d].v)], ['블로그 리뷰', ...ds.map(d => h[d].b)], ['별점', ...ds.map(d => h[d].s)], ['검색량', ...ds.map(d => (q => q ? volText(q) : '')(sumQ(h[d], p)))]];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + line.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `${p.name.replace(/[\\/:*?"<>|]/g, ' ')}_순위_${key(new Date())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('다운로드 폴더에 저장했습니다.');
  },
};
const FORM = {
  register: async f => { const r = await ask('register', { email: f.email.value.trim() }); gate = null; if (r.offline) toast('승인 서버에 연결하지 못했습니다. 인터넷을 확인한 뒤 [다시 확인]을 눌러 주세요.'); await load(); draw(); },
  word: async f => {
    const p = place(), w = f.w.value.replace(/\s+/g, ' ').trim(); if (!w) return; if (p.words.includes(w)) return toast('이미 있는 키워드입니다.'); if (p.words.length >= 30) return toast('키워드는 업소마다 30개까지 넣을 수 있습니다.');
    f.reset(); await ask('words', { id: p.id, words: [...p.words, w] }); const r = await ask('read', { ids: [p.id], words: [w] }); if (r.error) toast(r.error);
  },
  find: async f => {
    const q = f.q.value.trim(), url = /https?:\/\/(?:naver\.me|map\.naver\.com|(?:[\w-]+\.)*place\.naver\.com)\/\S+/.exec(q)?.[0].replace(/^http:/, 'https:'), id = url && !/naver\.me/.test(url) && (/\/(?:place|[a-z]+)\/(\d{5,15})/.exec(url)?.[1]);
    if (!url && /https?:/.test(q)) return void ($('.err', f).textContent = '네이버 지도 주소가 아닙니다.');
    $('.main', f).textContent = '네이버 지도에서 찾는 중입니다'; $('.err', f).textContent = '';
    const r = url ? await ask('place', { url: id ? `https://map.naver.com/p/entry/place/${id}` : url }) : await ask('find', { word: q });
    if (r.detail) return addPlace(r.detail);
    if (r.error || !r.items.length) { $('.main', f).textContent = '찾기'; $('.err', f).textContent = r.error || '찾은 업소가 없습니다. 동네 이름을 함께 넣어 보세요.'; return; }
    found = r.items; show('내 업소를 골라 주세요', `<p class="soft">‘${esc(q)}’ 검색 결과 1위부터 ${found.length}위까지입니다.</p>${rows(found, '', true)}<div><button data-act="new">다시 찾기</button></div>`);
  },
  set: async f => { await ask('set', { set: { at: f.at.value, on: f.on.checked, chrome: f.chrome.checked, kakao: f.kakao.checked } }); toast('저장했습니다.'); dlg.close(); },
  ad: async f => { $('.err', f).textContent = '확인하고 있습니다.'; const v = k => f[k].value.trim(), r = await ask('ad', { ad: { customer: v('customer'), key: v('key'), secret: v('secret') } }); if (r.error) return void ($('.err', f).textContent = r.error); toast('연결했습니다. 다음에 읽을 때부터 검색량이 보입니다.'); await load(); settings(); },
};
const hold = async (el, f) => { if (el?.disabled) return; if (el) el.disabled = true; try { await f(); } finally { if (el) el.disabled = false; } };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) hold(b, () => ACT[b.dataset.act](b)); });
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; hold($('button:not([type=button])', f), () => FORM[f.dataset.do](f)); });
let drawT; chrome.storage.onChanged.addListener(() => { clearTimeout(drawT); drawT = setTimeout(async () => { await load(); draw(); }, 60); });
load().then(() => { draw(); globalThis.appReady = true; if (D.usage?.email) ask('check'); });
