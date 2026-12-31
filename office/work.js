/* 할 일 목표, 근태, 점수, 매출 계산. 화면은 work-ui.js, 기록을 받는 규칙은 office-core.js(이 PC)와 server/office.php.txt(서버)에 있다.
   점수: 항목마다 목표를 채운 비율(100%까지) × 배점의 합. 상대점수: 가장 높은 사람을 100점으로 본 점수. 등급은 상대점수로 나눈다. */
globalThis.Work = (() => {
  const ITEMS = [['list', '매물 네이버부동산 등록하기', '건'], ['visit', '현장답사 가기', '건'], ['deal', '계약', '건'], ['sales', '계약매출', '원']];
  const STARTS = ['출근', '재택근무', '현장출근'], LEAVE = '휴가', WEEK = { '월~금': [1, 2, 3, 4, 5], '월~토': [1, 2, 3, 4, 5, 6], '화~토': [2, 3, 4, 5, 6], 매일: [0, 1, 2, 3, 4, 5, 6] };
  const DEFAULT = { start: '09:00', week: '월~금', off: '', unit: { list: '하루', visit: '하루', deal: '한 달', sales: '한 달' }, weight: { list: 25, visit: 25, deal: 20, sales: 20, att: 10 }, goals: { '*': { list: 3, visit: 1, deal: 2, sales: 3000000 } } };
  const obj = x => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}), num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0, r1 = x => Math.round(x * 10) / 10;
  const mins = t => { const m = /^(\d\d):(\d\d)$/.exec(t || ''); return m ? m[1] * 60 + +m[2] : 0; }, hours = m => (m ? `${Math.floor(m / 60) ? `${Math.floor(m / 60)}시간 ` : ''}${m % 60 ? `${m % 60}분` : ''}`.trim() : '0분');
  // 그달에 쓰는 기준. 기준을 바꾸면 그달부터 적용하고 지난달 점수는 그대로 둔다
  function cfgOf(all, ym) { const ks = Object.keys(obj(all)).sort(), k = ks.filter(x => x <= ym).pop() || ks[0], c = k ? all[k] : {}; return { ...DEFAULT, ...c, unit: { ...DEFAULT.unit, ...obj(c.unit) }, weight: { ...DEFAULT.weight, ...obj(c.weight) }, goals: { ...DEFAULT.goals, ...obj(c.goals) } }; }
  const goalOf = (c, code, k) => { const own = obj(c.goals[code])[k]; return num(own === undefined || own === '' ? obj(c.goals['*'])[k] : own); };
  // 근무일: 요일과 쉬는 날, 처음 기록한 날을 따른다
  function workdays(c, ym, to, since = '') {
    const out = [], [y, m] = ym.split('-').map(Number), on = WEEK[c.week] || WEEK['월~금'], off = new Set(String(c.off || '').match(/\d{4}-\d\d-\d\d/g) || []);
    for (let d = 1, n = new Date(y, m, 0).getDate(); d <= n; d++) { const day = `${ym}-${String(d).padStart(2, 0)}`; if (day <= to && day >= since && on.includes(new Date(y, m - 1, d).getDay()) && !off.has(day)) out.push(day); }
    return out;
  }
  // 하루 기록 → 상태, 처음과 끝, 일한 시간(분). now를 주면 아직 근무 중인 시간도 센다
  function dayOf(ev, now = '') {
    const o = { state: '출근 전', first: '', last: '', work: 0, site: 0, hand: false, leave: false, home: false, open: false }; let at = null, siteAt = null;
    for (const e of ev || []) {
      const t = mins(e.t); if (e.h) o.hand = true;
      if (e.k === LEAVE) { o.leave = true; o.state = LEAVE; continue; }
      if (STARTS.includes(e.k)) { o.first ||= e.t; if (at === null) at = t; if (e.k === '재택근무') o.home = true; if (e.k === '현장출근') siteAt = t; o.state = e.k === '출근' ? '근무 중' : e.k === '재택근무' ? '재택근무 중' : '현장 근무 중'; }
      if (e.k === '현장퇴근') { if (siteAt !== null) o.site += t - siteAt; siteAt = null; o.last = e.t; o.state = '현장 근무 마침'; if (ev[ev.length - 1] === e) { if (at !== null) o.work += t - at; at = null; } }
      if (e.k === '퇴근') { if (at !== null) o.work += t - at; at = null; o.last = e.t; o.state = '퇴근'; }
    }
    if (at !== null) { o.open = true; o.last = ''; if (now) { const t = mins(now); if (t > at) o.work += t - at; if (siteAt !== null && t > siteAt) o.site += t - siteAt; } }
    return o;
  }
  // 지금 누를 수 있는 것
  const next = ev => { const k = (ev || []).at(-1)?.k; return k === LEAVE ? [] : k === '현장출근' ? ['현장퇴근'] : k === '현장퇴근' ? ['현장출근', '출근', '퇴근'] : k === '출근' || k === '재택근무' ? ['퇴근', '현장퇴근', '현장출근'] : STARTS; };
  const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  // 한 사람의 한 달. days: { 날짜: { ev, n } }, deals: [{ d, s }]
  function month(c, code, ym, today, days, deals, since = '') {
    const now = ym === today.slice(0, 7), base = workdays(c, ym, today, since), mine = obj(days), rec = Object.keys(mine).filter(d => d.startsWith(ym)), got = d => dayOf(mine[d]?.ev);
    const due = base.filter(d => !got(d).leave && !(d === today && !got(d).first)), late = due.filter(d => got(d).first > c.start), missed = due.filter(d => !got(d).first);
    const ds = (deals || []).filter(x => x.d.startsWith(ym)), done = { list: sum(rec, d => num(obj(mine[d].n).list)), visit: sum(rec, d => num(obj(mine[d].n).visit)), deal: ds.length, sales: sum(ds, x => num(x.s)) }, goal = {}, rate = {}, point = {};
    for (const [k] of ITEMS) { goal[k] = goalOf(c, code, k) * (c.unit[k] === '하루' ? due.length : 1); rate[k] = goal[k] ? Math.min(1, done[k] / goal[k]) : null; }
    rate.att = due.length ? (due.length - missed.length - late.length / 2) / due.length : null;
    const use = Object.keys(rate).filter(k => rate[k] !== null && num(c.weight[k])), all = sum(use, k => num(c.weight[k]));
    for (const k of use) point[k] = r1(rate[k] * num(c.weight[k]) / all * 100);
    return { now, done, goal, rate, point, score: all ? r1(sum(use, k => rate[k] * num(c.weight[k])) / all * 100) : 0, came: rec.filter(d => got(d).first).length, home: rec.filter(d => got(d).home).length, leave: rec.filter(d => got(d).leave).length, late: late.length, missed: missed.length, due: due.length, work: sum(rec, d => got(d).work), site: sum(rec, d => got(d).site), open: rec.filter(d => got(d).open && d !== today).length };
  }
  const grade = rel => (rel >= 90 ? 1 : rel >= 80 ? 2 : rel >= 70 ? 3 : rel >= 60 ? 4 : 5);
  // rows: [{ score }] → 상대점수와 등급, 높은 순서
  function rank(rows) { const top = Math.max(0, ...rows.map(r => r.score)); return rows.map(r => { const rel = top ? r1(r.score / top * 100) : 0; return { ...r, rel, grade: top ? grade(rel) : 0 }; }).sort((a, b) => b.score - a.score); }
  // 여러 PC에서 올린 계약 가운데 같은 계약은 한 번만 센다
  function unique(deals) { const m = new Map(); for (const list of Object.values(obj(deals))) for (const x of list || []) if (!m.has(x.id) || (x.at || 0) > (m.get(x.id).at || 0)) m.set(x.id, x); return [...m.values()]; }
  /* 계약 → 매출. 계약완료, 잔금완료만 센다. 받을 중개보수를 적지 않았으면 한쪽 중개보수에 받는 쪽 수(공동중개 1, 단독중개 2)를 곱한다 */
  const income = c => num(c.income) || num(c.brokerFee) * (c.agents?.length ? 1 : 2) || num(c.hope?.amt);
  const deal = (c, who) => (['계약완료', '잔금완료'].includes(c.state) && /^\d{4}-\d\d-\d\d$/.test(c.date || '') && who ? { id: c.id, c: who, d: c.date, s: income(c) } : null);
  /* 물건 순서. 금액은 거래가 맞는 물건만 남긴다(보증금은 전세와 월세). 값이 없는 물건은 맨 뒤 */
  const ORDERS = [['', '등록순'], ['area-', '면적 넓은순'], ['area+', '면적 좁은순'], ['sale+', '매매가 낮은순'], ['sale-', '매매가 높은순'], ['dep+', '보증금 낮은순'], ['dep-', '보증금 높은순'], ['rent+', '월세 낮은순'], ['rent-', '월세 높은순']];
  const amount = v => parseFloat(String(v ?? '').replace(/[^\d.]/g, '')) || 0;
  function arrange(list, order) {
    const m = /^(area|sale|dep|rent)([+-])$/.exec(order || ''); if (!m) return list;
    const [, k, dir] = m, only = { sale: ['매매'], dep: ['전세', '월세'], rent: ['월세'] }[k], of = p => amount(p[{ area: 'area', rent: 'rent' }[k] || 'price']);
    return list.filter(p => !only || only.includes(p.trade)).map(p => [of(p), p]).sort(([a], [b]) => (!a || !b ? !a - !b : dir === '+' ? a - b : b - a)).map(x => x[1]);
  }
  return { ORDERS, arrange, ITEMS, STARTS, LEAVE, WEEK, DEFAULT, obj, num, mins, hours, cfgOf, goalOf, workdays, dayOf, next, month, grade, rank, unique, income, deal };
})();
