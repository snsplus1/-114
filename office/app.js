const C = RankCore, $ = s => document.querySelector(s), esc = C.esc;
const LIVE = Gate.LIVE;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let state = C.empty(), own = null, reading = false, pages = new Set(), notes = new Map(), rep = null, tabId = 0, geoing = false, saving = 0;
const say = t => { $('#state').textContent = t; };

// ---------- 조건 ----------
const sidos = [...new Set(Object.values(REGIONS).map(([n]) => n.split(' ')[0]))];
$('#sido').innerHTML = '<option value="">전체</option>' + sidos.map(s => `<option>${s}</option>`).join('');
function fillSigungu(v = '') {
  const s = $('#sido').value;
  $('#sigungu').innerHTML = '<option value="">전체</option>' + Object.entries(REGIONS).filter(([, [n]]) => s && n.split(' ')[0] === s).map(([c, [n]]) => `<option value="${c}">${n.slice(s.length + 1) || n}</option>`).join('');
  $('#sigungu').value = v;
  $('#sigungu').disabled = !s;
  fillDongs();
}
function fillDongs(on = []) {
  const c = $('#sigungu').value;
  $('#dongBox').hidden = !c;
  $('#dongs').innerHTML = c ? Object.entries(REGIONS[c][1]).sort((a, b) => a[1].localeCompare(b[1], 'ko')).map(([d, n]) => `<label><input type="checkbox" value="${c + d}"${on.includes(c + d) ? ' checked' : ''}>${n}</label>`).join('') : '';
  countDongs();
}
const countDongs = () => { const n = picked('#dongs').length; $('#dongCount').textContent = n ? `${n}곳 선택` : ''; };
$('#types').innerHTML = C.TYPES.map(t => `<label><input type="checkbox" value="${t}" checked>${t}</label>`).join('');
$('#trades').innerHTML = C.TRADES.map(t => `<label><input type="checkbox" value="${t}" checked>${t}</label><label class="n"><input type="number" min="1" max="99" value="4" data-min="${t}" aria-label="${t} 업체 수">곳 이상</label>`).join('');
const picked = box => [...document.querySelectorAll(`${box} [type=checkbox]:checked`)].map(e => e.value);
const options = () => ({ id: $('#id').value.trim(), office: $('#shop').value.trim(), own, join: $('#join').checked, dongs: picked('#dongs'), sido: $('#sido').value, sigungu: $('#sigungu').value || (Object.entries(REGIONS).find(([, [n]]) => $('#sido').value && n.startsWith($('#sido').value + ' ')) || [''])[0].slice(0, 2),
  types: picked('#types'), trades: picked('#trades'), min: Object.fromEntries([...document.querySelectorAll('[data-min]')].map(e => [e.dataset.min, Math.max(1, Number(e.value) || 1)])) });
// 읽는 속도: 개수마다 최소~최대 초 사이에서 쉰다
const pace = () => { const n = (id, lo, hi, d) => { const v = $(id).value.trim(); return v === '' || !isFinite(v) ? d : Math.min(hi, Math.max(lo, +v)); }, a = n('#restMin', 0, 60, 1), b = n('#restMax', 0, 60, 5); return { every: Math.round(n('#every', 10, 1000, 100)), min: Math.min(a, b), max: Math.max(a, b) }; };
function saveSettings() {
  const o = options();
  Gate.set('settings', { id: o.id, office: o.office, sido: o.sido, sigungu: $('#sigungu').value, types: o.types, trades: o.trades, min: o.min, dongs: o.dongs, join: o.join, auto: $('#auto').checked, pace: pace() });
}
function useSettings(s) {
  $('#id').value = s.id || ''; $('#shop').value = s.office || ''; $('#sido').value = s.sido || ''; fillSigungu(s.sigungu || ''); fillDongs(s.dongs || []); $('#join').checked = s.join !== false;
  if (s.types) document.querySelectorAll('#types input').forEach(e => { e.checked = s.types.includes(e.value); });
  if (s.trades) document.querySelectorAll('#trades [type=checkbox]').forEach(e => { e.checked = s.trades.includes(e.value); });
  for (const [t, n] of Object.entries(s.min || {})) { const e = document.querySelector(`[data-min="${t}"]`); if (e) e.value = n; }
  $('#auto').checked = !!s.auto;
  if (s.pace) { $('#every').value = s.pace.every; $('#restMin').value = s.pace.min; $('#restMax').value = s.pace.max; }
}

// ---------- 결과 ----------
const table = (sel, head, rows) => { $(sel).innerHTML = `<thead><tr>${head.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.join('')}</tr>`).join('')}</tbody>`; document.querySelectorAll(`${sel} tbody tr`).forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = head[i]; })); };
const td = (t, k) => `<td${k ? ' class="k"' : ''}>${esc(t)}</td>`;
// 도로명주소와 건물명, 그 아래 구주소
const where2 = a => { const road = C.road(state, a), old = C.address(state, a), b = C.building(state, a) !== a.name && C.building(state, a); return road ? [[road, b].filter(Boolean).join(' · '), `구주소 ${old}`] : [[old, b].filter(Boolean).join(' · ')].filter(Boolean); };
const name = a => `<td>${LIVE ? `<a href="${C.link(a.no)}" target="_blank" rel="noopener">${esc(C.place(a) || a.no)}</a>` : esc(C.place(a))}${where2(a).map(t => `<small>${esc(t)}</small>`).join('')}${a.features?.[0] || a.feature ? `<small>${esc(a.features?.[0] || a.feature)}</small>` : ''}${a.joined > 1 ? `<small class="tag">따로 올라온 ${a.joined}개를 건물로 묶음</small>` : ''}</td>`;
function show() {
  $('#result').hidden = !Object.keys(state.groups).length && !own?.length;
  if ($('#result').hidden) return;
  const o = options();
  rep = C.analyze(state, o);
  if (Gate.me?.rankSee === false) { $('#result').hidden = true; return; } // 결과는 관리자가 본다
  table('#sum', ['물건종류', ...C.COLS.map(c => c[1])], [...Object.entries(rep.byType), ['전체', rep.sum]].map(([t, r]) => [td(t), ...C.COLS.map(c => td(r[c[0]]))]));
  $('#others').textContent = `내 매물을 뺀 다른 업체 매물은 ${rep.others.listings.toLocaleString()}건이고, 그중 나에게 없는 물건은 ${rep.others.groups.toLocaleString()}개입니다.${rep.noRegion ? ` 지역을 알 수 없는 물건 ${rep.noRegion}개도 포함했습니다.` : ''}`;
  $('#gapTitle').textContent = `등록하면 좋은 매물 ${rep.gaps.length}건`;
  $('#gapHelp').textContent = rep.gaps.length ? '다른 업체는 올렸지만 내 매물에는 없습니다. 의뢰를 받은 물건이면 등록하세요.' : '지금 기준에 맞는 매물이 없습니다. 업체 수를 낮추면 더 볼 수 있습니다.';
  $('#gaps').hidden = !rep.gaps.length;
  table('#gaps', ['매물', '종류', '거래', '가격', '올린 업체', '업체 이름'], rep.gaps.map(g => [name(g), td(g.type), td(g.trade), td(g.prices.join(', ')), td(`${g.brokers}곳`, 1), td(g.names.join(', '))]));
  $('#checkBox').hidden = !rep.check.length;
  $('#checkBox summary').textContent = `더 확인할 묶음 ${rep.check.length}개`;
  table('#check', ['매물', '종류', '거래', '금액', '묶인 수', '읽은 수'], rep.check.map(g => [name(g), td(g.type), td(g.trade), td(g.prices.join(', ')), td(g.count), td(g.read)]));
  table('#ranks', ['매물', '종류', '거래', '금액', '순위', '묶인 수', '함께 올린 업체'], rep.ranks.map(r => [name(r), td(r.type), td(r.trade), td(r.price || r.prices[0], 1), td(C.rankText(r), 1), td(r.count || ''), td((r.names || []).join(', '))]));
}
$('#form').addEventListener('input', e => { if (e.target.id === 'sido') fillSigungu(); if (e.target.id === 'sigungu') fillDongs(); countDongs(); saveSettings(); show(); });

// ---------- 읽기 ----------
const SCRIPTS = [{ id: 'rank-hook', js: ['hook.js', 'geo_main.js'], world: 'MAIN' }, { id: 'rank-read', js: ['core.js', 'read.js'], world: 'ISOLATED' }]
  .map(x => ({ ...x, matches: ['https://land.naver.com/*', 'https://*.land.naver.com/*'], runAt: 'document_start', persistAcrossSessions: false }));
const unhook = () => chrome.scripting.unregisterContentScripts({ ids: SCRIPTS.map(x => x.id) }).catch(() => {});
// 중개사 ID로 내 매물번호를 모두 받는다. 못 받으면 null.
async function loadOwn(id) {
  const list = new Map();
  for (let page = 1; page <= 100; page++) {
    const r = await fetch(`https://m.land.naver.com/agency/info/list?rltrMbrId=${encodeURIComponent(id)}&page=${page}`);
    if (!r.ok) throw new Error(`응답 ${r.status}`);
    const rows = (await r.json())?.list;
    if (!Array.isArray(rows)) throw new Error('목록 없음');
    const before = list.size;
    for (const x of rows) { const a = C.article(x); if (a) list.set(a.no, a); }
    if (list.size === before) break;
    say(`내 매물 ${list.size}건을 확인했습니다.`);
    await sleep(700);
  }
  return list.size ? [...list.values()] : null;
}
$('#form').addEventListener('submit', async e => {
  e.preventDefault();
  if (!LIVE) { useDemo(); return say('예시 매물을 읽었습니다.'); }
  const who = await Gate.call('me');
  if (who.error) { say(`${who.error}.`); return who.login ? location.reload() : undefined; }
  if (who.rankRun === false) return say('관리자가 순위체크를 꺼 둔 직원 코드입니다.');
  const o = options();
  if (!o.id && !o.office) { $('#id').focus(); return say('내 중개사 ID나 상호를 넣어 주세요.'); }
  $('#start').disabled = true;
  try {
    let warn = '';
    own = null;
    if (o.id) try { own = await loadOwn(o.id); } catch { /* 아래에서 안내 */ }
    if (o.id && !own) warn = ' 중개사 ID로 내 매물 목록을 받지 못해 상호로 구분합니다.';
    if (!o.office && own) $('#shop').value = own.find(a => a.broker)?.broker || '';
    if (!own && !$('#shop').value.trim()) { $('#shop').focus(); $('#start').disabled = false; return say('중개사 ID로 내 매물 목록을 받지 못했습니다. 네이버에 나오는 내 상호를 그대로 넣고 다시 눌러 주세요.'); }
    saveSettings(); keep();
    await unhook();
    await chrome.scripting.registerContentScripts(SCRIPTS);
    pages.clear(); notes.clear(); showDiag(false);
    reading = true; $('#stop').hidden = false; $('#down').hidden = true;
    chrome.storage.session.set({ reading: true });
    // 보고 있던 네이버 부동산 탭이 있으면 그 지역 그대로 새로고침해서 읽는다.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }), here = /^https:\/\/fin\.land\.naver\.com\//.test(tab?.url || '');
    if (here) await chrome.tabs.reload(tab.id); else await chrome.tabs.create({ url: 'https://fin.land.naver.com/map' });
    const area = $('#sigungu').selectedOptions[0]?.value ? `${o.sido} ${$('#sigungu').selectedOptions[0].text}${o.dongs.length ? ' ' + dongNames().join(', ') : ''}` : o.sido || '원하는 지역';
    say(`${o.dongs.length > 1 ? `네이버 부동산 위쪽의 ‘전체지도’를 누르고 ${area}이 모두 보이게 맞춘 뒤, 아래쪽에 매물 수가 적힌 ‘매물’ 아이콘을 누르세요. ‘동일매물 묶기’도 켜세요.` : `네이버 지도에서 ${area} 쪽으로 옮겨 ‘동일매물 묶기’를 켜고, 단지 목록이 아닌 매물 목록을 여세요.`} 목록이 열리면 끝까지 자동으로 읽고 마칩니다.${own ? ` 내 매물 ${own.length}건을 확인했습니다.` : ''}${warn}`);
  } catch (err) { say(`시작하지 못했습니다: ${err.message}`); }
  $('#start').disabled = false;
  show();
});
const keep = () => { clearTimeout(saving); saving = setTimeout(() => chrome.storage.session.set({ state, own }).catch(() => {}), 800); };
if (LIVE) chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!['RANK_DATA', 'RANK_SAY', 'RANK_DONE', 'RANK_GEO_RES'].includes(m?.type) || !/^https:\/\/([\w-]+\.)*land\.naver\.com\//.test(sender.url || '')) return;
  if (m.type === 'RANK_GEO_RES') { Object.assign(state.geo, m.geo); say(`주소와 건물명을 확인하는 중입니다. ${m.done}/${m.all}`); keep(); reply({ ok: true }); return; }
  tabId = sender.tab?.id || tabId;
  if (m.type === 'RANK_SAY') { if (reading) { say(m.text); down(m.running); } return; }
  if (m.type === 'RANK_DONE') { reply({ ok: true }); if (reading) $('#stop').click(); return; }
  if (!reading) return reply({ stopped: true });
  if ($('#down').hidden) down(false);
  pages.add(String(m.page).replace(/\d{5,}/g, '#'));
  for (const x of m.log || []) { const old = notes.get(x.url); if (!old || x.found > old.found || x.shape.length > old.shape.length) notes.set(x.url, x); if (notes.size > 80) notes.delete(notes.keys().next().value); }
  m.batches.forEach(b => C.merge(state, b));
  const all = Object.values(state.groups);
  reply({ groups: all.length, articles: all.reduce((n, g) => n + g.members.length, 0), open: all.filter(g => g.count > g.members.length).length, rest: pace(), ...lists() });
  keep(); show();
});
const lists = () => { const u = [...notes.values()].filter(x => x.shape).map(x => x.url); return { list: u.some(C.isList), complex: u.some(C.isComplexList) }; };
// 맨 위 막대의 버튼: 네이버 탭의 목록을 끝까지 내리거나 멈춘다
function down(running) { $('#down').hidden = false; $('#down').textContent = running ? '멈추기' : '목록 끝까지 내리기'; }
$('#down').onclick = async () => { if (!await chrome.tabs.sendMessage(tabId, { type: 'RANK_SCROLL' }, { frameId: 0 }).catch(() => null)) say('네이버 탭과 연결이 끊겼습니다. 네이버 탭을 새로고침해 주세요.'); };
$('#stop').onclick = async () => {
  reading = false; $('#stop').hidden = $('#down').hidden = true;
  await unhook();
  if (LIVE) chrome.storage.session.remove('reading');
  const n = Object.keys(state.groups).length;
  const data = [...notes.values()].filter(x => x.shape).length;
  showDiag(!n);
  const shut = Object.values(state.groups).filter(g => g.count > g.members.length).length;
  say(n ? `물건 ${n}개를 읽었습니다.${shut ? ` 업체 목록을 다 읽지 못한 묶음이 ${shut}개 있습니다.` : ''}` : !pages.size ? '네이버 탭과 연결되지 않았습니다. ‘네이버 매물 읽기’를 다시 눌러 새로 열린 네이버 탭에서 매물 목록을 열어 주세요.'
    : !data || !lists().list ? `${lists().complex ? '단지 목록만 열려 있었습니다' : '매물 목록이 열리지 않았습니다'}. 네이버에서 ‘매물’ 목록으로 바꾸거나 단지를 눌러 그 단지의 매물을 연 뒤 다시 읽어 주세요.`
      : '네이버 데이터는 받았지만 묶음 매물을 찾지 못했습니다. 아래 진단 내용을 복사해 보내 주세요.');
  if (n) await findJibun();
  if (n) await saveRank();
  if (n && $('#auto').checked) send();
};
const diagText = () => [`버전 ${LIVE ? chrome.runtime.getManifest().version : '데모'}`, `화면 ${[...pages].join(', ') || '없음'}`, ...[...notes.values()].sort((a, b) => b.shape.length - a.shape.length).map(x => `${x.url} 묶음 ${x.found}\n${x.shape}`)].join('\n').slice(0, 40000);
function showDiag(on) { $('#diag').hidden = $('#diagText').hidden = !on; $('#diagText').textContent = on ? diagText() : ''; }
$('#diagCopy').onclick = async () => { await navigator.clipboard.writeText($('#diagText').textContent); $('#diagCopy').textContent = '복사했습니다'; setTimeout(() => { $('#diagCopy').textContent = '진단 내용 복사'; }, 2000); };
$('#clear').onclick = () => { state = C.empty(); own = null; if (LIVE) chrome.storage.session.remove(['state', 'own']); show(); say('읽은 매물을 지웠습니다.'); };

// 마지막으로 읽은 물건을 이 PC에 둔다. 자료 보관에 동의한 업소는 서버 사본에도 들어간다
async function saveRank() {
  if (!LIVE) return;
  show();
  const gaps = new Set(rep.gaps), code = Gate.me.code, got = { at: Date.now(), code, where: where(), rows: rep.all.slice(0, 3000).map(a => ({ no: a.no, address: C.address(state, a), road: C.road(state, a), building: C.building(state, a), name: a.name, dong: a.dong, floor: a.floor, type: a.type, trade: a.trade, price: a.prices.join(', '), area: a.area, py: C.pyeong(a.area), brokers: a.brokers + (a.rank === null ? 0 : 1), names: a.names.join(', '), rank: a.rank === null ? '없음' : C.rankText(a), feature: a.features.join('\n'), gap: gaps.has(a) ? 1 : 0 })) };
  await Gate.set('biz_rank', got);
  if (!await Gate.get('consentMore')) return; await Gate.set('copyDirty', Date.now());
  if (Gate.me.hosted && Gate.me.rankRun !== undefined) { const r = await Gate.call('rankPut', got); if (r.error) say(`${$('#state').textContent} 결과를 서버에 저장하지 못했습니다(${r.error}).`); }
}

// 서버에 등록된 브이월드 키. 크롬이 직접 묻는 데만 쓰고 저장하지 않는다
let vkey = null;
async function vworld(x, y) {
  if (vkey === null) { const r = Gate.me?.hosted ? await Gate.call('ledger', { pnu: '1114010300100310000', ho: '' }) : {}; vkey = r.land || ''; }
  return vkey ? Ledger.place(vkey, x, y) : { error: '주소 확인은 관리자 서버에 연결하면 쓸 수 있습니다' };
}
/* 읽은 물건의 좌표를 구주소, 도로명주소, 건물명으로 바꾼다. 네이버 화면의 지도 기능에 먼저 묻고,
   답하지 않은 곳은 매경 자동등록처럼 네이버 지도 API(키가 있을 때), 그다음 브이월드에 묻는다. */
async function findJibun() {
  if (!LIVE || geoing) return;
  show();
  const need = [...new Map(rep.all.filter(a => C.spot(a) && !state.geo[C.spot(a)]).map(a => [C.spot(a), { x: a.lng, y: a.lat, key: C.spot(a) }])).values()].slice(0, 1500), before = $('#state').textContent;
  if (!need.length) return;
  geoing = true; $('#xSave').disabled = true;
  const r = tabId && await chrome.tabs.sendMessage(tabId, { type: 'RANK_GEO', coords: need, rest: pace() }, { frameId: 0 }).catch(() => null), p = pace(), todo = need.filter(c => !state.geo[c.key]);
  let error = r?.error || '', bad = 0, viaApi = true;
  for (let i = 0; i < todo.length && bad < 5; i++) {
    const c = todo[i]; let g = viaApi ? await Geo.api(c.x, c.y) : { error: '' };
    if (!g.bun) { if (/키/.test(g.error)) viaApi = false; const v = await vworld(c.x, c.y).catch(e => ({ error: e.message })); if (!v.bun) v.error = [viaApi && g.error, v.error].filter(Boolean).join(' / '); g = v; }
    if (g.bun) { state.geo[c.key] = Geo.entry(g); bad = 0; } else { error = g.error; if (/찾지 못/.test(error)) bad = 0; else bad++; }
    if (i % 10 === 9) { say(`주소와 건물명을 확인하는 중입니다. ${need.length - todo.length + i + 1}/${need.length}`); keep(); }
    await sleep((i + 1) % p.every ? 60 : (p.min + Math.random() * (p.max - p.min)) * 1000);
  }
  geoing = false; $('#xSave').disabled = false; keep();
  const left = need.filter(c => !state.geo[c.key]).length;
  show(); say(before + (left ? ` 주소를 확인하지 못한 곳이 ${left}곳 있습니다${error ? `(${error})` : ''}.` : ' 주소도 모두 확인했습니다.'));
}

// ---------- 엑셀 ----------
const dongNames = () => [...document.querySelectorAll('#dongs :checked')].map(e => e.parentNode.textContent);
const where = () => { const o = options(), g = $('#sigungu').selectedOptions[0]; return `${o.sido || '전체 지역'}${g?.value ? ' ' + g.text : ''}${o.dongs.length ? ' ' + dongNames().join(', ') : ''}`; };
$('#xSave').onclick = async () => {
  const pick = $('#xWhat').value, list = pick === 'gaps' ? rep.gaps : pick === 'mine' ? rep.all.filter(a => a.rank !== null) : rep.all;
  let rows = list.map(a => ({ ...a, address: C.address(state, a) }));
  const near = $('#near').checked;
  if (near) rows = C.route(rows);
  const num = t => (/^\d+(\.\d+)?$/.test(t) ? Number(t) : t);
  const head = ['순번', '도로명주소', '구주소(지번)', '건물명', '네이버 매물명', '동', '층', '종류', '거래', '가격', '전용면적(㎡)', '전용면적(평)', '올린 업체 수', '업체 이름', '내 순위', '매물 특징', ...(near ? ['앞 물건에서 직선거리(m)'] : []), '네이버 매물번호', '네이버 주소', '현장 메모'];
  const sheet = { name: '물건', head, widths: [6, 38, 38, 22, 20, 9, 9, 13, 8, 16, 11, 11, 11, 34, 10, 44, ...(near ? [13] : []), 14, 44, 30],
    rows: rows.map((a, i) => [i + 1, C.road(state, a), a.address, C.building(state, a), a.name, a.dong, a.floor, a.type, a.trade, a.prices.join(', '), num(a.area), C.pyeong(a.area), a.brokers + (a.rank === null ? 0 : 1), a.names.join(', '), a.rank === null ? '없음' : C.rankText(a), (a.features || [a.feature]).filter(Boolean).join('\n'), ...(near ? [a.move] : []), a.no, C.link(a.no), '']) };
  try { const t = await Gate.excel({ what: `${$('#xWhat').selectedOptions[0].text} · ${where()}`, file: `매물_${where().replace(/[\\/:*?"<>|, ]+/g, '_')}`, sheet }); if (t) say(t); }
  catch (e) { say(`엑셀을 저장하지 못했습니다: ${e.message}`); }
};

// ---------- 메일 ----------
async function send() {
  const m = C.mail(rep, `${where()} · ${options().trades.join(', ')}`, new Date().toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' }));
  if (!LIVE) { $('#mailSubject').textContent = m.subject; $('#mailBody').innerHTML = m.html.replace(/<a href="[^"]*">([^<]*)<\/a>/g, '$1'); return $('#mailView').showModal(); }
  $('#send').disabled = true; say('메일을 보내는 중입니다.');
  const r = await Gate.call('mail', m);
  say(r.ok ? '메일을 보냈습니다.' : `메일을 보내지 못했습니다. ${r.error}.`);
  $('#send').disabled = false;
}
$('#send').onclick = send;
$('#mailX').onclick = () => $('#mailView').close();


// ---------- 시작 ----------
function useDemo() { state = C.merge(C.empty(), RANK_DEMO.batch); Object.assign(state.geo, RANK_DEMO.geo); own = RANK_DEMO.own; show(); }
$('#out').onclick = Gate.logout;
(async () => {
  fillSigungu();
  if (!LIVE) await Gate.demo();
  const me = await Gate.ensure();
  $('#who').textContent = me.name + (me.waiting ? ` · 승인 요청 ${me.waiting}건` : '');
  $('#main').hidden = false; Fonts.who(me.code);
  if (me.rankSee === false) $('#form').insertAdjacentHTML('beforeend', '<p class="help">이 직원 코드는 결과 보기가 꺼져 있습니다. 읽은 결과는 관리자에게만 보입니다.</p>');
  if (me.rankRun === false) { $('#main').innerHTML = '<p>관리자가 순위체크를 꺼 둔 직원 코드입니다. 필요하면 관리자에게 직원관리에서 켜 달라고 하세요.</p>'; return; }
  if (!LIVE) { $('#demoNote').hidden = false; $('#out').hidden = true; $('#start').textContent = '예시 매물 읽기'; $('#send').textContent = '메일 미리보기'; useSettings(RANK_DEMO.settings); return useDemo(); }
  useSettings((await Gate.get('settings')) || {});
  const old = await chrome.storage.session.get(['state', 'own', 'reading']);
  if (old.state) { state = { ...C.empty(), ...old.state }; own = old.own || null; }
  if (old.reading) { reading = true; $('#stop').hidden = false; say('읽는 중입니다. 목록을 끝까지 읽으면 자동으로 마칩니다.'); }
  show();
})();
