/* 손익관리(관리자). 거래마다 매출, 비용, 담당자 몫을 적고 월별·연도별 손익을 낸다.
   이 PC에 저장한다(biz_books). 백업에 들어가고, ‘휴대폰에서 보기’를 켠 때만 달마다의 합계를 서버에 올린다(bizPut).
   books: { deals: [거래], months: { '2027-01': { sales: { 구분: 구분별로 적은 매출(예전 자료) }, man: { 담당자 이름, 관리자는 '': { sales: 매출입력(계약관리의 매출기재는 따로 더한다), pay: 직접 정한 이 달 지급액, memo } }, cost: [{ k, amt, memo, bank: 나간 통장 }], move: [{ from, to, amt, memo }] 통장끼리 옮긴 돈, pay: [..], div: [{ k: 이름, amt, tax }], bal: { 통장 id: 월말 잔고 }, memo } }, banks: [{ id, name, off: 목록에서 뺌 }], extra: [담당자가 아닌데 매출현황에 넣은 이름], chart: [{ k: 그래프에 넣은 이름, slot: 색 자리 }], rate: 담당자 몫 %, by: 'date' | 'rest',
            who: { 이름: { rate: { '2027-01': 60 }, hold: { '2027-01': true }, wh: { '2027-01': 3.3 } } }, noBoss: 관리자 빼고 보기, phone: 휴대폰에서 보기, old: 예전 엑셀을 정리하며 뺀 것(되돌리기) } 지급율과 원천징수는 적은 달부터 다음에 바꿀 때까지 이어진다 */
globalThis.Books = (() => {
  const CATS = ['영업매출', '영업외매출'], COSTS = ['임대료', '관리비', '세금', '광고'];
  const n = v => { const s = String(v ?? '').replace(/[^\d.-]/g, ''); return Math.round(Number(s) || 0); };
  // 예전의 아파트, 상가·사무실, 오피·빌라는 모두 영업매출이다
  const kind = k => (/^영업외/.test(k || '') ? 1 : 0), catOf = k => CATS[kind(k)], typedOf = m => CATS.map((_, i) => sum(Object.entries(m.sales || {}).filter(([k]) => kind(k) === i), ([, v]) => n(v)));
  // 거래 한 건. 실매출 = 매출 − 비용. 공급금액 = 매출 ÷ 1.1. 담당자 몫은 직접 적은 금액이 있으면 그것을 쓴다
  function deal(d, rate = 70) {
    const sales = n(d.sales), cost = n(d.cost), net = sales - cost, supply = Math.round(sales / 1.1), pct = d.rate === '' || d.rate === undefined || d.rate === null ? (d.staff ? rate : 0) : Math.max(0, Math.min(100, Number(d.rate) || 0));
    const staff = String(d.pay ?? '') !== '' ? n(d.pay) : Math.round(net * pct / 100);
    return { sales, cost, net, supply, vat: sales - supply, pct, staff, office: net - staff };
  }
  // 그 달에 맞는 값: 그 달이나 그 전에 마지막으로 정한 것
  const at = (o, ym) => { const k = Object.keys(o || {}).filter(x => x <= ym).sort().at(-1); return k ? o[k] : undefined; };
  const rateOf = (b, name, ym) => { const v = at(b.who?.[name]?.rate, ym); return v === undefined || v === '' ? b.rate ?? 70 : Number(v); };
  // 원천징수. 율은 지방소득세까지 더한 값(3.3 = 소득세 3 + 지방소득세 0.3). 10원 미만은 버린다
  const cut = v => Math.floor(Math.round(v * 100) / 1000) * 10, WH = 3.3;
  const whOf = (b, name, ym) => { const v = at(b.who?.[name]?.wh, ym); return v === undefined || v === '' ? WH : Number(v); };
  const hold = (amt, pct = WH) => { const tax = cut(Math.max(0, n(amt)) * Math.round(pct / 1.1 * 1e6) / 1e8); return { tax, local: cut(tax / 10) }; };
  // 예전에 적은 배당은 통장을 맞출 때 나간 돈으로만 센다
  const divs = m => (m.div ? m.div.filter(x => n(x.amt)).map(x => ({ k: String(x.k || '').trim(), amt: n(x.amt) })) : n(m.share) ? [{ k: '', amt: n(m.share) }] : []);
  // 통장. 처음에는 주통장과 세금통장. 뺀 통장(off)도 잔고를 적은 달에는 그대로 보인다. 통장을 나누기 전의 balance는 주통장으로 본다
  const BANKS = [{ id: 'b1', name: '주통장' }, { id: 'b2', name: '세금통장' }], blank = v => String(v ?? '') === '';
  const bals = (b, m) => { const v = m.bal || { b1: m.balance }; return (b.banks || BANKS).filter(x => !x.off || !blank(v[x.id])).map(x => ({ id: x.id, name: x.name, amt: blank(v[x.id]) ? null : n(v[x.id]) })); };
  const monthOf = (d, by) => String((by === 'rest' ? d.rest || d.date : d.date) || '').slice(0, 7);
  // 계약관리의 매출기재. b.hopes: [{ src 계약, name 담당, date, amt }]. 거래내역으로 가져온 계약은 이미 매출이라 뺀다
  const hopesOf = (b, ym) => { const have = new Set((b.deals || []).map(d => d.src).filter(Boolean)); return (b.hopes || []).filter(h => String(h.date).slice(0, 7) === ym && !have.has(h.src) && n(h.amt)); };
  const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  // 한 달. 비용 = 적은 비용 + 거래마다 든 비용 + 담당자 몫. 순이익 = 매출 − 비용. 배당은 순이익에서 따로 뺀다
  function month(b, ym) {
    const rows = (b.deals || []).filter(d => monthOf(d, b.by) === ym).map(d => ({ d, ...deal(d, rateOf(b, d.staff, ym)) })), m = (b.months || {})[ym] || {};
    const t = typedOf(m), typed = t.some(Boolean) ? t[0] + t[1] : 0, man = m.man || {}, hopes = hopesOf(b, ym), plan = {}, own = typed ? 0 : sum(Object.values(man), v => n(v.sales)) + sum(hopes, h => n(h.amt)), cats = CATS.map((k, i) => [k, sum(rows.filter(r => kind(r.d.cat) === i), r => r.sales) + t[i] + (i ? 0 : own)]), sales = sum(cats, x => x[1]), by = {};
    for (const r of rows) if (r.d.staff && r.staff) by[r.d.staff] = (by[r.d.staff] || 0) + r.staff;
    // 담당자별로 적은 매출은 거래처럼 매출과 담당자 몫에 들어간다. 구분별 합계를 적어 둔 달(예전 자료)에는 이미 센 매출이라 나눠 보기만 한다
    for (const [k, v] of Object.entries(man)) plan[k] = n(v.sales); for (const h of hopes) plan[h.name] = (plan[h.name] || 0) + n(h.amt);
    let manPay = 0; if (!typed) for (const [k, v] of Object.entries(plan)) { const p = k ? Math.round(v * rateOf(b, k, ym) / 100) : 0; if (p) { by[k] = (by[k] || 0) + p; manPay += p; } }
    // 이번 달 몫을 금액으로 직접 적은 사람은 지급율 대신 그 금액을 쓴다
    for (const [k, v] of Object.entries(man)) if (k && !blank(v.pay)) { manPay += n(v.pay) - (by[k] || 0); by[k] = n(v.pay); }
    const fixed = (m.cost || []).filter(x => x.k || n(x.amt)).map(x => ({ k: x.k || '기타', amt: n(x.amt), memo: x.memo || '', bank: x.bank || '' })), dealCost = sum(rows, r => r.cost), staff = sum(rows, r => r.staff) + manPay;
    const banks = bals(b, m), div = divs(m), share = sum(div, x => x.amt);
    const cost = sum(fixed, x => x.amt) + dealCost + staff, profit = sales - cost, vat = sum(rows, r => r.vat) + typed + own - Math.round((typed + own) / 1.1);
    return { ym, rows, cats, sales, typed, own, man, hopes, fixed, dealCost, by, staff, cost, profit, share, vat, tax: Math.max(0, Math.round(profit * .05)), banks, balance: banks.some(x => x.amt !== null) ? sum(banks, x => x.amt || 0) : null, memo: m.memo || '', count: rows.length };
  }
  // 담당자별 매출, 지급액, 원천징수. names: 거래가 없어도 보일 담당자. 이름 ''은 관리자
  function staff(b, m, names = []) {
    return [...new Set([...names, ...m.hopes.map(h => h.name), ...m.rows.map(r => r.d.staff || ''), ...Object.keys(m.man).filter(k => ['sales', 'pay', 'memo'].some(p => !blank(m.man[k][p])))])].sort((x, y) => !x - !y).map(name => {
      const l = m.rows.filter(r => (r.d.staff || '') === name), hs = m.hopes.filter(h => h.name === name), hope = sum(hs, h => n(h.amt)), typed = n(m.man[name]?.sales), deals = sum(l, r => r.sales), auto = sum(l, r => r.staff) + (name && !m.typed ? Math.round((typed + hope) * rateOf(b, name, m.ym) / 100) : 0), fix = !!name && !blank(m.man[name]?.pay), pay = fix ? n(m.man[name].pay) : auto, w = whOf(b, name, m.ym), t = hold(pay, w), on = !!name && !!at(b.who?.[name]?.hold, m.ym), { tax, local } = t;
      return { name, count: l.length, deals, typed, sales: deals + typed + hope, hope, hopes: hs.length, memo: m.man[name]?.memo || '', pct: rateOf(b, name, m.ym), own: l.filter(r => String(r.d.pay ?? '') !== '' || String(r.d.rate ?? '') !== '').length, auto, fix, pay, wh: w, on, tax, local, held: on ? tax + local : 0, get: pay - (on ? tax + local : 0) };
    });
  }
  const add = l => ({ own: sum(l, x => x.own), sales: sum(l, x => x.sales), cost: sum(l, x => x.cost), profit: sum(l, x => x.profit), count: sum(l, x => x.count), staff: sum(l, x => x.staff), vat: sum(l, x => x.vat), cats: CATS.map((k, i) => [k, sum(l, x => x.cats[i][1])]) });
  function year(b, y) { const l = Array.from({ length: 12 }, (_, i) => month(b, `${y}-${String(i + 1).padStart(2, 0)}`)); return { l, h1: add(l.slice(0, 6)), h2: add(l.slice(6)), all: add(l) }; }
  // 관리자를 빼고 본다. 예전 자료 달은 관리자로 나눠 적은 매출만큼 뺀다
  function noBoss(b) {
    const months = Object.fromEntries(Object.entries(b.months || {}).map(([k, m]) => { const { '': boss, ...man } = m.man || {}, t = typedOf(m), sales = t.some(Boolean) ? { [CATS[0]]: t[0] - n(boss?.sales), [CATS[1]]: t[1] } : m.sales; return [k, { ...m, man, sales }]; }));
    return { ...b, months, deals: (b.deals || []).filter(d => d.staff), hopes: (b.hopes || []).filter(h => h.name), chart: (b.chart || []).filter(q => q.k) };
  }
  /* 통장 맞추기. 있어야 할 잔고 = 지난달 잔고 + 매출 − 나간 돈 ± 옮긴 돈. 매출은 첫 통장에 들어오고, 비용은 고른 통장(없으면 첫 통장)에서 나간다.
     담당자에게 뗀 세금은 그달에는 통장에 남고 다음 달에 나간다 */
  function check(b, ym) {
    const m = month(b, ym), p = month(b, prev(ym)), raw = (b.months || {})[ym] || {}, l = [...m.banks, ...p.banks.filter(x => x.amt !== null && !m.banks.some(q => q.id === x.id)).map(x => ({ ...x, amt: null, gone: true }))], main = (b.banks || BANKS).find(x => !x.off)?.id || l[0]?.id, idOf = v => (l.some(x => x.id === v) ? v : main);
    const heldOf = x => sum(staff(b, x), q => q.held), held = heldOf(m), was = heldOf(p), moves = (raw.move || []).filter(x => n(x.amt) && x.from && x.to && x.from !== x.to);
    const rows = l.map(x => { const top = x.id === main, start = p.banks.find(q => q.id === x.id)?.amt ?? null, inn = top ? m.sales : 0, out = sum(m.fixed.filter(c => idOf(c.bank) === x.id), c => c.amt) + (top ? m.dealCost + m.staff - held + was + m.share : 0), move = sum(moves.filter(q => idOf(q.to) === x.id), q => n(q.amt)) - sum(moves.filter(q => idOf(q.from) === x.id), q => n(q.amt)), want = (start || 0) + inn - out + move; return { ...x, start, in: inn, out, move, want, diff: x.amt === null ? null : x.amt - want }; });
    const all = k => sum(rows, x => x[k] || 0), begun = rows.some(x => x.start !== null), full = rows.some(x => !x.gone) && rows.every(x => x.gone || x.amt !== null), real = all('amt'), want = all('want');
    return { rows, begun, full, start: all('start'), in: all('in'), out: all('out'), move: all('move'), want, real, diff: real - want, ok: begun && full && real === want, held, was, share: m.share, unpaid: sum(m.rows.filter(r => r.d.paid !== '확인'), r => r.sales) + (m.typed ? 0 : sum(m.hopes, h => n(h.amt))) };
  }
  /* 예전 엑셀 정리. 마지막으로 옮긴 달(last)은 매출과 배당만 빼고, 그 전 달은 비용만 남긴다. 거래내역은 건드리지 않는다.
     돌려주는 값: { last, months: 뺀 뒤의 달, old: { 달: 뺀 것 } }. 뺄 것이 없으면 null */
  function tidy(b) {
    const ms = b.months || {}, some = v => (v && typeof v === 'object' ? Object.values(v).some(some) : !blank(v) && v !== 0), last = Object.keys(ms).filter(k => typedOf(ms[k]).some(Boolean) || divs(ms[k]).length).sort().at(-1); if (!last) return null;
    const months = {}, old = {}; for (const [k, m] of Object.entries(ms)) { const out = Object.keys(m).filter(p => (k < last ? p !== 'cost' : k === last && ['sales', 'div', 'share'].includes(p)) && some(m[p])); months[k] = Object.fromEntries(Object.entries(m).filter(([p]) => !out.includes(p))); if (out.length) old[k] = Object.fromEntries(out.map(p => [p, m[p]])); }
    return { last, months, old };
  }
  const prev = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, 0)}`; };
  // 전월비. 전월이 0이면 비율을 낼 수 없다
  const ratio = (a, b) => (b ? `${a >= b ? '+' : '−'}${Math.abs(Math.round((a - b) / Math.abs(b) * 1000) / 10)}%` : '');
  const years = (b, now) => { const l = [...(b.deals || []).map(d => monthOf(d, b.by).slice(0, 4)), ...Object.keys(b.months || {}).map(k => k.slice(0, 4)), now].filter(x => /^20\d\d$/.test(x)).sort(); const out = []; for (let y = +l.at(-1); y >= +l[0] && out.length < 40; y--) out.push(String(y)); return out; };
  // 계약기간(개월)과 만기일, 남은 날
  const ends = d => { if (d.end) return d.end; const m = n(d.term), s = d.rest || d.date; if (!m || !/^\d{4}-\d\d-\d\d$/.test(s || '')) return ''; const [y, mo, da] = s.split('-').map(Number), last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate(), e = new Date(Date.UTC(y, mo - 1 + m, Math.min(da, last))); e.setUTCDate(e.getUTCDate() - 1); return e.toISOString().slice(0, 10); };
  const leftDays = (end, today) => (end ? Math.round((Date.parse(end) - Date.parse(today)) / 86400000) : null);
  return { CATS, COSTS, BANKS, bals, n, kind, catOf, typedOf, deal, rateOf, whOf, hold, staff, noBoss, check, tidy, monthOf, month, year, prev, ratio, years, ends, leftDays };
})();

globalThis.Biz = (() => {
  const B = Books, won = v => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('ko-KR')}`, r = v => `<td class="r">${v}</td>`, mt = m => `${m.slice(0, 4)}년 ${+m.slice(5)}월`;
  let ym = '', year = '', people = [], outside = [], accts = {}, opened = new Set();
  const bk = () => { DB.books ||= {}; DB.books.deals ||= []; DB.books.months ||= {}; DB.books.rate ??= 70; DB.books.by ||= 'date'; if (!DB.books.banks) split(DB.books); return DB.books; };
  // 통장을 나누기 전에 적은 잔고는 주통장으로, 예전 엑셀에서 메모로 옮긴 ‘세금통장 2,000,000’은 세금통장 잔고로
  function split(b) {
    b.banks = structuredClone(B.BANKS);
    for (const m of Object.values(b.months)) { if (!m.bal) m.bal = String(m.balance ?? '') === '' ? {} : { b1: m.balance }; delete m.balance; const t = /^세금\s*통장 (-?[\d,]+)$/.exec(m.memo || ''); if (t && !m.bal.b2) { m.bal.b2 = B.n(t[1]); m.memo = ''; } }
  }
  const save = async () => { await persist('books'); send(); };
  const grid = (head, rows, none) => table(head, rows, none).replace(/<th scope="col">>/g, '<th scope="col" class="r">');
  const head = (t, more) => `<div class="head"><h2>${t}</h2><div class="row">${more}</div></div>`;

  async function draw() {
    ym ||= today().slice(0, 7); year ||= ym.slice(0, 4);
    people = ((await Gate.get('people')) || []).filter(p => p.code !== '관리자');
    // 담당자 PC의 계약은 서버의 매출 기록에서 날짜, 담당, 금액만 온다
    const w = await Gate.call('workAll'); if (w.people) people = w.people.filter(p => p.code !== '관리자' && p.use); outside = w.deals ? Work.unique(w.deals) : [];
    const s = await Gate.call('staff'); if (s.staff) accts = Object.fromEntries(s.staff.filter(p => p.bank?.n).map(p => [p.name, p.bank]));
    if (tab !== 'biz') return; paint(); send(); await Firm.load(); if (tab === 'biz' && Firm.list().some(c => c.hope?.amt)) { again(); send(); }
  }
  // 계약관리에 적은 예상매출. 해제한 계약은 뺀다
  const full = () => ({ ...bk(), hopes: [...DB.contracts, ...Firm.list()].filter(c => c.hope?.amt && c.state !== '해제').map(c => ({ src: c.id, name: c.staff ? nameOf(c.staff) : people.find(p => p.name === c.by)?.name || '', date: c.hope.date, amt: c.hope.amt })) });
  const nameOf = c => (c === '관리자' ? '' : people.find(p => p.code === c)?.name || c || '');
  const fresh = () => { const have = new Set(bk().deals.map(d => d.src).filter(Boolean)), mine = DB.contracts.filter(c => ['계약완료', '잔금완료'].includes(c.state) && !have.has(c.id)), ids = new Set(DB.contracts.map(c => c.id)); return { mine, other: outside.filter(x => !have.has(x.id) && !ids.has(x.id)) }; };

  // ---------- 휴대폰에서 보기 ----------
  const canPhone = () => Gate.LIVE && Gate.me?.hosted && Gate.me.biz !== undefined;
  let sending = 0;
  function sum1() {
    const b = full(), now = today().slice(0, 7), codes = n => { const l = people.filter(p => p.name === n); return l.length === 1 ? l[0].code : ''; }, keys = [...new Set([now, ...Object.keys(b.months), ...b.deals.map(d => B.monthOf(d, b.by)), ...b.hopes.map(h => String(h.date).slice(0, 7))])].filter(k => /^20\d\d-\d\d$/.test(k)).sort().slice(-48);
    return Object.fromEntries(keys.map(k => { const m = B.month(b, k); return [k, { cats: m.cats, sales: m.sales, cost: m.cost, profit: m.profit, count: m.count, balance: m.balance, costs: [...m.fixed.filter(x => x.amt).map(x => [x.k, x.amt]), ...(m.dealCost ? [['거래에 든 비용', m.dealCost]] : []), ...(m.staff ? [['담당자 지급액', m.staff]] : [])], staff: B.staff(b, m, crew()).map(q => ({ c: q.name ? codes(q.name) : '관리자', name: q.name || '관리자', sales: q.sales, count: q.count + q.hopes, pay: q.pay, pct: q.pct, tax: q.on ? q.tax : 0, local: q.on ? q.local : 0, get: q.get })).filter(q => q.sales || q.pay || q.count) }]; }));
  }
  function send() {
    clearTimeout(sending); if (!bk().phone || !canPhone()) return;
    sending = setTimeout(async () => { const r = await Gate.call('bizPut', { device: await Gate.device(), months: sum1() }); if (r.other) { bk().phone = false; await persist('books'); if (tab === 'biz') { again(); say('다른 PC에서 휴대폰 손익을 올리고 있어 이 PC에서는 껐습니다.'); } } }, 400);
  }
  async function phone() {
    if (!canPhone()) return say(Gate.LIVE ? '관리자 서버가 아직 새 버전이 아니거나 연결되어 있지 않습니다.' : '데모에서는 쓸 수 없습니다.');
    const on = !!bk().phone;
    if (!await Gate.form(on ? '<h2>휴대폰에서 보기를 끌까요?</h2><p>서버에 올린 손익 합계를 지웁니다. 이 PC의 자료는 그대로입니다.</p>' : '<h2>휴대폰에서 손익 보기</h2><p>켜면 달마다의 매출, 비용, 담당자별 매출과 지급액이 암호화되어 서버에 저장됩니다. 거래 주소와 이름, 통장 잔고의 자세한 내용은 올리지 않습니다.</p><ul><li>관리자: 휴대폰 계약 화면 아래 ‘손익’에서 모두 봅니다.</li><li>담당자: 같은 자리에서 자기 매출만 봅니다. 지급액은 보이지 않습니다.</li></ul><p class="help">이 PC에서 손익관리를 열거나 고칠 때 새로 올라갑니다. 다른 PC에서 이미 켰다면 이 PC의 자료로 바뀝니다.</p>', async () => (on ? Gate.call('bizOff') : Gate.call('bizPut', { device: await Gate.device(), start: true, months: sum1() })), true)) return;
    bk().phone = !on; Gate.me.biz = !on; await persist('books'); paint(); say(on ? '껐습니다. 서버의 손익을 지웠습니다.' : '켰습니다. 휴대폰 앱을 닫았다가 다시 열면 보입니다.');
  }

  // ---------- 예전 엑셀 정리 ----------
  async function tidy() {
    const t = B.tidy(bk()); if (!t) return; const ks = Object.keys(t.old).sort().reverse(), N = { bal: '통장 잔고', man: '담당자별로 적은 값', memo: '메모', move: '이체' };
    const row = k => { const m = B.month(bk(), k), o = t.old[k]; return `<tr><td>${mt(k)}</td>${r(won(m.typed))}<td>${[o.div || o.share ? '배당' : '', ...Object.keys(N).map(p => (o[p] ? N[p] : ''))].filter(Boolean).join(', ')}</td>${r(won(m.fixed.reduce((a, q) => a + q.amt, 0)))}</tr>`; };
    if (!await Gate.form(`<h2>비용만 남기고 정리할까요?</h2><p>아래 달에서 예전 엑셀 매출과 배당을 지우고 비용은 남깁니다.</p>${grid(['달', '>지울 매출', '함께 지울 것', '>남길 비용'], ks.map(row), '')}<ul><li>${mt(t.last)}에 직접 적은 매출, 지급액, 통장 잔고는 남습니다.</li><li>거래내역과 계약은 지우지 않습니다.</li>${ks.some(k => t.old[k].bal) ? `<li>지난달 잔고도 지워지니, 통장을 맞추려면 ${mt(B.prev(t.last))} 월말 잔고를 다시 적어 주세요.</li>` : ''}</ul><p class="help">지운 값은 화면 맨 아래 ‘되돌리기’로 다시 살릴 수 있습니다.</p>`, async () => ({ ok: true }), true)) return;
    const b = bk(), now = B.tidy(b); if (!now) return; b.months = now.months; const had = b.old || {}; b.old = Object.fromEntries([...new Set([...Object.keys(had), ...Object.keys(now.old)])].map(k => [k, { ...had[k], ...now.old[k] }])); await save(); again(); say('예전 엑셀은 비용만 남겼습니다.');
  }
  async function undo() {
    const b = bk(), ks = Object.keys(b.old || {}).sort().reverse(); if (!ks.length) return;
    if (!await Gate.form(`<h2>예전 엑셀 정리를 되돌릴까요?</h2><p>${ks.map(mt).join(', ')}에서 지운 매출, 배당, 잔고를 다시 넣습니다. 그 뒤 같은 칸에 새로 적은 값은 예전 값으로 바뀝니다. 비용은 그대로입니다.</p>`, async () => ({ ok: true }), true)) return;
    for (const k of ks) b.months[k] = { ...b.months[k], ...b.old[k] }; delete b.old; await save(); again(); say('되돌렸습니다.');
  }

  const crew = () => [...new Set(people.map(p => p.name).filter(Boolean))];

  // ---------- 표 안에서 바로 적기 ----------
  let painting = false;
  const inp = (f, i, p, v, label, o = {}) => `<input class="bzIn${o.won ? ' bzWon' : ''}" id="bz-${f}-${esc(i)}-${p}" data-f="${f}" data-i="${esc(i)}" data-p="${p}" value="${esc(o.won ? (String(v ?? '') === '' ? '' : B.n(v).toLocaleString('ko-KR')) : v ?? '')}" aria-label="${esc(label)}" autocomplete="off"${o.won ? ' inputmode="numeric" maxlength="18"' : ' maxlength="100"'}${o.hint ? ` placeholder="${o.hint}"` : ''}${o.list ? ' list="bzNames"' : ''}>`;
  const monthRaw = () => (bk().months[ym] ||= {});
  // 이번 달에 적은 줄 + 지난달에 금액이 있던 항목의 빈 줄
  function rowsOf(kind) {
    const raw = bk().months[ym] || {}; if (kind === 'move') return (raw.move || []).map(q => ({ ...q }));
    const l = (raw.cost || []).map(q => ({ ...q })), last = B.month(bk(), B.prev(ym));
    for (const q of last.fixed) if (q.k && q.amt && !l.some(z => z.k === q.k)) l.push({ k: q.k, amt: '', memo: '', bank: q.bank });
    return l.length ? l : B.COSTS.map(k => ({ k, amt: '', memo: '' }));
  }
  const keep = (kind, l) => { monthRaw()[kind] = l; };
  // 다시 그려도 적고 있던 칸과 글자는 그대로 둔다
  function again() {
    const a = document.activeElement, id = view.contains(a) ? a.id : '', dirty = a?.classList?.contains('bzIn') && a.tagName === 'INPUT' && a.value !== a.defaultValue ? a.value : null, at = a?.tagName === 'INPUT' && a.type === 'text' ? [a.selectionStart, a.selectionEnd] : null;
    paint(); const e = id && document.getElementById(id); if (!e) return; e.focus({ preventScroll: true }); if (dirty !== null) e.value = dirty; if (at && e.type === 'text') e.setSelectionRange(...at);
  }
  async function commit(i) {
    if (painting || !i.isConnected || (i.tagName === 'INPUT' && i.value === i.defaultValue)) return;
    const { f, i: at, p } = i.dataset, cash = i.classList.contains('bzWon'); let v = i.value.trim(), bad = '';
    if (cash && v && !/^-?[\d,]+$/.test(v)) bad = '금액은 숫자로 적어 주세요. 저장하지 않았습니다.';
    if (f === 'bank' && p === 'name' && !v) bad = '통장 이름을 적어 주세요.';
    if (!bad) {
      if (cash && v) v = B.n(v); if (i.tagName === 'INPUT') i.defaultValue = i.value; const m = monthRaw();
      if (f === 'cost' || f === 'move') { const l = rowsOf(f); if (!l[at]) return; l[at][p] = v; keep(f, l); }
      else if (f === 'bank') { if (p === 'name') bk().banks.find(q => q.id === at).name = v; else { m.bal ||= {}; if (v === '') delete m.bal[at]; else m.bal[at] = v; } }
      else if (f === 'cat') { const t = B.typedOf(m); m.sales = { [B.CATS[0]]: t[0] || '', [B.CATS[1]]: t[1] || '', [B.CATS[at]]: v }; }
      else if (f === 'man') { const q = ((m.man ||= {})[at] ||= {}); if (v === '') delete q[p]; else q[p] = v; if (!Object.keys(q).length) delete m.man[at]; }
      else m.memo = v;
      await save();
    } else i.value = i.defaultValue;
    await lifted(); if (tab === 'biz' && i.isConnected) again(); say(bad || '저장했습니다.');
  }

  // ---------- 담당자별 매출 그래프 ----------
  // 색은 사람마다 한 자리로 정해 두어 다른 사람을 빼도 바뀌지 않는다
  const HUE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
  const chartYm = i => `${ym.slice(0, 4)}-${String(i + 1).padStart(2, 0)}`;
  function series() {
    const b = view1(), ms = Array.from({ length: 12 }, (_, i) => B.month(b, chartYm(i)));
    return [...(b.chart || [])].sort((a, c) => a.slot - c.slot).map(({ k, slot }) => { const v = ms.map(m => { const q = B.staff(b, m, [k]).find(z => z.name === k); return { sales: q.sales }; }); return { k, name: k || '관리자', color: HUE[slot], v, sum: v.reduce((a, q) => a + q.sales, 0) }; });
  }
  const short = v => (v >= 1e8 ? `${+(v / 1e8).toFixed(2)}억` : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('ko-KR')}만` : String(v));
  function chart(solo) {
    const l = series(), W = 940, L = 62, R = 12, wide = t => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 13 : 7.5), 0), t = s => esc(String(s).replace(/[\x00-\x1f]/g, ' '));
    // 이름표: 색 네모, 이름, 한 해 합계. 넘치면 다음 줄로
    let x = L, y = solo ? 58 : 22, keys = ''; for (const q of l) { const n = [...q.name].length > 12 ? `${[...q.name].slice(0, 11).join('')}…` : q.name, s = `${won(q.sum)}원`, w = 18 + wide(n) + 8 + wide(s) + 26; if (x > L && x + w > W - R) { x = L; y += 24; } keys += `<rect x="${x}" y="${y - 11}" width="12" height="12" rx="3" fill="${q.color}"/><text x="${x + 18}" y="${y}"><tspan font-weight="700">${t(n)}</tspan><tspan dx="8" fill="#666">${s}</tspan></text>`; x += w; }
    const T = y + 26, H = solo ? 215 : 150, base = T + H, top = Math.max(1, ...l.flatMap(q => q.v.map(v => Math.max(0, v.sales)))), e = 10 ** Math.floor(Math.log10(top / 4)), step = Math.max(1, [1, 2, 2.5, 5, 10].map(k => k * e).find(k => k * 4 >= top)), Y = v => base - v / (step * 4) * H, band = (W - L - R) / 12, bw = Math.min(24, (band * .84 - 2 * (l.length - 1)) / l.length);
    const bar = (bx, a, c, fill) => { const h = c - a; if (h < .5) return ''; const q = Math.min(4, h, bw / 2); return `<path d="M${bx} ${c}V${a + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${c}z" fill="${fill}"/>`; };
    const grids = [0, 1, 2, 3, 4].map(k => `<path d="M${L} ${Y(k * step)}H${W - R}" stroke="${k ? '#e4e4e4' : '#999'}"/><text x="${L - 8}" y="${Y(k * step) + 4}" text-anchor="end" fill="#666">${k ? short(k * step) : 0}</text>`).join('');
    const cols = Array.from({ length: 12 }, (_, i) => { const mid = L + band * (i + .5), from = mid - (bw * l.length + 2 * (l.length - 1)) / 2, tip = [`${i + 1}월`, ...l.map(q => `${q.name} ${won(q.v[i].sales)}원`)].join('\n'); return `<g>${l.map((q, k) => { const v = q.v[i], bx = from + k * (bw + 2), a = Y(Math.max(0, v.sales)); return bar(bx, a, base, q.color) + (l.length === 1 && v.sales > 0 ? `<text x="${mid}" y="${a - 6}" text-anchor="middle">${short(v.sales)}</text>` : ''); }).join('')}<text x="${mid}" y="${base + 20}" text-anchor="middle" fill="#666">${i + 1}월</text><rect data-tip="${t(tip.replaceAll('\n', '|'))}" x="${L + band * i}" y="${T}" width="${band}" height="${H + 26}" fill="transparent"/></g>`; }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${base + 34}" width="${W}" height="${base + 34}" role="img" aria-label="${ym.slice(0, 4)}년 담당자별 매출 그래프" font-family="'Malgun Gothic','Noto Sans KR',sans-serif" font-size="13" fill="#191919"><rect width="100%" height="100%" fill="#fff"/>${solo ? `<text x="${L}" y="28" font-size="17" font-weight="700">${ym.slice(0, 4)}년 담당자별 매출</text>` : ''}${keys}${grids}${cols}</svg>`;
  }
  async function shot() {
    const url = URL.createObjectURL(new Blob([chart(true)], { type: 'image/svg+xml' })), img = new Image();
    try {
      img.src = url; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth * 2; c.height = img.naturalHeight * 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/png')); if (!b) throw Error(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `담당자별매출_${ym.slice(0, 4)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); say('그래프를 그림으로 저장했습니다.');
    } catch { say('그래프를 저장하지 못했습니다. 다시 눌러 주세요.'); } finally { URL.revokeObjectURL(url); }
  }

  const view1 = () => (bk().noBoss ? B.noBoss(full()) : full()), seats = b => [...(bk().noBoss ? [] : ['']), ...crew(), ...(b.extra || [])], acct = n => (accts[n] ? [accts[n].b, accts[n].n, accts[n].h].filter(Boolean).join(' ') : '');
  const fold = (k, t, html) => `<details data-fold="${k}"${opened.has(k) ? ' open' : ''}><summary>${t}</summary>${html}</details>`;
  function paint() {
    const b = view1(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), f = fresh(), nNew = f.mine.length + f.other.length, ck = B.check(full(), ym), solo = !!bk().noBoss;
    const line = (t, a, c, memo = '', cls = '') => `<tr class="${cls}"><td>${cls.includes('sum') ? `<b>${esc(t)}</b>` : esc(t)}</td>${r(won(a))}${r(c === null ? '' : won(c))}${r(c === null ? '' : B.ratio(a, c))}<td>${esc(memo)}</td></tr>`;
    const was = k => p.fixed.filter(q => q.k === k).reduce((a, q) => a + q.amt, 0), raw = bk().months[ym] || {}, st = B.staff(b, m, seats(b)), pays = st.filter(q => q.name && (crew().includes(q.name) || q.fix || q.pay || q.held)), all = (k, l = st) => l.reduce((a, q) => a + q[k], 0), on = st.filter(q => q.on), held = all('tax', on), local = all('local', on), mon = `${+ym.slice(5)}월`, pic = new Set((b.chart || []).map(q => q.k)), T0 = B.typedOf(raw);
    const live = m.banks, pickBank = (id, f1, i, k, label, v) => `<select class="bzIn" id="bz-${f1}-${i}-${k}" data-f="${f1}" data-i="${i}" data-p="${k}" aria-label="${esc(label)}">${live.map(q => `<option value="${esc(q.id)}"${q.id === v ? ' selected' : ''}>${esc(q.name)}</option>`).join('')}</select>`;
    // 비용은 줄마다 이름, 금액, 비고를 바로 적는다. 지난달에 있던 항목은 빈 줄로 미리 나온다
    const costs = rowsOf('cost').map((q, i, l) => { const lead = q.k && l.findIndex(z => z.k === q.k) === i, c = lead ? was(q.k) : null, a = B.n(q.amt), t = q.k || '비용'; return `<tr class="c2"><td>${inp('cost', i, 'k', q.k, `비용 ${i + 1} 항목`, { hint: '항목 이름' })}</td>${r(inp('cost', i, 'amt', q.amt, `${t} ${mon} 금액(원)`, { won: 1 }))}${r(c === null ? '' : won(c))}${r(c === null ? '' : B.ratio(a, c))}<td><div class="bzMemo">${inp('cost', i, 'memo', q.memo, `${t} 비고`, { hint: '비고' })}${live.length > 1 ? pickBank(q.bank, 'cost', i, 'bank', `${t} 나간 통장`, live.some(z => z.id === q.bank) ? q.bank : live[0].id) : ''}${c && !a ? '' : `<button type="button" data-act="bzCut" data-id="cost.${i}" aria-label="${esc(t)} 빼기">빼기</button>`}</div></td></tr>`; });
    const cat = ([k, v], i) => (m.typed ? `<tr class="c1"><td>${esc(k)}</td>${r(`${inp('cat', i, 'amt', T0[i] || '', `${k}(원)`, { won: 1 })}${v !== T0[i] ? `<small>${solo ? '관리자 빼면' : '거래내역 더해'} ${won(v)}</small>` : ''}`)}${r(won(p.cats[i][1]))}${r(B.ratio(v, p.cats[i][1]))}<td></td></tr>` : line(k, v, p.cats[i][1], i ? '' : `${m.count}건`, 'c1'));
    const yr = (t, x, prev, cls) => `<tr${cls ? ' class="sum"' : ''}><td>${cls ? `<b>${t}</b>` : `<button type="button" data-act="bzGo" data-id="${x.ym}">${t}</button>`}</td>${r(x.count)}${x.cats.map(c => r(won(c[1]))).join('')}${r(`<b>${won(x.sales)}</b>`)}${r(won(x.cost))}${r(`<b>${won(x.profit)}</b>`)}${r(prev ? B.ratio(x.profit, prev.profit) : '')}${r(x.balance === undefined || x.balance === null ? '' : `<span title="${esc(x.banks.filter(q => q.amt !== null).map(q => `${q.name} ${won(q.amt)}`).join(', '))}">${won(x.balance)}</span>`)}</tr>`;
    const signed = v => (v > 0 ? `+${won(v)}` : won(v)), state = !ck.begun ? '지난달 잔고를 적어 주세요' : !ck.full ? `${mon} 잔고를 적어 주세요` : ck.ok ? '✓ 잔고가 맞습니다' : `차이 ${signed(ck.diff)}원`;
    const kpi = (t, v, c, id = '') => `<div class="${c}"><dt>${t}</dt><dd${id ? ` id="${id}"` : ''}>${v}</dd></div>`, link = (u, t) => `<a class="btn" href="${u}" target="_blank" rel="noopener noreferrer">${t}</a>`;
    painting = true; view.innerHTML = `<div class="biz"><div class="bzBar"><h2>손익관리</h2><input type="month" id="bzYm" aria-label="달" value="${ym}"><button type="button" class="bzPic" id="bzBoss" data-act="bzBoss" aria-pressed="${solo}">${solo ? '✓ 관리자 제외' : '관리자 제외'}</button><button type="button" data-act="bzXl">엑셀 저장</button><span class="gap"></span>${link('https://www.hometax.go.kr/', '홈택스')}${link('https://www.wetax.go.kr/', '위택스')}<button type="button" data-act="bzBolta">볼타 설정</button><button type="button" id="bzPhone" data-act="bzPhone" aria-pressed="${!!bk().phone}">${bk().phone ? '✓ 휴대폰에서 보기' : '휴대폰에서 보기'}</button></div>${B.tidy(bk()) ? '<p class="bzOld"><b>예전 엑셀에서 옮긴 매출이 남아 있어 합계가 맞지 않을 수 있습니다.</b> <button type="button" class="main" data-act="bzTidy">비용만 남기고 정리</button></p>' : ''}
<dl class="bzKpi">${kpi(`${mon} 매출`, `${won(m.sales)}원`, 'g1')}${kpi('비용', `${won(m.cost)}원`, 'g2')}${kpi('순이익', `<span${m.profit < 0 ? ' class="minus"' : ''}>${won(m.profit)}원</span>`, 'g3')}${kpi('통장 맞추기', state, ck.begun && ck.full && !ck.ok ? 'g4 bad' : 'g4', 'bzState')}</dl>
<div class="bizTop"><section class="g1" id="bzPeople">${head(`${mon} 담당자별 매출현황`, '<button type="button" data-act="bzMan">사람 추가</button>')}
${grid(['담당자', '>거래내역', '>매출입력', '>합계', '메모', '그래프'], [...st.map(q => { const t = q.name || '관리자', cell = (k, v, n, o) => inp('man', q.name, k, v, `${t} ${n}`, o); return `<tr><td><b>${esc(t)}</b></td>${r(`${won(q.deals)}${q.count ? ` <small>(${q.count}건)</small>` : ''}`)}${r(cell('sales', raw.man?.[q.name]?.sales, '매출입력(원)', { won: 1 }) + (q.hopes ? `<small>+ 계약 ${q.hopes}건 ${won(q.hope)}</small>` : ''))}${r(`<b>${won(q.sales)}</b>`)}<td class="bzNote">${cell('memo', q.memo, '메모', { hint: '메모' })}</td><td><div class="row"><button type="button" class="bzPic" id="bzPic-${esc(q.name)}" data-act="bzPic" data-id="${esc(q.name)}" aria-pressed="${pic.has(q.name)}" aria-label="${esc(t)} 그래프에 ${pic.has(q.name) ? '넣음' : '추가'}">${pic.has(q.name) ? '✓ 넣음' : '추가'}</button>${(b.extra || []).includes(q.name) && !crew().includes(q.name) ? btn('bzGone', esc(q.name), '빼기') : ''}</div></td></tr>`; }), `<tr class="sum"><td><b>합계</b></td>${r(won(all('deals')))}${r(won(all('typed') + all('hope')))}${r(won(all('sales')))}<td></td><td></td></tr>`], '')}
${m.typed ? '<p class="help">이 달은 예전 엑셀에서 옮긴 매출이 있어, 담당자별 매출은 손익에 더하지 않고 나눠 보기만 합니다.</p>' : ''}${fold('h1', '적는 방법', '<p class="help">거래내역에 넣은 매출은 저절로 나옵니다. 거래내역에 없는 매출만 ‘매출입력’에 적으세요. 계약관리의 ‘매출기재’에 적은 금액은 칸 아래에 나오고 저절로 더해지니 다시 적지 마세요. 그 계약을 거래내역으로 가져오면 거래내역 쪽으로 옮겨집니다.</p>')}</section>
<section class="g1" id="bzGraph">${head(`${ym.slice(0, 4)}년 담당자별 매출 그래프`, pic.size ? '<button type="button" data-act="bzShot">그래프 저장</button>' : '')}
${pic.size ? `<div class="bzChart">${chart()}<div class="bzTip" hidden></div></div>${fold('num', '숫자로 보기', grid(['담당자', ...Array.from({ length: 12 }, (_, i) => `>${i + 1}월`), '>합계'], series().map(q => `<tr><td><b>${esc(q.name)}</b></td>${q.v.map(v => r(won(v.sales))).join('')}${r(`<b>${won(q.sum)}</b>`)}</tr>`), ''))}` : '<p>매출현황 표에서 그래프 ‘추가’를 누른 사람만 나옵니다.</p>'}</section>
<section class="g2" id="bzPl">${head(`${mon} 월별 손익계산서`, '<button type="button" data-act="bzMore" data-id="cost">비용 추가</button>')}
${grid(['항목', `>${mon}(원)`, '>전월(원)', '>전월비', `비고${live.length > 1 ? ' / 나간 통장' : ''}`], [...m.cats.map(cat), line('매출 합계', m.sales, p.sales, '', 'sum c1'), ...costs, ...(m.dealCost || p.dealCost ? [line('거래에 든 비용', m.dealCost, p.dealCost, '', 'c2')] : []), line('담당자 지급액', m.staff, p.staff, '담당자별 지급의 합계', 'c2'), line('비용 합계', m.cost, p.cost, '', 'sum c2'), line('순이익', m.profit, p.profit, '매출 − 비용', 'sum c3')], '')}
<label class="bzOne">${mon} 메모 ${inp('memo', 0, 'memo', raw.memo, `${mon} 메모`, {})}</label><p class="help">참고: 매출 속 부가가치세 약 ${won(m.vat)}원, 순이익 5%로 잡은 종합소득세 약 ${won(m.tax)}원. 비용에는 넣지 않았습니다.</p></section>
<div class="bzCol"><section class="g3" id="bzPay">${head(`${mon} 담당자별 지급`, '')}
${grid(['담당자', '>지급율(%)', '>지급액', '>원천징수(%)', '>소득세', '>지방소득세', '>실지급액'], [...pays.map((q, i) => { const a = acct(q.name); return `<tr><td><b>${esc(q.name)}</b>${a ? `<small class="bzAcct">${esc(a)} <button type="button" data-act="bzCopy" data-id="${esc(accts[q.name].n)}" aria-label="${esc(q.name)} 계좌번호 복사">복사</button></small>` : '<small>계좌 없음</small>'}</td>${r(`<input class="bzRate" id="bzRate${i}" data-name="${esc(q.name)}" inputmode="decimal" maxlength="5" value="${q.pct}" aria-label="${esc(q.name)} 지급율(%)">${q.own ? `<small>따로 정한 거래 ${q.own}건</small>` : ''}`)}${r(inp('man', q.name, 'pay', raw.man?.[q.name]?.pay, `${q.name} 담당자 지급액(원)`, { won: 1, hint: won(q.auto) }) + (q.fix ? `<small>직접 입력 (지급율로는 ${won(q.auto)})</small>` : ''))}${r(`<div class="bzWh"><input class="bzRate" id="bzWh${i}" data-k="wh" data-name="${esc(q.name)}" inputmode="decimal" maxlength="5" value="${q.wh}" aria-label="${esc(q.name)} 원천징수율(%)"><button type="button" class="bzHold" id="bzHold${i}" data-act="bzHold" data-id="${esc(q.name)}" aria-pressed="${q.on}" aria-label="${esc(q.name)} 원천징수 ${q.on ? '떼는 중' : '떼지 않음'}">${q.on ? '✓ 뗌' : '떼기'}</button></div>`)}${r(q.on ? won(q.tax) : '0')}${r(q.on ? won(q.local) : '0')}${r(`<b>${won(q.get)}</b>`)}</tr>`; }), ...(pays.length ? [`<tr class="sum"><td><b>합계</b></td><td></td>${r(won(all('pay', pays)))}<td></td>${r(won(held))}${r(won(local))}${r(won(all('get', pays)))}</tr>`] : [])], '지급할 담당자가 없습니다.')}
${on.length ? `<p class="help"><b>뗀 세금 ${won(held + local)}원</b>은 다음 달 10일까지 소득세는 홈택스, 지방소득세는 위택스에 신고하고 냅니다.</p>` : ''}${fold('h2', '적는 방법', `<p class="help">지급액은 지급율대로 저절로 나옵니다. 다르게 줄 때만 금액을 적으세요. 적은 금액은 ${mt(ym)}에만 쓰고, 지우면 지급율대로 돌아갑니다. 지급율과 원천징수율은 ${mt(ym)}부터 다음 달에도 이어집니다. 3.3은 소득세 3%와 지방소득세 0.3%를 더한 값입니다. 4대보험에 든 사람은 계산이 다르니 떼지 마세요. 계좌번호는 직원관리의 ‘수정’에서 적습니다.</p>`)}</section>
<section class="g4" id="bzBank">${head(`${mon} 통장 맞추기`, `<button type="button" data-act="bzMore" data-id="move"${live.length > 1 ? '' : ' disabled'}>이체 추가</button><button type="button" data-act="bzMore" data-id="bank">통장 추가</button>`)}
${grid(['통장', '>지난달 잔고', '>들어온 돈', '>나간 돈', '>이체', '>있어야 할 잔고', '>실제 월말 잔고', '>차이', ''], [...ck.rows.map(x => `<tr><td>${x.gone ? esc(x.name) : inp('bank', x.id, 'name', x.name, '통장 이름', { hint: '통장 이름' })}</td>${r(x.start === null ? '' : won(x.start))}${r(won(x.in))}${r(won(x.out))}${r(signed(x.move))}${r(won(x.want))}${r(x.gone ? '' : inp('bank', x.id, 'amt', x.amt ?? '', `${x.name} 월말 잔고(원)`, { won: 1, hint: '잔고' }))}${r(x.diff === null || !ck.begun ? '' : x.diff ? `<span class="minus">${signed(x.diff)}</span>` : '✓')}<td>${x.gone ? '' : `<button type="button" data-act="bzCut" data-id="bank.${esc(x.id)}" aria-label="${esc(x.name)} 빼기">빼기</button>`}</td></tr>`), `<tr class="sum"><td><b>합계</b></td>${r(won(ck.start))}${r(won(ck.in))}${r(won(ck.out))}${r(signed(ck.move))}${r(won(ck.want))}${r(ck.full ? won(ck.real) : '')}${r(ck.begun && ck.full ? (ck.ok ? '✓ 맞음' : `<span class="minus">${signed(ck.diff)}</span>`) : '')}<td></td></tr>`], '')}
${rowsOf('move').map((q, i) => `<div class="bzMove">${pickBank(0, 'move', i, 'from', `이체 ${i + 1} 나간 통장`, q.from)}<span>에서</span>${pickBank(0, 'move', i, 'to', `이체 ${i + 1} 들어온 통장`, q.to)}<span>으로</span>${inp('move', i, 'amt', q.amt, `이체 ${i + 1} 금액(원)`, { won: 1, hint: '금액' })}${inp('move', i, 'memo', q.memo, `이체 ${i + 1} 메모`, { hint: '메모' })}<button type="button" data-act="bzCut" data-id="move.${i}" aria-label="이체 ${i + 1} 빼기">빼기</button></div>`).join('')}
${ck.begun && ck.full && !ck.ok ? `<p class="help">${ck.unpaid ? `입금 확인이 안 된 매출이 ${won(ck.unpaid)}원 있습니다. 아직 안 들어왔다면 그만큼 차이가 납니다. ` : ''}적지 않은 비용이나 이체가 있는지 확인해 주세요.</p>` : ''}${ck.share ? `<p class="help">예전에 적은 배당 ${won(ck.share)}원을 나간 돈에 넣었습니다.</p>` : ''}${fold('h3', '계산 방법', `<p class="help">있어야 할 잔고 = 지난달 잔고 + 매출 − 비용 ± 이체. 매출은 첫 통장으로 들어오고, 비용은 손익계산서에서 고른 통장에서 나간 것으로 봅니다. 담당자에게 뗀 세금(이 달 ${won(ck.held)}원)은 통장에 남아 있다가 다음 달에 나간 것으로 셉니다. 관리자 제외를 눌러도 여기는 모두 넣어 계산합니다.</p>`)}</section></div></div>
<section class="g5" id="bzDeals">${head(`${mt(ym)} 거래내역 ${m.count}건`, `<button type="button" class="main" data-act="bzAdd">거래 적기</button><button type="button" data-act="bzPull"${nNew ? '' : ' disabled'}>계약관리에서 가져오기 (${nNew}건)</button>`)}
${grid(['계약일', '담당', '거래', '주소와 이름', '잔금일', '만기', '>매출', '>비용', '>실매출', '>공급금액', '>부가세', '>담당자 지급액', '>회사 몫', '확인', '할 일'], [...m.rows].sort((a, c) => String(a.d.date).localeCompare(String(c.d.date))).map(x => { const d = x.d, e = B.ends(d), l = B.leftDays(e, today()); return `<tr><td>${esc(d.date)}</td><td>${esc(d.staff || '관리자')}</td><td>${esc([d.trade, d.side].filter(Boolean).join(' '))}${B.kind(d.cat) ? '<small>영업외매출</small>' : ''}</td><td><b>${esc(d.addr || '주소 없음')}</b><small>${esc([d.a, d.b].filter(Boolean).join(' / '))}</small></td><td>${esc(d.rest)}</td><td>${esc(e)}${l === null ? '' : `<small>${l < 0 ? '지남' : `${l}일 남음`}</small>`}</td>${[x.sales, x.cost, x.net, x.supply, x.vat].map(v => r(won(v))).join('')}${r(`${won(x.staff)}<small>${String(d.pay ?? '') !== '' ? '직접 입력' : `${x.pct}%`}</small>`)}${r(won(x.office))}<td>${esc([d.paid === '확인' ? '입금' : '미입금', d.bill].filter(Boolean).join(', '))}${Bolta.note(d)}</td><td><div class="row">${btn('bzEdit', d.id, '수정')}${btn('bzBill', d.id, '발행')}${btn('bzDel', d.id, '삭제')}</div></td></tr>`; }).concat(m.count ? [`<tr class="sum"><td colspan="6"><b>${+ym.slice(5)}월 마감 ${m.count}건</b></td>${['sales', 'cost', 'net', 'supply', 'vat', 'staff', 'office'].map(k => r(`<b>${won(m.rows.reduce((a, q) => a + q[k], 0))}</b>`)).join('')}<td></td><td></td></tr>`] : []), '이 달에 적은 거래가 없습니다.')}</section>
<section class="g6" id="bzYears">${head(`${year}년 연간 손익`, `<select id="bzYear" aria-label="연도">${B.years(b, today().slice(0, 4)).map(v => `<option${v === year ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
<p class="bzSum">매출 <b>${won(y.all.sales)}원</b> 비용 <b>${won(y.all.cost)}원</b> 순이익 <b>${won(y.all.profit)}원</b></p>
${fold('year', '달마다 보기', grid(['달', '>거래', ...B.CATS.map(k => '>' + k), '>매출', '>비용', '>순이익', '>전월비', '>월말 잔고'], [...y.l.slice(0, 6).map((x, i) => yr(`${i + 1}월`, x, i ? y.l[i - 1] : B.month(b, `${year - 1}-12`))), yr('상반기', y.h1, null, 1), ...y.l.slice(6).map((x, i) => yr(`${i + 7}월`, x, y.l[i + 5])), yr('하반기', y.h2, null, 1), yr(`${year}년 합계`, y.all, null, 1)], ''))}
${fold('years', '해마다 비교', grid(['연도', '>거래', '>매출', '>비용', '>순이익', '>전년비'], B.years(b, today().slice(0, 4)).map(v => { const a = B.year(b, v).all, q = B.year(b, String(v - 1)).all; return `<tr><td>${v}년</td>${r(a.count)}${r(won(a.sales))}${r(won(a.cost))}${r(`<b>${won(a.profit)}</b>`)}${r(B.ratio(a.profit, q.profit))}</tr>`; }), ''))}</section>
<p class="help">손익 자료는 이 PC에 저장하고 백업에 들어갑니다. ${bk().phone ? '휴대폰에서 볼 합계는 서버에도 있습니다.' : '서버로는 보내지 않습니다.'} ${b.by === 'rest' ? '잔금일' : '계약일'}이 든 달의 매출로 셉니다.${bk().old ? ' <button type="button" data-act="bzUndo">예전 엑셀 정리 되돌리기</button>' : ''}</p></div>`; painting = false;
  }

  // ---------- 입력 ----------
  const RATES = ['100', '95', '90', '85', '80', '75', '70', '65', '60', '55', '50', '45', '40', '35', '30', '25', '20', '15', '10', '5', '0'], rates = (v, first) => { const s = String(v ?? ''); return [...first, ...(s && !RATES.includes(s) ? [[s, `${s}%`]] : []), ...RATES.map(x => [x, `담당자 ${x}% / 회사 ${100 - x}%`])]; };
  const FIELDS = d => [['거래', [['date', '계약일', 'must date1'], ['staff', '담당자', [['', '관리자 (전부 회사 몫)'], ...[...new Set([...people.map(p => p.name), d.staff].filter(Boolean))].map(x => [x, x])]], ['cat', '구분', B.CATS], ['trade', '거래', ['매매', '전세', '월세', '기타']], ['side', '중개', ['', '양타', '단타', '공동중개'].map(x => [x, x || '적지 않음'])], ['addr', '주소', 'wide'], ['a', '매도인·임대인'], ['b', '매수인·임차인'], ['rest', '잔금일', 'date'], ['term', '계약기간(개월)', 'num'], ['end', '만기일 (비우면 기간으로 계산)', 'date'], ['amount', '거래금액·보증금(원)', 'won'], ['rent', '월세(원)', 'won'], ['report', '거래신고일', 'date']]],
    ['매출과 나누기', [['sales', '매출, 입금액(원, 부가세 포함)', 'won'], ['cost', '이 거래에 든 비용(원)', 'won'], ['rate', '담당자 지급율', rates(d.rate, [['', '담당자 지급 표에 적은 지급율대로']])], ['pay', '담당자 지급액을 금액으로 정할 때(원)', 'won'], ['paid', '입금 확인', [['', '아직'], ['확인', '확인']]], ['bill', '영수처리', [['', '적지 않음'], '현금영수증', '세금계산서', '카드', '간이영수증']], ['memo', '비고', 'area']]]];
  // 계약관리의 계약 하나를 거래 한 건으로. 담당자 PC의 계약은 날짜, 담당, 매출만 안다
  const fromPaper = c => ({ src: c.id, date: c.date, staff: nameOf(outside.find(x => x.id === c.id)?.c || c.staff || ''), cat: B.CATS[0], trade: c.trade, side: c.agents?.length ? '공동중개' : '양타', addr: F.full(c.prop || {}), a: F.names(c, 0), b: F.names(c, 1), rest: c.restDate || '', end: c.trade === '매매' ? '' : c.end || '', amount: c.price || '', rent: c.rent || '', sales: Work.income(c) || '' });
  const fromStaff = x => ({ src: x.id, date: x.d, staff: nameOf(x.c), cat: B.CATS[0], trade: '기타', sales: x.s || '', memo: '담당자 PC의 계약' });
  const others = () => { const ids = new Set(DB.contracts.map(c => c.id)); return outside.filter(x => !ids.has(x.id)); };
  function papers(d) {
    const used = new Set(bk().deals.filter(x => x.id !== d.id).map(x => x.src).filter(Boolean)), opt = (id, t) => `<option value="${esc(id)}"${id === d.src ? ' selected' : ''}${used.has(id) ? ' disabled' : ''}>${esc(t)}${used.has(id) ? ' (이미 적은 계약)' : ''}</option>`, day = (a, b) => String(b.date || b.d || '').localeCompare(String(a.date || a.d || ''));
    const mine = [...DB.contracts].sort(day), rest = others().sort(day);
    return `<label class="wide">계약서에서 불러오기<select id="bzPaper"${mine.length + rest.length ? '' : ' disabled'}><option value="">${mine.length + rest.length ? '계약서를 고르면 아래 칸이 채워집니다' : '계약관리에 작성한 계약서가 없습니다'}</option>${mine.length ? `<optgroup label="이 PC의 계약서">${mine.map(c => opt(c.id, [c.date, F.full(c.prop || {}), c.trade, [F.names(c, 0), F.names(c, 1)].filter(Boolean).join(' / '), c.state].filter(Boolean).join(' · '))).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="담당자 PC의 계약 (날짜, 담당, 매출만)">${rest.map(x => opt(x.id, `${x.d} · ${nameOf(x.c) || '관리자'} · ${won(x.s || 0)}원`)).join('')}</optgroup>` : ''}</select></label><input type="hidden" name="src" value="${esc(d.src || '')}">`;
  }
  function link() {
    const box = $('#edit'), s = box.querySelector('#bzPaper');
    s.onchange = () => {
      const src = box.querySelector('[name=src]'); if (!s.value) { src.value = ''; return; }
      const c = DB.contracts.find(x => x.id === s.value), v = c ? fromPaper(c) : fromStaff(others().find(x => x.id === s.value));
      for (const [k, x] of Object.entries(v)) {
        const i = box.querySelector(`[name="${k}"]`); if (!i || (k === 'memo' && i.value)) continue;
        if (i.tagName === 'SELECT' && x && ![...i.options].some(o => o.value === x)) i.add(new Option(x, x)); i.value = 'won' in i.dataset ? comma(x) : x ?? ''; if ('won' in i.dataset) i.dispatchEvent(new Event('input', { bubbles: true }));
      }
      say(c ? '계약서 내용을 채웠습니다. 비용과 담당자 지급율을 확인하고 저장하세요.' : '날짜, 담당자, 매출을 채웠습니다. 주소와 이름은 직접 적어 주세요.');
    };
  }
  async function one(d) {
    const wait = edit(d.id ? '거래 수정' : '거래 적기', FIELDS(d).map(([h, f]) => [h, f.map(q => (q[2] === 'must date1' ? [q[0], q[1], 'date'] : q))]), { ...d, cat: B.catOf(d.cat), rate: String(d.rate ?? '') }, papers(d)), x = (link(), await wait); if (!x) return;
    if (!/^\d{4}-\d\d-\d\d$/.test(x.date || '')) return say('계약일을 넣어 주세요. 저장하지 않았습니다.');
    const l = bk().deals, i = l.findIndex(q => q.id === x.id); if (d.bills) x.bills = d.bills; x.id ||= Gate.id(); if (i < 0) l.push(x); else l[i] = x;
    ym = B.monthOf(x, bk().by) || ym; year = ym.slice(0, 4); await save(); paint(); say('저장했습니다.');
  }
  async function pull() {
    const f = fresh(), l = bk().deals;
    if (!await Gate.form(`<h2>계약관리에서 가져오기</h2><p>이 PC의 계약 ${f.mine.length}건과 담당자 PC의 계약 ${f.other.length}건을 거래내역에 넣습니다.</p><p class="help">담당자 PC의 계약은 날짜, 담당자, 매출만 옵니다. 주소와 이름은 직접 적어 주세요. 가져온 뒤에 계약을 고쳐도 여기는 바뀌지 않습니다.</p>`, async () => ({ ok: true }), true)) return;
    for (const v of [...f.mine.map(fromPaper), ...f.other.map(fromStaff)]) l.push({ id: Gate.id(), ...v });
    await save(); paint(); say(`${f.mine.length + f.other.length}건을 가져왔습니다. 구분과 담당자 지급율을 확인해 주세요.`);
  }
  async function excel() {
    const b = view1(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), ck = B.check(full(), ym), rows = y.l.flatMap(x => x.rows), line = (k, a, c, memo = '') => [k, a, c, B.ratio(a, c), memo];
    const t = await Gate.excel({ what: `손익 ${year}년`, file: `손익_${ym}`, sheet: { name: `손익계산서 ${ym}`, head: ['항목', '이번 달(원)', '전월(원)', '전월비', '비고'], widths: [24, 16, 16, 10, 40], rows: [...m.cats.map(([k, v], i) => line(k, v, p.cats[i][1])), line('매출 합계', m.sales, p.sales), ...m.fixed.map(x => line(x.k, x.amt, p.fixed.filter(q => q.k === x.k).reduce((a, q) => a + q.amt, 0), x.memo)), line('거래에 든 비용', m.dealCost, p.dealCost), ...Object.entries(m.by).map(([k, v]) => line(`담당자 지급 ${k}`, v, p.by[k] || 0)), line('비용 합계', m.cost, p.cost), line('순이익', m.profit, p.profit), ...[...new Map([...m.banks, ...p.banks].map(x => [x.id, x.name]))].map(([k, t]) => [`월말 잔고 ${t}`, ...[m, p].map(q => q.banks.find(x => x.id === k)?.amt ?? ''), '', '']), ['월말 잔고 합계', m.balance ?? '', p.balance ?? '', '', m.memo], ['있어야 할 잔고', ck.begun ? ck.want : '', '', '', `지난달 잔고 ${won(ck.start)} + 들어온 돈 ${won(ck.in)} − 나간 돈 ${won(ck.out)}`], ['차이', ck.begun && ck.full ? ck.diff : '', '', '', '']] },
      more: [{ name: `담당자별 ${ym}`, head: ['담당자', '거래', '거래내역 매출', '매출입력', '매출 합계', '메모', '지급율(%)', '담당자 지급액', '원천징수율(%)', '원천징수 소득세', '지방소득세', '실지급액', '계좌'], widths: [14, 8, 16, 16, 16, 30, 10, 16, 14, 16, 14, 16, 36], rows: B.staff(b, m, seats(b)).map(x => [x.name || '관리자', x.count, x.deals, x.typed + x.hope, x.sales, x.memo, x.name ? x.pct : '', x.pay, x.on ? x.wh : 0, x.on ? x.tax : 0, x.on ? x.local : 0, x.get, acct(x.name)]) },
        { name: `연도별 ${year}`, head: ['달', '거래', ...B.CATS, '매출', '비용', '순이익', '월말 잔고'], widths: [12, 8, ...B.CATS.map(() => 16), 16, 16, 16, 16], rows: [...y.l.map((x, i) => [`${i + 1}월`, x]), ['상반기', y.h1], ['하반기', y.h2], ['합계', y.all]].map(([k, x]) => [k, x.count, ...x.cats.map(c => c[1]), x.sales, x.cost, x.profit, x.balance ?? '']) },
        { name: `거래내역 ${year}`, head: ['계약일', '담당자', '구분', '거래', '중개', '주소', '매도인·임대인', '매수인·임차인', '잔금일', '계약기간(개월)', '만기일', '잔여(일)', '금액', '월세', '거래신고일', '매출', '비용', '실매출', '공급금액', '부가세', '담당자 %', '담당자 지급액', '회사 몫', '영수처리', '입금확인', '비고'], widths: [12, 10, 12, 8, 10, 36, 14, 14, 12, 10, 12, 10, 16, 14, 12, 14, 12, 14, 14, 12, 8, 14, 14, 12, 10, 30],
          rows: rows.map(({ d, ...x }) => { const e = B.ends(d); return [d.date, d.staff || '관리자', B.catOf(d.cat), d.trade, d.side, d.addr, d.a, d.b, d.rest, d.term, e, B.leftDays(e, today()) ?? '', B.n(d.amount) || '', B.n(d.rent) || '', d.report, x.sales, x.cost, x.net, x.supply, x.vat, x.pct, x.staff, x.office, d.bill, d.paid, d.memo].map(v => v ?? ''); }) }] });
    if (t) say(t);
  }
  async function act(b) {
    const { act: a, id } = b.dataset, d = bk().deals.find(x => x.id === id);
    if (a === 'bzAdd') return one({ date: ym === today().slice(0, 7) ? today() : `${ym}-01`, cat: B.CATS[0], trade: '월세', staff: '' });
    if (a === 'bzEdit') return one(d);
    if (a === 'bzDel') { if (await Gate.form(`<h2>삭제할까요?</h2><p>${esc(d.date)} ${esc(d.addr || '')}</p><p>거래내역에서만 지웁니다. 계약관리의 계약은 그대로 남습니다.</p>`, async () => ({ ok: true }), true)) { bk().deals = bk().deals.filter(x => x !== d); await save(); paint(); say('삭제했습니다.'); } return; }
    if (a === 'bzMore') { let to; if (id === 'bank') { const t = { id: Gate.id(), name: `통장 ${bk().banks.filter(q => !q.off).length + 1}` }; bk().banks.push(t); to = `bz-bank-${t.id}-name`; } else { const l = rowsOf(id), on = B.month(bk(), ym).banks; l.push(id === 'cost' ? { k: '', amt: '', memo: '' } : { from: on[0]?.id || '', to: on[1]?.id || '', amt: '', memo: '' }); keep(id, l); to = `bz-${id}-${l.length - 1}-${id === 'cost' ? 'k' : 'amt'}`; } await save(); paint(); const e = document.getElementById(to); e.focus(); return e.select?.(); }
    if (a === 'bzCut') { const i = id.indexOf('.'), kind = id.slice(0, i), at = id.slice(i + 1); if (kind === 'bank') { bk().banks.find(q => q.id === at).off = true; const m = bk().months[ym]; if (m?.bal) delete m.bal[at]; } else { const l = rowsOf(kind); l.splice(+at, 1); keep(kind, l); } await save(); paint(); return say(kind === 'bank' ? '통장을 뺐습니다. 다른 달에 적은 잔고는 그대로입니다.' : '뺐습니다.'); }
    if (a === 'bzMan') { let name = ''; if (!await Gate.form('<h2>사람 추가</h2><p>직원관리에 없는 사람도 매출현황에 넣을 수 있습니다.</p><label>이름<input name="n" maxlength="20" required autocomplete="off"></label>', async v => { name = String(v('n') || '').trim(); return !name ? { error: '이름을 적어 주세요' } : name === '관리자' || crew().includes(name) || (bk().extra || []).includes(name) ? { error: '이미 있는 이름입니다' } : { ok: true }; }, true)) return; (bk().extra ||= []).push(name); await save(); paint(); return say(`${name} 님을 추가했습니다.`); }
    if (a === 'bzGone') { const b2 = bk(); b2.extra = (b2.extra || []).filter(q => q !== id); b2.chart = (b2.chart || []).filter(q => q.k !== id); await save(); paint(); return say(`${id} 님을 뺐습니다. 매출을 적은 달에는 그대로 나옵니다.`); }
    if (a === 'bzPic') { const l = (bk().chart ||= []), i = l.findIndex(q => q.k === id); if (i >= 0) l.splice(i, 1); else { if (l.length >= HUE.length) return say('그래프에는 8명까지 넣을 수 있습니다. 한 명을 빼고 다시 눌러 주세요.'); l.push({ k: id, slot: HUE.findIndex((_, s) => !l.some(q => q.slot === s)) }); } await save(); return again(); }
    if (a === 'bzShot') return shot();
    if (a === 'bzBoss') { bk().noBoss = !bk().noBoss; await save(); again(); return say(bk().noBoss ? '매출, 비용, 담당자별, 그래프에서 관리자를 뺐습니다. 통장 맞추기는 모두 넣어 계산합니다.' : '관리자를 넣어 봅니다.'); }
    if (a === 'bzPhone') return phone();
    if (a === 'bzTidy') return tidy();
    if (a === 'bzUndo') return undo();
    if (a === 'bzBolta') return Bolta.setup();
    if (a === 'bzBill') { if (await Bolta.open(d)) { await save(); if (tab === 'biz') paint(); } return; }
    if (a === 'bzCopy') { await navigator.clipboard.writeText(id); return say('계좌번호를 복사했습니다.'); }
    if (a === 'bzHold') { const w = mine(id), was = B.staff(bk(), B.month(bk(), ym), [id]).find(x => x.name === id); (w.hold ||= {})[ym] = !was.on; const key = b.id; await save(); paint(); document.getElementById(key)?.focus({ preventScroll: true }); return say(was.on ? `${id} 님은 ${mt(ym)}부터 원천징수하지 않습니다.` : `${id} 님의 지급액에서 ${mt(ym)}부터 원천징수합니다.`); }
    if (a === 'bzPull') return pull();
    if (a === 'bzXl') return excel();
    if (a === 'bzGo') { ym = id; paint(); scrollTo(0, 0); }
  }
  const mine = name => ((bk().who ||= {})[name] ||= {});
  // 지급율을 고친 뒤 다른 단추를 누르는 중이면, 손을 뗀 뒤에 다시 그려야 그 단추가 눌린다
  let down = false; const lifted = () => (down ? new Promise(ok => addEventListener('pointerup', () => setTimeout(ok), { once: true })) : new Promise(ok => setTimeout(ok)));
  async function rate(i) {
    const v = i.value.trim().replace(/%$/, ''), name = i.dataset.name, wh = i.dataset.k === 'wh', w = mine(name), top = wh ? 50 : 100, bad = v !== '' && !(/^\d{1,3}(\.\d{1,2})?$/.test(v) && +v <= top);
    if (!bad) { (w[wh ? 'wh' : 'rate'] ||= {})[ym] = v === '' ? '' : +v; if (wh) (w.hold ||= {})[ym] = v === '' || +v > 0; await save(); }
    await lifted(); if (tab !== 'biz' || !i.isConnected) return; const key = document.activeElement?.id; paint(); if (key) document.getElementById(key)?.focus({ preventScroll: true });
    say(bad ? `${wh ? '원천징수율' : '지급율'}은 0부터 ${top}까지 숫자로 넣어 주세요. 저장하지 않았습니다.` : wh ? (v !== '' && +v === 0 ? `${name} 님은 ${mt(ym)}부터 원천징수하지 않습니다.` : `${name} 님의 지급액에서 ${mt(ym)}부터 ${v === '' ? 3.3 : +v}%를 뗍니다.`) : v === '' ? `${name} 님은 ${mt(ym)}부터 기본 비율 ${bk().rate}%입니다.` : `${name} 님의 지급율은 ${mt(ym)}부터 ${+v}%입니다.`);
  }
  const start = () => { view.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k && e.target.isConnected) opened[e.target.open ? 'add' : 'delete'](k); }, true); addEventListener('pointerdown', () => { down = true; }, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { down = false; }, true); view.addEventListener('change', e => { const v = e.target.value; if (e.target.classList.contains('bzRate')) return void rate(e.target); if (e.target.classList.contains('bzIn')) return void commit(e.target); if (e.target.id === 'bzYm') { if (!/^20\d\d-\d\d$/.test(v)) return; ym = v; } else if (e.target.id === 'bzYear') year = v; else return; const k = e.target.id; paint(); $('#' + k).focus({ preventScroll: true }); });
    view.addEventListener('focusout', e => { if (e.target.classList?.contains('bzIn') && e.target.tagName === 'INPUT') commit(e.target); });
    view.addEventListener('input', e => { const i = e.target; if (i.classList.contains('bzWon') && /^-?[\d,]+$/.test(i.value) && i.selectionStart === i.value.length) i.value = B.n(i.value).toLocaleString('ko-KR'); });
    view.addEventListener('pointermove', e => { const box = view.querySelector('.bzTip'); if (!box) return; const t = e.target.dataset?.tip; box.hidden = !t; if (!t) return; box.textContent = t.replaceAll('|', '\n'); const q = box.parentElement.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(0, Math.min(e.clientX - q.left + 14, q.width - w))}px`; box.style.top = `${e.clientY - q.top + 16}px`; });
  };
  // 데모: 지어낸 거래
  function demo(day) {
    const m = day.slice(0, 7), p = B.prev(m), d = (id, date, staff, cat, trade, side, addr, sales, cost, more = {}) => ({ id, date, staff, cat, trade, side, addr, a: '예시임대', b: '예시임차', rest: date, sales, cost, paid: '확인', ...more });
    return { rate: 70, by: 'date', chart: [{ k: '예시직원', slot: 0 }, { k: '예시실장', slot: 1 }], who: { 예시직원: { rate: { [p]: 60 }, hold: { [m]: true } } }, deals: [d('z1', `${m}-01`, '예시직원', '영업매출', '월세', '양타', '성동구 예시동 31-1', 6600000, 100000, { term: 24, amount: 100000000, rent: 6500000 }), d('z2', `${m}-01`, '', '영업매출', '매매', '공동중개', '성동구 예시동 10', 4400000, 0, { paid: '' }), d('z3', `${p}-12`, '예시실장', '영업매출', '전세', '양타', '성동구 예시동 12-7', 3300000, 0)],
      months: { [m]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 250000 }, { k: '광고', amt: 600000, memo: '네이버 광고' }], move: [{ from: 'b1', to: 'b2', amt: 300000, memo: '부가세 모으기' }], bal: { b1: 12000000, b2: 1500000 }, man: { 예시실장: { sales: 2200000, memo: '예시동 사무실 잔금 예정' } } }, [p]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 230000 }, { k: '광고', amt: 400000 }], bal: { b1: 10500000, b2: 1200000 } } } };
  }
  return { draw, act, start, demo };
})();
