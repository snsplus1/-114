// 플레이스관리/세븐에넣기.py가 만든 파일입니다. 고치지 마세요. 원본: naver-place-extension
const $ = (s, r = document) => r.querySelector(s), esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), n = v => v == null ? '-' : Number(v).toLocaleString();
const ask = (type, d = {}) => Promise.resolve(ENV.ask({ type, pl: ENV.tag, ...d })).then(r => r || { error: '응답이 없습니다. 다시 눌러 주세요.' }, () => ({ error: '프로그램과 연결이 끊겼습니다. 이 화면을 새로고침해 주세요.' }));
let toastT; const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => e.classList.remove('on'), 4200); };
const TABS = { rank: '순위', score: '점수·할 일', blog: '블로그·클립', share: '공유', talk: '카톡 알림' };
const LS = { get tab() { return localStorage[ENV.tag + 'tab']; }, set tab(v) { localStorage[ENV.tag + 'tab'] = v; }, get cur() { return localStorage[ENV.tag + 'cur']; }, set cur(v) { localStorage[ENV.tag + 'cur'] = v; } };
let tab = LS.tab in TABS ? LS.tab : 'rank', asked = {}, oops = '';
let D = {}, S = {}, cur = LS.cur || '', gate = null, found = null;
const z = x => String(x).padStart(2, '0'), key = d => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const set = () => ({ at: '09:00', on: true, kakao: true, chrome: true, only: false, ...D.set }), places = () => D.places || [], place = () => places().find(p => p.id === cur) || places()[0];
globalThis.updateBusy = () => !!S.state?.busy;
const load = async () => { D = await ENV.box.get(null); S = await ENV.ses.get(null); if (ENV.usage) D.usage = await ENV.usage(); };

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

/* ---------- 순위 ---------- */
function rankView(p, h) {
  const s = set(), lastDay = Object.keys(h).sort().pop(), now = h[lastDay] || {}, ds = dates(h), q = last(h, '9', d => sumQ(d, p)), sg = D['s:' + p.id];
  return `<dl class="facts"><div><dt>별점</dt><dd>${now.s ?? '-'}</dd></div><div><dt>방문자 리뷰</dt><dd>${n(now.v)}</dd></div><div><dt>블로그 리뷰</dt><dd>${n(now.b)}</dd></div><div><dt>네이버 월 검색 합계 (PC / 휴대폰)</dt><dd>${q ? `${one(q[0])} / ${one(q[1])}` : '-'}</dd></div></dl>
  <section class="sec"><div class="bar"><h3>키워드별 순위</h3><form data-do="word"><input id="word" name="w" maxlength="30" required aria-label="더할 키워드" placeholder="예) 원흥 공유오피스"><button>키워드 더하기</button></form></div>${p.words.length ? rankTable(p, h, ds) + `<p class="soft" style="margin-top:8px">${lastDay ? `마지막 읽은 때 ${lastDay.slice(5)} ${now.at}. ` : ''}${s.on ? `매일 ${s.at}에 자동으로 읽습니다. 그때 크롬이 꺼져 있으면 켠 뒤에 읽습니다.` : '자동 읽기가 꺼져 있습니다.'} 키워드를 누르면 상위 업소가 보입니다.</p>` : '<div class="empty">손님이 찾을 만한 말을 키워드로 넣어 주세요. 예) 원흥동 비상주, 덕양구 공유오피스</div>'}
  <div class="tips"><div class="bar"><div><h3>추천 키워드</h3><p class="soft">${!sg ? '' : sg.tags ? '네이버에 등록한 대표키워드와 연관된 키워드입니다. ' : '네이버에 등록한 대표키워드가 보이지 않아 업소 이름과 위치로 골랐습니다. '}누르면 바로 더합니다. 숫자는 한 달 검색량입니다.</p></div>${sg?.start?.some(w => !p.words.includes(w)) && (sg.tags || p.words.length < 5) ? `<button class="main" data-act="five">${sg.tags ? '네이버 대표키워드 넣기' : '키워드 5개 채우기'}</button>` : ''}</div>${sg ? sg.list.length ? `<ul class="chips">${sg.list.map(x => `<li><button data-act="addword" data-w="${esc(x.word)}">${esc(x.word)}${x.pc == null ? '' : `<small>${volText([x.pc, x.mobile])}</small>`}</button></li>`).join('')}</ul>` : '<p>더 추천할 키워드가 없습니다.</p>' : `<p class="soft">${esc(oops || '추천 키워드를 찾고 있습니다.')}</p>`}</div></section>
  <section class="sec"><div class="bar"><h3>리뷰와 검색량</h3></div>${factTable(p, h, ds)}</section>`;
}
// 점수와 추천은 자료가 바뀌었을 때만 새로 묻는다
function need(p, h) {
  if (S.state?.busy) return;
  const kind = tab === 'rank' ? 'suggest' : ['score', 'blog'].includes(tab) ? 'study' : ''; if (!kind) return;
  const k = Object.keys(h).sort().pop(), { ask: _, done: __, ...m } = D['m:' + p.id] || {}, sig = JSON.stringify(kind === 'suggest' ? [2, key(new Date()), p.words] : [key(new Date()), k, h[k]?.at, p.words, m]);
  const was = D[(kind === 'suggest' ? 's:' : 'a:') + p.id];
  if (was?.sig === sig && was.ads !== false || asked[kind + p.id] === sig) return;
  asked[kind + p.id] = sig; oops = ''; ask(kind, { id: p.id, sig }).then(r => { if (r.error) { oops = r.error; draw(); } });
}

/* ---------- 점수·할 일 ---------- */
const mine = p => D['m:' + p.id] || {}, waiting = () => `<div class="empty">${esc(oops || '계산하고 있습니다.')}${oops ? ' <button data-act="again">다시 하기</button>' : ''}</div>`;
function scoreView(p) {
  const a = D['a:' + p.id]; if (!a) return waiting();
  const t = a.total, did = mine(p).done?.[a.week] || [];
  return `<div class="two"><div><section class="card"><h3>노출 준비 등급</h3>${t.grade ? `<div class="grade"><strong>${t.grade}</strong><div><b>${t.score}점</b><p class="soft">${t.sure ? `항목의 ${t.known}%를 확인했습니다.` : `항목의 ${t.known}%만 확인한 임시 등급입니다. ‘지금 순위 읽기’를 누르면 더 정확해집니다.`}</p></div></div>` : '<p>‘지금 순위 읽기’를 한 번 누르면 등급이 나옵니다.</p>'}${t.groups.map(g => `<div class="meter"><p><span>${esc(g.name)}</span><b>${g.points ? `${g.got} / ${g.points}` : '확인 전'}</b></p><div><i style="width:${g.points ? 100 * g.got / g.points : 0}%"></i></div></div>`).join('')}<p class="soft">S 90점 이상, A 80, B 65, C 50, 그 아래는 D입니다. 네이버는 항목별 비중을 공개하지 않아 배점은 저희가 정했습니다.</p></section>
  <section class="card"><h3>직접 표시할 항목</h3><p class="soft">네이버 화면에서 읽을 수 없는 항목입니다. 30일마다 다시 확인해 주세요.</p>${Object.entries(a.checks).map(([k, v]) => `<label class="tick"><input type="checkbox" data-check="${esc(k)}"${mine(p).checks?.[k]?.ok && a.factors.find(f => f.key === k)?.got !== null ? ' checked' : ''}>${esc(v)}</label>`).join('')}</section>
  <section class="card"><h3>전체 항목 점수</h3>${a.factors.map(f => `<details><summary><span>${esc(f.name)}</span><b>${f.got == null ? '확인 전' : `${f.got} / ${f.points}`}</b></summary><p class="soft">지금: ${esc(f.now)}</p><p>${esc(f.how)}</p></details>`).join('')}</section></div>
  <div><section class="card"><h3>먼저 할 일</h3><p class="soft">하기 쉽고 점수가 많이 오르는 순서입니다.</p>${a.todo.length ? `<ol class="todo">${a.todo.slice(0, 8).map(f => `<li><p><b>${esc(f.name)}</b> <span class="gain">+${f.gain}점</span></p><p class="soft">지금: ${esc(f.now)}</p><p>${esc(f.how)}</p><a href="${esc(f.url)}" target="_blank" rel="noopener">${f.url.includes('smartplace') ? '스마트플레이스에서 고치기' : '바로 가기'}</a></li>`).join('')}</ol>` : '<p>확인된 항목 중 고칠 것이 없습니다.</p>'}</section>
  <section class="card"><h3>이번 주 계획</h3>${a.plan.week.map(d => `<label class="tick"><input type="checkbox" data-done="${esc(d.key)}"${did.includes(d.key) ? ' checked' : ''}><span><b>${esc(d.day)} · ${esc(d.name)}</b> <span class="soft">${d.minutes}분</span><br>${esc(d.what)}</span></label>`).join('')}</section>
  <section class="card"><h3>하지 마세요</h3><p class="soft">순위가 떨어지거나 노출이 막힐 수 있습니다.</p><ul class="dot">${a.avoid.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section></div></div>`;
}

/* ---------- 블로그·클립 ---------- */
const web = u => /^https:\/\//.test(u || '') ? esc(u) : '#';
function blogView(p) {
  const a = D['a:' + p.id], m = mine(p), b = a?.blog;
  return `<section class="card"><h3>블로그와 클립 연결</h3><form data-do="links"><div class="three"><label>네이버 블로그 주소<input name="blog" maxlength="200" value="${esc(m.blog)}" placeholder="https://blog.naver.com/아이디"></label><label>네이버 클립 프로필 주소<input name="clip" type="url" maxlength="300" value="${esc(m.clip)}" placeholder="https://clip.naver.com/@아이디"></label></div><div class="row"><button class="main">저장하고 블로그 읽기</button>${m.clip ? `<a class="btn" href="${web(m.clip)}" target="_blank" rel="noopener">내 클립 열기</a>` : ''}</div>${a?.blogNote ? `<p class="err">${esc(a.blogNote)}</p>` : ''}</form></section>
  ${!a ? waiting() : `<div class="two"><div><section class="card"><h3>블로그 운영 진단</h3>${b ? `<p><b>최근 30일 ${b.month}개</b>${b.count ? `, 최근 글 ${b.count}개 중 제목에 키워드가 있는 글 ${b.inword}개` : ''}</p><ul class="dot">${b.tips.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${b.left?.length ? `<p><b>아직 쓰지 않은 키워드</b><br>${b.left.map(esc).join(', ')}</p>` : ''}${b.posts.length ? `<details><summary>최근 글 보기</summary><ul class="lines">${b.posts.map(x => `<li><a href="${web(x.url)}" target="_blank" rel="noopener">${esc(x.title)}</a><br><span class="soft">${esc(x.day)}${x.words.length ? ' · ' + esc(x.words.join(', ')) : ''}</span></li>`).join('')}</ul></details>` : ''}` : '<p>블로그 주소를 넣으면 최근 글을 읽고 고칠 점을 알려 드립니다.</p>'}</section>
  <section class="card"><h3>이번 주 블로그 제목</h3><ul class="lines">${a.plan.blog.map(x => `<li class="split"><span><b>${esc(x.title)}</b><br><span class="soft">키워드: ${esc(x.word)}</span></span><button data-act="copy" data-t="${esc(x.title)}">복사</button></li>`).join('')}</ul><details><summary>글 쓰는 순서</summary><ol><li>제목 앞쪽에 키워드를 한 번 넣습니다.</li><li>첫 세 줄에 질문의 답을 먼저 적습니다.</li><li>직접 찍은 사진 8장 이상과 짧은 영상 1개를 넣습니다.</li><li>가격, 시간, 준비물은 표로 정리합니다.</li><li>마지막에 업체 이름, 전화번호, 네이버 지도를 붙입니다.</li></ol></details></section></div>
  <div><section class="card"><h3>이번 주 클립 대본</h3><p class="soft">15~30초, 세로 화면으로 찍습니다. 올릴 때 장소 태그에서 내 업체를 꼭 고르세요.</p>${a.plan.clip.map((c, i) => `<details${i ? '' : ' open'}><summary>${esc(c.title)}</summary><ol>${c.cuts.map(x => `<li>${esc(x)}</li>`).join('')}</ol><p class="soft">태그: ${c.tags.map(x => '#' + esc(x)).join(' ')}</p><button data-act="copy" data-t="${esc([c.title, ...c.cuts.map((x, n) => `${n + 1}. ${x}`), c.tags.map(x => '#' + x).join(' ')].join('\n'))}">대본 복사</button></details>`).join('')}</section>
  <section class="card"><h3>올린 클립 기록</h3><form data-do="clip"><label>클립 주소<input name="url" type="url" required maxlength="300" placeholder="https://clip.naver.com/…"></label><div class="three"><label>제목<input name="title" maxlength="80"></label><label>올린 날<input name="day" type="date" required value="${key(new Date())}"></label></div><div><button>기록하기</button></div></form>${m.clips?.length ? `<ul class="lines">${m.clips.map((c, k) => `<li class="split"><span><a href="${web(c.url)}" target="_blank" rel="noopener">${esc(c.title || '클립')}</a> <span class="soft">${esc(c.day)}</span></span><button class="link" data-act="cutclip" data-k="${k}">지우기</button></li>`).join('')}</ul>` : ''}</section></div></div>`}`;
}

/* ---------- 공유 ---------- */
const WAY = { save: ['지도에서 저장하기', '/home'], review: ['후기 남기기', '/review/visitor'], alarm: ['소식 알림 받기', '/home'] };
const askText = p => { const a = mine(p).ask || {}, on = a.v ? a.on : ['save']; return `${a.text ?? `${p.name}을(를) 찾아 주셔서 고맙습니다. 아래에서 편한 것만 눌러 주세요.`}\n\n${on.map(k => `${WAY[k][0]}\nhttps://m.place.naver.com/place/${p.placeId}${WAY[k][1]}`).join('\n\n')}`; };
function shareView(p, h) {
  const a = mine(p).ask || {}, on = a.v ? a.on : ['save'];
  return `<div class="two"><div><section class="card"><h3>오늘 순위를 그림으로 공유</h3><canvas id="pic" role="img" aria-label="${esc(p.name)} 순위표 그림"></canvas><div class="row"><button class="main" data-act="piccopy">그림 복사</button><button data-act="picsave">그림 저장</button><button data-act="report">글로 복사</button></div><p class="soft">[그림 복사]를 누르고 카카오톡 대화창에서 Ctrl+V를 누르면 바로 보내집니다.</p></section></div>
  <div><section class="card"><h3>손님에게 부탁하기</h3><p class="soft">손님이 주소를 누르면 네이버의 내 업소 화면이 열립니다. 저장과 후기, 알림 설정은 손님이 직접 누릅니다.</p><form data-do="askform">${Object.entries(WAY).map(([k, v]) => `<label class="tick"><input type="checkbox" name="${k}"${on.includes(k) ? ' checked' : ''}>${v[0]}</label>`).join('')}<label>인사말<textarea name="text" rows="3" maxlength="200">${esc(a.text ?? `${p.name}을(를) 찾아 주셔서 고맙습니다. 아래에서 편한 것만 눌러 주세요.`)}</textarea></label><div class="row"><button class="main" value="talk">저장하고 카카오톡 보내기</button><button value="copy">저장하고 부탁 글 복사</button></div><p class="soft">카카오톡은 나의 카톡(나와의 채팅)으로 갑니다. 거기서 손님에게 전달하세요.</p></form><p class="soft">후기를 써 주면 할인이나 선물을 준다고 하지 마세요. 네이버가 대가성 리뷰로 보고 지우거나 이용을 막을 수 있습니다.</p></section>
  <section class="card"><h3>내 업소 알리기</h3><p>네이버 지도의 내 업소 주소를 복사해 블로그나 SNS에 붙여 넣으세요.</p><div class="row"><button data-act="copy" data-t="${esc(`${p.name}\nhttps://m.place.naver.com/place/${p.placeId}/home`)}">업소 주소 복사</button></div></section>
  <section class="card"><h3>친구에게 알려 주기</h3><p>가게를 하는 친구에게 소개 글을 보내세요.</p><div class="row"><button data-act="copy" data-t="내 가게가 네이버 지도에서 몇 위인지 매일 카카오톡으로 알려 줘요.\nhttps://p.nice314.com/">소개 글 복사</button></div></section></div></div>`;
}
function picture(p, h) { // 카톡으로 보내기 좋은 세로 그림
  const c = $('#pic'); if (!c) return; const k = Object.keys(h).sort().pop(), d = h[k], ws = p.words.slice(0, 15), W = 720, H = 236 + Math.max(1, ws.length) * 62 + 92, x = c.getContext('2d'), F = (z, b = '') => x.font = `${b} ${z}px "S7 Sans","Malgun Gothic",sans-serif`;
  c.width = W; c.height = H; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#0b0b12'; x.fillRect(0, 0, W, 168);
  ['#e5293a', '#ff7a1a', '#ff4fa0', '#ffcf1a', '#15b86a', '#2b7bff', '#2f49d6', '#8b3dff'].forEach((v, i) => { x.fillStyle = v; x.fillRect(i * W / 8, 168, W / 8 + 1, 8); });
  const fit = (t, max) => { if (x.measureText(t).width <= max) return t; while (t && x.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
  x.textBaseline = 'middle'; x.fillStyle = '#fff'; F(36, 'bold'); x.fillText(fit(p.name, W - 80), 40, 66); F(23); x.fillText(k ? `네이버 지도 순위 · ${+k.slice(5, 7)}월 ${+k.slice(8)}일` : '아직 읽은 순위가 없습니다', 40, 120);
  ws.forEach((w, i) => {
    const y = 236 + i * 62, r = d?.r?.[w], b = last(h, k, v => v.r?.[w]), m = r?.[0] && b?.[0] ? b[0] - r[0] : 0;
    x.fillStyle = '#d9dde3'; if (i) x.fillRect(40, y - 31, W - 80, 1); x.fillStyle = '#14181f'; x.textAlign = 'left'; F(27); x.fillText(fit(w, 400), 40, y);
    x.textAlign = 'right'; F(30, 'bold'); x.fillText(!r ? '-' : r[0] ? `${r[0]}위` : `${r[1]}위 밖`, m ? W - 116 : W - 40, y); if (m) { F(23, 'bold'); x.fillStyle = m > 0 ? '#c4161c' : '#1554d1'; x.fillText(`${m > 0 ? '▲' : '▼'}${Math.abs(m)}`, W - 40, y); }
  });
  x.fillStyle = '#eef1f5'; x.fillRect(0, H - 76, W, 76); x.fillStyle = '#14181f'; x.textAlign = 'left'; F(23); x.fillText(`방문자 리뷰 ${n(d?.v)}   블로그 리뷰 ${n(d?.b)}`, 40, H - 38); x.textAlign = 'right'; x.fillStyle = '#525a66'; F(20); x.fillText('세븐플레이스', W - 40, H - 38);
}
const picBlob = () => new Promise(r => $('#pic').toBlob(r, 'image/png'));

/* ---------- 카톡 알림 ---------- */
function talkView() {
  const s = set(), t = D.talk;
  return `<div class="two"><div><section class="card"><h3>카카오톡 연결</h3>${t ? `<p><b>${esc(t.nick)}</b> 님의 카카오톡으로 순위를 보냅니다.</p>${D.talkLast ? `<p class="soft">마지막: ${esc(D.talkLast)}</p>` : ''}<div class="row"><button class="main" data-act="send">지금 순위를 카톡으로 보내기</button><button class="link" data-act="talkcut">연결 끊기</button></div>` : `<p>처음 한 번 카카오 동의 화면에서 ‘카카오톡 메시지 전송’에 동의하면, 그 뒤로는 로그인 없이 계속 받습니다.</p><div class="row"><button class="main" data-act="talk">카카오톡 연결</button></div><p class="soft">연결하지 않아도 순위추적은 모두 쓸 수 있습니다.</p>`}</section>
  <section class="card"><h3>언제 보낼까요</h3><form data-do="set"><label>매일 읽고 보낼 시각<input name="at" type="time" required value="${s.at}"></label>${[['on', '매일 자동으로 순위 읽기'], ['kakao', '다 읽으면 카카오톡으로 보내기'], ['chrome', '다 읽으면 이 PC에 알림 띄우기'], ['only', '순위가 바뀐 날만 보내기']].map(([k, v]) => `<label class="tick"><input type="checkbox" name="${k}"${s[k] ? ' checked' : ''}>${v}</label>`).join('')}<div><button class="main">저장</button></div></form><p class="soft">그 시각에 크롬이 꺼져 있으면 켠 뒤에 읽고 보냅니다.</p></section></div>
  <div><section class="card"><h3>이렇게 갑니다</h3><pre id="msg" class="bubble">불러오는 중입니다</pre><div class="row"><button data-act="report">알림 글 복사</button></div></section></div></div>`;
}

/* ---------- 화면 ---------- */
function draw() {
  const u = D.usage, root = $('#root'), keep = document.activeElement?.id === 'word' ? $('#word').value : null;
  if (!u?.email || gate === 'change') { root.innerHTML = `<div class="gate"><div><h1>세븐플레이스 순위추적</h1><p>처음 한 번만 이메일을 등록합니다. 카카오 로그인은 필요 없습니다.</p><form data-do="register"><label>이메일<input name="email" type="email" required placeholder="name@example.com" value="${esc(u?.email)}"></label><button class="main">등록</button></form><p class="soft">사용 승인을 위해 이메일, 기기 번호, 처음 사용일, 버전을 관리자에게 보냅니다. 쓰던 백업 파일이 있으면 <a href="backup.html">복구하기</a>를 누르세요.</p></div></div>`; return; }
  if (u.blocked) { const [t, b] = u.expired ? ['사용 기간이 끝났습니다', `${u.endDate}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.`] : u.pending ? ['관리자 승인을 기다리고 있습니다', '승인되면 아래 단추를 눌러 바로 시작하세요.'] : ['사용이 중지되었습니다', '관리자에게 문의해 주세요.']; root.innerHTML = `<div class="gate"><div><h1>${t}</h1><p>${b}</p><p class="soft">이메일 ${esc(u.email)}<br>기기 번호 ${esc(u.deviceId)}</p><button class="main" data-act="recheck">다시 확인</button>${ENV.usage ? '' : '<button data-act="email">이메일 고치기</button>'}</div></div>`; return; }
  const p = place(), h = p ? D['h:' + p.id] || {} : {}, st = S.state || {};
  const side = `<aside class="side"><header><h1>${ENV.title}</h1></header><ul>${places().map(x => `<li><button data-act="go" data-id="${x.id}"${x.id === p?.id ? ' aria-current="page"' : ''}>${esc(x.name)}<small>${x.words.length ? `키워드 ${x.words.length}개` : '키워드를 넣어 주세요'}</small></button></li>`).join('')}</ul><footer><button class="main" data-act="new">새 플레이스</button><button class="dark" data-act="settings">설정</button></footer></aside>`;
  const top = $('.scroll')?.scrollLeft || 0, listTop = $('.side ul')?.scrollTop || 0;
  root.innerHTML = `<div class="shell">${side}<main class="body">${!p ? `<div class="empty"><h2>내 업소를 등록해 주세요</h2><p style="margin:8px 0 16px">네이버 지도 주소를 붙여 넣거나 업소 이름으로 찾으면 됩니다.</p><button class="main" data-act="new">새 플레이스</button>${ENV.sample ? ' <a class="btn" href="demo.html">예시 화면 보기</a>' : ''}</div>` : `
  <div class="top"><div><h2>${esc(p.name)}</h2><p class="soft">${[p.category, p.address].filter(Boolean).map(esc).join(' · ')} · <a href="https://map.naver.com/p/entry/place/${p.placeId}" target="_blank" rel="noopener">번호 ${p.placeId}</a></p></div><div class="acts">${st.busy ? '<button data-act="stop">멈추기</button>' : `<button class="main" data-act="read"${p.words.length ? '' : ' disabled'}>지금 순위 읽기</button>`}<button data-act="csv">엑셀로 저장</button><button data-act="drop">업소 지우기</button></div></div>
  ${st.busy ? `<div class="state" role="status"><span><b>읽는 중</b> ${esc(st.text)}${st.left ? ` · 남은 키워드 ${st.left}개` : ''}</span><span class="soft">뒤쪽에 탭이 잠깐 열렸다 닫힙니다</span></div>` : st.error ? `<div class="state bad" role="alert"><span>${esc(st.error)}</span>${st.captcha ? '<a class="btn" href="https://map.naver.com/p/" target="_blank" rel="noopener">네이버 지도 열기</a>' : ''}</div>` : st.warn ? `<div class="state bad" role="status">${esc(st.text)}</div>` : ''}
  <nav class="tabs" aria-label="메뉴">${Object.entries(TABS).map(([k, t]) => `<button data-act="tab" data-k="${k}"${k === tab ? ' aria-current="page"' : ''}>${t}</button>`).join('')}</nav>
  ${{ rank: rankView, score: scoreView, blog: blogView, share: shareView, talk: talkView }[tab](p, h)}`}</main></div>`;
  document.querySelectorAll('.scroll').forEach(x => { x.scrollLeft = top; }); if ($('.side ul')) $('.side ul').scrollTop = listTop;
  if (tab === 'share' && p) document.fonts.load('bold 30px "S7 Sans"', '가위1').catch(() => {}).then(() => picture(p, h));
  if (tab === 'talk' && p) ask('report').then(r => { const e = $('#msg'); if (e && r.text) e.textContent = r.text; });
  if (keep != null) { $('#word').value = keep; $('#word').focus(); }
  if (p) need(p, h);
  document.title = (p ? p.name + ' - ' : '') + ENV.title;
}
// 두 표를 같은 날짜에 맞춘다
document.addEventListener('scroll', e => { if (e.target.classList?.contains('scroll')) document.querySelectorAll('.scroll').forEach(x => { if (x !== e.target && Math.abs(x.scrollLeft - e.target.scrollLeft) > 1) x.scrollLeft = e.target.scrollLeft; }); }, true);

/* ---------- 창 ---------- */
const dlg = $('#dlg'), show = (title, body) => { dlg.innerHTML = `<div class="in"><div class="hd"><h2 id="dlgT">${esc(title)}</h2><button data-act="close">닫기</button></div>${body}</div>`; if (!dlg.open) dlg.showModal(); };
const rows = (items, me, pick) => `<ul class="list">${items.map((i, k) => `<li${i.id === me ? ' class="me"' : ''}><b>${i.rank}위</b><span>${esc(i.name)}<small>${[esc(i.category), i.visitor != null && `방문자 리뷰 ${n(i.visitor)}`, i.blog != null && `블로그 리뷰 ${n(i.blog)}`].filter(Boolean).join(' · ')}</small></span>${pick ? `<button data-act="pick" data-k="${k}">내 업소</button>` : i.id === me ? '<b>내 업소</b>' : ''}</li>`).join('')}</ul>`;
const newPlace = (msg = '') => show('새 플레이스', `<form data-do="find"><label>네이버 지도 주소 또는 업소 이름<input name="q" required maxlength="300" value="${esc(!places().length && ENV.shop || '')}" placeholder="예) https://naver.me/… 또는 타이탄 비상주 공유오피스"></label><p class="soft">지도 앱이나 지도 홈페이지에서 업소를 열고 ‘공유’를 누르면 주소를 복사할 수 있습니다.</p><p class="err" role="alert">${esc(msg)}</p><button class="main">찾기</button></form>`);
const settings = () => show('설정', `${ENV.backup || '<section><h3>백업</h3><p>순위 기록은 이 PC의 크롬에만 400일 동안 저장합니다. 이 확장프로그램을 지우면 기록도 지워지니 먼저 백업하세요.</p><div class="row"><a class="btn" href="backup.html" target="_blank">백업과 복구</a></div></section>'}<section><h3>사용자</h3><p>${esc(D.usage.email)}${D.usage.endDate ? `<br>${esc(D.usage.endDate)}까지 사용` : ''}<br><span class="soft">버전 ${ENV.version}</span></p></section>`);
async function addPlace(d) { const r = await ask('add', { place: d }); if (r.id) { cur = LS.cur = r.id; } if (r.error) toast(r.error); else toast(r.words?.length ? `등록했습니다. 대표 키워드 ${r.words.length}개를 넣고 순위를 읽습니다.` : '등록했습니다. 이제 키워드를 더해 주세요.'); dlg.close(); tab = LS.tab = 'rank'; await load(); draw(); $('#word')?.focus(); }

const copy = t => navigator.clipboard.writeText(t).then(() => toast('복사했습니다. 카카오톡에 붙여 넣으세요.'), () => toast('복사하지 못했습니다.'));
async function addWords(l, base = place().words) { const p = place(); if (base.length + l.length > 30) return toast('키워드는 업소마다 30개까지 넣을 수 있습니다.'); await ask('words', { id: p.id, words: [...base, ...l] }); const r = await ask('read', { ids: [p.id], words: l }); if (r.error) toast(r.error); }

const ACT = {
  close: () => dlg.close(), new: () => newPlace(), settings, email: () => { gate = 'change'; draw(); },
  go: b => { cur = LS.cur = b.dataset.id; draw(); },
  recheck: async () => { const r = await ask('check'); if (r.offline) toast('승인 서버에 연결하지 못했습니다. 인터넷을 확인해 주세요.'); else if (r.blocked) toast('아직 승인되지 않았습니다.'); },
  read: async () => { const r = await ask('read', { ids: [place().id] }); if (r.error) toast(r.error); }, stop: () => ask('stop'),
  cutword: async b => { const p = place(), w = b.dataset.w; if (confirm(`‘${w}’ 키워드를 지울까요? 지난 기록은 남아 있어 다시 더하면 보입니다.`)) await ask('words', { id: p.id, words: p.words.filter(x => x !== w) }); },
  drop: async () => { const p = place(); if (!confirm(`‘${p.name}’과 모든 순위 기록을 지울까요? 되돌릴 수 없습니다.`)) return; const r = await ask('drop', { id: p.id }); toast(r.error || '지웠습니다.'); },
  top: b => { const p = place(), t = D['t:' + p.id]?.[b.dataset.w]; if (!t) return toast('아직 읽지 않은 키워드입니다.'); show(b.dataset.w, `<p class="soft">${esc(t.at)}에 읽은 네이버 지도 순서입니다. 광고는 뺐습니다.</p>${rows(t.items, p.placeId)}`); },
  pick: async b => { const i = found[b.dataset.k]; b.textContent = '등록하는 중'; const r = await ask('place', { url: `https://map.naver.com/p/entry/place/${i.id}` }); await addPlace(r.detail?.id === i.id ? r.detail : { id: i.id, name: i.name, category: i.category, address: i.address }); },
  tab: b => { tab = LS.tab = b.dataset.k; oops = ''; draw(); }, again: () => { asked = {}; oops = ''; draw(); },
  addword: b => addWords([b.dataset.w]), five: () => {
    const p = place(), sg = D['s:' + p.id], l = sg.start.filter(w => !p.words.includes(w)), old = p.words.filter(w => !sg.start.includes(w)); if (!sg.tags) return addWords(l.slice(0, 5 - p.words.length));
    const swap = old.length && confirm(`대표키워드 ${sg.start.join(', ')}\n\n지금 있는 다른 키워드 ${old.length}개는 지울까요?\n${old.join(', ')}\n\n[확인] 지우고 대표키워드만 두기\n[취소] 그대로 두고 더하기`); return addWords(l, swap ? p.words.filter(w => !old.includes(w)) : p.words);
  },
  copy: b => copy(b.dataset.t), cutclip: async b => { const p = place(); if (confirm('이 기록을 지울까요?')) await ask('mine', { id: p.id, set: { clips: mine(p).clips.filter((_, k) => k !== +b.dataset.k) } }); },
  piccopy: async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': picBlob() })]); toast('그림을 복사했습니다. 카카오톡 대화창에서 Ctrl+V를 누르세요.'); } catch { toast('복사하지 못했습니다. [그림 저장]을 눌러 주세요.'); } },
  picsave: async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await picBlob()); a.download = `${place().name.replace(/[\\/:*?"<>|]/g, ' ')}_순위_${key(new Date())}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('다운로드 폴더에 저장했습니다.'); },
  talk: async b => { b.textContent = '카카오 화면에서 동의해 주세요'; const r = await ask('talk'); toast(r.error || '카카오톡을 연결했습니다.'); await load(); draw(); },
  talkcut: async () => { await ask('talkCut'); await load(); draw(); },
  send: async () => { const r = await ask('send'); toast(r.error || '카카오톡으로 보냈습니다.'); await load(); draw(); },
  report: async () => { const { text } = await ask('report'); await copy(text); },
  csv: () => { // 엑셀이 바로 여는 파일
    const p = place(), h = D['h:' + p.id] || {}, ds = Object.keys(h).sort().reverse(), cell = v => { v = String(v ?? ''); if (/^[=+\-@]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; };
    const line = [['항목', ...ds], ...p.words.map(w => [w, ...ds.map(d => (r => r ? r[0] || `${r[1]}위 밖` : '')(h[d].r?.[w]))]), ['방문자 리뷰', ...ds.map(d => h[d].v)], ['블로그 리뷰', ...ds.map(d => h[d].b)], ['별점', ...ds.map(d => h[d].s)], ['검색량', ...ds.map(d => (q => q ? volText(q) : '')(sumQ(h[d], p)))]];
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + line.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = `${p.name.replace(/[\\/:*?"<>|]/g, ' ')}_순위_${key(new Date())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast('다운로드 폴더에 저장했습니다.');
  },
};
const FORM = {
  register: async f => { const r = await ask('register', { email: f.email.value.trim() }); gate = null; if (r.offline) toast('승인 서버에 연결하지 못했습니다. 인터넷을 확인한 뒤 [다시 확인]을 눌러 주세요.'); await load(); draw(); },
  word: async f => {
    const p = place(), w = f.w.value.replace(/\s+/g, ' ').trim(); if (!w) return; if (p.words.includes(w)) return toast('이미 있는 키워드입니다.');
    f.reset(); await addWords([w]);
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
  set: async f => { await ask('set', { set: { at: f.at.value, on: f.on.checked, chrome: f.chrome.checked, kakao: f.kakao.checked, only: f.only.checked } }); toast('저장했습니다.'); },
  links: async f => { const b = f.blog.value.trim(); if (b && !/^(https?:\/\/)?(m\.)?blog\.naver\.com\/[\w-]+/.test(b) && !/^[\w-]{3,40}$/.test(b)) return toast('네이버 블로그 주소를 확인해 주세요.'); const c = f.clip.value.trim(); if (c && !/^https:\/\//.test(c)) return toast('클립 주소는 https://로 시작해야 합니다.'); const p = place(); asked = {}; await ask('mine', { id: p.id, set: { blog: /^[\w-]+$/.test(b) ? 'https://blog.naver.com/' + b : b, clip: c } }); toast('저장했습니다.'); },
  clip: async f => { const u = f.url.value.trim(); if (!/^https:\/\//.test(u)) return toast('클립 주소는 https://로 시작해야 합니다.'); const p = place(); await ask('mine', { id: p.id, set: { clips: [{ url: u, title: f.title.value.trim(), day: f.day.value }, ...mine(p).clips || []].slice(0, 50) } }); toast('기록했습니다.'); },
  askform: async (f, how) => { const p = place(), on = Object.keys(WAY).filter(k => f[k].checked); if (!on.length) return toast('부탁할 것을 하나 이상 골라 주세요.'); await ask('mine', { id: p.id, set: { ask: { v: 2, on, text: f.text.value.trim() } } }); await load(); if (how !== 'talk') return copy(askText(p)); if (!D.talk) { tab = LS.tab = 'talk'; draw(); return toast('먼저 카카오톡을 연결해 주세요.'); } const r = await ask('please', { text: askText(p), place: p.placeId, way: on[0] }); toast(r.error || '나의 카톡으로 보냈습니다.'); },
};
const hold = async (el, f) => { if (el?.disabled) return; if (el) el.disabled = true; try { await f(); } finally { if (el) el.disabled = false; } };
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) hold(b, () => ACT[b.dataset.act](b)); });
document.addEventListener('change', async e => { // 점수 화면의 표시
  const d = e.target.dataset, p = place(); if (!d.check && !d.done) return; const m = mine(p), on = e.target.checked;
  if (d.check) await ask('mine', { id: p.id, set: { checks: { ...m.checks, [d.check]: { ok: on, day: key(new Date()) } } } });
  else { const w = D['a:' + p.id].week, l = (m.done?.[w] || []).filter(x => x !== d.done); await ask('mine', { id: p.id, set: { done: { [w]: on ? [...l, d.done] : l } } }); }
});
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; hold($('button:not([type=button])', f), () => FORM[f.dataset.do](f, e.submitter?.value)); });
let drawT; ENV.changed(() => { clearTimeout(drawT); drawT = setTimeout(async () => { await load(); const a = document.activeElement; if (a?.matches?.('main input:not(#word):not([type=checkbox]), main textarea')) return void a.addEventListener('blur', () => draw(), { once: true }); draw(); }, 60); });
load().then(() => { draw(); globalThis.appReady = true; if (D.usage?.email) ask('check').then(() => ask('fill')); });
