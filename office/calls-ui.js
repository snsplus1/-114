/* 통화관리 화면. office.js보다 먼저 읽히고, DB·esc·btn 같은 것은 화면을 그릴 때 office.js의 것을 쓴다.
   관리자가 ‘통화와 고객 함께 쓰기’를 켜면 share.js의 Team가 서버를 거쳐 직원들과 맞춘다. 끄면 이 PC에만 둔다. */
globalThis.CallUI = (() => {
  const C = Calls, KINDS = ['매수', '임차', '매도', '임대'], MAX = 200;
  const FIELDS = [['통화', [['phone', '전화번호'], ['name', '이름'], ['dir', '통화 구분', C.DIRS], ['day', '날짜', 'date must'], ['time', '시각 (예: 14:30)'], ['src', '어떻게 알고 전화했나', ['', ...C.SOURCES]], ['prop', '문의한 물건'], ['next', '다음 연락일 (그날 아침 9시에 알람)', 'date'], ['nextAt', '통화 시각 (고르면 그 시각에도 알람)', 'time'], ['memo', '통화 내용', 'area']]]];
  const blank = () => ({ dir: C.DIRS[0], phone: '', name: '', src: '', prop: '', propId: '', memo: '', next: '', nextAt: '', kind: KINDS[0], staff: Gate.me?.code || '' });
  const LABELS = FIELDS[0][1].map(([k, t]) => [k, t.replace(/ \(.*/, '')]), propName = p => [F.full(p), p.trade, price(p)].filter(Boolean).join(' · ');
  let draft = null, period = C.SPANS[0], timer = 0, whose = 'me', by1 = ''; // 통화 중에 다른 탭을 보고 와도 적던 내용이 남는다
  const now = () => new Date().toTimeString().slice(0, 5);
  const radio = (name, list, v) => list.map(x => `<label><input type="radio" name="${name}" value="${x}"${x === v ? ' checked' : ''}><span>${x}</span></label>`).join('');
  const meOnly = () => (whose || !all() ? Gate.me.code : ''), dueList = () => C.due(DB.calls, DB.clients, today(), meOnly());
  /* 다른 직원의 통화는 관리자와, 관리자가 허락한 직원만 본다. 함께 쓰기에서는 서버가 처음부터 보내지 않고, 이 PC에만 둘 때는 여기서 거른다 */
  const all = () => Gate.me.callsAll !== false, sees = c => all() || c.staff === Gate.me.code || c.code === Gate.me.code || (!c.code && !c.staff && c.by === Gate.me.name), seen = () => (all() ? DB.calls : DB.calls.filter(sees));
  const staffs = (v, old) => Team.people(v, old).map(p => `<option value="${esc(p.code)}"${p.code === v ? ' selected' : ''}>${esc(p.name)}${p.code === Gate.me.code ? ' (나)' : ''}</option>`).join('');
  // 통화관리와 고객관리의 담당자 고르기
  const whoBox = () => `<select id="whoBox" aria-label="담당자"><option value="">모든 담당자</option>${staffs(by1)}</select>`, ofWho = x => !by1 || x.staff === by1;
  const full1 = at => (at ? Paper.stamp(at) : '');

  const top = () => { draft ||= blank(); return `${Team.html()}<div class="two calls"><section><h2>통화 적기</h2><form id="callForm" autocomplete="off">
<div class="chips" role="radiogroup" aria-label="통화 구분">${radio('dir', C.DIRS, draft.dir)}</div>
<div class="grid"><label>전화번호<input name="phone" type="tel" value="${esc(draft.phone)}"></label><label>이름<input name="name" value="${esc(draft.name)}"></label><label class="wide">통화한 매물<input name="prop" list="callProps" autocomplete="off" placeholder="주소나 건물 이름을 적어 고르세요" value="${esc(draft.prop)}"></label></div><div id="callProp"></div>
<datalist id="callProps">${DB.props.filter(p => p.state !== '광고종료').slice(0, 1000).map(p => `<option value="${esc(propName(p))}">`).join('')}</datalist>
<p id="callWho" role="status"></p>
<div id="callNew"><label class="inline"><input type="checkbox" name="join"${draft.join ? ' checked' : ''}> <b>고객관리에 저장</b></label><label id="callKind">구분<select name="kind">${KINDS.map(k => `<option${k === draft.kind ? ' selected' : ''}>${k}</option>`).join('')}</select></label><small class="help">계약 가능 고객만 고객관리 체크하세요.</small></div>
<fieldset><legend>어떻게 알고 전화했나</legend><div class="chips">${radio('src', C.SOURCES, draft.src)}</div></fieldset>
<label>통화 내용<textarea name="memo" rows="3">${esc(draft.memo)}</textarea></label>
<div class="when"><label>담당자<select name="staff">${staffs(draft.staff)}</select></label><label>다음 연락일<input name="next" type="date" value="${esc(draft.next)}"></label><label>통화 시각<input name="nextAt" type="time" value="${esc(draft.nextAt)}"></label>${[['내일', 1], ['3일 뒤', 3], ['일주일 뒤', 7]].map(([t, n]) => `<button type="button" data-act="callDay" data-n="${n}">${t}</button>`).join('')}</div>
<p class="help">다음 연락일을 정하면 그날 아침 9시에 PC와 휴대폰에 알람이 한 번 울립니다. 통화 시각까지 고르면 그 시각에도 울립니다.</p><p class="help">저장하면 적은 사람(${esc(Gate.me.name)})과 날짜, 시각이 저절로 남습니다.</p><div class="acts"><button class="main">통화 저장</button><button type="button" data-act="callClear">비우기</button></div></form></section>
<section><div class="head"><h2 id="dueTitle"></h2><select id="dueWho" aria-label="누구의 할 전화"${all() ? '' : ' hidden'}><option value="me"${whose ? ' selected' : ''}>내 담당</option><option value=""${whose ? '' : ' selected'}>모든 직원</option></select></div><div id="due"></div></section></div>
<h2>통화 기록</h2>${all() ? '' : '<p class="help">내가 적었거나 맡은 통화만 보입니다. 다른 직원의 통화는 관리자가 직원관리에서 허락하면 볼 수 있습니다.</p>'}<div class="bar"><input type="search" id="find" placeholder="이름, 전화, 내용으로 찾기" aria-label="찾기" value="${esc(find)}"><select id="stateBox" aria-label="통화 구분"><option value="">모든 통화</option>${C.DIRS.map(d => `<option${d === state ? ' selected' : ''}>${d}</option>`).join('')}</select>${all() ? whoBox() : ''}</div><div id="list"></div>
<div class="head"><h2>어디서 보고 전화했나</h2><select id="callSpan" aria-label="기간">${C.SPANS.map(s => `<option${s === period ? ' selected' : ''}>${s}</option>`).join('')}</select></div><div id="callStats"></div>`; };

  function list() {
    const digits = C.norm(find), rows = seen().filter(c => ofWho(c) && (!state || c.dir === state) && (match(c) || (digits.length > 3 && C.norm(c.phone).includes(digits)))).sort((a, b) => C.stamp(b).localeCompare(C.stamp(a)));
    return table(['때', '구분', '이름', '경로', '통화 내용', '담당', '할 일'], rows.slice(0, MAX).map(c => {
      const who = C.client(DB.clients, c.phone);
      return `<tr class="cr"><td>${esc(c.day.slice(5).replace('-', '/'))} ${esc(c.time)}<small>적은 사람 ${esc(c.by)}</small></td><td>${esc(c.dir)}</td><td><b>${esc(c.anon ? '지운 고객' : who?.name || c.name || '이름 모름')}</b><small class="tel">${esc(c.phone)}</small></td>${td(c.src)}<td class="memo">${esc(c.memo)}${c.prop ? `<small>${byId('props', c.propId) ? `<button type="button" class="link" data-act="callProp" data-id="${esc(c.id)}">매물: ${esc(c.prop)}</button>` : `매물: ${esc(c.prop)}`}</small>` : ''}</td>${td(c.who || c.by)}<td><div class="row">${c.anon ? '' : `${who || !C.norm(c.phone) ? '' : btn('callJoin', c.id, '고객관리에 저장')}${btn('hand', c.id, '이관')}${btn('story', c.id, '기록')}${btn('edit', c.id, '수정')}`}${dropBtn(c.id)}</div></td></tr>`;
    }), find || state ? '조건에 맞는 통화가 없습니다.' : '적은 통화가 없습니다. 위에서 첫 통화를 적어 보세요.') + (rows.length > MAX ? `<p class="help">최근 ${MAX}건만 보입니다. 전체 ${rows.length.toLocaleString('ko-KR')}건에서 찾으려면 찾기 칸을 쓰세요.</p>` : '');
  }
  const dayText = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
  function side() {
    const rows = dueList(), why = r => (r.rank ? (r.rank === 1 ? `오늘 ${r.at ? `${r.at}에 ` : ''}연락하기로 함` : `${dayText(r.when)}에 연락하기로 함 (지남)`) : `부재중 ${dayText(r.when)} ${r.when.slice(11)}`);
    $('#dueTitle').textContent = `오늘 할 전화 ${rows.length}`;
    $('#due').innerHTML = rows.length ? `<ul class="due">${rows.map(r => `<li data-r="${r.rank}"><div><b>${esc(r.name || '이름 모름')}</b> <a href="tel:${esc(C.norm(r.phone))}">${esc(C.pretty(r.phone))}</a><small>${why(r)}${whose || !r.who ? '' : ` · 담당 ${esc(r.who)}`}</small>${r.memo ? `<small>${esc(r.memo.slice(0, 80))}</small>` : ''}</div><div class="row">${btn('callDone', esc(r.key), '통화함')}${btn('callLater', esc(r.key), '내일로')}${btn('callDrop', esc(r.key), '빼기')}</div></li>`).join('')}</ul>` : '<p class="empty">오늘 할 전화가 없습니다.</p>';
    stats(); who(); about(); count();
  }
  function stats() {
    const [from, to] = C.span(period, today()), s = C.stats(seen(), DB.clients, from, to);
    $('#callStats').innerHTML = `<p>${dayText(from)}부터 ${dayText(to)}까지 <b>${s.people}명</b>이 전화했습니다.${s.lost ? ` 부재중 ${s.lost}건 중 <b>${s.back}건</b>은 다시 통화했습니다.` : ''}</p>` + table(['경로', '전화한 사람', '지금 답사', '계약완료'], s.rows.map(r => `<tr>${td(r.src)}<td class="r">${r.people}</td><td class="r">${r.visit}</td><td class="r">${r.deal}</td></tr>`), '이 기간에 걸려 온 전화가 없습니다.');
  }
  // 고른 매물의 의뢰인 번호를 바로 넣을 수 있게 한다
  function about() {
    const p = byId('props', draft.propId), l = p ? [[Paper.side(p.trade), p.owner, p.phone], ['관리인', p.keeper, p.keeperTel]].filter(x => x[2]) : [];
    $('#callProp').innerHTML = p ? `<p class="help">이 매물과 함께 저장합니다.</p>${l.length ? `<p class="row">${l.map(([t, n, tel]) => `<button type="button" data-act="callTel" data-id="${esc(tel)}" data-n="${esc(n || '')}">${esc(t)} ${esc(n || '')} 번호 넣기</button>`).join('')}</p>` : ''}` : draft.prop ? '<p class="help">목록에 없는 매물은 글자로만 저장합니다.</p>' : '';
  }
  // 적고 있는 번호가 누구인지 알려 준다
  function who() {
    const k = C.norm(draft.phone), c = C.client(DB.clients, draft.phone), own = k.length > 7 && DB.props.find(p => C.norm(p.phone) === k), last = k.length > 7 && seen().filter(x => C.norm(x.phone) === k).sort((a, b) => C.stamp(b).localeCompare(C.stamp(a)))[0];
    $('#callWho').innerHTML = [c && `<b>${esc(c.name)}</b> 고객 · ${esc([c.kind, c.state, c.area, c.budget, c.who && `담당 ${c.who}`].filter(Boolean).join(' · '))}`, own && `<b>${esc(own.owner || '물건 의뢰인')}</b> · ${esc(F.full(own))} 의뢰인`, last && `지난 통화 ${dayText(last.day)}${last.memo ? `: ${esc(last.memo.slice(0, 80))}` : ''}`].filter(Boolean).join('<br>') || (k.length > 7 ? '처음 온 번호입니다.' : '');
    $('#callNew').hidden = !!c; $('#callKind').hidden = !draft.join;
  }
  // 탭 이름 옆에 오늘 할 전화 수를 보인다
  function count() { const n = C.due(DB.calls, DB.clients, today(), Gate.me.code).length; document.querySelector('[data-t=calls]').textContent = n ? `통화관리 (${n})` : '통화관리'; }
  const read = f => { for (const k of ['dir', 'phone', 'name', 'src', 'prop', 'memo', 'next', 'nextAt', 'kind', 'staff']) draft[k] = f.elements[k].value.trim(); draft.propId = find1(draft.prop, draft.propId); draft.join = f.elements.join.checked; };
  // 글자로 고른 매물을 찾는다. 이름이 같은 매물이 여럿이면 처음 고른 것을 지킨다
  function find1(t, id) { const was = byId('props', id); return !t ? '' : was && propName(was) === t ? id : DB.props.find(p => propName(p) === t)?.id || ''; }
  const redraw = () => { view.innerHTML = ''; draw(); };
  const keep = async changed => { await persist('calls'); if (changed) await persist('clients'); };

  async function submit(f) {
    read(f); const d = draft, phone = C.pretty(d.phone);
    if (!C.norm(phone) && !d.name && !d.memo) { f.elements.phone.focus(); return say('전화번호나 이름을 적어 주세요.'); }
    let changed = false, made = C.client(DB.clients, phone);
    if (d.join && !made) {
      if (!d.name || !C.norm(phone)) { f.elements[d.name ? 'phone' : 'name'].focus(); return say('고객으로 등록하려면 이름과 전화번호가 필요합니다.'); }
      DB.clients.unshift(C.log({ id: Gate.id(), at: Date.now(), by: Gate.me.name, staff: d.staff, who: Team.nameOf(d.staff), edited: today(), name: d.name, phone, kind: d.kind, state: '상담중', memo: '' }, Gate.me.name, '통화관리에서 고객관리에 저장')); changed = true;
    }
    const c = { id: Gate.id(), at: Date.now(), by: Gate.me.name, code: Gate.me.code, staff: d.staff, who: Team.nameOf(d.staff), day: today(), time: now(), dir: d.dir, phone, name: d.name || made?.name || '', src: d.src, prop: d.prop, propId: d.propId, memo: d.memo, next: d.next, nextAt: d.next ? d.nextAt : '' };
    changed = C.record(DB.calls, DB.clients, c) || changed;
    draft = blank(); await keep(changed); redraw(); $('#callForm').elements.phone.focus({ preventScroll: true });
    say(c.next ? `저장했습니다. ${dayText(c.next)}에 ${c.staff === Gate.me.code ? '' : `${c.who}의 `}‘오늘 할 전화’에 나옵니다.${(l => (l.length ? ` 알람은 ${l.join(', ')}에 울립니다.` : ''))([C.BELLS[0], c.nextAt].filter((t, i, a) => t && a.indexOf(t) === i && (i || !c.nextAt || c.nextAt > t) && (c.next > today() || (c.next === today() && t > now()))))}` : '저장했습니다.');
  }
  async function act(b) {
    const { act: a, id } = b.dataset, c = byId('calls', id);
    if (a === 'callDay') { draft.next = $('#callForm').elements.next.value = C.add(today(), +b.dataset.n); return; }
    if (a === 'bookGo') return await go('admin');
    if (a === 'hand') return await hand(c); if (a === 'story') return await story(c);
    if (a === 'callProp') { const p = byId('props', c.propId); return p && viewProp(p); }
    if (a === 'callTel') { const f = $('#callForm').elements; f.phone.value = draft.phone = C.pretty(id); if (!f.name.value.trim()) f.name.value = draft.name = b.dataset.n; return who(); }
    if (a === 'callClear') { draft = blank(); return redraw(); }
    if (a === 'callDone') {
      const r = dueList().find(x => x.key === id); if (!r) return draw();
      if ((draft.phone || draft.name || draft.memo) && C.norm(draft.phone) !== C.norm(r.phone) && !await Gate.form('<h2>적던 통화를 지울까요?</h2><p>아직 저장하지 않은 통화 내용이 있습니다.</p>', async () => ({ ok: true }), true)) return;
      if (!C.norm(r.phone)) { await keep(C.move(DB.calls, DB.clients, id, '', today(), meOnly())); return draw(); } // 번호가 없으면 새 통화와 이을 수 없다
      if (C.norm(draft.phone) !== C.norm(r.phone)) draft = blank();
      Object.assign(draft, { dir: '건 전화', phone: C.pretty(r.phone), name: draft.name || r.name }); redraw();
      $('#callForm').scrollIntoView({ block: 'nearest' }); $('#callForm').elements.memo.focus(); return say('통화 내용을 적고 저장하면 목록에서 빠집니다.');
    }
    if (a === 'callLater' || a === 'callDrop') { const later = a === 'callLater'; await keep(C.move(DB.calls, DB.clients, id, later ? C.add(today(), 1) : '', today(), meOnly())); draw(); return say(later ? '내일로 미뤘습니다.' : '오늘 할 전화에서 뺐습니다. 통화 기록은 그대로 있습니다.'); }
    if (a === 'del') return await remove('calls', id, `${c.day} ${c.time} ${c.name || c.phone || c.dir}`);
    if (a === 'callJoin') { // 통화에 적은 다음 연락일은 고객에게 옮긴다
      const nx = DB.calls.filter(x => C.norm(x.phone) === C.norm(c.phone) && x.next && !x.done).sort((a, b) => a.next.localeCompare(b.next))[0];
      const row = await saveRow('clients', { name: c.name, phone: c.phone, kind: KINDS[0], state: '상담중', staff: c.staff, who: c.who, next: nx?.next || '', nextAt: nx?.nextAt || '' }, CLIENT, '고객관리에 저장', '<p>계약 가능 고객만 고객관리 체크하세요.</p>');
      if (row && C.norm(row.phone) === C.norm(c.phone)) { for (const x of DB.calls) if (C.norm(x.phone) === C.norm(c.phone) && x.next) x.done = true; await persist('calls'); draw(); }
      return;
    }
    if (a === 'edit') {
      const old = structuredClone(c); let r = await edit('통화 수정', FIELDS, c, `<p>적은 사람 ${esc(c.by)}${c.at ? `, ${full1(c.at)}` : ''}. 고치면 고친 사람과 시각이 기록에 남습니다.</p>`); if (!r) return;
      r.phone = C.pretty(r.phone); r.time = /^([01]?\d|2[0-3]):[0-5]\d$/.test(r.time) ? r.time.padStart(5, '0') : c.time;
      const cur = byId('calls', id); if (!cur) { draw(); return say('그사이 다른 직원이 삭제한 통화라 저장하지 않았습니다.'); }
      r.propId = r.prop === old.prop ? old.propId || '' : find1(r.prop, ''); C.noted(old, r, LABELS, Gate.me.name); r = Share.rebase(r, old, cur);
      const changed = C.revise(DB.clients, old, r); DB.calls[DB.calls.indexOf(cur)] = r; await keep(changed); draw(); say('저장했습니다.');
    }
  }
  // 담당자 넘기기. 통화와 고객이 함께 쓴다
  async function hand(x) {
    const k = DB.clients.some(c => c.id === x.id) ? 'clients' : 'calls', who1 = C.client(DB.clients, x.phone), r = await Gate.form(`<h2>담당자 이관</h2><p><b>${esc(x.name || x.phone || '이름 모름')}</b> 지금 담당: ${esc(x.who || x.by || '없음')}</p><label>새 담당자<select name="to" required><option value="">고르세요</option>${Team.people().filter(p => p.code !== x.staff).map(p => `<option value="${esc(p.code)}">${esc(p.name)}</option>`).join('')}</select></label><label>전할 말<input name="why" maxlength="200" autocomplete="off" placeholder="예: 성수동 사무실 전문이라 넘깁니다"></label><label>연락할 날<input name="next" type="date" value="${esc([k === 'clients' ? x.next : who1?.next || x.next].filter(d => d >= today())[0] || today())}"></label><p class="help">그날 새 담당자의 ‘오늘 할 전화’에 나옵니다. 넘긴 사람과 시각은 기록에 남습니다.</p>`, async v => (v('to') ? { to: v('to'), why: v('why').trim(), next: v('next') } : { error: '새 담당자를 골라 주세요' }), true);
    if (!r) return; const cur = byId(k, x.id); if (!cur) return say('그사이 다른 직원이 삭제했습니다.'); const to = { code: r.to, name: Team.nameOf(r.to) };
    const changed = C.hand(DB.calls, DB.clients, cur, to, Gate.me.name, r.why, r.next); await persist('calls'); if (changed) await persist('clients'); draw(); say(`${to.name}에게 넘겼습니다.${Team.on ? '' : ' 이 PC에만 저장됩니다.'}`);
  }
  // 등록, 수정, 이관을 언제 누가 했는지
  function story(x) {
    const same = C.norm(x.phone) ? seen().filter(c => C.norm(c.phone) === C.norm(x.phone)).sort((a, b) => C.stamp(b).localeCompare(C.stamp(a))).slice(0, 30) : [];
    return Gate.form(`<h2>기록</h2><p><b>${esc(x.name || x.phone || '이름 모름')}</b> 담당 ${esc(x.who || x.by || '없음')}</p><ul class="story">${C.logs(x).map(l => `<li><b>${full1(l.at)}</b> ${esc(l.by)}<br>${esc(l.text)}</li>`).join('')}<li><b>${x.at ? full1(x.at) : esc(x.day ? C.stamp(x) : x.edited || '')}</b> ${esc(x.by)}<br>${x.dir ? '통화 저장' : '고객 등록'}</li></ul>${same.length ? `<h3>이 번호의 통화</h3><ul class="story">${same.map(c => `<li><b>${esc(C.stamp(c))}</b> ${esc(c.dir)} · 적은 사람 ${esc(c.by)}${c.prop ? `<br>매물: ${esc(c.prop)}` : ''}${c.memo ? `<br>${esc(c.memo)}` : ''}</li>`).join('')}</ul>` : ''}`, async () => ({ ok: true }));
  }
  // 물건 화면에서 ‘통화관리’를 눌렀을 때: 그 매물을 붙여 통화 적기를 연다
  async function take(p) { draft ||= blank(); Object.assign(draft, { prop: propName(p), propId: p.id }); await go('calls'); scrollTo(0, 0); $('#callForm').elements.phone.focus({ preventScroll: true }); }
  // 물건 화면에 보일, 이 매물로 한 통화
  const ofProp = id => seen().filter(c => c.propId === id && !c.anon).sort((a, b) => C.stamp(b).localeCompare(C.stamp(a)));
  const propCalls = id => { const l = ofProp(id); return l.length ? `<h3>이 매물의 통화 ${l.length}건</h3>${table(['때', '이름', '통화 내용', '적은 사람', '담당'], l.slice(0, 30).map(c => `<tr><td>${esc(C.stamp(c))}<small>${esc(c.dir)}</small></td><td><b>${esc(c.name || '이름 모름')}</b><small class="tel">${esc(c.phone)}</small></td><td class="desc">${esc(c.memo)}</td>${td(c.by)}${td(c.who || c.by)}</tr>`), '')}` : ''; };

  /* ---------- 통화 알람 ----------
     background.js가 9시, 12시, 정한 시각에 이 화면을 앞으로 가져오고 알린다. 먼저 서버와 맞춰, 휴대폰에서 이미 답한 알람은 띄우지 않는다 */
  let bellBox = null, waiting = 0;
  function beep() { try { const x = new AudioContext(); for (const i of [0, .35, .7]) { const o = x.createOscillator(), g = x.createGain(); o.frequency.value = 880; g.gain.value = .15; o.connect(g).connect(x.destination); o.start(x.currentTime + i); o.stop(x.currentTime + i + .2); } setTimeout(() => x.close(), 1500); } catch {} }
  const bellList = () => C.bells(DB.calls, DB.clients, today(), now(), Gate.me.code);
  async function ring() {
    clearTimeout(waiting); if (document.querySelector('dialog[open]')) { waiting = setTimeout(ring, 5000); return; } // 쓰던 창을 닫을 때까지 기다린다
    if (Gate.LIVE) await Gate.drop('biz_ring'); await Team.sync(true); const l = bellList(); if (!l.length || document.querySelector('dialog[open]')) { if (l.length) waiting = setTimeout(ring, 5000); return; }
    bellBox ||= document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'bellBox', className: 'gate' })); const early = l.some(x => !x.at && x.stage === C.BELLS[0]);
    bellBox.innerHTML = `<h2>통화 알람</h2><p>오늘 통화할 고객이 <b>${l.length}명</b> 있습니다.</p><ul class="due">${l.map(x => `<li data-k="${esc(x.key)}"><div><b>${esc(x.name || '이름 모름')}</b> <a href="tel:${esc(C.norm(x.phone))}">${esc(C.pretty(x.phone))}</a>${x.at ? `<small><b>${esc(x.at)} 통화 약속</b></small>` : ''}${x.prop ? `<small>매물: ${esc(x.prop)}</small>` : ''}${x.memo ? `<small>${esc(x.memo.slice(0, 100))}</small>` : ''}</div><div class="row"><button type="button" class="main" data-how="yes">네, 오늘 통화해 보겠습니다</button><button type="button" data-how="done">통화하였습니다</button></div></li>`).join('')}</ul>${early ? '<p class="help">아무 단추도 누르지 않으면 12시에 한 번만 더 알려 드립니다.</p>' : ''}<div class="acts"><button type="button" data-how="shut">닫기</button></div>`;
    bellBox.onclick = async e => {
      const b = e.target.closest('[data-how]'); if (!b) return; if (b.dataset.how === 'shut') return bellBox.close(); const li = b.closest('li'), how = b.dataset.how, x = l.find(o => o.key === li.dataset.k);
      if (how === 'write') { bellBox.close(); if (draft && (draft.phone || draft.name || draft.memo)) { await go('calls'); return say('적던 통화가 있어 그대로 두었습니다.'); } draft = { ...blank(), dir: C.DIRS[1], phone: C.pretty(x.phone), name: x.name, prop: x.prop, propId: x.propId }; await go('calls'); return $('#callForm').elements.memo.focus(); }
      li.querySelectorAll('button').forEach(o => { o.disabled = true; }); await keep(C.answer(DB.calls, DB.clients, x.key, how, Gate.me.name, today(), now(), Gate.me.code));
      li.lastElementChild.innerHTML = how === 'done' ? '<span>통화하였습니다. 알람을 끝냈습니다.</span><button type="button" data-how="write">통화 내용 적기</button>' : `<span>${x.at && x.at > now() ? `${esc(x.at)}에 다시 알려 드립니다.` : '오늘은 더 울리지 않습니다.'}</span>`; if (['calls', 'clients'].includes(tab)) draw(); else count();
    };
    bellBox.showModal(); beep();
  }

  function start() {
    view.addEventListener('submit', e => { if (e.target.id !== 'callForm') return; e.preventDefault(); if (timer) return; timer = 1; submit(e.target).catch(x => say(`저장하지 못했습니다: ${x.message}`)).finally(() => { timer = 0; }); });
    const typed = e => { const f = e.target.closest?.('#callForm'); if (f) { read(f); who(); about(); } else if (e.target.id === 'dueWho') { whose = e.target.value; side(); } else if (e.target.id === 'whoBox') { by1 = e.target.value; $('#list').innerHTML = V[tab].list(); } else if (e.target.id === 'callSpan') { period = e.target.value; stats(); } };
    view.addEventListener('input', typed); view.addEventListener('change', typed);
    if (Gate.LIVE) { chrome.runtime.onMessage.addListener(m => { if (m?.type === 'BELL') ring(); }); Gate.get('biz_ring').then(t => { if (t === today()) ring(); }); }
    count(); let day = today(); setInterval(() => { if (day === today()) return; day = today(); tab === 'calls' ? draw() : count(); }, 60000); // 자정이 지나면 새 날의 목록으로
  }
  // 고객을 지우기 전에 알릴 말과, 지운 뒤 통화에서 그 사람을 알아볼 내용을 없애는 일
  const only = c => C.norm(c.phone) && DB.clients.filter(x => C.norm(x.phone) === C.norm(c.phone)).length < 2;
  const linked = c => (only(c) ? DB.calls.filter(x => C.norm(x.phone) === C.norm(c.phone)).length : 0);
  async function forget(c) { DB.calls = C.scrub(DB.calls, c.phone, Gate.id()); await persist('calls'); count(); }
  function demo() {
    const d = today(), y = C.add(d, -1), row = (o, i) => ({ id: `t${i + 1}`, by: '예시직원', day: y, time: '10:00', dir: '받은 전화', name: '', phone: '', src: '', prop: '', memo: '', next: '', ...o });
    return [{ day: d, time: '09:10', dir: '부재중 전화', phone: '010-0000-0031' }, { time: '16:20', phone: '010-0000-0011', name: '예시임차', src: '블로그', memo: '직원 25명, 다음 달 입주 희망. 주차 2대 필요', next: d, done: true }, { time: '14:05', phone: '010-0000-0032', name: '예시문의', src: '유튜브', memo: '재건축 단지 시세 문의', next: d }, { time: '11:30', phone: '010-0000-0022', name: '예시완료', src: '소개', memo: '잔금 일정 확인' }].map(row);
  }
  return { top, list, side, act, start, count, linked, forget, demo, hand, story, take, propCalls, all, whoBox, ofWho, ring, reset() { by1 = ''; } };
})();
