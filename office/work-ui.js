/* ‘오늘 할 일’ 탭(모두)과 직원관리의 점수, 근태, 매출(관리자). office.js보다 먼저 읽히고, DB·esc·btn 같은 것은 그릴 때 office.js의 것을 쓴다. */
globalThis.WorkUI = (() => {
  const W = Work, O = W.obj, NAMES = { list: '매물 등록', visit: '현장답사', deal: '계약', sales: '계약매출', att: '근태' };
  let mine = null, all = null, ym = '', who = '', year = '', sent = '', rankAt = 0;
  const won = v => `${(Number(v) || 0).toLocaleString('ko-KR')}원`, val = (k, v) => (k === 'sales' ? won(v) : `${v}건`), pct = r => `${Math.round((r || 0) * 100)}%`;
  const shift = (m, n) => { const [y, x] = m.split('-').map(Number), d = new Date(y, x - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, 0)}`; }, mtext = m => `${m.slice(0, 4)}년 ${+m.slice(5)}월`, dtext = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일 (${'일월화수목금토'[new Date(d + 'T12:00:00').getDay()]})`;
  const kday = at => (at ? new Date(at + 9 * 3600000).toISOString().slice(0, 10) : ''), since = (d, at) => [d.since || '', kday(at)].sort().pop();
  // 제목이 >로 시작하면 숫자 열이라 오른쪽에 맞춘다
  const grid = (head, rows, none) => table(head, rows, none).replace(/<th scope="col">>/g, '<th scope="col" class="r">');
  // 예전 서버 파일에는 이 기능이 없다
  const old = () => Gate.me.hosted && !Gate.me.work, OLD = '<p class="empty">관리자 서버가 아직 새 버전이 아닙니다. 프로그램 관리자가 서버 파일을 새로 올리면 쓸 수 있습니다.</p>';

  // ---------- 매출 보내기 ----------
  // 계약의 담당 직원. 정하지 않은 계약은 처음 만든 사람의 것으로 센다
  async function owner() { const ps = (await Gate.get('people')) || [], me = Gate.me; return c => c.staff || (c.by === me.name ? me.code : c.by === '관리자' ? '관리자' : (ps.filter(p => p.name === c.by).length === 1 ? ps.find(p => p.name === c.by).code : '')); }
  async function sync() {
    if (old() || !Gate.me) return;
    const of = await owner(), deals = DB.contracts.map(c => W.deal(c, of(c))).filter(Boolean), key = JSON.stringify(deals); if (key === sent) return;
    const r = await Gate.call('workDeals', { device: (await Gate.device()) || 'pc', deals }); if (r.ok && !r.off) sent = key;
  }

  // ---------- 오늘 할 일 ----------
  async function draw() {
    if (old()) { view.innerHTML = OLD; return; }
    await sync().catch(() => {}); const r = await Gate.call('work'), rank = await Gate.get('biz_rank'); if (tab !== 'work') return;
    if (r.error) { view.innerHTML = `<p class="empty">${esc(r.error)}.</p>`; return; }
    mine = r; mine.days = O(r.days); rankAt = rank?.at || (Gate.LIVE ? 0 : Date.now()); if (!r.on) { view.innerHTML = Gate.me.admin ? `<h2>할 일과 근태 기록</h2><p>직원별 할 일 목표, 출퇴근 시각, 계약매출, 매월 점수와 등급을 볼 수 있습니다.</p><button type="button" class="main" data-act="workOn">시작하기</button>` : '<p class="empty">관리자가 직원관리에서 할 일과 근태 기록을 켜면 쓸 수 있습니다.</p>'; return; }
    show();
  }
  const today1 = () => O(mine.days[mine.day]), nowHM = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(11, 16);
  function show() {
    const d = mine, code = Gate.me.code, m = d.day.slice(0, 7), c = W.cfgOf(d.cfg, m), t = today1(), ev = t.ev || [], s = W.dayOf(ev, nowHM()), deals = W.unique(d.deals), r = W.month(c, code, m, d.day, d.days, deals, since(d, d.at));
    const row = ([k, label]) => { const day = c.unit[k] === '하루', goal = W.goalOf(c, code, k), done = k === 'list' || k === 'visit' ? (day ? W.num(O(t.n)[k]) : r.done[k]) : day ? (k === 'deal' ? deals.filter(x => x.d === d.day).length : deals.filter(x => x.d === d.day).reduce((a, x) => a + x.s, 0)) : r.done[k], n = W.num(O(t.n)[k]);
      return `<li${goal && done >= goal ? ' class="ok"' : ''}><div><b>${label}</b><small>${day ? '오늘' : '이번 달'} 목표 ${goal ? val(k, goal) : '없음'}</small></div><progress max="1" value="${goal ? Math.min(1, done / goal) : 0}" aria-label="${label} 달성"></progress><strong>${val(k, done)}</strong>${k === 'list' || k === 'visit' ? `<span class="step"><button type="button" data-act="workN" data-id="${k}" data-n="-1" aria-label="${label} 하나 빼기"${n ? '' : ' disabled'}>−</button><span>오늘 ${n}</span><button type="button" data-act="workN" data-id="${k}" data-n="1" aria-label="${label} 하나 더하기">+</button></span>` : '<span class="step"></span>'}</li>`; };
    const looked = rankAt && new Date(rankAt).toLocaleDateString('sv') === today(), g = O(O(d.grades)[m]), last = O(O(d.grades)[shift(m, -1)]);
    view.innerHTML = `<div class="two workday"><section><h2>${dtext(d.day)} 근태</h2><p class="state"><b>${s.state}</b>${s.first ? ` ${s.first}부터, 오늘 ${W.hours(s.work)}` : ''}</p>
<div class="row marks">${W.next(ev).filter(k => !k.startsWith('현장')).map((k, i) => `<button type="button"${i ? '' : ' class="main"'} data-act="workMark" data-id="${k}">${k}</button>`).join('')}</div>
${ev.length ? `<ol class="log">${ev.map(e => `<li><time>${e.t}</time> ${e.k}${e.h ? ' <small>직접 입력</small>' : ''}</li>`).join('')}</ol>` : '<p class="help">누른 시각이 기록됩니다.</p>'}<p class="help">현장출근과 현장퇴근은 휴대폰에서 사진을 찍어 기록합니다. 화면 위쪽의 ‘휴대폰 연결’로 휴대폰을 연결하세요.</p>
<details><summary>시각 직접 입력</summary><div class="hand"><label>구분<select id="handK">${['출근', '재택근무', '퇴근'].map(k => `<option>${k}</option>`).join('')}</select></label><label>시각<input id="handT" type="time" value="${nowHM()}"></label><button type="button" data-act="workHand">기록하기</button></div><p class="help">누르지 못했을 때만 쓰세요. ‘직접 입력’으로 표시되고, 지난 날의 기록은 관리자가 고칩니다.</p></details></section>
<section><h2>오늘 할 일</h2><ul class="goals"><li${looked ? ' class="ok"' : ''}><div><b>순위체크하기</b><small>${looked ? '오늘 매물을 읽었습니다' : '오늘은 아직 읽지 않았습니다'}</small></div><button type="button" data-act="workRank">순위체크하기</button></li>${W.ITEMS.map(row).join('')}</ul><p class="help">계약과 매출은 계약관리에서 상태가 ‘계약완료’나 ‘잔금완료’인 것을 저절로 셉니다.</p></section></div>
<div class="two"><section><h2>${mtext(m)} 내 점수</h2><p class="score"><b>${r.score}점</b> ${g.g ? `상대점수 ${g.r}점, ${g.g}등급 (관리자가 마지막으로 집계한 때)` : '등급은 관리자가 집계하면 보입니다'}</p>${scoreTable(r, c)}${last.g ? `<p class="help">지난달: ${last.s}점, 상대점수 ${last.r}점, ${last.g}등급</p>` : ''}</section>
<section><h2>내 매출</h2>${grid(['기간', '>계약', '>매출'], [['이번 달', m], ['올해', m.slice(0, 4)], ['전체', '']].map(([a, p]) => { const x = deals.filter(y => y.d.startsWith(p)); return `<tr>${td(a)}<td class="r">${x.length}건</td><td class="r">${won(x.reduce((q, y) => q + y.s, 0))}</td></tr>`; }), '')}</section></div><section id="myDocs"></section>`; Pledge.mine(view.querySelector('#myDocs'));
  }
  const scoreTable = (r, c) => grid(['항목', '>한 것', '>목표', '>달성', '>점수'], [...W.ITEMS.map(([k]) => [NAMES[k], val(k, r.done[k]), r.goal[k] ? val(k, r.goal[k]) : '없음', r.rate[k] === null ? '' : pct(r.rate[k]), r.point[k] ?? '']), [NAMES.att, `${r.due - r.missed}일 출근, 지각 ${r.late}번`, `${r.due}일`, r.rate.att === null ? '' : pct(r.rate.att), r.point.att ?? '']].map(x => `<tr>${td(x[0])}${x.slice(1).map(v => `<td class="r">${esc(v)}</td>`).join('')}</tr>`), '');

  // ---------- 직원관리 ----------
  // 관리자 화면 아래쪽. 그달 점수를 계산해 서버에 남기면 직원도 자기 등급을 본다
  async function admin() {
    if (old()) return `<h2>목표, 근태, 점수, 매출</h2>${OLD}`;
    await sync().catch(() => {}); const r = await Gate.call('workAll'); if (r.error) return `<p class="empty">${esc(r.error)}.</p>`;
    all = r; all.days = O(r.days); await Gate.set('people', r.people.map(p => ({ code: p.code, name: p.name })));
    if (!r.on) return `<h2>목표, 근태, 점수, 매출</h2><p>${r.since ? '지금은 기록을 멈췄습니다. 전에 기록한 내용은 남아 있습니다.' : '직원별 할 일 목표, 출퇴근 시각, 계약매출, 매월 점수와 등급을 볼 수 있습니다.'}</p><button type="button" class="main" data-act="workOn">${r.since ? '다시 켜기' : '시작하기'}</button>${r.since ? ' <button type="button" data-act="workWipe">기록 모두 지우기</button>' : ''}`;
    ym ||= r.day.slice(0, 7); year ||= r.day.slice(0, 4); return `<div id="work">${await body()}</div>`;
  }
  const people = () => { const seen = new Set(all.people.map(p => p.code)); for (const x of W.unique(all.deals)) if (!seen.has(x.c)) { seen.add(x.c); all.people.push({ code: x.c, name: '삭제한 직원', use: false, gone: true, at: 0 }); } return all.people; };
  const daysOf = code => Object.fromEntries(Object.entries(all.days).filter(([, v]) => O(v)[code]).map(([d, v]) => [d, v[code]]));
  function rows() {
    const c = W.cfgOf(all.cfg, ym), deals = W.unique(all.deals);
    return W.rank(people().filter(p => !p.gone && (p.use || Object.keys(daysOf(p.code)).some(d => d.startsWith(ym)))).map(p => ({ p, ...W.month(c, p.code, ym, all.day, daysOf(p.code), deals.filter(x => x.c === p.code), since(all, p.at)) })));
  }
  const label = p => (p.code === p.name ? p.name : `${p.name} (${p.code})`);
  async function body() {
    const c = W.cfgOf(all.cfg, ym), list = rows(), now = all.day.slice(0, 7), first = [all.since.slice(0, 7), ...W.unique(all.deals).map(x => x.d.slice(0, 7))].filter(Boolean).sort()[0] || now, months = []; for (let m = now; m >= all.since.slice(0, 7) && months.length < 60; m = shift(m, -1)) months.push(m);
    const g = Object.fromEntries(list.map(r => [r.p.code, { s: r.score, r: r.rel, g: r.grade }])), key = o => JSON.stringify(Object.entries(O(o)).sort()); if (key(g) !== key(O(all.grades)[ym])) { const x = await Gate.call('workGrades', { ym, g }); if (x.ok) (all.grades = O(all.grades))[ym] = g; }
    if (!list.some(r => r.p.code === who)) who = '';
    const live = people().filter(p => p.use).map(p => { const s = W.dayOf(O(O(all.days[all.day])[p.code]).ev, all.now), n = O(O(O(all.days[all.day])[p.code]).n); return `<tr><td><b>${esc(label(p))}</b></td>${td(s.state)}<td class="r">${s.first}</td><td class="r">${s.last}</td><td class="r">${s.first ? W.hours(s.work) : ''}</td><td class="r">${W.num(n.list)}건</td><td class="r">${W.num(n.visit)}건</td></tr>`; });
    const hist = Object.keys(all.days).filter(d => d.startsWith(ym)).sort().reverse().flatMap(d => list.filter(r => (!who || r.p.code === who) && O(all.days[d])[r.p.code]).map(r => [d, r.p, all.days[d][r.p.code]])), one = list.find(r => r.p.code === who), years = []; for (let y = +all.day.slice(0, 4); y >= +first.slice(0, 4) && years.length < 20; y--) years.push(String(y));
    return `<div class="head"><h2>오늘 근태</h2><div class="row"><button type="button" class="main" data-act="workSet">목표와 점수 설정</button><button type="button" data-act="workOff">기록 멈추기</button></div></div>${grid(['직원', '상태', '>출근', '>퇴근', '>일한 시간', '>매물 등록', '>현장답사'], live, '')}
<div class="head"><h2>월별 점수와 등급</h2><div class="row"><select id="workYm" aria-label="달">${months.map(m => `<option value="${m}"${m === ym ? ' selected' : ''}>${mtext(m)}${m === now ? ' (진행 중)' : ''}</option>`).join('')}</select><button type="button" data-act="workXl">엑셀 저장</button></div></div>
${grid(['>순위', '직원', '>매물 등록', '>현장답사', '>계약', '>계약매출', '>근태', '>점수', '>상대점수', '등급'], list.map((r, i) => `<tr><td class="r">${list.findIndex(x => x.score === r.score) + 1}</td><td><b>${esc(label(r.p))}</b></td>${W.ITEMS.map(([k]) => `<td class="r">${val(k, r.done[k])}<small>${r.point[k] === undefined ? '제외' : `${r.point[k]}점`}</small></td>`).join('')}<td class="r">${r.due - r.missed}/${r.due}일<small>${r.point.att === undefined ? '제외' : `${r.point.att}점`}</small></td><td class="r"><b>${r.score}</b></td><td class="r">${r.rel}</td><td class="gr" data-g="${r.grade}">${r.grade ? `${r.grade}등급` : '없음'}</td></tr>`), '점수를 낼 직원이 없습니다.')}
<p class="help">점수는 항목마다 목표를 채운 만큼(목표를 넘어도 배점까지) 받는 100점 만점입니다. 상대점수는 그달 가장 높은 사람을 100점으로 본 점수이고, 90점 이상 1등급, 80점 이상 2등급, 70점 이상 3등급, 60점 이상 4등급, 그 아래는 5등급입니다. 지각은 반만 인정합니다.</p>
<div class="head"><h2>근태 기록</h2><div class="row"><select id="workWho" aria-label="직원"><option value="">전체 직원</option>${list.map(r => `<option value="${esc(r.p.code)}"${r.p.code === who ? ' selected' : ''}>${esc(label(r.p))}</option>`).join('')}</select><button type="button" data-act="workFix" data-id="">날짜 골라 입력</button></div></div>
${monthBar(months)}
${one ? `<p>${mtext(ym)}: 출근 ${one.came}일(재택 ${one.home}일), 지각 ${one.late}번, 기록 없는 근무일 ${one.missed}일, 휴가 ${one.leave}일, 일한 시간 ${W.hours(one.work)}, 현장 ${W.hours(one.site)}${one.open ? `, <b>퇴근 기록이 없는 날 ${one.open}일</b>` : ''}</p>` : grid(['직원', '>출근', '>재택', '>지각', '>기록 없는 근무일', '>휴가', '>퇴근 기록 없음', '>일한 시간', '>현장'], list.map(r => `<tr><td><b>${esc(label(r.p))}</b></td>${[`${r.came}일`, `${r.home}일`, `${r.late}번`, `${r.missed}일`, `${r.leave}일`, `${r.open}일`, W.hours(r.work), W.hours(r.site)].map(v => `<td class="r">${v}</td>`).join('')}</tr>`), '직원이 없습니다.')}
<div id="workDays">${grid(['날짜', '직원', '기록', '>일한 시간', '>매물', '>답사', '할 일'], hist.map(([d, p, x]) => { const s = W.dayOf(x.ev, d === all.day ? all.now : ''), ev = x.ev || [], pics = ev.filter(e => /^p[a-z0-9]+$/.test(e.ph || '')); return `<tr>${td(dtext(d))}<td><b>${esc(label(p))}</b></td><td>${ev.map(e => `${e.k === W.LEAVE ? '' : `${esc(e.t)} `}${esc(e.k)}${e.h ? ' (직접)' : ''}`).join(', ') || '없음'}${s.open && d !== all.day ? '<small>퇴근 기록 없음</small>' : ''}${s.first > c.start && W.workdays(c, ym, d, d).length ? '<small>지각</small>' : ''}${pics.length ? `<div class="shots">${pics.map(e => `<button type="button" data-big="${e.ph}" aria-label="${esc(`${label(p)} ${e.t} ${e.k} 사진 크게 보기`)}"><img data-photo="${e.ph}" alt="현장 사진"><span>${esc(`${e.t} ${e.k}`)}</span></button>`).join('')}</div>` : ''}</td><td class="r">${s.work ? W.hours(s.work) : ''}</td><td class="r">${W.num(O(x.n).list)}</td><td class="r">${W.num(O(x.n).visit)}</td><td><button type="button" data-act="workFix" data-id="${d}" data-who="${esc(p.code)}">수정</button></td></tr>`; }), '이 달에 기록한 날이 없습니다.')}</div>
<div class="head"><h2>직원별 매출 현황</h2><select id="workYear" aria-label="연도">${years.map(y => `<option${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select></div>${salesTable()}
<p class="help">계약 상태가 ‘계약완료’나 ‘잔금완료’인 계약의 중개보수입니다. 월별 금액의 단위는 만원입니다. 각 PC에서 프로그램을 열 때 그 PC의 계약이 더해집니다.</p>`;
  }
  // 달 고르는 단추. 기록을 시작한 달부터 이번 달까지만 누를 수 있다
  const monthBar = months => { const y = ym.slice(0, 4), ys = [...new Set(months.map(m => m.slice(0, 4)))]; return `<div class="months" role="group" aria-label="달 고르기">${ys.length > 1 ? `<select id="workMy" aria-label="근태 기록 연도">${ys.map(v => `<option value="${v}"${v === y ? ' selected' : ''}>${v}년</option>`).join('')}</select>` : `<b>${y}년</b>`}${Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, 0)}`).map((m, i) => `<button type="button" data-act="workMonth" data-id="${m}" aria-pressed="${m === ym}"${months.includes(m) ? '' : ' disabled'}>${i + 1}월</button>`).join('')}</div>`; };
  const salesRows = () => { const ds = W.unique(all.deals), sum = l => l.reduce((a, x) => a + x.s, 0), one = (name, mineOnly) => { const y = mineOnly.filter(x => x.d.startsWith(year)); return { name, m: Array.from({ length: 12 }, (_, i) => sum(y.filter(x => +x.d.slice(5, 7) === i + 1))), yn: y.length, y: sum(y), n: mineOnly.length, s: sum(mineOnly) }; };
    return [...people().filter(p => p.use || ds.some(x => x.c === p.code)).map(p => one(label(p), ds.filter(x => x.c === p.code))).sort((a, b) => b.y - a.y || b.s - a.s), one('합계', ds)]; };
  const man = v => (v ? (Math.round(v / 1000) / 10).toLocaleString('ko-KR') : '');
  const salesTable = () => grid(['직원', `>${year}년 매출`, '>계약', ...Array.from({ length: 12 }, (_, i) => `>${i + 1}월`), '>전체 매출', '>전체 계약'], salesRows().map((r, i, l) => `<tr${i === l.length - 1 ? ' class="sum"' : ''}><td><b>${esc(r.name)}</b></td><td class="r"><b>${won(r.y)}</b></td><td class="r">${r.yn}건</td>${r.m.map(v => `<td class="r">${man(v)}</td>`).join('')}<td class="r">${won(r.s)}</td><td class="r">${r.n}건</td></tr>`), '');
  async function redraw() { const el = $('#work'); if (el) el.innerHTML = await body(); }

  // ---------- 설정 ----------
  const setGroups = ps => [['근무 기준', [['start', '출근 기준 시각 (예: 09:00)'], ['week', '근무 요일', Object.keys(W.WEEK)], ['off', '쉬는 날 (2027-01-01처럼 쉼표로 구분)', 'wide']], { note: '기준 시각을 넘겨 출근하면 지각입니다. 바꾼 기준은 이번 달부터 쓰고 지난달 점수는 그대로 둡니다.' }],
    ['목표 기간', W.ITEMS.map(([k]) => [`unit.${k}`, NAMES[k], ['하루', '한 달']])], ['배점', Object.entries(NAMES).map(([k, t]) => [`weight.${k}`, t, 'num']), { note: '합이 100이 아니어도 비율로 계산합니다. 0을 넣은 항목은 점수에서 뺍니다.' }],
    ['기본 목표 (모든 직원)', goalFields('*')], ...ps.map(p => [`${label(p)} 목표`, goalFields(p.code), { note: '비우면 기본 목표를 씁니다.' }])];
  const goalFields = code => W.ITEMS.map(([k, , u]) => [`goals.${code}.${k}`, `${NAMES[k]} (${u})`, k === 'sales' ? 'won' : 'num']);
  async function settings() {
    const c = W.cfgOf(all.cfg, all.day.slice(0, 7)), r = await edit('목표와 점수 설정', setGroups(people().filter(p => p.use)), c); if (!r) return;
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.start)) return say('출근 기준 시각을 09:00처럼 넣어 주세요. 저장하지 않았습니다.');
    const x = await Gate.call('workSet', { cfg: { start: r.start, week: r.week, off: r.off, unit: r.unit, weight: r.weight, goals: r.goals } }); if (x.error) return say(x.error + '.'); await window.admin(); say('저장했습니다.');
  }
  async function fix(day, code) {
    const cur = day ? O(O(all.days[day])[code]) : {}, p = people().find(x => x.code === code), staff = people().filter(x => x.use), first = ym === all.day.slice(0, 7) ? all.day : `${ym}-01`, text = (cur.ev || []).map(e => (e.k === W.LEAVE ? e.k : `${e.t} ${e.k}`)).join('\n');
    const ask = Gate.form(`<h2>${day ? `${esc(label(p))} 기록 수정` : '근태 기록 입력'}</h2>${day ? '' : `<label>직원<select name="c" required><option value="">고르세요</option>${staff.map(x => `<option value="${esc(x.code)}"${x.code === who ? ' selected' : ''}>${esc(label(x))}</option>`).join('')}</select></label><div class="months" role="group" aria-label="달 고르기">${Array.from({ length: 12 }, (_, i) => `<button type="button" data-mon="${i + 1}">${i + 1}월</button>`).join('')}</div>`}<label>날짜<input name="d" type="date" required max="${all.day}" value="${day || first}"${day ? ' readonly' : ''}></label><label>기록 (한 줄에 하나)<textarea name="e" rows="5" placeholder="09:00 출근&#10;18:00 퇴근">${esc(text)}</textarea></label><p class="help">출근, 재택근무, 현장출근, 현장퇴근, 퇴근을 쓸 수 있습니다. 쉬는 날은 시각 없이 ‘휴가’만 적으세요. 자정을 넘긴 시각은 25:30처럼 적습니다.</p><label>매물 등록(건)<input name="l" type="number" min="0" value="${W.num(O(cur.n).list)}"></label><label>현장답사(건)<input name="v" type="number" min="0" value="${W.num(O(cur.n).visit)}"></label>`, async v => {
      const ev = []; for (const s of v('e').split('\n').map(q => q.trim()).filter(Boolean)) { if (s === W.LEAVE) { ev.push({ k: s, t: '00:00' }); continue; } const m = /^(\d{1,2}):(\d\d)\s*(출근|재택근무|현장출근|현장퇴근|퇴근)$/.exec(s); if (!m) return { error: `‘${s}’를 읽지 못했습니다. ‘09:00 출근’처럼 적어 주세요` }; const t = `${m[1].padStart(2, '0')}:${m[2]}`, was = (cur.ev || []).find(e => e.t === t && e.k === m[3]); ev.push({ k: m[3], t, ...(was && !was.h ? {} : { h: 1 }) }); }
      const c = day ? code : v('c'); if (!day && O(all.days[v('d')])[c]) return { error: '이미 기록이 있는 날입니다. 아래 표에서 수정해 주세요' };
      return Gate.call('workFix', { code: c, day: v('d'), ev, n: { list: v('l'), visit: v('v') } });
    }, true);
    const bar = document.querySelector('dialog[open] .months:has([data-mon])');
    if (bar) {
      const d = bar.parentElement.querySelector('[name=d]'), paint = () => { const [y, m] = (d.value || all.day).split('-'); bar.querySelectorAll('button').forEach(b => { b.setAttribute('aria-pressed', +b.dataset.mon === +m); b.disabled = `${y}-${b.dataset.mon.padStart(2, 0)}` > all.day.slice(0, 7); }); };
      // 달을 바꾸면 같은 날짜로 옮긴다. 그 달에 없는 날이면 말일, 아직 오지 않은 날이면 오늘
      bar.onclick = e => { const m = e.target.dataset.mon; if (!m) return; const [y, , x] = (d.value || all.day).split('-').map(Number), to = `${y}-${m.padStart(2, 0)}-${String(Math.min(x, new Date(y, +m, 0).getDate())).padStart(2, 0)}`; d.value = to > all.day ? all.day : to; paint(); }; d.onchange = paint; paint();
    }
    const r = await ask;
    if (r) { await window.admin(); say('저장했습니다.'); }
  }
  async function turnOn() {
    if (!Gate.unlocked && !await Gate.unlock()) return;
    const r = await Gate.form(`<h2>할 일과 근태 기록 시작하기</h2><ul class="help"><li><b>기록하는 내용:</b> 직원 코드별 출퇴근 시각, 현장출근과 현장퇴근 때 휴대폰으로 찍은 사진, 매물 등록과 현장답사 건수, 계약일과 매출 금액, 점수와 등급. 위치는 기록하지 않습니다. 직원이 근태를 누르면 알림을 켠 관리자 휴대폰으로 알려 줍니다.</li><li><b>저장하는 곳:</b> ${Gate.me.hosted ? '이 업소가 쓰는 관리자 서버(주식회사 세븐텔비즈 운영)' : '지금 쓰는 직원 코드와 같은 곳'}</li><li><b>보는 사람:</b> 관리자는 모두, 직원은 자기 것만 봅니다.</li></ul><label class="inline"><input type="checkbox" required> 직원에게 이 내용을 알렸거나 알리겠습니다.</label>`, () => Gate.call('workSet', { on: true }), true);
    if (r) { sent = ''; await sync().catch(() => {}); say('기록을 시작했습니다. 직원관리에서 목표를 정해 주세요.'); } if (tab === 'work') { Gate.lock(); await draw(); } else await window.admin();
  }
  async function excel() {
    const list = rows(), t = await Gate.excel({ what: `직원 점수와 매출 ${ym}`, file: `직원점수_${ym}`, sheet: { name: '점수', head: ['순위', '직원', '매물 등록', '현장답사', '계약', '계약매출(원)', '출근일', '근무일', '지각', '휴가', '일한 시간(분)', '점수', '상대점수', '등급'], widths: [6, 20, 10, 10, 8, 16, 8, 8, 8, 8, 14, 8, 10, 8], rows: list.map((r, i) => [i + 1, label(r.p), r.done.list, r.done.visit, r.done.deal, r.done.sales, r.due - r.missed, r.due, r.late, r.leave, r.work, r.score, r.rel, r.grade || '']) },
      more: [{ name: `매출 ${year}`, head: ['직원', ...Array.from({ length: 12 }, (_, i) => `${i + 1}월`), `${year}년 합계`, `${year}년 계약`, '전체 매출', '전체 계약'], widths: [20, ...Array(12).fill(13), 16, 10, 16, 10], rows: salesRows().map(r => [r.name, ...r.m, r.y, r.yn, r.s, r.n]) },
        { name: `근태 ${ym}`, head: ['직원', '날짜', '기록', '일한 시간(분)', '현장(분)', '매물 등록', '현장답사'], widths: [20, 12, 50, 14, 10, 10, 10], rows: list.flatMap(r => Object.entries(daysOf(r.p.code)).filter(([d]) => d.startsWith(ym)).sort().map(([d, x]) => { const s = W.dayOf(x.ev); return [label(r.p), d, (x.ev || []).map(e => `${e.k === W.LEAVE ? '' : e.t + ' '}${e.k}${e.h ? '(직접)' : ''}`).join(', '), s.work, s.site, W.num(O(x.n).list), W.num(O(x.n).visit)]; })) }] });
    if (t) say(t);
  }
  let win = 0; globalThis.chrome?.windows?.getCurrent?.().then(w => { win = w.id; }).catch(() => {});
  // 순위체크는 옆 패널에서 연다. 누른 순간에 바로 불러야 열린다
  function openRank() { if (!Gate.LIVE) return void window.open('index.html', '_blank'); chrome.sidePanel.open({ windowId: win }).catch(() => window.open('app.html', '_blank')); }

  async function act(b) {
    const { act: a, id } = b.dataset;
    if (a === 'workRank') return openRank();
    if (a === 'workOn') return turnOn();
    if (a === 'workMark' || a === 'workHand' || a === 'workN') {
      b.disabled = true; const n = W.num(O(today1().n)[id]) + Number(b.dataset.n || 0);
      const r = await (a === 'workN' ? Gate.call('workCount', { [id]: Math.max(0, n) }) : Gate.call('workMark', a === 'workHand' ? { k: $('#handK').value, t: $('#handT').value || '-' } : { k: id }));
      if (r.error) { b.disabled = false; return say(r.error + '.'); }
      if (r.day > mine.day || a !== 'workN') { await draw(); say(a === 'workN' ? '저장했습니다.' : `${a === 'workHand' ? '기록' : id}했습니다: ${(r.row.ev || []).at(-1)?.t || ''}`.replace('현장출근했', '현장출근을 기록했').replace('재택근무했', '재택근무를 시작했')); } else { mine.days[r.day] = r.row; show(); $(`[data-act=workN][data-id=${id}][data-n="${b.dataset.n}"]`)?.focus({ preventScroll: true }); }
      return;
    }
    if (a === 'workSet') return settings();
    if (a === 'workFix') return fix(id, b.dataset.who);
    if (a === 'workMonth') { ym = id; await redraw(); $(`[data-act=workMonth][data-id="${id}"]`)?.focus({ preventScroll: true }); return; }
    if (a === 'workXl') return excel();
    if (a === 'workOff') { if (await Gate.form('<h2>기록을 멈출까요?</h2><p>직원이 출퇴근과 할 일을 기록할 수 없게 됩니다. 지금까지의 기록은 남고, 다시 켤 수 있습니다.</p>', () => Gate.call('workSet', { on: false }), true)) await window.admin(); return; }
    if (a === 'workWipe' && await Gate.form('<h2>기록을 모두 지울까요?</h2><p>모든 직원의 근태, 할 일, 점수, 매출 집계를 지웁니다. 되돌릴 수 없습니다. 계약관리의 계약은 그대로 남습니다.</p>', () => Gate.call('workWipe'), true)) { sent = ''; await window.admin(); say('지웠습니다.'); }
  }
  function start() {
    view.addEventListener('change', e => { const v = e.target.value; if (e.target.id === 'workYm') ym = v; else if (e.target.id === 'workMy') { const lo = all.since.slice(0, 7), hi = all.day.slice(0, 7), m = v + ym.slice(4); ym = m < lo ? lo : m > hi ? hi : m; } else if (e.target.id === 'workWho') who = v; else if (e.target.id === 'workYear') year = v; else return; const k = e.target.id; redraw().then(() => $('#' + k)?.focus({ preventScroll: true })); });
    setInterval(() => { sync().catch(() => {}); }, 60000); setInterval(() => { if (tab === 'work' && mine?.on && !view.contains(document.activeElement) && !view.querySelector('details[open]')) draw(); }, 60000);
  }
  // 데모: 지어낸 이번 달 기록
  function demo(day) {
    const days = {}, m = day.slice(0, 7), t = (h, x) => `${String(h).padStart(2, 0)}:${String(x).padStart(2, 0)}`, P = { 관리자: [2, 1, 50], staff01: [3, 1, 55], staff02: [2, 0, 70] };
    for (const d of W.workdays(W.DEFAULT, m, day)) { const i = +d.slice(8); days[d] = {}; if (d === day) continue; Object.entries(P).forEach(([c, [l, v, x]], n) => { const late = (i + n) % 9 === 0; days[d][c] = { ev: n === 1 && i % 5 === 0 ? [{ k: '재택근무', t: t(8, x) }, { k: '퇴근', t: t(18, 5) }] : [{ k: '출근', t: late ? '09:20' : t(8, x > 59 ? 50 : x) }, ...(v ? [{ k: '현장출근', t: t(14, n * 5), ph: 'pdemoshotin01' }, { k: '현장퇴근', t: t(15, 30), ph: 'pdemoshotout1' }] : []), { k: '퇴근', t: t(18, n * 10) }], n: { list: l + (i % 2), visit: v } }; }); }
    const deal = (id, c, d, s) => ({ id, c, d, s, at: 1 }), y = day.slice(0, 4);
    return { on: true, since: m + '-01', cfg: {}, days, deals: { demo: [deal('z1', 'staff01', m + '-01', 4200000), deal('z2', '관리자', m + '-01', 3600000), deal('z3', 'staff02', m + '-01', 1500000), deal('z4', 'staff01', `${y}-01-15`, 5800000), deal('z5', '관리자', `${y}-01-20`, 7200000)] }, grades: {} };
  }
  return { draw, admin, act, start, sync, openRank, demo };
})();
