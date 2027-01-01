const $ = s => document.querySelector(s), esc = RankCore.esc, F = Forms, view = $('#view');
const DB = { props: [], clients: [], contracts: [], shop: {}, clauses: [], calls: [], books: {} };
const say = t => { const m = $('#msg'); m.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => { m.textContent = ''; }, 6000); };
// biz_books에는 손익과 함께 통화·고객을 서버와 맞춘 자리(calls, clients)도 들어 있다. 손익을 저장할 때 옛 자리로 되돌리지 않는다
const booksNow = async () => { const { calls, clients } = (await Gate.get('biz_books')) || {}; return { ...DB.books, calls, clients }; };
const persist = async k => { await Gate.set('biz_' + k, k === 'books' && Gate.LIVE ? await booksNow() : DB[k]); if (k === 'shop') Look.title(DB.shop.brand); if (['calls', 'clients'].includes(k)) { CallUI.count(); Team.soon(); } if (k === 'contracts') { WorkUI.sync().catch(() => {}); Deals.soon(); Firm.soon(); } if (k === 'props') Share.soon(); if (k !== 'calls' && Gate.me?.consent) await Gate.set('copyDirty', Date.now()); };
const office1 = () => ({ ...DB.shop, hosted: !!Gate.me?.consent }); // 서버에 사본을 두면 동의서에도 알린다
/* 서버에 둘 사본. 지도에서 다시 받을 수 있는 원본은 빼고 상세 설명만 넣는다.
   저장한 특약과 네이버에서 읽은 매물은 그 내용까지 동의했을 때만 shop.extra에 넣는다. 서버는 shop을 그대로 보관하므로 서버 파일을 바꾸지 않아도 된다 */
const pushCopy = () => Gate.pushCopy(async () => ({ clients: DB.clients, contracts: DB.contracts, shop: await Gate.get('consentMore') ? { ...DB.shop, extra: { clauses: DB.clauses, rank: (await Gate.get('biz_rank')) || null } } : DB.shop, props: DB.props.map(({ map, ...p }) => (map?.desc ? { ...p, desc: map.desc } : p)) })).catch(() => {});
const byId = (k, id) => DB[k].find(x => x.id === id) || (k === 'contracts' ? Firm.get(id) : undefined);
// 볼 수 있는 계약과 고칠 수 있는 계약. 직원은 관리자가 고른 범위만 본다
let wideView = true;
const dealsSeen = () => (Deals.wide() ? [...DB.contracts, ...Firm.list()].filter(c => wideView || Deals.own(c) || Firm.of(c.id) === Gate.me.code) : DB.contracts.filter(Deals.own)), dealsMine = () => dealsSeen().filter(Deals.edits);
const writer = c => Firm.who(c.id) || People.find(p => p.code === c.staff)?.name || c.by || c.staff || '';
const today = () => new Date().toLocaleDateString('sv');
const TRADES = ['매매', '전세', '월세'];
let People = []; // 담당 직원 고르기. 관리자 화면을 한 번 열면 채워진다
let tab = 'props', find = '', state = '', order = '', favs = '', pyb = '', cal = '', calId = '';

// ---------- 입력 항목: [이름, 글, 종류, 도움말] ----------
// 다섯째 값 [칸, 값]: 그 칸이 그 값일 때만 보인다
const CORP = (k, s) => [[`${k}who`, '개인·법인', ['개인', '법인']], [`${k}ceo`, '대표자 성명', '', '', [`${k}who`, '법인']], [`${k}corp`, '법인등록번호', '', '', [`${k}who`, '법인']], [`${k}biz`, '사업자등록번호', '', '', [`${k}who`, '법인']]];
const PROP = [['상태와 금액', [['state', '상태', ['광고중', '계약중', '거래완료', '보류', '광고종료']], ['src', '출처', ['직접 등록', ...MapSync.SITES]], ['type', '물건종류', RankCore.TYPES], ['trade', '거래구분', TRADES], ['price', '매매가 / 보증금(원)', 'won'], ['rent', '월세(원)', 'won'], ['fee', '관리비(원)', 'won']]],
  ['위치', [['addr', '소재지 (지번까지)', 'must wide find'], ['road', '도로명주소', 'wide'], ['name', '건물·단지 이름'], ['dong', '동'], ['ho', '호'], ['floor/0', '해당층'], ['floor/1', '전체층']]],
  ['계약서에 들어갈 내용', [['area', '전용면적(㎡)'], ['land', '토지 면적(㎡)'], ['right', '대지권 비율'], ['jimok', '지목'], ['struct', '건물 구조'], ['use', '건물 용도']]],
  ['의뢰인과 메모', [['owner', '매도인·임대인 (소유자명)'], ['phone', '매도인·임대인 전화'], ['keeper', '관리인'], ['keeperTel', '관리인 전화'], ['naver', '네이버 매물번호'], ['memo', '메모', 'area']]]];
// 등록·수정 창에서 바로 적는 의뢰 내용. 저장하면 시각과 적은 사람이 붙은 의뢰 기록이 된다
const PROP1 = () => [...PROP.slice(0, -1), ['의뢰인과 메모', [...PROP.at(-1)[1], ['ask', '의뢰 내용 (저장하면 시각과 적은 사람이 함께 남습니다)', 'area']]]];
const CLIENT = [['고객', [['name', '이름 (법인은 법인 이름)', 'must'], ['phone', '전화', 'must'], ['kind', '구분', ['매수', '임차', '매도', '임대']], ['state', '고객등급', ['상담중', '답사', '계약완료', '타사계약', '보류']], ...CORP(''), ['birth', '생년월일', '', '', ['who', '개인']], ['rrn', '주민등록번호 확인', 'rrn', '', ['who', '개인']], ['agreed', '개인정보 동의서를 받은 날', 'date'], ['addr', '주소', 'wide']]],
  ['찾는 조건', [['type', '물건종류', ['', ...RankCore.TYPES]], ['area', '희망 지역'], ['budget', '예산'], ['pyMin', '면적 최소(평)', 'num'], ['pyMax', '면적 최대(평)', 'num'], ['next', '다음 연락일 (그날 아침 9시에 알람)', 'date'], ['nextAt', '통화 시각 (고르면 30분 전에도 알람)', 'time'], ['memo', '상담 내용', 'area']]]];
const who = (k, s) => { const g = [`${k}.by`, '대리인'], [kind, ...corp] = CORP(`${k}.`); return [`${s}`, [kind, [`${k}.name`, '성명 (법인은 법인 이름)'], [`${k}.birth`, '생년월일', '', '', [`${k}.who`, '개인']], [`${k}.rrn`, '주민등록번호 확인', 'rrn', '', [`${k}.who`, '개인']], ...corp, [`${k}.phone`, '전화'], [`${k}.addr`, '주소 (법인은 본점 소재지)', 'wide'], [`${k}.by`, '계약하러 오는 사람', ['본인', '대리인']],
  [`${k}.agent.name`, '대리인 성명', '', '', g], [`${k}.agent.birth`, '대리인 생년월일', '', '', g], [`${k}.agent.rrn`, '대리인 주민등록번호 확인', 'rrn', '', g], [`${k}.agent.phone`, '대리인 전화', '', '', g], [`${k}.agent.rel`, '위임인과의 관계', '', '', g], [`${k}.agent.date`, '위임한 날', 'date', '', g], [`${k}.agent.addr`, '대리인 주소', 'wide', '', g], [`${k}.agent.power`, '위임하는 내용 (비우면 기본 문구가 들어갑니다)', 'area', '', g]]]; };
// 사진으로 올린 계약은 계약서를 새로 만들지 않으므로 목록에 필요한 칸만 둔다
const scanFields = c => [['사진 계약서', [['prop.addr', '소재지'], ['prop.name', '건물·단지 이름'], ['prop.dong', '동'], ['prop.ho', '호'], ['trade', '거래', TRADES], ['date', '계약일', 'date'], ['state', '상태', ['작성중', '계약완료', '잔금완료', '해제']], ['price', '매매가·보증금(원)', 'won'], ['rent', '월세(원)', 'won'], ['mid', '중도금(원)', 'won'], ['midDate', '중도금 지급일', 'date'], ['restDate', '잔금 지급일', 'date'], ['end', '끝나는 날', 'date'], ['a.name', '매도인·임대인'], ['a.phone', '매도인·임대인 전화'], ['b.name', '매수인·임차인'], ['b.phone', '매수인·임차인 전화'], ['agents.0.name', '계약한 중개업소'], ...(People.length > 1 ? [['staff', '담당 직원', [['', '작성한 사람'], ...People.map(p => [p.code, `${p.name} (${p.code})`])]]] : [])]]];
const contractFields = c => { const [A, B] = F.sides(c), rent = c.trade !== '매매'; return [
  ['계약 내용', [['date', '계약일', 'date'], ['state', '상태', ['작성중', '계약완료', '잔금완료', '해제']], ['price', rent ? '보증금(원)' : '매매대금(원)', 'won'], ['down', '계약금(원)', 'won'], ['mid', '중도금(원)', 'won'], ['midDate', '중도금 지급일', 'date'], ['rest', '잔금(원)', 'won', '비우면 자동으로 계산합니다'], ['restDate', '잔금 지급일', 'date'],
    ...(c.trade === '월세' ? [['rent', '월세(원)', 'won'], ['rentDay', '월세 내는 날(일)'], ['vat', '월세 부가가치세', ['해당 없음', '별도', '포함']]] : []), ...(rent ? [['start', '인도일(시작일)', 'date'], ['end', '끝나는 날', 'date'], ['fee', '관리비(원)', 'won'], ['feeNote', '관리비에 포함된 항목']] : [['start', '부동산 인도일', 'date']]),
    ['brokerFee', '중개보수(원, 한쪽)', 'won'], ['brokerVat', '중개보수 부가가치세', ['별도', '포함']], ['income', '우리 사무소 매출(원)', 'won', '비우면 한쪽 중개보수에 공동중개는 1, 단독중개는 2를 곱합니다'], ...(People.length > 1 ? [['staff', '담당 직원', [['', '작성한 사람'], ...People.map(p => [p.code, `${p.name} (${p.code})`])]]] : []), ['special', '특약사항', 'area']]],
  ...crowd(c, 'a', A), ...crowd(c, 'b', B),
  ...(c.agents || []).map((x, i) => [`공동중개 사무소 ${i + 1}`, OFFICE(`agents.${i}.`), { rem: `agents.${i}`, ...(i === c.agents.length - 1 ? { add: [ADD_AGENT] } : {}) }]), ...(c.agents?.length ? [] : [['공동중개', [], { note: '다른 사무소와 함께 중개하면 추가하세요. 첫 사무소는 양식에, 둘째부터는 별지에 들어갑니다.', add: [ADD_AGENT] }]])]; };
const ADD_AGENT = ['agents', '공동중개 사무소 추가', 5];
// 당사자 한 명과 공동명의로 더한 사람들
const crowd = (c, k, s) => { const more = c[k + k] || [], add = { add: [[k + k, `${s} 추가 (공동명의)`, 9]] }, g = [who(k, more.length ? `${s} 1` : s), ...more.map((x, i) => [...who(`${k + k}.${i}`, `${s} ${i + 2}`), { rem: `${k + k}.${i}` }])], last = g.at(-1); last[2] = { ...last[2], ...add }; return g; };
const OFFICE = k => [[`${k}name`, '사무소 명칭'], [`${k}owner`, '대표 공인중개사'], [`${k}reg`, '개설등록번호'], [`${k}tel`, '전화'], [`${k}sub`, '소속공인중개사'], [`${k}addr`, '사무소 소재지', 'wide']];
const SHOP = [['프로그램 제목', [['brand', '제목에 넣을 상호 (예: 제니)']]], ['사무소 정보 (계약서와 보고서에 들어갑니다)', OFFICE('')], ['보고서 반복문구 (보고서에서 체크하면 들어갑니다. 각각 500자까지)', [['rep1', '앞 문구 (매물에 앞 문구가 없을 때 씁니다)', 'area'], ['rep2', '마지막 반복문구', 'area']]]];
// 양식에 직접 적어 둔 공동중개 사무소가 있으면 그 내용으로 시작한다
const fromDeed = c => Object.fromEntries(['name', 'owner', 'reg', 'tel', 'sub', 'addr'].map(k => [k, c.deed?.[`p${k[0].toUpperCase()}${k.slice(1)}`]?.[0] || '']));
/* 주민등록번호 확인 칸: 결과를 바로 보여 주고 생년월일을 채운다. 번호는 저장하지 않고 IDS에만 두어, 이 화면을 닫거나 새로고침할 때까지 계약서 출력에 쓴다 */
const IDS = new Map();
function checkId(el, typed) {
  const v = el.value.trim(), out = el.nextElementSibling, r = F.rrn(v), birth = el.form.querySelector(`[name="${el.name.replace(/rrn$/, 'birth')}"]`), b = birth?.value.trim();
  if (typed && r.ok && !b) birth.value = r.birth;
  out.className = !v ? '' : r.ok && r.sure && (!b || b === r.birth) ? 'good' : 'warn';
  out.textContent = !v ? '번호는 저장하지 않습니다' : r.ok && b && b !== r.birth ? `생년월일 칸(${b})과 다릅니다. 번호의 생년월일은 ${r.birth}입니다` : r.msg;
}
/* 자주 쓰는 특약. 20개까지 이름을 붙여 저장한다 */
const Clauses = {
  MAX: 20,
  draw(box) {
    const at = box.querySelector('.clauses'); if (!at) return;
    at.innerHTML = `<details${at.dataset.open ? ' open' : ''}><summary>저장한 특약 ${DB.clauses.length} / ${this.MAX}</summary>${DB.clauses.map(x => `<div class="cl"><p><b>${esc(x.name)}</b><small>${esc(x.text)}</small></p><button type="button" data-cl="use" data-id="${x.id}">넣기</button><button type="button" data-cl="del" data-id="${x.id}">지우기</button></div>`).join('') || '<p class="help">아직 저장한 특약이 없습니다.</p>'}<div class="cl"><input aria-label="특약 이름" placeholder="특약 이름 (비우면 첫 줄)" maxlength="40"><button type="button" data-cl="save">위에 적은 특약 저장</button></div></details>`;
    at.firstChild.ontoggle = e => { at.dataset.open = e.target.open ? 1 : ''; };
  },
  async act(b, box) {
    const area = box.querySelector('[name=special]'), x = DB.clauses.find(c => c.id === b.dataset.id);
    if (b.dataset.cl === 'use') { area.value = [area.value.trimEnd(), x.text].filter(Boolean).join('\n'); return say('특약사항에 넣었습니다.'); }
    if (b.dataset.cl === 'del') { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '정말 지우기'; return; } DB.clauses = DB.clauses.filter(c => c !== x); } else {
      const text = area.value.trim(), name = b.previousElementSibling.value.trim() || text.split('\n')[0].slice(0, 40), old = DB.clauses.find(c => c.name === name);
      if (!text) return say('먼저 특약사항을 적어 주세요.');
      if (old) old.text = text; else if (DB.clauses.length >= this.MAX) return say(`특약은 ${this.MAX}개까지 저장할 수 있습니다. 쓰지 않는 것을 지워 주세요.`); else DB.clauses.push({ id: Gate.id(), name, text });
      say(old ? '같은 이름의 특약을 바꿨습니다.' : '특약을 저장했습니다.');
    }
    await persist('clauses'); this.draw(box);
  },
};
/* 확정일자. 계약마다 20건까지. 선순위 임차인 것은 확인·설명서의 ‘실제 권리관계’에 이름 없이 적는다 */
const fixedFields = c => [...(c.fixed || []).map((x, i) => [`확정일자 ${i + 1}`, [[`fixed.${i}.kind`, '구분', ['이 계약', '선순위 임차인']], [`fixed.${i}.room`, '호실·임차 부분'], [`fixed.${i}.name`, '임차인'], [`fixed.${i}.date`, '확정일자', 'date'], [`fixed.${i}.no`, '확정일자 번호'], [`fixed.${i}.org`, '받은 곳 (주민센터, 등기소 등)'], [`fixed.${i}.moved`, '전입신고일', 'date'], [`fixed.${i}.price`, '보증금(원)', 'won'], [`fixed.${i}.rent`, '월세(원)', 'won'], [`fixed.${i}.memo`, '메모', 'wide']], { rem: `fixed.${i}` }]), ['추가', [], { note: `${(c.fixed || []).length} / 20건`, add: [['fixed', '확정일자 추가', 20]] }]];
function fixedText(list) {
  const f = list.filter(x => x.kind === '선순위 임차인'), sum = f.reduce((s, x) => s + F.n(x.price), 0), won = v => `${comma(v)}원`;
  return f.length ? [`선순위 임차인 확정일자 ${f.length}건, 보증금 합계 ${sum ? won(sum) : '0원'}`, ...f.map((x, i) => `${i + 1}) ${[x.room, x.date && `확정일자 ${x.date}`, x.moved && `전입 ${x.moved}`, F.n(x.price) && `보증금 ${won(x.price)}`, F.n(x.rent) && `월세 ${won(x.rent)}`].filter(Boolean).join(', ')}`)].join('\n') : '';
}
async function fixedDates(x) {
  const r = await edit('확정일자', fixedFields, { trade: x.trade, fixed: x.fixed?.length ? x.fixed : [{ price: x.trade === '매매' ? '' : x.price, rent: x.rent }] }, `<p>${esc(F.full(x.prop))} · ‘선순위 임차인’으로 적은 것은 확인·설명서의 ‘실제 권리관계’ 칸에 이름을 빼고 들어갑니다.</p>`);
  if (!r) return;
  x.fixed = r.fixed.filter(f => Object.entries(f).some(([k, v]) => v && k !== 'kind' && (f.kind === '선순위 임차인' || !['price', 'rent'].includes(k))));
  const text = fixedText(x.fixed), { v } = Sheets.base(x, x.prop, DB.shop, 'explain'), now = Sheets.merge(v, x.sheet).real || '', real = x.fixedText && now.includes(x.fixedText) ? now.replace(x.fixedText, () => text).trim() : [now, text].filter(Boolean).join('\n');
  x.fixedText = text; (x.sheet ||= {}).real = [real, v.real || '']; if (real === (v.real || '')) delete x.sheet.real;
  await persist('contracts'); draw(); say(`확정일자 ${x.fixed.length}건을 저장했습니다.`);
}

// ‘floor/0’, ‘floor/1’은 ‘9/12’처럼 한 칸에 적는 해당층과 전체층이다. 지도와 다른 PC의 예전 프로그램이 이 모양을 쓴다
const at = (o, k) => { const [n, i] = k.split('/'), v = n.split('.').reduce((x, p) => x?.[p], o) ?? ''; return i === undefined ? v : (String(v).split('/')[i] || '').trim(); };
const put = (o, k, v) => {
  const [n, i] = k.split('/'); if (i !== undefined) { const f = [at(o, n + '/0'), at(o, n + '/1')]; f[i] = String(v).replace(/\s*층$/, ''); k = n; v = f[1] ? f.join('/') : f[0]; }
  const p = k.split('.'), l = p.pop(); p.reduce((x, q) => (x[q] ||= {}), o)[l] = v;
};
// 계약서 권한: 관리자가 직원마다 고른다. 예전 서버는 이 값을 주지 않으므로 그때는 막지 않는다
const canDeal = () => Gate.me?.paper !== false, NODEAL = '계약서 권한이 없습니다. 관리자에게 ‘직원관리’에서 계약서 권한을 켜 달라고 하세요';
const canDel = () => !Gate.me?.noDel, dropBtn = id => (canDel() ? btn('del', id, '삭제') : '');
const comma = v => (F.n(v) ? F.n(v).toLocaleString('ko-KR') : '');
const field = (f, o) => (f[4] ? field1(f, o).replace('<label', `<label data-if="${f[4][0]}" data-is="${f[4][1]}"`) : field1(f, o));
function field1([k, label, kind = '', help = ''], o) {
  const v = at(o, k), w = String(kind);
  if (Array.isArray(kind)) return `<label>${label}<select name="${k}">${kind.map(x => (Array.isArray(x) ? x : [x, x || '상관없음'])).map(([x, t]) => `<option value="${esc(x)}"${x === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  if (w === 'area') return `<label class="wide">${label}<textarea name="${k}" rows="4">${esc(v)}</textarea></label>${k === 'special' ? '<div class="wide clauses"></div>' : ''}`;
  if (w === 'num') return `<label>${label}<input name="${k}" type="number" min="0" step="any" value="${esc(v)}"></label>`;
  if (w === 'rrn') return `<label>${label}<input name="${k}" data-secret inputmode="numeric" maxlength="14" autocomplete="off" value="${esc(v)}"><small role="status">번호는 저장하지 않습니다</small></label>`;
  const won = w === 'won';
  return `<label${w.includes('wide') ? ' class="wide"' : ''}>${label}<input name="${k}" ${w === 'date' || w === 'time' ? `type="${w}"` : won ? 'inputmode="numeric" data-won' : ''} value="${esc(won ? comma(v) : v)}"${w.includes('must') ? ' required' : ''} autocomplete="off">${won ? `<small>${F.n(v) ? F.han(v) + '원' : help}</small>` : ''}</label>${w.includes('find') ? '<p class="wide find"><button type="button" data-addr>소재지 검색</button></p>' : ''}`;
}
// 입력 창. 저장하면 고친 값을, 닫으면 null을 준다.
const edit = (title, groups, o, extra = '') => new Promise(done => {
  // groups가 함수면 항목을 더하고 뺄 수 있다: [제목, 항목, { rem: 뺄 자리, add: [[이름, 글, 최대]] }]
  const box = $('#edit'), c = structuredClone(o), list = () => (typeof groups === 'function' ? groups(c) : groups);
  const body = () => list().map(([h, f, m = {}]) => `<h3>${esc(h)}${m.rem ? ` <button type="button" class="rem" data-rem="${m.rem}">빼기</button>` : ''}</h3>${m.note ? `<p class="help">${esc(m.note)}</p>` : ''}${f.length ? `<div class="grid">${f.map(x => field(x, c)).join('')}</div>` : ''}${(m.add || []).map(([k, t]) => `<p><button type="button" data-add="${k}">${esc(t)}</button></p>`).join('')}`).join('');
  box.innerHTML = `<form><h2>${esc(title)}</h2>${extra}<div id="groups">${body()}</div><div class="acts"><button class="main">저장</button><button type="button" class="no">닫기</button></div></form>`;
  const end = v => { box.oncancel = box.onclick = box.oninput = box.onchange = null; box.close(); done(v); };
  const collect = () => { for (const i of box.querySelectorAll('[name]')) put(c, i.name, 'won' in i.dataset ? F.n(i.value) || '' : i.value.trim()); };
  const again = () => { $('#groups').innerHTML = body(); sift(); Clauses.draw(box); box.querySelectorAll('[data-secret]').forEach(checkId); };
  box.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if ('addr' in b.dataset) { findAddr(r => { const f = n => box.querySelector(`[name="${n}"]`), set = (n, v) => { if (f(n) && v) f(n).value = v; }; set('addr', r.jibun || r.road); set('road', r.road); set('name', r.name); }); return; }
    if (b.dataset.add) {
      const k = b.dataset.add, max = list().flatMap(g => g[2]?.add || []).find(x => x[0] === k)[2]; collect();
      if ((c[k] || []).length >= max) return say(`${max}개까지 넣을 수 있습니다.`);
      (c[k] ||= []).push(k === 'agents' && !c.agents.length ? fromDeed(c) : {}); again(); const x = box.querySelector(`[name^="${k}.${c[k].length - 1}."]`); x?.closest('.grid').previousElementSibling.scrollIntoView({ block: 'start' }); x?.focus({ preventScroll: true });
    } else if (b.dataset.rem) { collect(); const [k, i] = b.dataset.rem.split('.'); c[k].splice(i, 1); again(); } else if (b.dataset.cl) Clauses.act(b, box);
  };
  const sift = () => box.querySelectorAll('[data-if]').forEach(l => { l.hidden = box.querySelector(`[name="${l.dataset.if}"]`).value !== l.dataset.is; });
  box.onchange = sift; sift(); Clauses.draw(box); box.querySelectorAll('[data-secret]').forEach(checkId);
  box.querySelector('.no').onclick = () => end(null);
  box.oncancel = e => { e.preventDefault(); end(null); };
  box.oninput = e => { if ('secret' in e.target.dataset) checkId(e.target, true); if ('won' in e.target.dataset) { e.target.value = comma(e.target.value); e.target.nextElementSibling.textContent = F.n(e.target.value) ? F.han(e.target.value) + '원' : ''; } };
  box.querySelector('form').onsubmit = e => { e.preventDefault(); collect(); edit.ids = {};
    for (const i of box.querySelectorAll('[data-secret]')) { // 주민등록번호는 저장할 자료에서 뺀다
      const r = F.rrn(i.value), k = i.name.split('.'), l = k.pop(); delete k.reduce((x, q) => x?.[q], c)?.[l];
      if (!i.value.trim() || i.closest('label').hidden) continue;
      if (!r.ok) { i.focus(); return; } edit.ids[i.name] = r.text;
    }
    end(c); };
  box.showModal(); box.scrollTop = 0;
});
const i0 = c => !c.staff && !byId('contracts', c.id); // 새 계약의 담당은 만든 사람
async function saveRow(k, old, groups, title, extra) {
  const photo = k === 'props', wait = edit(title, groups, old, extra + (photo ? Photos.box(old) : '')); if (photo) Photos.bind();
  let c = await wait;
  if (!c) return null;
  const said = String(c.ask || '').trim(); delete c.ask;
  if (photo) { try { const l = await Photos.done(); if (l.length || c.photos) c.photos = l; } catch (e) { say(`사진을 저장하지 못했습니다: ${e.message}`); return null; } }
  if (k === 'contracts' && old?.id) { const cur = byId(k, old.id); if (cur) c = Share.rebase(c, old, cur); } // 휴대폰에서 고친 칸을 덮지 않는다
  if (k === 'props' && Share.on && old?.id) { const cur = byId(k, old.id); if (!cur) { draw(); say('그사이 다른 직원이 삭제한 물건이라 저장하지 않았습니다.'); return null; } c = Share.rebase(c, old, cur); }
  if (Team.on && k === 'clients' && old?.id) { const cur = byId(k, old.id); if (!cur) { draw(); say('그사이 다른 직원이 삭제한 고객이라 저장하지 않았습니다.'); return null; } c = Share.rebase(c, old, cur); }
  if (k === 'clients') { if (old?.id) Calls.noted(old, c, CLIENT.flatMap(g => g[1]).map(([a, b]) => [a, b.replace(/ \(.*/, '')]), Gate.me.name); else { c.at = Date.now(); if (!c.staff) Object.assign(c, Team.me()); } Calls.replan(old?.id ? old : null, c); }
  if (said) { const [ak, av] = Paper.ask(c, Gate.me.name, c.owner, c.phone, said, Gate.me.code); c[ak] = av; }
  c.id ||= Gate.id(); c.by ||= Gate.me.name; if (k === 'contracts' && i0(c)) c.staff = Gate.me.code; c.edited = today();
  const i = DB[k].findIndex(x => x.id === c.id);
  if (i < 0) { if (k !== 'contracts' || !Firm.put(c)) DB[k].unshift(c); } else DB[k][i] = c;
  await persist(k); draw(); say('저장했습니다.');
  if (photo) { Photos.forget((old?.photos || []).filter(x => !c.photos?.includes(x))); Photos.sync(); }
  return c;
}
async function remove(k, id, what, warn = '') {
  if (!canDel()) return say('관리자가 이 직원 코드의 삭제를 막아 두었습니다.');
  const ok = await Gate.form(`<h2>삭제할까요?</h2><p>${esc(what)}</p><p>${warn}삭제하면 되돌릴 수 없습니다.</p>`, async () => ({ ok: true }), true);
  if (!ok) return;
  if (k === 'props') { const p = byId(k, id); await Share.gone([id]); Photos.forget(p?.photos || []); if (p?.map?.no && !p.map.gone) { MAP.st.drop = [...new Set([...(MAP.st.drop || []), p.map.no])]; await saveMap(); } }
  if (k === 'contracts') { if (Firm.get(id) || !Deals.own(byId(k, id))) await Firm.drop(id); await Deals.gone(id); }
  if (['calls', 'clients'].includes(k)) { const done = await Team.drop(k, id); draw(); return done ? say('삭제했습니다.') : undefined; }
  DB[k] = DB[k].filter(x => x.id !== id); await persist(k); draw(); say('삭제했습니다.');
}

// ---------- 목록 ----------
const price = p => (p.trade === '월세' ? `${short(p.price) || 0} / ${short(p.rent) || 0}` : short(p.price));
const short = v => { const m = F.n(v) / 10000, u = Math.floor(m / 10000), r = Math.round(m % 10000); return !m ? '' : `${u ? u + '억' : ''}${r ? `${u ? ' ' : ''}${r.toLocaleString('ko-KR')}만` : ''}` || `${F.n(v).toLocaleString('ko-KR')}원`; };
const match = o => !find || JSON.stringify(o).toLowerCase().includes(find.toLowerCase());
const th = (k, t) => { const d = order.slice(0, -1) === k && { '+': ['ascending', '▲'], '-': ['descending', '▼'] }[order.slice(-1)]; return `<th scope="col"${d ? ` aria-sort="${d[0]}"` : ''}><button type="button" data-act="sort" data-k="${k}">${t}<span aria-hidden="true">${d ? d[1] : '↕'}</span></button></th>`; };
const table = (head, rows, none) => (rows.length ? `<div class="scroll"><table><thead><tr>${head.map(h => (h.startsWith('<th') ? h : `<th scope="col">${h}</th>`)).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>` : `<p class="empty">${none}</p>`);
const td = v => `<td>${esc(v)}</td>`, btn = (act, id, t) => `<button type="button" data-act="${act}" data-id="${id}">${t}</button>`;
const PY = 3.305785, py = m2 => (Number(m2) > 0 ? `${m2}㎡ (${Math.round(m2 / PY)}평)` : esc(m2));
const want = c => (c.pyMin || c.pyMax ? (c.pyMin && c.pyMax ? `${c.pyMin}~${c.pyMax}평` : c.pyMin ? `${c.pyMin}평 이상` : `${c.pyMax}평 이하`) : '');
const bar = (states, add, more = '', all = '모든 상태') => `<div class="bar"><input type="search" id="find" placeholder="이름, 주소, 전화로 찾기" aria-label="찾기" value="${esc(find)}"><select id="stateBox" aria-label="상태"><option value="">${all}</option>${states.map(s => `<option${s === state ? ' selected' : ''}>${s}</option>`).join('')}</select>${more}<button type="button" class="main" data-act="add">${add}</button></div><div id="list"></div>`;
const shown = k => (k === 'contracts' ? dealsSeen() : DB[k]).filter(x => match(x) && (k !== 'props' || (Paper.picked(x, favs, Gate.me.code) && (!pyb || Atlas.band(x) === pyb))) && (k !== 'clients' || CallUI.ofWho(x)) && (state ? x.state === state : k !== 'props' || x.state !== '광고종료'));
// 제목줄을 눌러 고른 순서. 금액은 매매가나 보증금, 같으면 월세로 견준다. 값이 없는 물건은 맨 뒤
const HEAD = { addr: p => [F.full(p)], src: p => [p.src || '직접 등록'], kind: p => [p.type || '', p.trade || ''], money: p => [F.n(p.price) || F.n(p.rent) ? F.n(p.price) || 0 : null, F.n(p.rent) || 0] };
function ordered() {
  const l = shown('props'), of = HEAD[order.slice(0, -1)]; if (!of) return Work.arrange(l, order);
  const dir = order.endsWith('-') ? -1 : 1, none = v => v === null || v === '';
  return l.map(p => [of(p), p]).sort(([a], [b]) => { if (none(a[0]) || none(b[0])) return none(a[0]) - none(b[0]); for (let i = 0; i < a.length; i++) { const c = typeof a[i] === 'number' ? a[i] - b[i] : a[i].localeCompare(b[i], 'ko', { numeric: true }); if (c) return c * dir; } return 0; }).map(x => x[1]);
}
const V = {
  props: { top: () => Share.html() + Photos.state() + `<p id="getNote" class="help" role="status"${MAP.busy || Feed.warn() ? '' : ' hidden'}>${esc(MAP.busy || Feed.warn())}</p>` + bar(PROP[0][1][0][2], '물건 등록', `<button type="button" data-act="naver" title="네이버 매물번호로 보고서">N보고서</button><select id="orderBox" aria-label="순서">${Work.ORDERS.map(([k, t]) => `<option value="${k}"${k === order ? ' selected' : ''}>${t}</option>`).join('')}<option value="head" hidden>제목줄 순서</option></select><select id="pyBox" aria-label="전용평">${Atlas.bandOpts(DB.props, pyb).replace('모든 전용평', '전용평')}</select>` + favBox() + '<label class="inline" title="엑셀을 번지순으로 저장"><input type="checkbox" id="near" checked> 번지순</label><button type="button" data-act="excel">엑셀 저장</button>' + (Gate.me.admin ? `<button type="button" data-act="getMine"><span class="lo">매물 </span>가져오기</button>` : '') + (Gate.me.wipe ? '<button type="button" data-act="wipe"><span class="lo">물건 </span>전체 삭제</button>' : ''), '광고종료 빼고'),
    list: () => table(['사진', th('addr', '소재지'), th('src', '출처'), th('kind', '종류·거래'), th('money', '금액'), th('area', '면적'), '의뢰인', '상태', '할 일'], ordered().map(p => `<tr class="pr" data-tone="${Atlas.kind(p)}" data-row="${esc(p.id)}"><td>${pic(p)}</td><td class="ad"><b>${esc(F.full(p))}</b>${p.title ? `<small>${esc(p.title.slice(0, 60))}</small>` : ''}${p.memo ? `<small>${esc(p.memo.slice(0, 60))}</small>` : ''}${star(p)}</td><td>${esc(p.src || '직접 등록')}${Share.on && p.by ? `<small>${esc(p.by)}</small>` : ''}</td><td><span class="tone">${esc(p.type || '기타')}</span> ${esc(p.trade)}</td><td class="r">${esc(price(p))}</td><td>${py(p.area)}</td><td class="tel">${esc(p.owner)}<small class="tel">${esc(p.phone)}</small>${p.keeper || p.keeperTel ? `<small>관리인 ${esc(p.keeper)}</small><small class="tel">${esc(p.keeperTel)}</small>` : ''}${(a => (a ? `<small>의뢰 ${Paper.stamp(a.at)}</small>` : ''))(Paper.asks(p)[0])}</td>${td(p.state)}<td><div class="row"><button type="button" class="star" data-act="fav" data-id="${esc(p.id)}" aria-pressed="${favOn(p)}" aria-label="즐겨찾기">${favOn(p) ? '★' : '☆'}</button>${btn('view', p.id, '보기')}${canDeal() ? btn('contract', p.id, '계약서') : ''}${btn('report', p.id, '보고서')}<span class="pair">${btn('edit', p.id, '수정')}${dropBtn(p.id)}</span></div></td></tr>`), find || state || order || favs || pyb ? '조건에 맞는 물건이 없습니다.' : '등록한 물건이 없습니다. 물건을 등록하면 바로 계약서를 쓸 수 있습니다.') },
  clients: { top: () => Team.html() + bar(CLIENT[0][1][3][2], '고객 등록', CallUI.whoBox(), '모든 등급'),
    list: () => table(['이름', '구분', '찾는 조건', '다음 연락', '담당', '개인정보 동의', '고객등급', '할 일'], shown('clients').map(c => `<tr><td><b>${esc(c.name)}</b><small>${esc(c.phone)}</small></td>${td(c.kind)}<td>${esc([c.area, c.type, want(c), c.budget].filter(Boolean).join(' · '))}<small>${esc((c.memo || '').slice(0, 60))}</small></td>${td([c.next, c.next && c.nextAt].filter(Boolean).join(' '))}${td(c.who || c.by)}${td(c.agreed || '받지 않음')}<td class="grade" data-g="${esc(c.state)}">${esc(c.state)}</td><td><div class="row">${btn('hand', c.id, '이관')}${btn('story', c.id, '기록')}${btn('privacy', c.id, '동의서')}${btn('edit', c.id, '수정')}${dropBtn(c.id)}</div></td></tr>`), find || state ? '조건에 맞는 고객이 없습니다.' : '등록한 고객이 없습니다.') },
  contracts: { top: () => Deals.html() + bar(['작성중', '계약완료', '잔금완료', '해제'], '계약 작성', `<button type="button" data-act="cal" aria-pressed="${!!cal}">${cal ? '목록으로 보기' : '달력으로 보기'}</button>` + '<button type="button" data-act="scanNew">계약서 사진 올리기</button>' + (Gate.me.paperAll ? `<select id="wideBox" aria-label="볼 계약"><option value="1"${wideView ? ' selected' : ''}>회사 전체 계약</option><option value=""${wideView ? '' : ' selected'}>내 계약만</option></select>` : '') + '<button type="button" data-act="receipt">영수증 쓰기</button><button type="button" data-act="proxy">위임장 쓰기</button>'),
    list: () => (cal ? calendar() : dealTable(shown('contracts'))) },
};
const dealTable = l => table(['계약일', '물건', '거래', '금액', '당사자', '잔금일', '상태', '서류와 할 일'], l.map(c => `<tr class="k" data-tone="${toneOf(c)}"><td class="r">${esc(c.date)}${Gate.me.paperAll ? `<small>${esc(writer(c))}</small>` : ''}</td><td><b>${esc(F.full(c.prop))}</b>${c.scan ? '<small>사진 계약서</small>' : ''}</td><td><span class="tone">${toneOf(c)}</span> ${esc(c.trade)}</td><td class="r">${esc(price(c))}</td><td>${esc(F.names(c, 0))}<small>${esc(F.names(c, 1))}</small>${c.agents?.length ? `<small>공동중개${c.scan && c.agents[0].name ? ` ${esc(c.agents[0].name)}` : ''}</small>` : ''}</td><td>${esc(c.restDate)}${c.midDate ? `<small>중도금 ${esc(c.midDate)}${F.n(c.mid) ? `<br>${short(c.mid)}` : ''}</small>` : ''}</td><td>${esc(c.state)}${c.hope?.amt ? `<small>예상매출 ${comma(c.hope.amt)}원<br>${esc(c.hope.date)}</small>` : ''}</td><td><div class="row">${!Deals.edits(c) ? `${c.scan ? '' : `${btn('paper', c.id, '계약서 보기')}${btn('explain', c.id, '확인설명서 보기')}`}${Scans.ids(c).length && Gate.me.scan ? btn('scans', c.id, Scans.label(c)) : ''}${c[COPY] && Gate.me.admin ? dropBtn(c.id) : ''}<small>${c[COPY] && Gate.me.admin ? '그 직원 PC가 켜지면 고칠 수 있습니다. 삭제는 지금 할 수 있습니다' : '보기만 할 수 있습니다'}</small>` : c.scan ? `${btn('hope', c.id, '매출기재')}${btn('scans', c.id, Scans.label(c))}${btn('edit', c.id, '수정')}${dropBtn(c.id)}` : `${btn('hope', c.id, '매출기재')}${btn('scans', c.id, Scans.label(c))}${btn('paper', c.id, '계약서')}${btn('explain', c.id, '확인설명서')}${btn('fixed', c.id, `확정일자${c.fixed?.length ? ` ${c.fixed.length}` : ''}`)}${btn('receipt', c.id, '영수증')}${btn('agree', c.id, '동의서')}${btn('proxy', c.id, '위임장')}${btn('edit', c.id, '수정')}${dropBtn(c.id)}`}</div></td></tr>`), find || state ? '조건에 맞는 계약이 없습니다.' : '작성한 계약이 없습니다. 물건관리에서 ‘계약서 쓰기’를 눌러도 됩니다.');
// 계약에 물건 종류가 없으면(사진 계약서 등) 같은 소재지의 물건에서 찾는다
const toneOf = c => { const p = c.prop || {}; return Atlas.kind(p.type ? p : DB.props.find(x => x.type && (x.id === p.id || (p.addr && x.addr === p.addr && (x.ho || '') === (p.ho || '')))) || p); };
// 달력: 계약일, 중도금일, 잔금일, 만기를 달마다 보인다. 색은 단계마다 다르다. 누르면 그 계약이 달력 아래에 나온다. 해제한 계약은 계약일만 줄을 그어 둔다
const ymOf = (y, m) => { const d = new Date(y, m, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
function calendar() {
  const [y, m] = cal.split('-').map(Number), first = new Date(y, m - 1, 1).getDay(), days = new Date(y, m, 0).getDate(), l = shown('contracts'), at = {}, iso = v => String(v || '').replace(/\D/g, '').replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3');
  let n = 0; for (const c of l) for (const [k, t] of c.state === '해제' ? [['date', '해제']] : [['date', '계약'], ['midDate', '중도금'], ['restDate', '잔금'], ['end', '만기']]) { const d = iso(c[k]); if (d.startsWith(cal + '-') && !(k === 'end' && c.trade === '매매')) { (at[d] ||= []).push([t, c]); n++; } }
  const name = c => { const p = c.prop || {}; return [p.name || String(p.addr || '').replace(/^\S+\s+(?=\S+[시군구]\s)/, '').replace(/^\S+[시군구]\s+/, ''), p.ho && `${p.ho}호`.replace('호호', '호')].filter(Boolean).join(' ') || '주소 없음'; };
  const cell = d => { const k = `${cal}-${String(d).padStart(2, '0')}`; return `<td${k === today() ? ' class="now" aria-current="date"' : ''}><b class="d">${d}</b>${(at[k] || []).map(([t, c]) => `<button type="button" class="ev${t === '해제' ? ' off' : ''}" data-act="calC" data-id="${esc(c.id)}" data-step="${t}" aria-pressed="${c.id === calId}" title="${esc([t, F.full(c.prop || {}), c.trade, price(c)].filter(Boolean).join(' · '))}"><b>${t}</b> ${esc(name(c))}<small>${esc([toneOf(c) === '기타' ? '' : toneOf(c), c.trade, price(c)].filter(Boolean).join(' '))}</small></button>`).join('')}</td>`; };
  const cells = [...Array(first).fill('<td class="no"></td>'), ...Array.from({ length: days }, (_, i) => cell(i + 1))]; while (cells.length % 7) cells.push('<td class="no"></td>');
  const pick = l.find(c => c.id === calId);
  return `<div class="calBar"><button type="button" data-act="calGo" data-id="${ymOf(y, m - 2)}" aria-label="지난달">‹</button><h2 aria-live="polite">${y}년 ${m}월</h2><button type="button" data-act="calGo" data-id="${ymOf(y, m)}" aria-label="다음 달">›</button><button type="button" data-act="calGo" data-id="${today().slice(0, 7)}">이번 달</button><span>일정 ${n}건</span><span class="calKey">${['계약', '중도금', '잔금', '만기', '해제'].map(t => `<i data-step="${t}">${t}</i>`).join('')}</span></div>
<div class="scroll"><table class="cal"><thead><tr>${['일', '월', '화', '수', '목', '금', '토'].map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: cells.length / 7 }, (_, i) => `<tr>${cells.slice(i * 7, i * 7 + 7).join('')}</tr>`).join('')}</tbody></table></div>
<div id="calOne">${pick ? dealTable([pick]) : `<p class="help">${n ? '일정을 누르면 그 계약이 여기에 나옵니다.' : '이 달에는 계약일, 중도금일, 잔금일, 만기가 없습니다.'}</p>`}</div>`;
}
V.calls = CallUI;
// 지도 보기: 우리 업소의 물건만 넘긴다. 즐겨찾기는 물건관리와 같은 것을 쓴다
const atlas = () => Atlas.open(view, { src: `${SRV || Gate.SERVER}?pins`, live: Gate.LIVE, props: () => DB.props, home: DB.shop.addr, me: Gate.me.code, types: RankCore.TYPES, states: PROP[0][1][0][2], full: F.full, price, esc,
  pic: p => { const l = Photos.srcs(p); return l.length ? Photos.img(l[0], '') : ''; }, open: viewProp, fav: favAsk, say, report: l => manyReport(l), mapOut: b => mapOut(b) });
// 선택한 매물을 한 쪽에 여러 건씩 넣은 보고서
const manyOpt = { esc, say, shop: async () => { const r = (await Gate.get('biz_report')) || {}; return { ...DB.shop, ...Object.fromEntries(Object.entries(r.shop || {}).filter(([, v]) => v)) }; }, set: async () => (await Gate.get('biz_report')) || {}, keep: { get: async () => Gate.get('biz_many'), set: v => Gate.set('biz_many', v) },
  photos: Photos.srcs, grab: Report.grab, map: async p => (Gate.LIVE && Gate.me?.hosted && (p.addr || F.n(p.lat)) ? (await Paper.pin(p, DB.shop.addr, Gate.call)).src : ''), print: true }, manyReport = l => Many.open(l, manyOpt), mapOut = b => Many.map(b, manyOpt);
// 순위체크: 하기는 옆 패널에서, 결과는 여기에서 본다. 서버에 보관하지 않는 업소는 이 PC의 마지막 결과를 보인다
const rankTab = async () => {
  const me = Gate.me, kept = me.hosted && me.consent && me.rankShare !== undefined && await Gate.get('consentMore'); if (tab !== 'rank') return;
  await Ranks.open(view, { me, call: Gate.call, esc, say, head: me.rankRun === false ? '' : '<button type="button" class="main" data-act="workRank">순위체크 하기</button>',
    ...(kept ? {} : { local: async () => { const r = Gate.LIVE ? await Gate.get('biz_rank') : Ranks.demo; return { list: r && (!r.code || r.code === me.code || me.admin) ? [{ ...r, code: r.code || me.code, name: r.code && r.code !== me.code ? r.code : me.name, old: !r.rows.some(x => 'gap' in x) }] : [] }; }, none: me.hosted && Gate.LIVE ? '이 PC에 순위체크 결과가 없습니다. 다른 직원의 결과를 함께 보려면 관리자가 설정에서 서버에 자료를 보관하도록 동의해야 합니다.' : '아직 순위체크 결과가 없습니다.' }) });
};
/* ‘지도 상위노출’은 따로 설치한 세븐플레이스 순위추적 확장에서 연다. 데모에서만 이 안에 보여 준다 */
const PLACE = 'dpelimmihjhijjnkogemhakjjdiogpmd';
async function openPlace() {
  const r = await chrome.runtime.sendMessage(PLACE, { type: 'OPEN' }).catch(() => null); if (tab !== 'place') return;
  view.innerHTML = `<div class="empty placeAsk"><h2>지도 상위노출</h2>${r?.ok ? '<p><b>세븐플레이스 순위추적</b>을 새 탭에서 열었습니다.</p>' : '<p>이 메뉴는 <b>세븐플레이스 순위추적</b> 확장프로그램에서 실행됩니다. 아직 설치하지 않았거나 예전 버전입니다.</p><ol><li>세븐업데이터에서 ‘N 지도 상위노출’을 설치하거나 1.2.4 이상으로 업데이트하세요.</li><li>처음이면 이메일을 등록하고 사용 승인을 받으세요.</li><li>아래 단추를 다시 누르세요.</li></ol>'}<p><button type="button" class="main" data-act="placeOpen">${r?.ok ? '다시 열기' : '열기'}</button></p></div>`;
}
function draw() {
  if (tab === 'rank') return rankTab();
  if (tab === 'admin' || tab === 'staff') return admin();
  if (tab === 'work') return WorkUI.draw();
  if (tab === 'biz') return Biz.draw();
  if (tab === 'atlas') return atlas();
  if (tab === 'place' && Gate.LIVE) return openPlace();
  if (tab === 'place') { if (!$('.placeBox')) view.innerHTML = '<div class="placeBox"><iframe src="place/demo.html" title="지도 상위노출" allow="clipboard-write"></iframe></div>'; $('.placeBox').style.setProperty('--top', `${Math.round($('.placeBox').getBoundingClientRect().top + scrollY)}px`); return; }
  if (tab === 'contracts' && !canDeal()) { view.innerHTML = `<p class="empty">${NODEAL}.</p>`; return; }
  if (!$('#list')) { view.innerHTML = V[tab].top(); if (tab === 'props') $('.bar')?.classList.add('one'); }
  fitBar();
  $('#list').innerHTML = V[tab].list(); V[tab].side?.();
}
async function go(t) {
  if (['admin', 'staff', 'biz'].includes(t)) { if (!Gate.unlocked && !await Gate.unlock()) return; } else Gate.lock();
  tab = t; find = state = order = favs = pyb = calId = ''; CallUI.reset(); view.innerHTML = ''; if (t === 'contracts') setTimeout(Firm.load);
  document.querySelectorAll('nav button').forEach(b => (b.dataset.t === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  await draw();
}
$('#tabs').onclick = e => { if (e.target.dataset.t) go(e.target.dataset.t); };
view.addEventListener('input', e => { if (e.target.matches('.bar.one>select')) fitBar(); if (e.target.id === 'find') find = e.target.value.trim(); else if (e.target.id === 'stateBox') state = e.target.value; else if (e.target.id === 'orderBox') order = e.target.value; else if (e.target.id === 'favBox') { favs = e.target.value; favBtn(); } else if (e.target.id === 'pyBox') pyb = e.target.value; else if (e.target.id === 'wideBox') wideView = !!e.target.value; else return; $('#list').innerHTML = V[tab].list(); });

// ---------- 즐겨찾기 ----------
// 직원마다 따로 저장하고, 별칭과 저장한 사람은 함께 보는 직원 모두에게 보인다
const star = p => { const l = Paper.favs(p); return l.length ? `<small class="stars">${l.map(f => `★ ${esc(f.n)} (${esc(f.by)})`).join('<br>')}</small>` : ''; };
const favOn = p => !!p[Paper.favKey(Gate.me.code)]?.n;
const favOpts = () => Paper.favOpts(DB.props, Gate.me.code, favs, esc).replace('즐겨찾기 상관없이', '즐겨찾기');
/* 물건관리 위쪽 단추를 한 줄에 맞춘다. 넘치면 글자, 여백, 칸을 한 단계씩 줄이고(s1~s3), 그래도 넘치는 좁은 화면에서만 줄을 바꾼다 */
function fitBar() {
  const b = $('#view>.bar.one'); if (!b) return; b.classList.remove('s1', 's2', 's3', 'wrap');
  for (const s of ['s1', 's2', 's3']) { if (b.scrollWidth <= b.clientWidth) return; b.classList.add(s); }
  if (b.scrollWidth > b.clientWidth) { b.classList.remove('s1', 's2', 's3'); b.classList.add('wrap'); }
}
addEventListener('resize', fitBar); document.fonts?.addEventListener('loadingdone', fitBar); new MutationObserver(fitBar).observe(document.documentElement, { attributes: true, attributeFilter: ['data-look', 'style', 'class'] });
const favBox = () => `<select id="favBox" aria-label="즐겨찾기">${favOpts()}</select><button type="button" data-act="favDrop"${Paper.favMine(DB.props, Gate.me.code, favs).length ? '' : ' hidden'}>이 별칭 삭제</button>`;
const favDraw = () => { if (tab === 'atlas') return Atlas.refresh(); if (tab !== 'props' || !$('#list')) return; $('#list').innerHTML = V.props.list(); if ($('#favBox')) $('#favBox').innerHTML = favOpts(); favBtn(); }, favBtn = () => { const b = $('[data-act=favDrop]'); if (b) b.hidden = !Paper.favMine(DB.props, Gate.me.code, favs).length; fitBar(); };
async function favDrop() {
  const how = favs, k = Paper.favKey(Gate.me.code), l = Paper.favMine(DB.props, Gate.me.code, how); if (!l.length) return;
  if (!await Gate.form(`<h2>이 별칭을 삭제할까요?</h2><p>내가 <b>${esc(how.slice(2))}</b> 별칭으로 저장한 즐겨찾기 <b>${l.length}건</b>을 삭제합니다.</p><p class="help">물건은 지우지 않습니다. 다른 직원이 저장한 즐겨찾기도 그대로 남습니다.</p>`, async () => ({ ok: true }), true)) return;
  let n = 0; for (const p of Paper.favMine(DB.props, Gate.me.code, how)) { delete p[k]; n++; } if (favs === how && !Paper.names(DB.props, Gate.me.code).some(x => x.n === how.slice(2))) favs = '';
  await persist('props'); favDraw(); say(`즐겨찾기 ${n}건을 삭제했습니다.`);
}
async function favAsk(p) {
  const l = [].concat(p), k = Paper.favKey(Gate.me.code), had = l.filter(x => x[k]).length, was = l.length > 1 ? had && { n: '' } : l[0][k], ask = Gate.form(`<h2>즐겨찾기</h2><p>${l.length > 1 ? `선택한 매물 <b>${l.length}건</b>을 한 별칭으로 저장합니다.${had ? ` 이미 내 즐겨찾기에 있는 ${had}건은 새 별칭으로 바뀝니다.` : ''}` : esc(F.full(l[0]))}</p>${Paper.favPick(DB.props, Gate.me.code, esc)}<label>별칭<input name="n" maxlength="40" autocomplete="off" value="${esc(was?.n || '')}" placeholder="예: 김사장님 추천 1순위"></label>${was ? `<input type="hidden" name="off"><p><button type="button" data-off>${l.length > 1 ? `내 즐겨찾기 ${had}건 삭제` : '즐겨찾기 삭제'}</button></p>` : ''}<p class="help">즐겨찾기는 직원마다 따로 저장합니다. 같은 별칭끼리 모아 볼 수 있고, 별칭은 다른 직원도 볼 수 있습니다.</p>`, async v => (v('off') ? { off: true } : v('n').trim() ? { n: v('n') } : { error: '별칭을 적어 주세요' }), true), old = document.querySelector('.gate [name=old]'); if (old) old.onchange = () => { const n = document.querySelector('.gate [name=n]'); n.value = old.value; if (!old.value) n.focus(); };
  const cut = document.querySelector('.gate [data-off]'); if (cut) cut.onclick = () => { cut.form.off.value = '1'; cut.form.requestSubmit(); };
  const r = await ask;
  const cs = r ? l.map(x => byId('props', x.id)).filter(Boolean) : []; if (!cs.length) return false; let n = 0; for (const c of cs) if (!r.off) { c[k] = Paper.fav(Gate.me.code, Gate.me.name, r.n); n++; } else if (c[k]) { delete c[k]; n++; }
  await persist('props'); favDraw(); say(l.length > 1 ? `즐겨찾기 ${n}건을 ${r.off ? '삭제' : '저장'}했습니다.` : r.off ? '즐겨찾기를 삭제했습니다.' : '즐겨찾기에 저장했습니다.'); return true;
}

// ---------- 할 일 ----------
async function newContract(p) {
  if (!canDeal()) return say(NODEAL + '.');
  if (!p) {
    if (!DB.props.length) return say('먼저 물건관리에서 물건을 등록해 주세요.');
    const r = await Gate.form(`<h2>어느 물건의 계약인가요?</h2><label>물건<select name="p">${DB.props.map(x => `<option value="${x.id}">${esc(F.full(x))} · ${esc(x.trade)}</option>`).join('')}</select></label>`, async v => ({ id: v('p') }), true);
    if (!r) return; p = byId('props', r.id);
  }
  const cs = DB.clients.filter(c => ['매수', '임차'].includes(c.kind));
  let b = {};
  if (cs.length) {
    const r = await Gate.form(`<h2>${p.trade === '매매' ? '매수인' : '임차인'}을 고르세요</h2><label>고객<select name="c"><option value="">직접 입력</option>${cs.map(x => `<option value="${x.id}">${esc(x.name)} ${esc(x.phone)}</option>`).join('')}</select></label>`, async v => ({ id: v('c') }), true);
    if (!r) return; b = byId('clients', r.id) || {};
  }
  const c = { trade: p.trade, state: '작성중', date: today(), price: p.price, rent: p.rent, fee: p.fee, propId: p.id, prop: structuredClone(Paper.bare(p)), a: { name: p.owner || '', phone: p.phone || '' }, b: { name: b.name || '', phone: b.phone || '', birth: b.birth || '', addr: b.addr || '', who: b.who || '개인', ceo: b.ceo || '', corp: b.corp || '', biz: b.biz || '' }, vat: '해당 없음', brokerVat: '별도' };
  if (tab !== 'contracts') go('contracts');
  await editContract(c, '계약 작성');
}
// 매출기재: 받을 날짜와 예상매출액. 손익관리의 담당자별 매출현황에 예상수수료로 들어간다
async function hopeOf(c) {
  const v = await edit('매출기재', [['예상 매출', [['date', '날짜', 'date'], ['amt', '예상매출액(원)', 'won']], { note: '받을 날짜가 든 달의 예상 매출에 들어갑니다. 금액을 비우고 저장하면 지웁니다.' }]], { date: c.hope?.date || c.restDate || c.date || today(), amt: c.hope?.amt || '' }, `<p>${esc(F.full(c.prop || {}))} · 담당 ${esc(writer(c))}</p>`); if (!v) return;
  if (F.n(v.amt) && !/^\d{4}-\d\d-\d\d$/.test(v.date || '')) return say('날짜를 넣어 주세요. 저장하지 않았습니다.');
  const x = byId('contracts', c.id); if (!x) return say('그사이 삭제된 계약입니다.'); if (F.n(v.amt)) x.hope = { date: v.date, amt: F.n(v.amt) }; else delete x.hope; x.edited = today(); await persist('contracts'); draw(); say(F.n(v.amt) ? '예상 매출을 적었습니다.' : '예상 매출을 지웠습니다.');
}
async function editContract(c, title) {
  People = Gate.me.admin ? (await Gate.get('people')) || [] : [];
  const old = structuredClone(c); for (const [k, v] of Object.entries(IDS.get(c.id) || {})) put(old, k, v); // 입력 창에만 보이고 저장할 때 빠진다
  if (c.scan) {
    if (!old.agents?.length) old.agents = [{}]; old.a ||= {}; old.b ||= {}; const r = await saveRow('contracts', old, scanFields, '사진 계약서 수정', ''); if (!r) return;
    if (!r.agents?.[0]?.name) delete r.agents; r.prop.trade = r.trade; await persist('contracts'); return draw();
  }
  const r = await saveRow('contracts', old, contractFields, title, `<p>${esc(F.full(c.prop))} · ${esc(c.trade)}</p>`);
  if (!r) return;
  IDS.set(r.id, edit.ids);
  if (!r.rest) { r.rest = Math.max(0, F.n(r.price) - F.n(r.down) - F.n(r.mid)) || ''; await persist('contracts'); }
  else if (F.n(r.down) + F.n(r.mid) + F.n(r.rest) !== F.n(r.price)) say('저장했습니다. 계약금, 중도금, 잔금의 합이 총액과 다르니 확인해 주세요.');
}
let sheet = null;
const note = (t, warn) => { const el = $('#paperNote'); el.textContent = t; el.classList.toggle('warn', !!warn); };
/* 영수증: 계약과 명목을 고르면 계약금, 중도금, 잔금의 금액과 날짜를 계약에서 불러온다.
   여기서 고친 것만 c.receipts[명목]에 { 칸: [값, 그때의 계약 값] }으로 저장해, 계약이 바뀌면 새 값을 쓴다 */
function receipts(c, what = '계약금') {
  const old = c.receipt; if (old && !c.receipts) { const w = old.what || '계약금', b = F.paid(c, w); c.receipts = { [w]: Object.fromEntries(Object.keys(b).filter(k => old[k] && String(old[k]) !== b[k]).map(k => [k, [String(old[k]), b[k]]])) }; what = w; }
  const kinds = Object.keys(F.PAID).filter(w => w !== '월세' || c.trade === '월세'), place = Sheets.merge(Sheets.base(c, c.prop || {}, DB.shop, 'contract').v, c.deed).addr, now = () => Sheets.merge(Sheets.merge(F.paid(c, what), c.receipts?.영수인), c.receipts?.[what]); // 영수인은 계약금, 중도금, 잔금, 월세가 함께 쓴다
  const show = () => { const r = now(); $('#paper').innerHTML = F.receipt(c, c.prop || {}, DB.shop, { ...r, what, place }); note(F.n(r.amount) ? '계약에서 금액, 날짜, 영수인을 불러왔습니다. 위 칸에서 고치면 저장됩니다. 종이의 글자를 직접 고친 것은 출력에만 쓰입니다.' : `계약에 적힌 ${what} 금액이 없습니다. 금액을 적거나 다른 명목을 고르세요.`, !F.n(r.amount)); };
  paper(''); const box = $('#paperSide'), r = now();
  $('#paper').className = 'receipt'; box.innerHTML = `<div class="rc"><label>계약<select name="c">${dealsMine().map(x => `<option value="${esc(x.id)}"${x === c ? ' selected' : ''}>${esc([x.date, F.full(x.prop || {}), x.trade, F.names(x, 1)].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>
    <div class="row" role="group" aria-label="명목">${kinds.map(w => { const a = F.n(Sheets.merge(F.paid(c, w), c.receipts?.[w]).amount); return `<button type="button" data-what="${w}" aria-pressed="${w === what}">${w}<small>${a ? `${comma(a)}원` : '없음'}</small></button>`; }).join('')}</div>
    <div class="grid"><label>금액(원)<input name="amount" inputmode="numeric" value="${comma(r.amount)}"></label><label>받은 날<input name="date" type="date" value="${esc(r.date)}"></label><label>돈을 낸 사람<input name="from" list="payers" value="${esc(r.from)}"><datalist id="payers">${[1, 0].map(i => `<option value="${esc(F.names(c, i))}">`).join('')}</datalist></label><label>비고<input name="memo" value="${esc(r.memo)}"></label></div>
    ${what === '중개보수' ? '<p class="help">영수인은 우리 사무소입니다. 설정의 사무소 정보에서 고칩니다.</p>' : `<h3>영수인 (${F.sides(c)[0]})</h3><div class="grid"><label>${F.corp(c.a) ? '법인명' : '성명'}<input name="toName" value="${esc(r.toName)}"></label>${F.corp(c.a) ? `<label>대표자<input name="toCeo" value="${esc(r.toCeo)}"></label>` : ''}<label>${F.corp(c.a) ? '법인등록번호' : '생년월일'}<input name="toBirth" value="${esc(r.toBirth)}"></label><label>전화<input name="toPhone" value="${esc(r.toPhone)}"></label><label class="wide">주소<input name="toAddr" value="${esc(r.toAddr)}"></label></div>`}</div>`;
  box.querySelector('[name=c]').onchange = e => receipts(byId('contracts', e.target.value), what);
  box.querySelectorAll('[data-what]').forEach(b => { b.onclick = () => { receipts(c, b.dataset.what); $(`#paperSide [data-what="${b.dataset.what}"]`).focus({ preventScroll: true }); }; });
  const grids = f => box.querySelectorAll('.grid').forEach(f);
  grids(g => { g.oninput = e => {
    const k = e.target.name, base = F.paid(c, what); if (k === 'amount') e.target.value = comma(e.target.value);
    const v = k === 'amount' ? String(F.n(e.target.value) || '') : e.target.value.trim(), s = (c.receipts ||= {})[/^to[A-Z]/.test(k) ? '영수인' : what] ||= {};
    if (v === base[k]) delete s[k]; else s[k] = [v, base[k]];
    if (k === 'amount') box.querySelector(`[data-what="${what}"] small`).textContent = v ? `${comma(v)}원` : '없음';
    show();
  }; g.onchange = () => persist('contracts').catch(x => note(`저장하지 못했습니다: ${x.message}`, true)); });
  show();
}
/* 위임장: 계약과 위임인을 고르면 부동산, 위임인, 대리인을 계약에서 불러온다. 고친 것만 c.proxies[위임인]에 영수증과 같은 방식으로 저장한다 */
function proxies(c, at) {
  const all = F.parties(c), k = Math.max(0, at ?? all.findIndex(y => F.deputy(y.p))), who = all[k], key = who.path, g = F.deputy(who.p) ? who.p.agent || {} : {}, base = { name: g.name || '', birth: g.birth || '', phone: g.phone || '', rel: g.rel || '', addr: g.addr || '', date: g.date || c.date || '', power: g.power || F.powers(c, who.i) };
  const now = () => Sheets.merge(base, c.proxies?.[key]), show = () => { const v = now(); $('#paper').innerHTML = F.proxy({ ...c, [who.i ? 'b' : 'a']: { ...who.p, agent: v } }, c.prop || {}, who.i); note(v.name ? '계약에서 부동산, 위임인, 대리인을 불러왔습니다. 위 칸에서 고치면 저장됩니다. 종이의 글자를 직접 고친 것은 출력에만 쓰입니다.' : '대리인의 이름을 적어 주세요. 비워 두면 빈칸으로 나옵니다.', !v.name); };
  paper(''); const box = $('#paperSide'), v = now(), inp = (n, t, x = '') => `<label${n === 'addr' ? ' class="wide"' : ''}>${t}<input name="${n}" value="${esc(v[n])}"${x}></label>`;
  box.innerHTML = `<div class="rc"><label>계약<select name="c">${dealsMine().map(x => `<option value="${esc(x.id)}"${x === c ? ' selected' : ''}>${esc([x.date, F.full(x.prop || {}), x.trade, F.names(x, 0), F.names(x, 1)].filter(Boolean).join(' · '))}</option>`).join('')}</select></label><label>위임인 (맡기는 사람)<select name="w">${all.map((y, n) => `<option value="${n}"${n === k ? ' selected' : ''}>${esc(`${y.label} ${y.p.name || ''}`)}</option>`).join('')}</select></label>
    <h3>수임인 (대리인)</h3><div class="grid">${inp('name', '성명')}${inp('birth', '생년월일')}${inp('phone', '전화')}${inp('rel', '위임인과의 관계')}${inp('date', '위임한 날', ' type="date"')}${inp('addr', '주소')}<label class="wide">위임하는 내용<textarea name="power" rows="4">${esc(v.power)}</textarea></label></div></div>`;
  box.querySelector('[name=c]').onchange = e => proxies(byId('contracts', e.target.value)); box.querySelector('[name=w]').onchange = e => proxies(c, +e.target.value);
  const f = box.querySelector('.grid'); f.oninput = e => { const n = e.target.name, x = e.target.value.trim(), s = ((c.proxies ||= {})[key] ||= {}); if (x === base[n]) delete s[n]; else s[n] = [x, base[n]]; show(); }; f.onchange = () => persist('contracts').catch(x => note(`저장하지 못했습니다: ${x.message}`, true)); show();
}
function paper(html) { shut(); $('#paper').className = ''; $('#paper').contentEditable = 'true'; $('#paperNote').classList.remove('warn'); $('#paperNote').textContent = '글자를 눌러 바로 고칠 수 있습니다. 여기서 고친 내용은 출력에만 쓰이고 저장되지 않습니다.'; $('#paper').innerHTML = html; $('#paperBox').hidden = false; $('#paperBox').scrollTop = 0; $('#print').focus(); }
// 양식 위에 바로 적는 계약서와 확인·설명서. save가 없으면 보기만 한다
const shut = () => { document.activeElement?.blur?.(); sheet?.close(); sheet = null; $('#paperSide').innerHTML = ''; };
function openSheet(c, what, shop, save, side = '') {
  shut(); const el = $('#paper'); el.contentEditable = 'false'; el.className = 'sheets'; $('#paperBox').hidden = false;
  $('#paperNote').classList.remove('warn'); $('#paperNote').textContent = !save ? '보기 전용입니다.' : what === 'contract' ? '고칠 곳을 눌러 바로 적으세요. 저절로 저장되고 계약 내용도 함께 바뀝니다.' : '고칠 곳을 눌러 바로 적고, [ ]를 눌러 표시하세요. 저절로 저장되고, 당사자와 계약일은 계약 내용도 함께 바뀝니다.';
  $('#paperSide').innerHTML = side; sheet = Sheets.open(el, { c, p: c.prop || {}, shop, what, save, ids: save && (IDS.get(c.id) || IDS.set(c.id, {}).get(c.id)), note }); $('#paperBox').scrollTop = 0; return sheet;
}
$('#print').onclick = () => { document.activeElement?.blur?.(); setTimeout(print, 80); };
$('#closePaper').onclick = () => { shut(); $('#paperBox').hidden = true; $('#paper').innerHTML = ''; if (tab === 'contracts') draw(); Deals.soon(); setTimeout(Firm.load, 1500); };
// 네이버 매물번호로 보고서. 다른 업소의 매물도 되고, 물건관리에는 저장하지 않는다
async function naverReport() {
  const p = await Gate.form('<h2>N보고서</h2><p>네이버 부동산 매물번호를 넣으면 그 매물로 보고서를 만듭니다. 다른 업소의 매물도 됩니다.</p><label>매물번호 또는 네이버 부동산 주소<input name="no" required autocomplete="off" placeholder="예: 2612345678"></label><p class="help">확인을 누르면 네이버 부동산 탭이 잠깐 열렸다가 저절로 닫힙니다. 10초에서 30초쯤 걸리니 그 탭을 닫지 마세요.</p>', async v => {
    const no = NaverLand.number(v('no')); if (!no) return { error: '매물번호는 숫자 8~12자리입니다. 다시 확인해 주세요' };
    if (!Gate.LIVE) return { ...structuredClone(DB.props[0]), id: '', naver: no, office: { name: '예시다른공인중개사사무소', owner: '', reg: '', tel: '02-0000-0009' } };
    const here = await chrome.tabs.getCurrent();
    try { return NaverLand.prop(await NaverLand.one(no, 'tab'), no); } catch (e) { return { error: `${e.message}. 매물번호가 맞는지, 광고가 끝나지 않았는지 확인해 주세요` }; } finally { if (here) chrome.tabs.update(here.id, { active: true }).catch(() => {}); }
  }, true);
  if (!p) return;
  if (!Paper.same(DB.shop, p.office)) { p.map = { ...p.map, desc: Paper.clean(p.map?.desc, p.office) }; if (Paper.clean(p.title, p.office) !== p.title) p.title = ''; }
  await Report.open(p);
}
async function propExcel() {
  let rows = ordered().map(p => ({ ...p, address: p.addr }));
  if ($('#near').checked) rows = RankCore.route(rows);
  const head = ['순번', '출처', '소재지', '건물명', '동', '호', '해당층', '전체층', '도로명주소', '종류', '거래', '매매가·보증금(원)', '월세(원)', '관리비(원)', '전용면적(㎡)', '전용면적(평)', '상태', '네이버 매물번호', '매물 특징', '메모', '현장 메모'];
  const t = await Gate.excel({ what: '물건관리', file: '물건관리', sheet: { name: '물건', head, widths: [6, 12, 36, 20, 8, 8, 8, 8, 36, 12, 8, 18, 14, 13, 12, 12, 10, 15, 40, 30, 30], rows: rows.map((p, i) => [i + 1, p.src || '직접 등록', p.addr, p.name, p.dong, p.ho, at(p, 'floor/0'), at(p, 'floor/1'), p.road, p.type, p.trade, F.n(p.price) || '', F.n(p.rent) || '', F.n(p.fee) || '', p.area, RankCore.pyeong(p.area), p.state, p.naver, p.title, p.memo, '']) } });
  if (t) say(t);
}
view.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'), tr = !b && tab === 'props' && !e.target.closest('a,button,input,select,label') && !String(getSelection()) && e.target.closest('tr[data-row]');
  if (tr) { const p = byId('props', tr.dataset.row); return p && viewProp(p); } // 줄을 눌러도 물건을 연다
  if (!b) return; if (b.dataset.act === 'placeOpen') return await openPlace(); if (b.dataset.act === 'naver') return await naverReport(); if (b.dataset.act === 'getMine') return await getMine(); if (b.dataset.act === 'wipe') return await wipeProps(); if (b.dataset.act === 'favDrop') return await favDrop();
  const { act, id } = b.dataset, x = id && !['admin', 'staff', 'work', 'biz'].includes(tab) ? byId(tab, id) : null;
  if (act === 'cal') { cal = cal ? '' : today().slice(0, 7); calId = ''; b.textContent = cal ? '목록으로 보기' : '달력으로 보기'; b.setAttribute('aria-pressed', !!cal); $('#list').innerHTML = V.contracts.list(); return; }
  if (act === 'calGo') { const t = b.getAttribute('aria-label'); cal = b.dataset.id; calId = ''; $('#list').innerHTML = V.contracts.list(); return $(t ? `.calBar [aria-label="${t}"]` : '.calBar button:last-of-type')?.focus(); }
  if (act === 'calC') { const i = [...document.querySelectorAll('.cal .ev')].indexOf(b); calId = calId === b.dataset.id ? '' : b.dataset.id; $('#list').innerHTML = V.contracts.list(); document.querySelectorAll('.cal .ev')[i]?.focus({ preventScroll: true }); if (calId) $('#calOne').scrollIntoView({ block: 'nearest' }); return; }
  if (act === 'sort') { const k = b.dataset.k; order = k + (order === k + '+' ? '-' : '+'); const s = $('#orderBox'); s.value = order; if (s.selectedIndex < 0) s.value = 'head'; $('#list').innerHTML = V.props.list(); return $(`#list [data-k=${k}]`)?.focus(); }
  if (act === 'slide') return Photos.slide(Photos.srcs(x).filter(s => s.id || safe(s.u)));
  try {
    if (act === 'driveOn' || act === 'driveOff') return await Photos.act(act);
    if (tab === 'contracts' && !canDeal()) return draw();
    if (act === 'scanNew') return await Scans.make();
    if (act === 'scans' && x) return void Scans.open(x, Deals.edits(x));
    if (tab === 'contracts' && x && !Deals.edits(x) && !(act === 'del' && x[COPY] && Gate.me.admin)) return ['paper', 'explain'].includes(act) ? void openSheet(x, act === 'paper' ? 'contract' : 'explain', DB.shop, null) : say('보기만 할 수 있는 계약입니다.');
    if (act === 'dealOn' || act === 'dealOff') return await Deals.act(act);
    if (act === 'shareOn' || act === 'shareOff') return await Share.act(act);
    if (act === 'bookOn' || act === 'bookOff') return await Team.act(act); if (act === 'bookGo') return await go('admin');
    if (act.startsWith('work')) return await WorkUI.act(b);
    if (act === 'plView' || act === 'plDel') return await Pledge.act(act, id);
    if (tab === 'admin' || tab === 'staff') return await adminAct(act, id, b);
    if (tab === 'biz') return await Biz.act(b);
    if (tab === 'calls') return await CallUI.act(b);
    if (act === 'fav') return void await favAsk(x); if (act === 'hand') return await CallUI.hand(x); if (act === 'story') return void await CallUI.story(x);
    if (act === 'excel') return await propExcel();
    if (act === 'view') return viewProp(x);
    if (act === 'report') return Report.open(x);
    if (act === 'hope') return await hopeOf(x);
    if (act === 'contract') return await newContract(x);
    if (act === 'privacy') return paper(F.privacy(x, office1()));
    if (act === 'paper') return void openSheet(x, 'contract', DB.shop, async v => { x.deed = v; await persist('contracts'); });
    if (act === 'agree') return paper(F.persons(x).map(p => F.privacy(p, office1())).join('<div style="break-after:page"></div>'));
    if (act === 'proxy') { const c = x || shown('contracts').find(Deals.edits) || dealsMine()[0]; return c ? proxies(c) : say('먼저 계약을 작성해 주세요.'); }
    if (act === 'explain') {
      openSheet(x, 'explain', DB.shop, async v => { x.sheet = v; await persist('contracts'); }, LEDGER_BOX);
      return void ledgerBox(x);
    }
    if (act === 'fixed') return await fixedDates(x);
    if (act === 'receipt') { const c = x || shown('contracts').find(Deals.edits) || dealsMine()[0]; return c ? receipts(c) : say('먼저 계약을 작성해 주세요.'); }
    if (act === 'del' && tab === 'clients') {
      const n = CallUI.linked(x); await remove('clients', id, x.name, n ? `연결된 통화 ${n}건에서도 이름, 전화, 내용을 지우고 날짜와 경로만 통계용으로 남깁니다. ` : '');
      if (n && !byId('clients', id)) { await CallUI.forget(x); draw(); } return;
    }
    if (act === 'del' && tab === 'props') return await dropProp(x);
    if (act === 'del') return await remove(tab, id, F.full(x.prop || x), tab === 'contracts' ? (!Deals.own(x) ? `${writer(x)} 직원의 PC와 휴대폰에서도 사라집니다. ` : Deals.on ? '내 휴대폰과, 내 코드로 쓰는 다른 PC에서도 사라집니다. ' : '') + '거래계약서는 5년 동안 보존해야 합니다. 출력본이 있는지 확인하세요. ' + (Scans.ids(x).length ? '올린 계약서 사진은 관리자 구글 드라이브에 그대로 남습니다. ' : '') : '');
    if (act === 'add' && tab === 'contracts') return await newContract();
    if (tab === 'contracts') return await editContract(x, '계약 수정');
    if (tab === 'props') return void await editProp(x);
    await saveRow(tab, x || { state: '상담중', kind: '매수' }, CLIENT, `고객 ${x ? '수정' : '등록'}`, '');
  } catch (err) { say(`처리하지 못했습니다: ${err.message}`); }
});

// ---------- 세븐지도 연동 ----------
const safe = u => (/^(https?:|data:image\/)/.test(u || '') ? esc(u) : '');
const pic = p => { const l = Photos.srcs(p); return l.length ? `<button type="button" class="pic" data-act="slide" data-id="${p.id}" aria-label="사진 ${l.length}장 보기">${Photos.img(l[0], '')}<span>${l.length}장</span></button>` : ''; };
const MAP = { cfg: {}, st: {}, busy: '' };
const mapNote = () => {
  if (MAP.busy) return MAP.busy;
  if (!MAP.cfg.url) return '‘연동 설정’에 세븐지도 주소를 넣으면 지도의 매물과 사진이 물건관리에 들어옵니다.';
  const { last, hours, note } = MAP.st, t = x => new Date(x).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  return [last ? `마지막 업데이트 ${t(last)}` : '아직 받지 않았습니다', hours ? `지도와 같이 ${hours}시간마다` : '지도가 바뀔 때마다', note].filter(Boolean).join(' · ');
};
// cfg.pick: 없으면 지도와 똑같이, 있으면 고른 출처만
const NAMES = { 이실장: '부동산매경 (이실장)' };
// 세븐지도는 이미 이어 쓰는 PC와 개발자에게만 보인다. 대리점은 매물 업데이트(feed.js)만 쓴다
const useMap = () => !!(MAP.cfg.url || Gate.me?.dev);
const mapBox = () => { const c = MAP.cfg, pick = c.pick || c.last || MapSync.SITES; return !useMap() ? '' : `<h2>세븐지도 연동</h2><p id="mapNote">${esc(mapNote())}</p><p>${c.url ? `<button type="button" class="main" data-act="mapSync"${MAP.busy ? ' disabled' : ''}>지금 가져오기</button> ` : ''}<button type="button" data-act="mapSet">연동 설정</button>${c.url ? ' <button type="button" data-act="mapCut">연동 끊기</button>' : ''}</p>${c.url ? `<label class="inline"><input type="checkbox" data-act="mapSame"${c.pick ? '' : ' checked'}> 세븐지도와 완전히 똑같이 연동하기</label><p class="help">${c.pick ? '있던 물건은 지우지 않습니다. 주소, 가격, 면적이 같은 물건이 있으면 건너뛰고, 네이버 매물번호가 바뀌었으면 번호만 새것으로 바꿉니다. 세븐지도에서 내려간 물건도 그대로 둡니다.' : '세븐지도에 없는 물건은 물건관리에서도 빠집니다. 의뢰인, 전화, 메모를 적은 물건은 ‘광고종료’로 남기고, 직접 등록한 물건은 건드리지 않습니다.'}</p>${c.pick ? `<fieldset><legend>가져올 곳</legend>${MapSync.SITES.map(s => `<label class="inline"><input type="checkbox" data-act="mapPick" data-id="${s}"${pick.includes(s) ? ' checked' : ''}> ${NAMES[s] || s}</label>`).join(' ')}</fieldset>` : ''}` : ''}`; };
async function mapMode(act, id, el) {
  if (MAP.busy) { el.checked = !el.checked; return say('업데이트하는 중입니다. 끝난 뒤 바꿔 주세요.'); }
  if (act === 'mapPick') { const l = MapSync.SITES.filter(s => (s === id ? el.checked : MAP.cfg.pick.includes(s))); if (!l.length) { el.checked = true; return say('한 곳은 골라야 합니다.'); } MAP.cfg.pick = MAP.cfg.last = l; }
  else if (!el.checked) MAP.cfg.pick = MAP.cfg.last || [...MapSync.SITES];
  else if (await Gate.form('<h2>세븐지도와 똑같이 맞출까요?</h2><p>다음 업데이트 때 세븐지도에 없는 물건이 물건관리에서 빠집니다. 의뢰인, 전화, 메모를 적은 물건은 ‘광고종료’로 남습니다. 직접 등록한 물건은 그대로입니다.</p>', async () => ({ ok: true }), true)) delete MAP.cfg.pick;
  else { el.checked = false; return; }
  await saveMap(); await admin(); say('바꿨습니다. ‘지금 가져오기’를 누르면 바로, 아니면 다음 업데이트 때 적용됩니다.');
}
const busy = t => { MAP.busy = t; const n = $('#mapNote'), b = $('[data-act=mapSync]'); if (n) n.textContent = mapNote(); if (b) b.disabled = !!t; const g = $('#getNote'); if (g) { g.textContent = t || Feed.warn(); g.hidden = !g.textContent; } };
const saveMap = () => Promise.all([Gate.set('biz_map', MAP.cfg), Gate.set('biz_mapState', MAP.st)]);
async function pullMap(full) {
  const base = MAP.cfg.url, s = await MapSync.status(base).catch(() => null), now = Date.now();
  const r = await MapSync.pull(base, DB.props, { full: full || now - (MAP.st.full || 0) > MapSync.DAY, log: busy, pick: MAP.cfg.pick || null, srcs: MAP.st.srcs ||= {}, drop: MAP.st.drop ||= [] }), cut1 = new Set(MAP.st.drop); r.props = r.props.filter(p => !p.map || !cut1.has(p.map.no));
  const kept = new Set(r.props.map(p => p.id)); await Share.gone(DB.props.filter(p => !kept.has(p.id)).map(p => p.id));
  DB.props = r.props; await persist('props');
  if (full || now - (MAP.st.full || 0) > MapSync.DAY) MAP.st.full = now;
  Object.assign(MAP.st, { last: now, seen: s?.last || MAP.st.seen || 0, hours: s ? s.hours : MAP.st.hours, note: r.stat.errors ? `${r.stat.errors}건은 다음에 다시 읽습니다` : '' });
  await saveMap();
  if (MAP.cfg.pick) return `지도 매물 ${r.total}건을 확인했습니다. 새 매물 ${r.stat.new}건을 더했고, 금액이나 상태가 바뀐 매물은 ${r.stat.changed}건입니다. 이미 있는 같은 매물 ${r.stat.skipped}건은 건너뛰었습니다. 지도에서 내려갔지만 그대로 둔 매물은 ${r.stat.kept}건입니다.`;
  return `지도 매물 ${r.total}건을 확인했습니다. 새 매물 ${r.stat.new}건, 바뀐 매물 ${r.stat.changed}건, 내려간 매물 ${r.stat.removed + r.stat.ended}건입니다.`;
}
async function pushSite(site, quiet) {
  const { collect } = await import('./land/market.js'), links = (await Gate.get('biz_links')) || {}, mine = (links[site] ||= {});
  try {
    const s = await MapSync.push(MAP.cfg.url, site, mine, (known, item, bad) => collect[site](known, item, bad, busy, quiet), busy);
    return `${site}: 지도에 새로 ${s.new}건, 수정 ${s.changed}건, 내림 ${s.removed}건, 이미 있던 매물 ${s.twins}건${s.rough ? `, 번지가 없어 동 위치로 표시 ${s.rough}건` : ''}${s.miss ? `, 못 옮긴 사진 ${s.miss}장` : ''}${s.errors.length ? `, 실패 ${s.errors.length}건 (${s.errors[0]})` : ''}.`;
  } finally { await Gate.set('biz_links', links); } // 중간에 멈춰도 올린 매물은 기억한다
}
// 탭을 여러 개 열어도 한 번에 하나만 돈다
const mapJob = work => navigator.locks.request('map', { ifAvailable: true }, async l => {
  if (!l || MAP.busy) return null;
  busy('업데이트를 준비하는 중입니다.');
  const out = [];
  try { await work(out); } catch (e) { out.push(e.message + '.'); } finally { MAP.busy = ''; }
  busy(''); if (tab === 'props' && $('#list')) $('#list').innerHTML = V.props.list();
  return out;
});
// 부동산매경(이실장)은 지도 서버가 읽는다. 시작하라고 할 때 지도 관리자 비밀번호가 필요해 이 PC에만 두고, 백업과 서버 사본에는 넣지 않는다
const PW = 'biz_mapPw';
const ieRun = (pw, notes) => MapSync.ieSync(MAP.cfg.url, pw, busy).then(() => notes.push('부동산매경(이실장) 매물을 지도로 가져왔습니다.'), async e => {
  if ([401, 403].includes(e.status)) { await Gate.drop(PW); MAP.cfg.auto = (MAP.cfg.auto || []).filter(s => s !== '이실장'); notes.push('세븐지도 관리자 비밀번호가 달라 부동산매경(이실장)을 가져오지 못했습니다. ‘연동 설정’에서 다시 넣어 주세요.'); } else notes.push(e.message + '.');
});
async function autoMap() {
  if (!MAP.cfg.url || MAP.busy || Date.now() < (MAP.next || 0)) return;
  MAP.next = Date.now() + 10 * 60000; // 10분마다 지도 서버가 새로 가져왔는지 본다
  if (!(Gate.me.admin ? await Feed.awake() : (await Gate.call('me')).ok)) return;
  const s = await MapSync.status(MAP.cfg.url).catch(() => null), hours = s?.hours || MAP.st.hours || 24;
  const sites = Gate.me.admin && Date.now() - (MAP.st.pushed || 0) >= hours * 3600000 ? (MAP.cfg.auto || []).filter(x => x !== '이실장') : [];
  // 지도 서버가 스스로 가져온 지 한 주기가 안 지났으면 다시 시키지 않는다
  const pw = Gate.me.admin && s && !s.running && MAP.cfg.auto?.includes('이실장') && (MAP.ieNow || Date.now() - Math.max(s.last, MAP.st.ieAt || 0) >= hours * 3600000) ? await Gate.get(PW) : '', now = MAP.ieNow;
  if (!pw && !sites.length && (s?.running || !MapSync.due(MAP.st, s, Date.now()))) return;
  const out = await mapJob(async notes => {
    if (pw) { MAP.ieNow = false; MAP.st.ieAt = Date.now(); } if (sites.length) MAP.st.pushed = Date.now(); await saveMap();
    if (pw) await ieRun(pw, notes);
    for (const x of sites) await pushSite(x, true).then(t => notes.push(t), e => notes.push(e.message + '.'));
    notes.push(await pullMap());
  });
  if (out) { MAP.st.note = out.filter(t => /건너뛰|실패|못했/.test(t)).join(' '); await saveMap(); busy(''); if (now && pw) { if (tab === 'admin') await admin(); say(out[0]); } }
}
async function syncDialog() {
  if (!Gate.LIVE) return say('데모에서는 예시 매물만 보여 드립니다.');
  const admin = Gate.me.admin, saved = admin ? await Gate.get(PW) : '', r = await Gate.form(`<h2>지금 가져오기</h2>${admin ? `<p>고른 곳의 매물을 세븐지도에 먼저 반영한 뒤, 지도에서 받아옵니다. 손님이 보는 지도도 함께 바뀝니다.</p>${MapSync.SITES.slice(0, 3).map(s => `<label class="inline"><input type="checkbox" value="${s}"> ${NAMES[s] || s}</label>`).join('')}${saved ? '' : '<label>세븐지도 관리자 비밀번호 (부동산매경을 고를 때만)<input name="p" type="password" autocomplete="off"></label>'}<p>서브와 뱅크는 로그인이 풀려 있으면 열린 탭에서 직접 로그인하세요.</p>` : '<p>세븐지도의 매물과 사진을 받아옵니다.</p>'}`, async v => {
    const sites = [...document.querySelectorAll('.gate [type=checkbox]:checked')].map(e => e.value);
    const pw = v('p') || saved;
    return sites.includes('이실장') && !pw ? { error: '부동산매경(이실장)을 가져오려면 세븐지도 관리자 비밀번호가 필요합니다' } : { sites, pw };
  }, true);
  if (!r) return;
  const out = await mapJob(async notes => {
    if (r.sites.includes('이실장')) await ieRun(r.pw, notes);
    for (const x of r.sites.filter(s => s !== '이실장')) await pushSite(x).then(t => notes.push(t), e => notes.push(e.message + '.'));
    notes.push(await pullMap());
  });
  if (out) await Gate.form(`<h2>업데이트 결과</h2>${out.map(t => `<p>${esc(t)}</p>`).join('')}`, async () => ({ ok: true })); else say('이미 업데이트하는 중입니다.');
}
// 세븐지도를 거치지 않고 내 매물을 물건관리로 바로 가져온다. 세븐지도에는 올리지 않는다
async function getMine() {
  if (!Gate.LIVE) return say('데모에서는 가져올 수 없습니다.');
  if (MAP.busy) return say('지금 가져오는 중입니다.');
  const r = await Gate.form(`<h2>매물 가져오기</h2><p>광고 중인 내 매물을 물건관리로 바로 가져옵니다. 읽기만 하며, ${useMap() ? '사이트와 세븐지도는' : '사이트의 매물은'} 바뀌지 않습니다.</p>${MapSync.SITES.slice(0, 3).map(s => `<label class="inline"><input type="checkbox" value="${s}"> ${NAMES[s] || s}</label>`).join('')}<p>고른 사이트가 새 탭으로 열립니다. 로그인 화면이 나오면 그 탭에서 직접 로그인해 주세요. 5분 동안 기다립니다.</p><p class="help">끝날 때까지 열린 탭을 닫지 마세요. 주소, 가격, 면적이 같은 물건은 한 번만 넣습니다.</p>`, async () => {
    const sites = [...document.querySelectorAll('.gate [type=checkbox]:checked')].map(e => e.value); if (!sites.length) return { error: '가져올 곳을 골라 주세요' };
    if (sites.includes('이실장') && !await chrome.permissions.request({ origins: ['https://*.aipartner.com/*'] })) return { error: '부동산매경에 접속하도록 허용해야 합니다' };
    return { sites };
  }, true);
  if (!r) return;
  const here = await chrome.tabs.getCurrent(), out = await mapJob(notes => Feed.run(r.sites, notes)); if (out) await Feed.clear();
  if (here) chrome.tabs.update(here.id, { active: true }).catch(() => {});
  if (tab === 'props') draw();
  if (out) await Gate.form(`<h2>가져오기 결과</h2>${out.map(t => `<p>${esc(t)}</p>`).join('')}`, async () => ({ ok: true })); else say('이미 가져오는 중입니다.');
}
// 물건을 모두 지운다. 관리자가 자기 비밀번호와 개발자가 정한 삭제 비밀번호를 모두 넣어야 한다(서버가 확인)
async function wipeProps() {
  if (!Gate.me.wipe) return say('물건 전체 삭제는 관리자만 할 수 있습니다.');
  const n = DB.props.length; if (!n) return say('삭제할 물건이 없습니다.');
  if (MAP.busy) return say('매물을 가져오는 중입니다. 끝난 뒤 삭제해 주세요.');
  const hand = DB.props.filter(p => !p.map?.no && !(p.got && MapSync.SITES.includes(p.src))).length, linked = DB.props.filter(p => p.map?.no && !p.map.gone).length;
  const ok = await Gate.form(`<h2>물건 ${n}건을 모두 삭제할까요?</h2><p><b>화면에서 고른 조건과 상관없이 물건관리의 모든 물건</b>을 삭제합니다. 의뢰인, 전화, 메모, 사진도 함께 지워지며 <b>되돌릴 수 없습니다.</b></p><ul>${hand ? `<li>직접 등록한 물건 ${hand}건도 들어 있습니다.</li>` : ''}${Share.on ? '<li>다른 직원 PC와 휴대폰에서도 사라집니다.</li>' : ''}${linked ? `<li>세븐지도에는 그대로 있고, 지운 ${linked}건은 세븐지도에서 다시 받지 않습니다.</li>` : ''}${Feed.cfg.sites.length ? '<li>매물 자동 업데이트도 꺼집니다.</li>' : ''}<li>고객, 계약, 통화, 손익 자료는 그대로 남습니다.</li></ul><p class="help">남겨 둘 자료가 있으면 먼저 ‘설정’에서 백업해 주세요.</p><label>${Gate.me.boss ? '내' : '관리자'} 비밀번호<input name="p" type="password" autocomplete="off" required></label><label>개발자 비밀번호<input name="k" type="password" autocomplete="off" required></label><p class="help">개발자 비밀번호는 프로그램 개발자(주식회사 세븐텔비즈)만 알고 있습니다.</p>`, async v => { const r = await Gate.prove(v('p')); return r.error ? r : Gate.call('wipe', { n, key: v('k') }); }, true);
  if (!ok) return;
  const all = [...DB.props], nos = all.filter(p => p.map?.no && !p.map.gone).map(p => p.map.no);
  await Share.gone(all.map(p => p.id));
  if (nos.length) { MAP.st.drop = [...new Set([...(MAP.st.drop || []), ...nos])]; await saveMap(); }
  DB.props = []; await persist('props'); await Feed.wiped(); Photos.forget(all.flatMap(p => p.photos || [])); draw(); say(`물건 ${all.length}건을 삭제했습니다.`);
}
async function mapCut() {
  if (!Gate.LIVE) return say('데모에서는 연동을 바꿀 수 없습니다.'); if (MAP.busy) return say('업데이트하는 중입니다. 끝난 뒤 끊어 주세요.');
  if (!await Gate.form('<h2>세븐지도 연동을 끊을까요?</h2><p>이 PC에서 세븐지도의 매물을 더 받지 않고, 세븐지도에 올리지도 않습니다. 이미 받은 물건과 세븐지도는 그대로 남습니다.</p>', async () => ({ ok: true }), true)) return;
  MAP.cfg = {}; MAP.st = {}; await saveMap(); await Gate.drop(PW); Feed.hold(); await admin(); say('세븐지도 연동을 끊었습니다.');
}
async function mapSetup() {
  if (!Gate.LIVE) return say('데모에서는 연동을 설정할 수 없습니다.');
  const saved = await Gate.get(PW), was = MAP.cfg.auto || [];
  const r = await Gate.form(`<h2>세븐지도 연동</h2><label>세븐지도 주소<input name="u" type="url" required placeholder="https://" value="${esc(MAP.cfg.url || '')}" autocomplete="off"></label><p>고른 곳의 매물을 지도와 같은 주기로 가져와 세븐지도에 올립니다.</p>${MapSync.SITES.slice(0, 3).map(s => `<label class="inline"><input type="checkbox" value="${s}"${was.includes(s) ? ' checked' : ''}> ${NAMES[s] || s} 자동으로 가져오기</label>`).join('')}<label>세븐지도 관리자 비밀번호 (부동산매경을 고를 때만)<input name="p" type="password" autocomplete="off" placeholder="${saved ? '저장되어 있습니다. 바꿀 때만 넣으세요' : ''}"></label><p class="help">부동산매경은 지도 서버에 저장된 이실장 계정으로 가져옵니다. 비밀번호는 이 PC에만 저장합니다. 여러 사람이 쓰는 PC에서는 켜지 마세요.</p><p>자동 업데이트는 이 프로그램 탭이 열려 있을 때 됩니다. 닫혀 있었다면 다음에 열 때 바로 받습니다.</p>`, async v => {
    const url = MapSync.clean(v('u').trim()), auto = [...document.querySelectorAll('.gate [type=checkbox]:checked')].map(e => e.value);
    if (!url) return { error: 'https:// 로 시작하는 주소를 넣어 주세요' };
    const pw = v('p') || (url === MAP.cfg.url ? saved : ''); if (auto.includes('이실장') && !pw) return { error: '부동산매경(이실장)을 자동으로 가져오려면 세븐지도 관리자 비밀번호를 넣어 주세요' };
    if (!await chrome.permissions.request({ origins: [url + '/*'] })) return { error: '이 주소에 접속하도록 허용해야 합니다' };
    await fetch(url + '/api/products?limit=1', { credentials: 'omit' }).then(x => x.json()).then(d => { if (!Array.isArray(d.items)) throw 0; }).catch(() => { throw new Error('세븐지도 주소가 아니거나 서버가 답하지 않습니다'); });
    return { url, auto, pw };
  }, true);
  if (!r) return;
  if (r.url !== MAP.cfg.url) MAP.st = {};
  const ie = r.auto.includes('이실장'); MAP.ieNow = ie && (r.pw !== saved || !was.includes('이실장')); // 켤 때 바로 한 번 가져와 비밀번호가 맞는지 확인한다
  if (ie) await Gate.set(PW, r.pw); else await Gate.drop(PW);
  MAP.cfg = { ...MAP.cfg, url: r.url, auto: r.auto }; MAP.next = 0; await saveMap(); await admin(); autoMap();
}
const FIELD = { no: '지도 매물번호', mk_no: '매경 매물번호', naver_id: '네이버 매물번호', category: '물건종류', trade_type: '거래', real_area: '전용면적(㎡)', supply_area: '공급·계약면적(㎡)', floor: '해당층', all_floor: '전체층', direction: '방향', rooms: '방', toilets: '욕실·화장실', parking: '주차', parking_count: '주차대수', move_in_date: '입주가능일', completion_date: '사용승인일', built_date: '사용승인일', building_use: '건축물 용도', manage_fee: '관리비(만원)', loan: '융자(만원)', key_money: '권리금(만원)', current_biz: '현재 업종', violation: '위반건축물', exclusivity: '전속·협력', contract_status: '계약 상태', ad_period: '광고 기간', office_name: '중개사무소', agent_name: '담당', updated_at: '수정한 때' };
let SRV = ''; // 지도와 소재지 검색 화면이 있는 서버
// 카카오 주소 검색. 확장 안에서는 남의 스크립트를 쓸 수 없어 서버의 화면을 창 안에 띄운다
function findAddr(done) {
  if (Gate.me?.hosted && Gate.me.maps === undefined) return say('관리자 서버가 아직 새 버전이 아닙니다. 프로그램 관리자가 서버 파일을 새로 올리면 쓸 수 있습니다.');
  const d = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'addrBox' })); d.innerHTML = `<div class="head"><h2>소재지 검색</h2><button type="button">닫기</button></div><iframe src="${esc(SRV || Gate.SERVER)}?addr" title="주소 검색"></iframe>`;
  const got = e => { if (e.source !== d.querySelector('iframe').contentWindow || e.data?.seven !== 'addr') return; const t = k => String(e.data[k] || '').slice(0, 200).trim(); done({ jibun: t('jibun'), road: t('road'), name: t('name') }); d.close(); };
  addEventListener('message', got); d.onclose = () => { removeEventListener('message', got); d.remove(); }; d.querySelector('button').onclick = () => d.close(); d.showModal();
}
const editProp = x => saveRow('props', x || { state: '광고중', src: '직접 등록', type: '아파트', trade: '매매' }, (useMap() || x?.src === '세븐지도' ? PROP1() : PROP1().map(([h, l]) => [h, l.map(f => (f[0] === 'src' ? ['src', f[1], f[2].filter(s => s !== '세븐지도')] : f))])), `물건 ${x ? '수정' : '등록'}`, x?.map ? '<p>세븐지도에서 받은 매물입니다. 주소, 금액, 면적은 다음 업데이트 때 지도 값으로 바뀔 수 있습니다. 소유자와 관리인, 전화, 메모, 의뢰 내용은 그대로 남습니다.</p>' : '');
const dropProp = p => remove('props', p.id, F.full(p), `${Share.on ? '다른 직원 PC에서도 사라집니다. ' : ''}${p.map && !p.map.gone ? '세븐지도에는 그대로 있고, 물건관리로는 다시 받지 않습니다. ' : ''}`);
// brief: 브리핑 모드. 의뢰 정보, 의뢰 기록, 통화관리만 보이지 않는다
function viewProp(p, brief) {
  const box = $('#edit'), m = p.map || {}, rows = [['출처', p.src || '직접 등록'], ['도로명주소', p.road], ['금액', price(p)], ...(p.map ? [] : [['해당층', at(p, 'floor/0')], ['전체층', at(p, 'floor/1')], ['전용면적(㎡)', p.area]]), ['관리비', short(p.fee)], ...Object.entries(FIELD).map(([k, t]) => [t, m[k]]), ['시설', (m.options || []).join(', ')], ['메모', p.memo]].filter(([, v]) => v !== undefined && v !== null && v !== '');
  box.innerHTML = `<div><h2>${esc(F.full(p))}</h2>${p.title ? `<p><b>${esc(p.title)}</b></p>` : ''}${star(p)}${brief ? '' : '<section id="asks"></section>'}${Photos.srcs(p).length ? `<div class="photos">${Photos.srcs(p).map((s, i) => (s.id ? `<button type="button" data-big="${s.id}">${Photos.img(s, `사진 ${i + 1}`)}</button>` : `<button type="button" data-pic="${safe(s.u)}">${Photos.img(s, `사진 ${i + 1}`)}</button>`)).join('')}</div>` : '<p class="help">사진이 없습니다.</p>'}<div class="scroll"><table class="kv">${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</table></div>${m.desc ? `<h3>매물설명</h3><p class="desc">${esc(m.desc)}</p>` : ''}${brief ? '' : CallUI.propCalls(p.id)}<h3>위치</h3><div id="spot"><p class="help">지도를 불러오는 중입니다.</p></div><p><a href="https://map.naver.com/p/search/${encodeURIComponent(p.addr || '')}" target="_blank" rel="noopener">네이버 지도에서 크게 보기</a></p><div class="acts">${brief ? '' : '<button type="button" class="main" id="toCall">통화관리</button>'}<button type="button" id="toFav">${favOn(p) ? '★ 즐겨찾기' : '☆ 즐겨찾기'}</button><button type="button" class="no">닫기</button><button type="button" id="toEdit">수정</button>${canDel() ? '<button type="button" id="toDrop">삭제</button>' : ''}<button type="button" id="toReport">보고서 만들기</button></div></div>`;
  const spot = box.querySelector('#spot'), note1 = t => { spot.innerHTML = `<p class="help">${esc(t)}</p>`; };
  if (!Gate.LIVE) note1('데모에서는 지도를 보여 드리지 않습니다.'); else if (!Gate.me.hosted) note1('서버를 연결하면 지도가 나옵니다.');
  else Paper.pin(p, DB.shop.addr, Gate.call).then(r => { if (r.src) spot.innerHTML = `<img class="nmap" src="${r.src}" alt="물건 위치 지도">`; else note1(`${r.error}.${/찾지 못했/.test(r.error) ? ' 물건 수정에서 ‘소재지 검색’으로 주소를 다시 골라 주세요.' : ''}`); });
  const left = brief ? () => false : askBox(box.querySelector('#asks'), p.id); let warned = false;
  const can = () => { if (!left() || warned) return true; warned = true; const n = box.querySelector('#askSay'); n.textContent = '적은 의뢰 내용을 아직 기록하지 않았습니다. 그래도 닫으려면 한 번 더 누르세요.'; n.scrollIntoView({ block: 'center' }); return false; };
  const to = (id, work) => { const b = box.querySelector(id); if (b) b.onclick = () => { if (can()) { box.close(); work(byId('props', p.id) || p); } }; }; to('#toEdit', editProp); to('#toDrop', dropProp); to('#toCall', CallUI.take); to('#toFav', async x => { await favAsk(x); const c = byId('props', x.id); if (c) viewProp(c, brief); });
  box.oninput = () => { warned = false; }; box.oncancel = e => { if (!can()) e.preventDefault(); }; box.querySelector('#toReport').onclick = () => { if (can()) { box.close(); Report.open(byId('props', p.id) || p); } }; box.querySelector('.no').onclick = () => { if (can()) box.close(); }; box.showModal(); box.scrollTop = 0;
}
/* 물건을 의뢰한 사람과 의뢰 내용. 기록할 때마다 시각과 적은 사람이 저절로 남고, 적은 기록은 고칠 수 없다.
   돌려주는 함수는 아직 기록하지 않은 글이 있는지 알려 준다 */
function askBox(el, id) {
  const now = () => byId('props', id), q = s => el.querySelector(s), first = now(); if (!first) return () => false;
  const who = Paper.side(first.trade); const NAMES1 = ['name', 'phone', 'keeper', 'keeperTel']; let was = [first.owner, first.phone, first.keeper, first.keeperTel].map(v => v || '');
  el.innerHTML = `<h3>매물 의뢰 정보</h3><form class="askForm"><div class="grid"><label>${who} (소유자명)<input name="name" maxlength="60" autocomplete="off" value="${esc(was[0])}"></label><label>${who} 전화<input name="phone" maxlength="40" autocomplete="off" value="${esc(was[1])}"></label><label>관리인<input name="keeper" maxlength="60" autocomplete="off" value="${esc(was[2])}"></label><label>관리인 전화<input name="keeperTel" maxlength="40" autocomplete="off" value="${esc(was[3])}"></label><label class="wide">의뢰 내용<textarea name="text" rows="3" maxlength="2000" placeholder="예: 2월 말까지 거래 희망, 가격 조정 가능"></textarea></label></div><p class="row"><button class="main">의뢰 기록</button><span id="askSay" role="status"></span></p></form><div id="askList"></div>`;
  const val = n => q(`[name=${n}]`).value.trim(), tell = t => { q('#askSay').textContent = t; };
  const list = () => { const l = Paper.asks(now() || {}); q('#askList').innerHTML = l.length ? table(['기록한 때', '의뢰인', '의뢰 내용', '적은 사람', '담당', ''], l.map(a => `<tr><td>${Paper.stamp(a.at)}</td><td>${esc(a.side)} <b>${esc(a.name)}</b><small>${esc(a.phone)}</small></td><td class="desc">${esc(a.text)}${(a.log || []).map(x => `<small>${Paper.stamp(x.at)} ${esc(x.by)}: ${esc(x.text)}</small>`).join('')}</td>${td(a.by)}${td(a.who || a.by)}<td><button type="button" data-h="${esc(a.k)}">이관</button> ${canDel() ? `<button type="button" data-k="${esc(a.k)}">삭제</button>` : ''}</td></tr>`), '') : '<p class="help">아직 의뢰 기록이 없습니다. 기록하면 날짜와 시각이 저절로 남습니다.</p>'; };
  const save = async () => { await persist('props'); const s = $('#list'); if (tab === 'props' && s) s.innerHTML = V.props.list(); list(); };
  q('form').onsubmit = async e => {
    e.preventDefault(); const b = q('.main'), p = now(); if (b.disabled) return; if (!p) return tell('그사이 다른 직원이 삭제한 물건이라 기록하지 못했습니다.'); const now1 = NAMES1.map(val), text = val('text'), keep = now1[2] !== was[2] || now1[3] !== was[3], log = text || now1[0] !== was[0] || now1[1] !== was[1] || (now1[0] && !keep); if (!log && !keep) return tell('적은 내용이 없습니다.'); b.disabled = true;
    try { const [k, v] = Paper.ask(p, Gate.me.name, now1[0], now1[1], text, Gate.me.code); Object.assign(p, { ...(log ? { [k]: v } : {}), owner: v.name, phone: v.phone, keeper: now1[2], keeperTel: now1[3], edited: today() }); was = now1; q('[name=text]').value = ''; await save(); tell(log ? `${Paper.stamp(v.at)}에 기록했습니다.` : '관리인을 저장했습니다.'); }
    catch (err) { tell(`기록하지 못했습니다: ${err.message}`); } finally { b.disabled = false; }
  };
  let sure = '';
  q('#askList').onclick = async e => { const h = e.target.closest('[data-h]'); if (h) return void await askHand(id, h.dataset.h, list, tell); const b = e.target.closest('[data-k]'), p = now(); if (!b || !p) return; if (sure !== b.dataset.k) { sure = b.dataset.k; b.textContent = '한 번 더 누르면 삭제'; return; } sure = ''; delete p[b.dataset.k]; await save(); tell('기록을 삭제했습니다.'); };
  list(); return () => el.isConnected && (!!val('text') || NAMES1.some((n, i) => val(n) !== was[i]));
}

async function askHand(id, k, list, tell) {
  const a = byId('props', id)?.[k]; if (!a) return;
  const r = await Gate.form(`<h2>의뢰 담당자 이관</h2><p>${esc(Paper.stamp(a.at))} 의뢰, 지금 담당: ${esc(a.who || a.by)}</p><label>새 담당자<select name="to"><option value="">고르세요</option>${Team.people().filter(p => p.code !== a.staff).map(p => `<option value="${esc(p.code)}">${esc(p.name)}</option>`).join('')}</select></label><label>전할 말<input name="why" maxlength="200" autocomplete="off"></label><p class="help">넘긴 사람과 시각은 이 의뢰 기록에 남습니다. 새 담당자는 물건관리에서 ‘내가 맡은 의뢰’를 고르면 볼 수 있습니다.</p>`, async v => (v('to') ? { to: v('to'), why: v('why').trim() } : { error: '새 담당자를 골라 주세요' }), true);
  const p = r && byId('props', id); if (!p) return; if (!p[k]) return tell('그사이 삭제된 기록입니다.'); const to = { code: r.to, name: Team.nameOf(r.to) }; p[k] = Paper.askHand({ ...p[k], k }, to, Gate.me.name, r.why); await persist('props'); list(); tell(`${to.name}에게 넘겼습니다.`);
}

// ---------- 직원과 설정 (관리자) ----------
const time = t => new Date(t).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
let office = null;
// 서버를 만드는 항목은 개발자에게만 보인다. 주소 끝에 #dev 를 붙여 한 번 열면 이 PC에서는 계속 보인다.
// 화면만 정리하는 것이고, 다른 업소를 보는 권한은 서버가 따로 확인한다.
async function isMaker() { if (location.hash === '#dev') await Gate.set('maker', true); return !!await Gate.get('maker'); }
addEventListener('hashchange', async () => { if (await isMaker() && tab === 'admin' && Gate.unlocked) admin(); });
async function admin() {
  const [r, conn, note, mine] = await Promise.all([Gate.call('staff'), Gate.get('conn'), Gate.get('copyNote'), Gate.get('serverToken')]), maker = await isMaker();
  if (r.error) { view.innerHTML = `<p class="empty">${esc(r.error)}.</p>`; Gate.lock(); return; }
  office = r;
  const wait = r.requests.filter(q => q.state === '대기');
  $('[data-t=staff]').textContent = `직원관리${wait.length ? ` (요청 ${wait.length})` : ''}`;
  if (tab === 'staff') { const [work] = await Promise.all([WorkUI.admin(), Pledge.read()]); if (tab !== 'staff') return; view.innerHTML = `${work}<div class="two staffs"><section>
<h2>엑셀 승인 요청 ${wait.length}건</h2>${table(['요청한 때', '직원', '내용', '건수', '결정'], wait.map(q => `<tr>${td(time(q.at))}${td(`${q.name} (${q.code})`)}${td(q.what)}<td class="r">${q.rows}</td><td><div class="row">${btn('yes', q.id, '승인')}${btn('no', q.id, '거절')}</div></td></tr>`), '기다리는 요청이 없습니다.')}
<div class="head"><h2>직원 코드</h2><button type="button" class="main" data-act="staffAdd">직원 추가</button></div><p class="help">‘엑셀 바로 저장’을 끄면 직원이 저장할 때마다 승인이 필요합니다. ‘삭제 권한’을 끄면 물건, 고객, 통화, 계약을 지울 수 없습니다. ‘계약서 권한’은 직원마다 고릅니다. ‘다른 직원 통화기록’을 켜면 그 직원이 모든 직원의 통화를 보고, 끄면 자기가 적었거나 맡은 통화만 봅니다. ‘순위체크 하기’와 ‘순위 결과 보기’도 직원마다 켜고 끕니다. 다른 직원의 결과까지 보이게 하려면 ‘순위체크’ 메뉴에서 ‘결과를 직원과 공유’를 켜세요. ‘본인 계약서만’은 자기가 쓴 계약만 보고, ‘회사 전체 보기’는 다른 직원의 계약도 보지만 고치거나 지울 수는 없습니다. 관리자는 모든 계약을 보고 고칠 수 있습니다. ‘계약서 사본보기’를 켜면 그 직원이 볼 수 있는 계약의 계약서 사진도 봅니다. 끄면 사진을 올릴 수만 있습니다. ‘관리자 권한’을 켜면 직원관리, 손익관리, 설정까지 관리자처럼 쓰며, 이 권한은 대표 관리자만 주고 뺄 수 있습니다.</p>
${(n => (n && !oldDeal() ? `<p class="help"><b>계약서 권한을 아직 고르지 않은 직원이 ${n}명 있습니다.</b> 고를 때까지 그 직원은 계약을 보거나 쓸 수 없습니다.</p>` : ''))(r.staff.filter(s => !s.boss && s.paper == null).length)}
${table(['코드', '이름', '프로그램 사용', '엑셀 바로 저장', '삭제 권한', '다른 직원 통화기록', '순위체크 하기', '순위 결과 보기', '계약서 권한', '계약서 사본보기', '관리자 권한', '계좌번호', '서약서', '할 일'], r.staff.map(s => `<tr><td><b>${esc(s.code)}</b></td>${td(s.name)}<td><input type="checkbox" data-act="use" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 프로그램 사용"${s.use ? ' checked' : ''}></td><td><input type="checkbox" data-act="xl" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 엑셀 바로 저장"${s.boss ? ' checked disabled' : s.excel ? ' checked' : ''}></td><td><input type="checkbox" data-act="dl" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 삭제 권한"${s.boss ? ' checked disabled' : s.noDel ? '' : ' checked'}></td><td><input type="checkbox" data-act="ca" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 다른 직원 통화기록 보기"${s.boss ? ' checked disabled' : s.calls ? ' checked' : ''}></td>${[['rr', 'rankRun', '순위체크 하기'], ['rs', 'rankSee', '순위체크 결과 보기']].map(([a, k, t]) => `<td><input type="checkbox" data-act="${a}" data-id="${esc(s.code)}" aria-label="${esc(s.name)} ${t}"${s.boss ? ' checked disabled' : s[k] === false ? '' : ' checked'}></td>`).join('')}<td>${s.boss ? '모든 계약' : `<select data-paper="${esc(s.code)}" aria-label="${esc(s.name)} 계약서 권한"${oldDeal() ? ' disabled' : ''}>${paperOpts(s.paper)}</select>`}</td><td><input type="checkbox" data-act="sv" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 계약서 사본보기"${s.boss ? ' checked disabled' : s.scan ? ' checked' : ''}></td><td><input type="checkbox" data-act="bs" data-id="${esc(s.code)}" aria-label="${esc(s.name)} 관리자 권한"${s.boss ? ' checked' : ''}${Gate.me.boss ? ' disabled' : ''}></td><td>${s.bank?.n ? `${esc([s.bank.b, s.bank.n].filter(Boolean).join(' '))}<small>${esc(s.bank.h)}</small>` : '<small>없음</small>'}</td><td>${Pledge.cell(s)}</td><td><div class="row">${btn('staffEdit', esc(s.code), '수정')}${btn('staffDel', esc(s.code), '삭제')}</div></td></tr>`), '등록한 직원이 없습니다.')}${Pledge.rest()}</section><section><details><summary>사용 기록</summary>${table(['때', '누가', '내용'], r.logs.map(l => `<tr>${td(time(l.at))}${td(l.who)}${td(l.what)}</tr>`), '기록이 없습니다.')}</details></section></div>`; return; }
  view.innerHTML = `<div class="two"><section>
<h2>상호와 사무소 정보</h2><p>프로그램 제목: <b id="brandNow">세븐매물관리프로그램${DB.shop.brand ? `(${esc(DB.shop.brand)})` : ''}</b></p><p id="shopNow">${esc(DB.shop.name || '아직 넣지 않았습니다')} ${esc(DB.shop.tel || '')}</p><button type="button" data-act="shop">상호와 사무소 정보 수정</button>
${Feed.html()}${mapBox()}
<h2>관리자 서버</h2>${conn ? `${Gate.me.hosted && Gate.me.wipe !== undefined ? `<p>지금 로그인: <b>${Gate.me.dev ? '개발자' : Gate.me.demo ? '시연용 업소' : '일반 업소'}</b>${Gate.me.boss ? ' (권한받은 관리자)' : ''} </p>` : ''}<p>연결되어 있습니다. 직원 PC에서는 아래 코드를 넣으면 됩니다.</p>${Gate.me.hosted ? `<p>${Gate.me.consent ? `물건, 고객, 계약 사본을 서버에 저장하고 있습니다. ${note?.error ? `<b>마지막 저장 실패: ${esc(note.error)}.</b>` : note?.at ? `마지막 저장: ${time(note.at)}` : '곧 처음 저장합니다.'}${Gate.me.boss ? '' : ' <button type="button" data-act="agreeOff">동의 거두고 사본 지우기</button>'}` : '물건, 고객, 계약은 이 PC에만 저장됩니다.' + (Gate.me.boss ? '' : ' <button type="button" data-act="agreeOn">서버에 사본 저장</button>')}</p>` : ''}<button type="button" data-act="code">직원용 연결 코드 복사</button> <button type="button" data-act="cut">연결 끊기</button>${(Gate.me.dev || (maker && !Gate.me.hosted)) && conn.token === mine ? ' <button type="button" data-act="serverFile">서버 파일 저장</button>' : ''}` : `<p>지금은 이 PC에서만 직원 코드가 통합니다. 다른 PC의 직원을 관리하고 메일을 받으려면 서버를 연결하세요. 서버에서는 관리자 비밀번호와 직원을 새로 등록합니다.</p><p><button type="button" class="main" data-act="join">서버 연결하기</button></p>${maker ? `<details><summary>직접 운영하는 서버 만들기 (개발자용)</summary><ol><li><button type="button" data-act="serverFile">서버 파일 저장</button>을 눌러 office.php를 받습니다. 연결 암호가 들어 있으니 다른 사람에게 주지 마세요.</li><li>호스팅어 hPanel에서 웹사이트의 파일 관리자를 열고 public_html 안에 office.php를 올립니다.</li><li>크롬에서 https://내도메인/office.php 를 한 번 열어 오류가 없는지 봅니다. 그 뒤로는 열 일이 없습니다.</li><li>그 주소로 <button type="button" data-act="link">연결하기</button></li></ol></details><details><summary>호스팅 없이 구글로 연결하기</summary><ol><li><a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">Apps Script 새 프로젝트</a>를 관리자 구글 계정으로 엽니다.</li><li><button type="button" data-act="script">서버 코드 복사</button>한 내용을 붙여 넣고 저장합니다.</li><li>배포, 새 배포, 웹 앱을 고릅니다. 실행 계정은 ‘나’, 액세스 권한은 ‘모든 사용자’입니다.</li><li>나온 웹 앱 주소로 <button type="button" data-act="link">연결하기</button></li></ol></details>` : ''}`}

${Share.box()}
${Team.box()}
${Photos.drives()}</section><section>${await Backup.html()}</section><section><h2>물건 파일 넣기</h2><p>엑셀이나 구글 시트에서 옮긴 물건 파일을 물건관리에 더합니다. 있던 물건은 지우거나 바꾸지 않습니다.</p><p><button type="button" data-act="intake">물건 파일 고르기</button></p></section></div>${Gate.me.dev ? '<h2>업소 관리 (개발자)</h2><p class="help">이 서버를 쓰는 모든 업소입니다. 자료를 열면 그 업소의 사용 기록에도 남습니다.</p><div id="offices"><p class="help">불러오는 중입니다.</p></div>' : ''}`;
  if (Gate.me.dev) await offices();
}
async function done(p, t) { const r = await p; if (r.error) say(r.error + '.'); else if (t) say(t); await admin(); }
const PAPERS = [['0', '쓸 수 없음'], ['1', '본인 계약서만'], ['all', '회사 전체 보기']], paperVal = v => (v === 'all' ? 'all' : v === '1'), paperOpts = v => `${v == null ? '<option value="" selected>고르세요</option>' : ''}${PAPERS.map(([k, t]) => `<option value="${k}"${v != null && k === (v === 'all' ? 'all' : v ? '1' : '0') ? ' selected' : ''}>${t}</option>`).join('')}`;
view.addEventListener('change', async e => {
  const el = e.target, s = el.dataset.paper && office?.staff.find(x => x.code === el.dataset.paper); if (!s || !el.value) return; el.disabled = true;
  await done(Gate.call('staffSave', { ...s, paper: paperVal(el.value) }), `${s.name}: ${el.selectedOptions[0].textContent}. 직원 PC와 휴대폰에는 5분 안에 적용됩니다.`);
});
const rankBtn = () => { $('[data-t=rank]').hidden = Gate.me.rankRun === false && Gate.me.rankSee === false; };
const oldDeal = () => Gate.me.hosted && Gate.me.paperAll === undefined; // 서버가 예전 버전
async function adminAct(act, id, el) {
  const s = office?.staff.find(x => x.code === id), copy = async (t, m) => { await navigator.clipboard.writeText(t); say(m); };
  if (act === 'yes' || act === 'no') return done(Gate.call('decide', { id, ok: act === 'yes' }), act === 'yes' ? '승인했습니다. 직원이 24시간 안에 한 번 저장할 수 있습니다.' : '거절했습니다.');
  if (act === 'dl') { if (Gate.me.hosted && Gate.me.noDel === undefined) { await admin(); return say('관리자 서버가 아직 새 버전이 아니라 삭제 권한을 바꿀 수 없습니다.'); } return done(Gate.call('staffSave', { ...s, noDel: !el.checked }), el.checked ? '삭제할 수 있게 했습니다.' : '삭제를 막았습니다. 직원 PC에는 5분 안에 적용됩니다.'); }
  if (act === 'ca') { if (s.calls === undefined) { await admin(); return say('관리자 서버가 아직 새 버전이 아니라 바꿀 수 없습니다.'); } return done(Gate.call('staffSave', { ...s, calls: el.checked }), `${s.name}: ${el.checked ? '다른 직원의 통화기록도 봅니다' : '자기가 적었거나 맡은 통화만 봅니다'}. 직원 PC와 휴대폰에는 1분 안에 적용됩니다.`); }
  if (act === 'sv') { if (s.scan === undefined) { await admin(); return say('관리자 서버가 아직 새 버전이 아니라 바꿀 수 없습니다.'); } return done(Gate.call('staffSave', { ...s, scan: el.checked }), `${s.name}: 계약서 사본을 ${el.checked ? (s.paper ? '볼 수 있습니다' : '볼 수 있게 했지만, 계약서 권한도 골라야 보입니다') : '볼 수 없습니다'}. 직원 PC와 휴대폰에는 5분 안에 적용됩니다.`); }
  if (act === 'rr' || act === 'rs') { const k = act === 'rr' ? 'rankRun' : 'rankSee'; if (s[k] === undefined) { await admin(); return say('관리자 서버가 아직 새 버전이 아니라 바꿀 수 없습니다.'); } return done(Gate.call('staffSave', { ...s, [k]: el.checked }), `${s.name}: ${act === 'rr' ? '순위체크를' : '순위체크 결과를'} ${el.checked ? (act === 'rr' ? '할 수 있습니다' : '볼 수 있습니다') : (act === 'rr' ? '할 수 없습니다' : '볼 수 없습니다')}. 직원 PC에는 1분 안에 적용됩니다.`); }
  if (act === 'bs') {
    if (s.boss === undefined) { await admin(); return say('관리자 서버가 아직 새 버전이 아니라 관리자 권한을 줄 수 없습니다.'); }
    const on = el.checked, r = await Gate.form(on ? `<h2>관리자 권한을 줄까요?</h2><p>${esc(s.name)} (${esc(s.code)}) 직원이 자기 코드와 비밀번호로 아래 일을 할 수 있습니다.</p><ul><li>직원 추가와 수정, 엑셀 요청 승인, 직원 근태와 점수 보기</li><li>손익관리와 설정 열기, 엑셀 바로 저장, 물건 삭제, 계약서 쓰기</li></ul><p>대표 관리자 비밀번호 변경, 자료 보관 동의 거두기, 다른 관리자 직원 바꾸기는 할 수 없습니다.</p><label>${esc(s.name)} 직원의 새 비밀번호 (8자 이상)<input name="p" type="password" autocomplete="new-password" required minlength="8"></label><p class="help">정한 비밀번호를 직원에게 알려 주세요. 직원은 다시 로그인해야 합니다.</p>` : `<h2>관리자 권한을 뺄까요?</h2><p>${esc(s.name)} (${esc(s.code)}) 직원은 일반 직원이 되고, 다시 로그인해야 합니다. 비밀번호는 그대로입니다.</p>`, v => Gate.call('staffSave', { ...s, boss: on, pw: v('p') }), true);
    await admin(); if (r) say(on ? '관리자 권한을 주었습니다.' : '관리자 권한을 뺐습니다.'); return;
  }
  if (act === 'use' || act === 'xl') return done(Gate.call('staffSave', { ...s, [act === 'use' ? 'use' : 'excel']: el.checked }), '권한을 바꿨습니다.');
  if (act === 'staffAdd' || act === 'staffEdit') {
    const r = await Gate.form(`<h2>직원 ${s ? '수정' : '추가'}</h2><label>직원 코드<input name="c" value="${esc(s?.code)}" ${s ? 'readonly' : 'required'} autocomplete="off"></label><label>이름<input name="n" value="${esc(s?.name)}" required autocomplete="off"></label><label>비밀번호 ${s ? '(바꿀 때만)' : '(6자 이상)'}<input name="p" type="password" autocomplete="new-password" ${s ? '' : 'required'}></label>${s?.boss || oldDeal() ? '' : `<label>계약서 권한<select name="d" required>${paperOpts(s?.paper)}</select></label>`}${s && !s.bank ? '' : `<h3>지급 계좌</h3><p class="help">관리자만 봅니다. 손익관리의 담당자별 지급에 나옵니다.</p><label>은행<input name="bb" value="${esc(s?.bank?.b)}" maxlength="20" autocomplete="off"></label><label>계좌번호<input name="bn" value="${esc(s?.bank?.n)}" maxlength="30" inputmode="numeric" autocomplete="off"></label><label>예금주<input name="bh" value="${esc(s?.bank?.h)}" maxlength="30" autocomplete="off"></label>`}${Pledge.fields(s)}`, async v => Gate.call('staffSave', { ...Pledge.values(), ...(document.querySelector('dialog.gate [name=bn]') ? { bank: { b: v('bb'), n: v('bn'), h: v('bh') } } : {}), isNew: !s, code: v('c'), name: v('n'), pw: v('p'), use: s ? s.use : true, excel: s ? s.excel : false, noDel: !!s?.noDel, ...(document.querySelector('dialog.gate [name=d]') ? { paper: paperVal(v('d')) } : {}) }), true);
    if (r) { await admin(); say(!s && Pledge.values().docs?.length ? '직원을 추가했습니다. 직원이 휴대폰에서 로그인하면 서약서가 먼저 나옵니다.' : '직원 정보를 저장했습니다.'); } return;
  }
  if (act === 'staffDel') { if (await Gate.form(`<h2>삭제할까요?</h2><p>${esc(s.name)} (${esc(s.code)}) 직원은 바로 사용할 수 없게 됩니다.</p>`, async () => Gate.call('staffDelete', { code: id }), true)) { await admin(); say('직원을 삭제했습니다.'); } return; }
  if (act === 'shop') { const r = await edit('사무소 정보', SHOP, DB.shop); if (r) { r.brand = String(r.brand || '').trim().slice(0, 20); for (const k of ['rep1', 'rep2']) r[k] = String(r[k] || '').trim().slice(0, 500); DB.shop = r; await persist('shop'); const t = await Pledge.shop(true); await admin(); say(t || '저장했습니다.'); } return; }
  if (act === 'join') { if (!Gate.LIVE) return say('데모에서는 서버를 연결할 수 없습니다.'); if (await Gate.joinForm('서버 연결하기', true)) location.reload(); return; }
  if (act === 'agreeOn') { if (await Gate.form(`<h2>자료 보관 동의</h2>${Gate.CONSENT}`, () => Gate.consent(true), true)) { await admin(); say('곧 서버에 사본을 저장합니다.'); } return; }
  if (act === 'agreeOff') { if (await Gate.form('<h2>동의를 거둘까요?</h2><p>서버에 있는 이 업소의 물건, 고객, 계약 사본과 직원 서약서를 모든 PC의 것까지 지웁니다. 각 PC에 있는 원래 자료는 그대로 남습니다.</p>', () => Gate.consent(false), true)) { await admin(); say('서버의 사본을 지웠습니다.'); } return; }
  if (act === 'mapSame' || act === 'mapPick') return mapMode(act, id, el);
  if (act === 'mapSync') return syncDialog();
  if (act === 'mapSet') return mapSetup();
  if (act === 'mapCut') return mapCut();
  if (act === 'feedNow') return getMine();
  if (act === 'feedSet') return Feed.setup();
  if (act.startsWith('of')) return officesAct(act, id, el);
  if (act === 'script') { let t = await Gate.get('serverToken'); if (!t) { t = Gate.id() + Gate.id(); await Gate.set('serverToken', t); } return copy(serverScript(t), '서버 코드를 복사했습니다.'); }
  if (act === 'serverFile') {
    if (!Gate.LIVE) return say('데모에서는 서버 파일을 만들 수 없습니다.');
    const r = await Gate.form('<h2>서버 파일 저장</h2><label>승인 요청과 순위 결과를 받을 관리자 이메일<input name="m" type="email" required autocomplete="email"></label>', async v => { const m = v('m').trim(); return /^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(m) ? { mail: m } : { error: '이메일 주소를 확인해 주세요' }; }, true);
    if (!r) return;
    let t = await Gate.get('serverToken'); if (!t) { t = Gate.id() + Gate.id(); await Gate.set('serverToken', t); }
    const b64 = async f => { const b = new Uint8Array(await (await fetch(f)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }, read = async f => (await fetch(f)).text(), forms = await read('forms.js') + await read('sheet/spec.js') + await read('sheets.js'), bg = await read('background.js'), work = await read('work.js'), papers = await read('paper.js'), of = n => bg.match(new RegExp(`const ${n} = '([^']+)'`))[1]; // 승인 시트 주소는 한곳에만 적어 둔다
    const php = Object.entries({ __TOKEN__: t, __MAIL__: r.mail, __CHECK_URL__: of('REPORT_URL'), __CHECK_TOKEN__: of('REPORT_TOKEN'), __SALE__: await b64('server/sale1.png'), __LEASE__: await b64('server/lease1.png'), __ICON__: await b64('icons/128.png'), __DEMO__: await b64('server/demo1.png'), __MOBILE__: btoa(unescape(encodeURIComponent((await read('server/mobile.html.txt')).replace('/*__WORK__*/', () => work).replace('/*__PAPER__*/', () => papers).replace('/*__FORMS__*/', () => forms)))) }).reduce((s, [a, b]) => s.replace(a, () => b), await read('server/office.php.txt'));
    Gate.save(new Blob([php], { type: 'application/octet-stream' }), 'office.php'); return say('office.php를 저장했습니다. 다운로드 폴더에서 확인해 주세요.');
  }
  if (act === 'link') { if (!Gate.LIVE) return say('데모에서는 서버를 연결할 수 없습니다.'); const r = await Gate.form('<h2>관리자 서버 연결</h2><label>서버 주소<input name="u" inputmode="url" required autocomplete="off" value="' + esc(await Gate.get('serverUrl') || Gate.SERVER) + '"></label>', async v => Gate.useServer(v('u').trim(), await Gate.get('serverToken')), true); if (r) location.reload(); return; }
  if (act === 'code') return copy(btoa(JSON.stringify({ ...await Gate.get('conn'), more: !!await Gate.get('consentMore') })), '연결 코드를 복사했습니다. 직원에게만 전해 주세요.');
  if (act === 'cut') { if (await Gate.form('<h2>연결을 끊을까요?</h2><p>이 PC에서는 서버의 직원 코드로 로그인할 수 없게 됩니다. 서버에 있는 직원 정보는 그대로 남고, 이 PC에서 올린 물건, 고객, 계약 사본은 지웁니다.</p>', async () => { if (Gate.me.hosted) { const r = await Gate.call('copyDelete', { device: await Gate.device() }); if (r.error) return r; } return { ok: true }; }, true)) { await Gate.set('conn', null); location.reload(); } return; }
  if (act === 'intake') return Intake.act();
  if (/^(bk|backup$|restore$)/.test(act)) return Backup.act(act, id);
}

// ---------- 공적장부로 확인·설명서 채우기 ----------
const LEDGER_BOX = `<div class="ledger"><div class="row"><button type="button" data-led="get">공적장부 가져오기</button><button type="button" data-led="reg">등기사항증명서 넣기</button></div><div data-led="paste" hidden><label>인터넷등기소에서 받은 등기사항증명서를 열어 전체를 복사(Ctrl+A, Ctrl+C)한 뒤 붙여 넣으세요. 발급할 때 ‘주요 등기사항 요약’을 포함해야 합니다.<textarea rows="5"></textarea></label><button type="button" data-led="put">권리관계 채우기</button></div><div data-led="out" role="status"></div></div>`;
let regions = null;
async function askLedger(p) {
  if (!Gate.LIVE) return { ok: true, ...LEDGER_DEMO };
  if (!Gate.me.hosted) return { error: '공적장부를 가져오려면 설정에서 서버를 연결해 주세요' };
  regions ||= await (await fetch('land/regions.json')).json();
  const k = Ledger.pnu(p.addr, regions); if (k.error) return k;
  return lookup(k.pnu, p.ho || '');
}
async function lookup(pnu, ho) {
  const r = await Gate.call('ledger', { pnu, ho }); if (r.error || !r.land) return r;
  const l = await Ledger.land(r.land, pnu, ho);
  return { ok: true, data: { ...r.data, ...l.data }, errors: { ...r.errors, ...l.errors } };
}
// 양식 위에 붙는다. 빈칸만 채우고, 이미 적은 값과 다르면 바꿀지 묻는다
function ledgerBox(c) {
  const p = c.prop, box = $('#paperSide'), q = n => box.querySelector(`[data-led=${n}]`), out = q('out'), S = sheet, isLand = S.form === 'land';
  const put = (v, todo, title) => {
    let n = 0; const diff = [], same = x => x.replace(/[\s,]/g, '');
    for (const [k, t] of Object.entries(v)) {
      if (!S.has(k)) continue;
      const old = S.get(k), near = !/^[\d,.]+$/.test(old) && same(t).includes(same(old)); // ‘철근콘크리트’ → ‘철근콘크리트구조’처럼 장부 값이 더 자세하면 바꾼다
      if (k.includes('.')) { if (!old) { S.toggle(k); S.mark(k); n++; } } else if (!old || (near && old !== t)) { S.set(k, t); S.mark(k); n++; } else if (same(old) !== same(t)) diff.push([k, old, t]);
    }
    S.keep();
    out.innerHTML = `<p><b>${esc(title)} ${n}개 항목을 채웠습니다.</b> 색이 있는 칸을 확인하세요.</p>${diff.length ? `<p><b>이미 적은 값과 다른 항목</b></p><ul>${diff.map(([k, a, b], i) => `<li>${esc(S.label(k))}: 적은 값 ‘${esc(a)}’, 장부 값 ‘${esc(b)}’ <button type="button" data-swap="${i}">장부 값으로 바꾸기</button></li>`).join('')}</ul>` : ''}${todo.length ? `<p><b>직접 확인할 것</b></p><ul>${todo.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}`;
    out.querySelectorAll('[data-swap]').forEach(b => { b.onclick = () => { const [k, , t] = diff[b.dataset.swap]; S.set(k, t); S.mark(k); S.keep(); b.closest('li').remove(); }; });
  };
  const get = async () => {
    q('get').disabled = true; out.innerHTML = '<p>건축물대장, 토지, 토지이용계획, 공시가격을 가져오는 중입니다.</p>';
    const r = await askLedger(p).catch(e => ({ error: e.message })); if (!out.isConnected || sheet !== S) return; // 그사이 창을 닫았다
    q('get').disabled = false;
    if (r.error) { out.innerHTML = `<p><b>${esc(r.error)}.</b></p>`; return; }
    const f = Ledger.fill(r, p); if (f.from.length) c.ledgerAt = today();
    put(f.v, f.todo, f.from.length ? `${f.from.join(', ')}에서` : '가져온 장부가 없어');
  };
  q('get').onclick = get;
  q('reg').onclick = () => { q('paste').hidden = !q('paste').hidden; };
  q('put').onclick = () => { const t = q('paste').querySelector('textarea'), r = Ledger.registry(t.value, isLand); if (r.error) { out.innerHTML = `<p><b>${esc(r.error)}.</b></p>`; return; } t.value = ''; q('paste').hidden = true; put(r.v, ['등기 요약은 참고용입니다. 갑구와 을구 원문, 신탁과 공동담보 여부를 함께 확인하세요.'], '등기사항증명서에서'); };
  if (!c.ledgerAt && !c.check?.ledgerAt && (!Gate.LIVE || Gate.me.ledger)) get();
}
const LEDGER_DEMO = { errors: {}, data: {
  title: [{ mgmBldrgstPk: '1', dongNm: '', mainPurpsCdNm: '업무시설', etcPurps: '사무소', strctCdNm: '철근콘크리트구조', useAprDay: '20150731', rserthqkDsgnApplyYn: '1', rserthqkAblty: 'VII-0.204g', rideUseElvtCnt: 2, emgenUseElvtCnt: 1, indrAutoUtcnt: 42, bcRat: 55.2, vlRat: 398.1 }],
  land: [{ pnu: '0', stdrYear: '2026', lndcgrCodeNm: '대', lndpclAr: '820', roadSideCodeNm: '중로한면', pblntfPclnd: '12500000' }], landPrice: [{ pnu: '0', stdrYear: '2026', pblntfPclnd: '12500000' }],
  use: [['준공업지역', '포함'], ['지구단위계획구역', '포함'], ['중로2류(폭 15m~20m)', '접합'], ['과밀억제권역', '포함'], ['가축사육제한구역', '포함']].map(([a, b]) => ({ pnu: '0', prposAreaDstrcCodeNm: a, cnflcAtNm: b })), house: [] } };

// ---------- 업소 관리 (개발자만. 권한은 서버가 확인한다) ----------
let OF = null;
const many = n => `${n[0]} / ${n[1]} / ${n[2]}`;
async function offices() {
  const r = await Gate.call('offices'), box = $('#offices'); if (!box) return;
  if (r.error) { box.innerHTML = `<p class="help">${esc(r.error)}.</p>`; return; }
  OF = r.offices;
  box.innerHTML = `<p class="help">아래 API 키는 개발자만 한 번 넣습니다. 이 서버를 쓰는 모든 업소에 바로 적용되고, 사용자 화면에는 입력칸이 없습니다.</p><p>공적장부 인증키: 건축물대장 ${r.keys?.data ? '등록됨' : '<b>없음</b>'}, 토지·공시가격 ${r.keys?.land ? '등록됨' : '<b>없음</b>'} <button type="button" data-act="ofKeys">인증키 넣기</button></p><p>네이버 지도 키: ${r.keys?.naver ? '등록됨' : '<b>없음</b>'} <button type="button" data-act="ofNaver">네이버 지도 키 넣기</button></p><p>구글 드라이브 연결 준비: ${r.keys?.google ? '완료' : '<b>아직</b>'} <button type="button" data-act="ofGoogle">구글 연결 준비</button></p><p>물건 전체 삭제 비밀번호: ${r.wipe ? '정해 두었습니다' : '<b>없음</b> (정하기 전에는 아무도 전체 삭제를 할 수 없습니다)'} <button type="button" data-act="ofWipe">삭제 비밀번호 ${r.wipe ? '바꾸기' : '정하기'}</button></p><p><button type="button" class="main" data-act="ofAll">모든 업소 자료 한 번에 보기</button></p>` + table(['업소', '이메일', '연결한 날', '직원', '물건 / 고객 / 계약', '마지막 저장', '서버 사용', '시연용', '할 일'], OF.map(o => `<tr><td><b>${esc(o.shop || '이름 없음')}</b>${o.mine ? ' (내 업소)' : ''}</td>${td(o.email)}${td(o.at ? new Date(o.at).toLocaleDateString('ko-KR') : '-')}<td class="r">${o.staff}</td>${td(o.consent ? many(o.n) : '동의 안 함')}${td(o.last ? time(o.last) : '-')}<td><input type="checkbox" data-act="ofUse" data-id="${esc(o.id)}" aria-label="${esc(o.shop || o.email)} 서버 사용"${o.use ? ' checked' : ''}${o.mine ? ' disabled' : ''}></td><td>${o.mine ? '' : `<input type="checkbox" data-act="ofDemo" data-id="${esc(o.id)}" aria-label="${esc(o.shop || o.email)} 시연용"${o.demo ? ' checked' : ''}>`}</td><td><div class="row">${btn('ofView', esc(o.id), '보기')}${o.mine ? '' : btn('ofDel', esc(o.id), '삭제')}</div></td></tr>`), '연결한 업소가 없습니다.');
}
// ---------- 개발자: 업소 자료의 모든 항목 보기와 엑셀 ----------
const flat = (groups, first) => groups.flatMap(([h, fs], i) => fs.filter(f => f[2] !== 'rrn').map(([k, l, kind]) => [k, i < first ? l : `${h} ${l}`, kind]));
const RANK = [['no', '네이버 매물번호'], ['road', '도로명주소'], ['address', '구주소(지번)'], ['building', '건물명'], ['name', '네이버 매물명'], ['dong', '동'], ['floor', '층'], ['type', '종류'], ['trade', '거래'], ['price', '가격'], ['area', '전용면적(㎡)'], ['py', '전용면적(평)'], ['brokers', '올린 업체 수'], ['names', '업체 이름'], ['rank', '내 순위'], ['feature', '매물 특징']];
// [이름, 자료에서 꺼내기, 항목, 화면에 보일 칸]
const KINDS = [
  ['계약', d => d.contracts, c => [['prop.addr', '소재지'], ['prop.name', '건물·단지'], ['prop.dong', '동'], ['prop.ho', '호'], ['trade', '거래'], ...flat(contractFields(c), 1), ...flat(fixedFields(c).slice(0, -1), 0)], [['계약일', c => c.date], ['상태', c => c.state], ['소재지', c => F.full(c.prop || {})], ['금액', price], ['당사자', c => [F.names(c, 0), F.names(c, 1)].filter(Boolean).join(' / ')]]],
  ['고객', d => d.clients, () => flat(CLIENT, 9), [['이름', c => c.name], ['전화', c => c.phone], ['구분', c => c.kind], ['등급', c => c.state], ['찾는 조건', c => [c.type, c.area, c.budget].filter(Boolean).join(' · ')], ['상담 내용', c => c.memo]]],
  ['물건', d => d.props, () => [...flat(PROP, 10), ['title', '매물 특징'], ['desc', '상세 설명']], [['상태', p => p.state], ['종류', p => p.type], ['소재지', p => F.full(p)], ['금액', price], ['매물 특징', p => p.title], ['의뢰인', p => [p.owner, p.phone].filter(Boolean).join(' ')], ['메모', p => p.memo]]],
  ['저장한 특약', d => d.shop?.extra?.clauses, () => [['name', '이름'], ['text', '내용']], [['이름', x => x.name], ['내용', x => x.text]]],
  ['네이버에서 읽은 매물', d => d.shop?.extra?.rank?.rows, () => RANK, [['주소', x => x.road || x.address], ['구주소', x => x.address], ['건물명', x => x.building], ['종류', x => x.type], ['거래', x => x.trade], ['가격', x => x.price], ['내 순위', x => x.rank], ['매물 특징', x => x.feature]]],
];
const filled = (x, fields) => fields.map(([k, l, kind]) => { const v = at(x, k); return [l, v === null || typeof v === 'object' ? '' : kind === 'won' ? F.n(v) || '' : v]; }).filter(f => f[1] !== '');
// sets: [{ shop, who, data }]
function showData(out, sets, title) {
  const many = sets.length > 1, rows = KINDS.map(([, pick]) => sets.flatMap(s => (Array.isArray(pick(s.data)) ? pick(s.data) : []).map(x => ({ s, x }))));
  out.innerHTML = `<div class="tools"><input type="search" placeholder="이름, 주소, 전화로 찾기" aria-label="자료에서 찾기"><button type="button" class="xl">모든 항목 엑셀 저장</button></div>` + KINDS.map(([h, , , cols], k) => `<h3>${h} ${rows[k].length}건</h3>${table([...(many ? ['업소'] : []), ...cols.map(c => c[0]), '모두 보기'], rows[k].map(({ s, x }, i) => `<tr data-row="${k},${i}">${many ? td(s.shop) : ''}${cols.map(c => td(c[1](x))).join('')}<td><button type="button" data-more>펼치기</button>${k ? '' : ' <button type="button" data-paper>계약서 보기</button>'}</td></tr>`), '없습니다.')}`).join('');
  out.querySelector('[type=search]').oninput = e => { const q = e.target.value.trim().toLowerCase(); out.querySelectorAll('.fullrow').forEach(r => r.remove()); out.querySelectorAll('[data-row]').forEach(r => { const [k, i] = r.dataset.row.split(','), { s, x } = rows[k][i]; r.hidden = !!q && !`${s.shop} ${filled(x, KINDS[k][2](x)).map(f => f[1]).join(' ')}`.toLowerCase().includes(q); }); };
  out.onclick = e => {
    const b = e.target.closest('[data-more],[data-paper]'), tr = b?.closest('tr'); if (!tr) return;
    const [k, i] = tr.dataset.row.split(','), { s, x } = rows[k][i];
    if ('paper' in b.dataset) { $('#edit').close(); return openSheet(x, 'contract', s.data.shop || {}, null); }
    if (tr.nextElementSibling?.className === 'fullrow') { tr.nextElementSibling.remove(); b.textContent = '펼치기'; return; }
    tr.insertAdjacentHTML('afterend', `<tr class="fullrow"><td colspan="${tr.cells.length}"><dl class="bk">${[['저장한 사람', s.who], ...filled(x, KINDS[k][2](x))].map(([l, v]) => `<dt>${esc(l)}</dt><dd>${esc(typeof v === 'number' ? v.toLocaleString('ko-KR') : v)}</dd>`).join('')}</dl></td></tr>`); b.textContent = '접기';
  };
  out.querySelector('.xl').onclick = async () => {
    const sheets = KINDS.map(([name, , fields], k) => {
      const list = rows[k].map(({ s, x }) => new Map([['업소', s.shop], ['저장한 사람', s.who], ...filled(x, fields(x))])), head = [...new Set(['업소', '저장한 사람', ...rows[k].flatMap(({ x }) => fields(x).map(f => f[1]))])].filter((h, i) => i < 2 || list.some(m => m.has(h)));
      return { name, head, widths: head.map(h => (/주소|소재지|특약|특징|설명|메모|내용/.test(h) ? 36 : 16)), rows: list.map(m => head.map(h => m.get(h) ?? '')) };
    });
    try { const t = await Gate.excel({ what: `${title} 전체 자료`, file: `업소자료_${title.replace(/[\\/:*?"<>|\s]+/g, '_')}`, sheet: sheets[0], more: sheets.slice(1) }); if (t) say(t); } catch (e) { say(`엑셀을 저장하지 못했습니다: ${e.message}`); }
  };
}
async function allOffices(el) {
  el.disabled = true; const sets = [], miss = [], can = OF.filter(o => o.pcs);
  try {
    for (const [i, o] of can.entries()) {
      say(`업소 자료를 여는 중입니다. ${i + 1}/${can.length}`);
      const r = await Gate.call('office', { id: o.id }); if (r.error) { miss.push(`${o.shop || o.email} (${r.error})`); continue; }
      for (const c of r.copies) { const d = await Gate.call('officeCopy', { id: o.id, device: c.device }); if (d.error) miss.push(`${o.shop || o.email} (${d.error})`); else sets.push({ shop: o.shop || o.email, who: c.who, data: d.data }); }
    }
  } finally { el.disabled = false; }
  const box = $('#edit'), none = OF.filter(o => !o.pcs);
  box.innerHTML = `<div><h2>모든 업소 자료</h2><p>업소 ${can.length}곳, PC ${sets.length}대의 자료입니다.</p>${none.length ? `<p class="help">아직 볼 자료가 없는 업소 ${none.length}곳: ${none.map(o => esc(`${o.shop || o.email}(${o.consent ? '저장 전' : '동의 안 함'})`)).join(', ')}</p>` : ''}${miss.length ? `<p class="help">열지 못한 자료: ${esc(miss.join(', '))}</p>` : ''}<div id="copy"></div><div class="acts"><button type="button" class="main no">닫기</button></div></div>`;
  box.oninput = box.oncancel = null; box.querySelector('.no').onclick = () => box.close(); showData(box.querySelector('#copy'), sets.length ? sets : [{ shop: '', who: '', data: {} }], '모든 업소'); say(''); box.showModal(); box.scrollTop = 0;
}
async function officesAct(act, id, el) {
  if (act === 'ofWipe') {
    const r = await Gate.form('<h2>물건 전체 삭제 비밀번호</h2><p>모든 업소에서 물건을 전체 삭제할 때, 관리자 비밀번호 다음에 한 번 더 넣는 <b>개발자 비밀번호</b>입니다. 이 서버를 쓰는 모든 업소에 바로 적용됩니다.</p><p>다른 업소의 PC에서도 넣게 되니 관리자 비밀번호와 다르게 정하고, 업소에는 알려 주지 마세요.</p><label>삭제 비밀번호 (8자 이상)<input name="p" type="password" minlength="8" required autocomplete="new-password"></label><label>한 번 더<input name="q" type="password" required autocomplete="new-password"></label>', async v => (v('p') !== v('q') ? { error: '두 비밀번호가 다릅니다' } : Gate.call('wipeSet', { pw: v('p') })), true);
    await offices(); if (r) say('물건 전체 삭제 비밀번호를 정했습니다.'); return;
  }
  if (act === 'ofDemo') {
    const o = OF.find(x => x.id === id), on = el.checked;
    const r = await Gate.form(on ? `<h2>시연용 업소로 정할까요?</h2><p><b>${esc(o.shop || o.email)}</b></p><p>‘휴대폰 연결’이 ‘업(시연)’ 아이콘으로 열립니다.</p><p>실제로 쓰는 업소에는 켜지 마세요.</p>` : `<h2>시연용을 해제할까요?</h2><p>${esc(o.shop || o.email)}의 ‘휴대폰 연결’이 보통 아이콘으로 열립니다.</p>`, () => Gate.call('officeDemo', { id, on }), true);
    await offices(); if (r) say(on ? '시연용으로 정했습니다. 그 업소의 프로그램을 새로 열면 적용됩니다.' : '시연용을 해제했습니다.'); return;
  }
  if (act === 'ofNaver') {
    const c = await Gate.get('conn'), at = [...new Set([Gate.SERVER, c?.url].filter(Boolean).map(u => new URL(u).origin))], copy = t => `<span class="copy"><code>${esc(t)}</code><button type="button" data-copy="${esc(t)}">복사</button></span>`;
    if (!await Gate.form(`<h2>네이버 지도 키 등록</h2><p>개발자가 한 번만 넣으면 이 서버를 쓰는 모든 업소에 적용됩니다. 사용자는 아무것도 넣지 않습니다.</p>
<ol class="steps"><li><b>네이버 클라우드에서 Application 등록</b><p>로그인한 뒤 ‘Application 등록’을 누릅니다. 결제 수단을 먼저 등록하라고 나올 수 있습니다.</p><a class="go" href="https://console.ncloud.com/maps/application" target="_blank" rel="noopener">네이버 클라우드 지도 화면 열기</a></li>
<li><b>API 네 가지 고르기</b><p>Dynamic Map, Static Map, Geocoding, Reverse Geocoding에 표시합니다. Static Map은 매물 보고서의 지도에 씁니다.</p></li>
<li><b>Web 서비스 URL 넣기</b><p>아래 주소를 ${at.length > 1 ? '하나씩 모두 ' : ''}추가하고 저장합니다.</p>${at.map(copy).join('')}</li>
<li><b>인증 정보 붙여 넣기</b><p>‘인증 정보’를 눌러 나온 두 값을 아래에 넣습니다.</p></li></ol>
<label>Client ID<input name="i" required autocomplete="off"></label><label>Client Secret<input name="s" type="password" required autocomplete="off"></label>`, v => Gate.call('ledgerKeys', { nid: v('i'), nsecret: v('s') }), true)) return;
    await Gate.refresh(); await offices(); const t = await Gate.call('geo', { x: 126.97797, y: 37.56654 }); // 서울시청 자리로 확인
    return void await Gate.form(`<h2>네이버 지도 키 확인</h2><p>${t.results ? '정상으로 작동합니다. 물건관리에서 물건의 ‘보기’를 누르면 지도가 나옵니다.' : `${esc(t.error)}. 고른 API와 두 값을 다시 확인해 주세요.`}</p>`, async () => ({ ok: true }));
  }
  if (act === 'ofGoogle') {
    // 이 PC가 임시 주소로 연결되어 있어도 다른 업소는 정식 주소로 오므로 둘 다 등록하게 한다
    const c = await Gate.get('conn'), back = [...new Set([Gate.SERVER, c?.url].filter(Boolean))], m0 = Gate.me, go = (u, t) => `<a class="go" href="${u}" target="_blank" rel="noopener">${t}</a>`, copy = t => `<span class="copy"><code>${esc(t)}</code><button type="button" data-copy="${esc(t)}">복사</button></span>`;
    if (!await Gate.form(`<h2>구글 드라이브 연결 준비</h2><p>처음 한 번만 하면 됩니다. 버튼을 누르면 구글의 해당 화면이 새 탭으로 열립니다.</p>
<p class="now">구글 열쇠: <b>${m0.driveReady ? '등록됨' : '아직 없음'}</b><br>내 구글 드라이브: <b>${m0.drive ? '연결됨' : '아직 연결 안 됨'}</b></p>
<ol class="steps"><li><b>드라이브 기능 켜기</b><p>파란 ‘사용’ 버튼을 누릅니다. ‘관리’가 보이면 이미 켜진 것입니다.</p>${go('https://console.cloud.google.com/apis/library/drive.googleapis.com', '드라이브 기능 화면 열기')}</li>
<li><b>앱 이름 넣기</b><p>‘시작하기’를 누르고 앱 이름과 내 이메일을 넣습니다. 대상은 ‘외부’를 고릅니다.</p>${copy('세븐매물관리프로그램')}${go('https://console.cloud.google.com/auth/overview', '앱 정보 화면 열기')}</li>
<li><b>내 구글 계정 추가하기</b><p>‘테스트 사용자’에 사진을 저장할 구글 계정을 추가합니다. 이 상태에서는 7일마다 다시 연결해야 하며, ‘앱 게시’를 마치면 끊기지 않습니다.</p>${go('https://console.cloud.google.com/auth/audience', '대상 화면 열기')}</li>
<li><b>열쇠 만들기</b><p>‘클라이언트 만들기’에서 ‘웹 애플리케이션’을 고릅니다. 아래 주소를 <b>‘승인된 리디렉션 URI’</b>에 ${back.length > 1 ? '하나씩 모두 ' : ''}넣고 저장합니다. 그 위의 ‘JavaScript 원본’ 칸은 비워 둡니다.</p>${back.map(copy).join('')}${go('https://console.cloud.google.com/auth/clients', '클라이언트 화면 열기')}</li>
<li><b>열쇠 붙여 넣기</b><p>구글에서 나온 두 값을 아래에 넣습니다. 보안 비밀번호는 다른 사람에게 보내지 마세요.</p></li></ol>
<label>클라이언트 ID<input name="i" required autocomplete="off" placeholder="….apps.googleusercontent.com"></label><label>클라이언트 보안 비밀번호<input name="s" type="password" required autocomplete="off"></label>`, v => Gate.call('ledgerKeys', { gid: v('i'), gsecret: v('s') }), true)) return;
    const m = await Gate.call('me'); if (m.ok) Gate.me.driveReady = m.driveReady; await window.admin(); return say('저장했습니다. 이제 ‘사진 보관’에서 구글 드라이브 연결을 누르세요.');
  }
  if (act === 'ofKeys') {
    if (!await Gate.form(`<h2>공적장부 인증키</h2><p>한 번 넣으면 이 서버를 쓰는 모든 업소가 함께 씁니다. 공공데이터포털 키는 서버에만 있고, 브이월드 키는 조회할 때 업소의 크롬으로 전달됩니다. 빈칸은 전에 넣은 키를 그대로 둡니다.</p><label>공공데이터포털 인증키 (건축HUB 건축물대장정보 서비스)<input name="d" type="password" autocomplete="off"></label><p><a href="https://www.data.go.kr/data/15134735/openapi.do" target="_blank" rel="noopener">공공데이터포털에서 활용신청</a></p><label>브이월드 인증키 (서비스 주소: jh1.nice314.com)<input name="l" type="password" autocomplete="off"></label><p><a href="https://www.vworld.kr/v4po_openapi_s001.do" target="_blank" rel="noopener">브이월드 오픈API에서 인증키 발급</a></p>`, async v => (v('d').trim() || v('l').trim() ? Gate.call('ledgerKeys', { data: v('d'), land: v('l') }) : { error: '인증키를 넣어 주세요' }), true)) return;
    await offices(); say('인증키를 저장했습니다. 확인하는 중입니다.');
    const t = await lookup('1114010300100310000', ''), e = Object.entries(t.errors || {}); // 서울시청 지번으로 확인
    return void await Gate.form(`<h2>인증키 확인</h2>${t.error ? `<p>${esc(t.error)}.</p>` : e.length ? Object.entries(e.reduce((g, [k, m]) => { (g[m] ||= []).push(k); return g; }, {})).map(([m, k]) => `<p><b>${esc(k.join(', '))}:</b> ${esc(m)}.</p>`).join('') : '<p>모든 장부를 정상으로 조회했습니다.</p>'}`, async () => ({ ok: true }));
  }
  if (act === 'ofAll') return allOffices(el);
  const o = OF?.find(x => x.id === id);
  if (act === 'ofUse') { const r = await Gate.call('officeUse', { id, use: el.checked }); say(r.error ? r.error + '.' : el.checked ? '서버 사용을 허용했습니다.' : '서버 사용을 중지했습니다. 이 업소는 로그인할 수 없습니다.'); return offices(); }
  if (act === 'ofDel') { if (await Gate.form(`<h2>업소를 삭제할까요?</h2><p>${esc(o.shop)} ${esc(o.email)}</p><p>서버에 있는 이 업소의 직원 코드, 사용 기록, 물건·고객·계약 사본을 모두 지웁니다. 되돌릴 수 없습니다. 업소 PC에 있는 자료는 그대로 남습니다.</p>`, async () => Gate.call('officeDelete', { id }), true)) { await offices(); say('업소를 삭제했습니다.'); } return; }
  const r = await Gate.call('office', { id }); if (r.error) return say(r.error + '.');
  const box = $('#edit'), list = (h, head, rows) => `<h3>${h} ${rows.length}건</h3>${table(head, rows, '없습니다.')}`, row = a => `<tr>${a.map(td).join('')}</tr>`;
  box.innerHTML = `<div><h2>${esc(o.shop || '이름 없음')}</h2><p>${esc(r.email)}</p><h3>PC별 자료</h3>${table(['저장한 사람', '마지막 저장', '물건 / 고객 / 계약', '열기'], r.copies.map((c, i) => `<tr>${td(c.who)}${td(time(c.at))}${td(many(c.n))}<td><button type="button" data-copy="${i}">자료 보기</button></td></tr>`), '저장된 자료가 없습니다.')}<div id="copy"></div>${list('직원', ['코드', '이름', '사용', '엑셀'], r.staff.map(s => row([s.code, s.name, s.use ? '가능' : '막음', s.excel ? '바로 저장' : '승인 필요'])))}${list('엑셀 요청', ['때', '직원', '내용', '건수', '상태'], r.requests.map(q => row([time(q.at), q.name, q.what, q.rows, q.state])))}<details><summary>사용 기록</summary>${table(['때', '누가', '내용'], r.logs.map(l => row([time(l.at), l.who, l.what])), '기록이 없습니다.')}</details><div class="acts"><button type="button" class="main no">닫기</button></div></div>`;
  box.oninput = box.oncancel = null; box.querySelector('.no').onclick = () => box.close();
  box.querySelectorAll('[data-copy]').forEach(b => { b.onclick = async () => {
    b.disabled = true; const d = await Gate.call('officeCopy', { id, device: r.copies[b.dataset.copy].device }); b.disabled = false;
    const out = box.querySelector('#copy'); if (d.error) { out.textContent = d.error + '.'; return; }
    showData(out, [{ shop: o.shop || o.email, who: r.copies[b.dataset.copy].who, data: d.data }], o.shop || '업소');
  }; });
  box.showModal(); box.scrollTop = 0;
}

// ---------- 시작 ----------
const phoneUrl = (c, demo) => `${c.url}?m${demo ? '&demo' : ''}#${c.token}`, phoneQr = (c, demo) => Qr.svg(phoneUrl(c, demo)) || '';
document.addEventListener('change', async e => { if (e.target.id === 'phoneDemo') { const on = e.target.checked; $('#phoneQr').innerHTML = phoneQr(await Gate.get('conn'), on); $('#phoneCopy').textContent = '주소 복사'; } });
$('#phone').onclick = async () => {
  const c = await Gate.get('conn'), m = Gate.me; if (!m.mobile) return say('관리자 서버가 아직 새 버전이 아니라 휴대폰을 연결할 수 없습니다.');
  const r = await Gate.form(`<h2>휴대폰 연결</h2><p>휴대폰 카메라로 QR 코드를 찍어 열고, 직원 코드와 비밀번호로 로그인하세요.</p><div id="phoneQr">${phoneQr(c, m.demo)}</div>${m.demo ? '<label class="inline"><input type="checkbox" id="phoneDemo" checked> 시연용 아이콘 ‘업(시연)’으로 연결</label><p class="help">내 업소를 쓰던 휴대폰으로 시연 업소를 열 때 씁니다. 쓰던 로그인은 그대로 남습니다. 끄고 찍으면 휴대폰의 로그인이 이 업소로 바뀝니다.</p>' : ''}<p>열린 화면에서 ‘홈 화면에 추가’를 누르면 앱처럼 쓸 수 있습니다.</p>${m.share ? '' : '<p><b>설정에서 ‘물건 함께 보기’를 켜야 휴대폰에서 물건을 볼 수 있습니다.</b></p>'}<p class="help">이 주소에는 사무소 연결 암호가 들어 있습니다. 우리 직원에게만 알려 주세요.</p><p><button type="button" id="phoneCopy">주소 복사</button></p>`, async () => ({ ok: true }));
  return r;
};
document.addEventListener('click', async e => { const b = e.target.closest?.('[data-copy]'); if (!b) return; await navigator.clipboard.writeText(b.dataset.copy); b.textContent = '복사함'; });
document.addEventListener('click', async e => { if (e.target.id !== 'phoneCopy') return; const c = await Gate.get('conn'); await navigator.clipboard.writeText(phoneUrl(c, $('#phoneDemo')?.checked)); e.target.textContent = '복사했습니다'; });
$('#out').onclick = Gate.logout; $('#look').onclick = Look.open;
$('#pw').onclick = async () => { if (await Gate.form(`<h2>비밀번호 변경</h2><label>지금 비밀번호<input name="o" type="password" required autocomplete="current-password"></label><label>새 비밀번호<input name="p" type="password" required autocomplete="new-password"></label><label>한 번 더<input name="q" type="password" required autocomplete="new-password"></label>`, async v => (v('p') !== v('q') ? { error: '두 비밀번호가 다릅니다' } : Gate.call('password', { old: v('o'), pw: v('p') })), true)) say('비밀번호를 바꿨습니다.'); };
function demoData() {
  DB.books = Biz.demo(today());
  DB.calls = CallUI.demo();
  DB.shop = { name: '예시공인중개사사무소', owner: '예시대표', reg: '00000-0000-00000', tel: '02-0000-0000', addr: '서울특별시 성동구 예시동 1' };
  DB.props = [
    { id: 'p1', state: '광고중', type: '사무실', trade: '월세', price: 100000000, rent: 6500000, fee: 800000, addr: '서울특별시 성동구 예시동 31-1', name: '예시타워', ho: '901', floor: '9/12', area: '198', land: '820', jimok: '대', struct: '철근콘크리트', use: '업무시설', owner: '예시임대', phone: '010-0000-0001', memo: '주차 2대, 즉시 입주' },
    { id: 'p2', state: '광고중', type: '아파트', trade: '매매', price: 1850000000, addr: '서울특별시 성동구 예시동 10', name: '예시한강아파트', dong: '101', ho: '1203', floor: '12/25', area: '84.9', land: '31200', right: '31200분의 42.1', jimok: '대', struct: '철근콘크리트', use: '아파트', owner: '예시매도', phone: '010-0000-0002' },
    { id: 'p3', state: '보류', type: '상가', trade: '매매', price: 900000000, addr: '서울특별시 성동구 예시동 12-7', name: '예시프라자', ho: '203', floor: '2/6', area: '88', owner: '예시상가주', phone: '010-0000-0003' }];
  const shot = (a, b, t) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320"><rect width="480" height="320" fill="${a}"/><path d="M60 320V110h150V320M240 320V60h180V320" fill="${b}"/><text x="24" y="44" font-size="26" fill="#fff" font-family="sans-serif">${t}</text></svg>`);
  ['이실장', '부동산서브', '부동산뱅크'].forEach((s, i) => Object.assign(DB.props[i], { src: s, images: ['외관', '내부', '주변'].map((t, k) => shot(['#3b6ea8', '#5a7d5a', '#8a6a4a'][(i + k) % 3], ['#dbe6f3', '#dfe9df', '#efe4d8'][(i + k) % 3], `예시 사진 ${t}`)), map: { no: `예시-${i + 1}`, direction: ['남', '남동', '동'][i], parking_count: [2, 1, 1][i], options: ['엘리베이터', 'CCTV'], desc: '데모에 쓰는 지어낸 매물입니다.', ad_period: '예시' } }));
  Photos.put({ id: 'pdemoshotin01', at: Date.now(), t: shot('#3b6ea8', '#dbe6f3', '예시 현장출근') }); Photos.put({ id: 'pdemoshotout1', at: Date.now(), t: shot('#8a6a4a', '#efe4d8', '예시 현장퇴근') });
  DB.clients = [{ id: 'c1', name: '예시임차', phone: '010-0000-0011', kind: '임차', state: '상담중', type: '사무실', area: '성동구', budget: '1억 / 650만', pyMin: '50', pyMax: '70', next: today(), memo: '직원 25명, 엘리베이터 필요' }, { id: 'c2', name: '예시매수', phone: '010-0000-0012', kind: '매수', state: '상담중', type: '아파트', area: '예시동', budget: '19억', pyMin: '25', agreed: today() }, ...[['예시답사', '답사', '임차', '상가'], ['예시타사', '타사계약', '매수', '아파트'], ['예시완료', '계약완료', '임차', '사무실'], ['예시보류', '보류', '매수', '토지']].map(([name, state, kind, type], i) => ({ id: `c${i + 3}`, name, state, kind, type, phone: `010-0000-002${i}`, area: '성동구' }))];
  DB.clauses = [{ id: 's1', name: '원상회복', text: '임차인은 계약이 끝나면 인도할 때 찍은 사진을 기준으로 원상회복한다.' }, { id: 's2', name: '근저당 말소', text: '임대인은 잔금일까지 근저당권을 말소하고, 그때까지 새로운 권리를 설정하지 않는다.' }];
  DB.contracts = [{ id: 'k1', trade: '월세', state: '작성중', date: today(), price: 100000000, down: 10000000, rest: 90000000, rent: 6500000, rentDay: '1', vat: '별도', fee: 800000, feeNote: '수도 포함', brokerFee: 6750000, brokerVat: '별도', special: '1. 임대인은 잔금일까지 내부 집기를 모두 치운다.\n2. 원상회복 범위는 인도할 때 찍은 사진을 기준으로 한다.', prop: DB.props[0], a: { name: '예시임대', phone: '010-0000-0001' }, b: { who: '법인', name: '주식회사 예시임차', ceo: '예시대표자', corp: '000000-0000000', biz: '000-00-00000', phone: '010-0000-0011', addr: '서울특별시 성동구 예시동 50', by: '대리인', agent: { name: '예시대리', birth: '1990-01-01', phone: '010-0000-0099', rel: '직원', addr: '서울특별시 성동구 예시동 51' } } }];
}
(async () => {
  if (!Gate.LIVE) { await Gate.demo(); demoData(); const o = await Gate.get('office'); o.work = WorkUI.demo(today()); for (const p of Object.values(o.staff)) p.at = 1; await Gate.set('office', o); $('#demoNote').hidden = false; $('#out').hidden = true; }
  const me = await Gate.ensure();
  if (Gate.LIVE) { MAP.cfg = (await Gate.get('biz_map')) || {}; MAP.st = (await Gate.get('biz_mapState')) || {}; } else { MAP.cfg = { url: 'https://example.com' }; MAP.st = { last: Date.now(), hours: 24 }; }
  if (Gate.LIVE) for (const k of Object.keys(DB)) DB[k] = (await Gate.get('biz_' + k)) || DB[k];
  SRV = (await Gate.get('conn'))?.url || ''; $('#who').textContent = me.name; Fonts.who(me.code); rankBtn();
  if (me.waiting) document.querySelector('[data-t=staff]').textContent = `직원관리 (요청 ${me.waiting})`;
  $('#tabs').hidden = view.hidden = false; CallUI.start(); WorkUI.start(); Biz.start(); await Share.start(); await Team.start(); Deals.start(); Photos.start(); $('#phone').hidden = !me.hosted;
  const told = t => { if (t.startsWith('사무소 정보를')) say(t); };
  Pledge.shop().then(told).catch(() => {}); await go(!Gate.LIVE && location.hash === '#place' ? 'place' : 'work');
  if (Gate.LIVE) setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) Pledge.shop('quiet').then(told).catch(() => {}); }, 60000); // 다른 PC나 휴대폰에서 고친 사무소 정보
  const seen = () => { rankBtn(); return `${canDeal()} ${Gate.me.paperAll} ${Gate.me.scan} ${Gate.me.rankRun} ${Gate.me.rankSee}`; }; let could = seen(); setInterval(async () => { if (!me.hosted) await Gate.refresh(); if (could === seen() || document.querySelector('dialog[open]') || !$('#paperBox').hidden) return; could = seen(); if (tab === 'rank' && $('[data-t=rank]').hidden) go('work'); else if (['props', 'contracts', 'rank'].includes(tab)) { view.innerHTML = ''; draw(); } }, 30000); // 관리자가 계약서 권한을 바꾸면 화면도 바꾼다
  await Feed.start(); if (Gate.LIVE) { const turn = () => autoMap().then(() => Feed.tick()).catch(() => {}); turn(); setInterval(turn, 60000); pushCopy(); setInterval(pushCopy, 20000); const t = await Gate.get('bkSay'); if (t) { await Gate.drop('bkSay'); say(t); } }
  // 예전에 동의한 업소: 새로 보관하는 자료는 따로 동의를 받은 뒤에만 보낸다
  if (Gate.LIVE && me.admin && !me.boss && me.consent && await Gate.get('consentMore') === undefined) Gate.form('<h2>보관하는 자료가 늘었습니다</h2><p>물건, 고객, 계약과 함께 <b>저장한 특약</b>과 <b>네이버에서 마지막으로 읽은 매물 목록</b>도 서버에 보관합니다. 볼 수 있는 사람은 전과 같이 이 프로그램의 개발자인 주식회사 세븐텔비즈입니다.</p><p>동의하지 않아도 지금처럼 쓸 수 있습니다.</p><label class="inline"><input type="checkbox" required> 추가로 보관하는 데 동의합니다.</label>', async () => ({ ok: true }), '동의하지 않음').then(async y => { await Gate.set('consentMore', !!y); if (y) await Gate.set('copyDirty', Date.now()); });
  Backup.auto(); setInterval(Backup.auto, 10 * 60000);
})();
