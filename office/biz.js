/* 손익관리(관리자). 거래마다 매출, 비용, 담당자 몫을 적고 월별·연도별 손익을 낸다.
   이 PC에만 저장한다(biz_books). 서버로 보내지 않고, 백업에는 들어간다.
   books: { deals: [거래], months: { '2027-01': { sales: { 구분: 구분별로 적은 매출(예전 자료) }, man: { 담당자 이름, 관리자는 '': { sales: 직접 적은 매출, expect: 예상수수료, pay: 직접 정한 이 달 몫, memo } }, cost: [{ k, amt, memo }], pay: [..], div: [{ k: 이름, amt, tax }], bal: { 통장 id: 월말 잔고 }, memo } }, banks: [{ id, name, off: 목록에서 뺌 }], extra: [담당자가 아닌데 매출현황에 넣은 이름], chart: [{ k: 그래프에 넣은 이름, slot: 색 자리 }], rate: 담당자 몫 %, by: 'date' | 'rest',
            who: { 이름: { rate: { '2027-01': 60 }, hold: { '2027-01': true } } } } 지급율과 원천징수는 적은 달부터 다음에 바꿀 때까지 이어진다 */
globalThis.Books = (() => {
  const CATS = ['아파트', '상가·사무실', '오피·빌라', '영업외'], COSTS = ['임대료', '관리비', '세금', '광고'];
  const n = v => { const s = String(v ?? '').replace(/[^\d.-]/g, ''); return Math.round(Number(s) || 0); };
  const catOf = t => (/아파트|주상복합|분양권|재건축/.test(t || '') ? CATS[0] : /오피스텔|빌라|연립|단독|다가구|원룸/.test(t || '') ? CATS[2] : CATS[1]);
  // 거래 한 건. 실매출 = 매출 − 비용. 공급금액 = 매출 ÷ 1.1. 담당자 몫은 직접 적은 금액이 있으면 그것을 쓴다
  function deal(d, rate = 70) {
    const sales = n(d.sales), cost = n(d.cost), net = sales - cost, supply = Math.round(sales / 1.1), pct = d.rate === '' || d.rate === undefined || d.rate === null ? (d.staff ? rate : 0) : Math.max(0, Math.min(100, Number(d.rate) || 0));
    const staff = String(d.pay ?? '') !== '' ? n(d.pay) : Math.round(net * pct / 100);
    return { sales, cost, net, supply, vat: sales - supply, pct, staff, office: net - staff };
  }
  // 그 달에 맞는 값: 그 달이나 그 전에 마지막으로 정한 것
  const at = (o, ym) => { const k = Object.keys(o || {}).filter(x => x <= ym).sort().at(-1); return k ? o[k] : undefined; };
  const rateOf = (b, name, ym) => { const v = at(b.who?.[name]?.rate, ym); return v === undefined || v === '' ? b.rate ?? 70 : Number(v); };
  // 원천징수. 사업소득 3% + 지방소득세, 배당소득 14% + 지방소득세. 10원 미만은 버리고, 배당은 소득세가 1,000원 미만이면 떼지 않는다
  const TAX = { 배당: 14, 사업: 3, 없음: 0 }, cut = v => Math.floor(Math.round(v * 100) / 1000) * 10;
  const hold = (amt, kind = '사업') => { let tax = cut(Math.max(0, n(amt)) * (TAX[kind] ?? 0) / 100); if (kind === '배당' && tax < 1000) tax = 0; return { tax, local: cut(tax / 10) }; };
  const divs = m => (m.div ? m.div.filter(x => n(x.amt)).map(x => ({ k: String(x.k || '').trim(), amt: n(x.amt), tax: x.tax in TAX ? x.tax : '배당' })) : n(m.share) ? [{ k: '', amt: n(m.share), tax: '배당' }] : []);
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
    const cats = CATS.map(k => [k, sum(rows.filter(r => (r.d.cat || CATS[1]) === k), r => r.sales) + n(m.sales?.[k])]), typed = sum(CATS, k => n(m.sales?.[k])), man = m.man || {}, own = typed ? 0 : sum(Object.values(man), v => n(v.sales)), sales = sum(cats, x => x[1]) + own, hopes = hopesOf(b, ym), expect = sum(Object.values(man), v => n(v.expect)) + sum(hopes, h => n(h.amt)), by = {};
    for (const r of rows) if (r.d.staff && r.staff) by[r.d.staff] = (by[r.d.staff] || 0) + r.staff;
    // 담당자별로 적은 매출은 거래처럼 매출과 담당자 몫에 들어간다. 구분별 합계를 적어 둔 달(예전 자료)에는 이미 센 매출이라 나눠 보기만 한다
    let manPay = 0; if (!typed) for (const [k, v] of Object.entries(man)) { const p = k ? Math.round(n(v.sales) * rateOf(b, k, ym) / 100) : 0; if (p) { by[k] = (by[k] || 0) + p; manPay += p; } }
    // 이번 달 몫을 금액으로 직접 적은 사람은 지급율 대신 그 금액을 쓴다
    for (const [k, v] of Object.entries(man)) if (k && !blank(v.pay)) { manPay += n(v.pay) - (by[k] || 0); by[k] = n(v.pay); }
    const fixed = (m.cost || []).filter(x => x.k || n(x.amt)).map(x => ({ k: x.k || '기타', amt: n(x.amt), memo: x.memo || '' })), dealCost = sum(rows, r => r.cost), staff = sum(rows, r => r.staff) + manPay;
    const banks = bals(b, m), div = divs(m), share = sum(div, x => x.amt), divBy = {}; for (const x of div) divBy[x.k] = (divBy[x.k] || 0) + x.amt;
    const cost = sum(fixed, x => x.amt) + dealCost + staff, profit = sales - cost, vat = sum(rows, r => r.vat) + typed + own - Math.round((typed + own) / 1.1);
    return { ym, rows, cats, sales, typed, own, man, hopes, expect, fixed, dealCost, by, staff, cost, profit, share, left: profit - share, vat, tax: Math.max(0, Math.round(profit * .05)), div, divBy, banks, balance: banks.some(x => x.amt !== null) ? sum(banks, x => x.amt || 0) : null, memo: m.memo || '', count: rows.length };
  }
  // 담당자별 매출, 담당자 몫, 배당, 원천징수. names: 거래가 없어도 보일 담당자. 이름 ''은 관리자
  function staff(b, m, names = []) {
    return [...new Set([...names, ...m.hopes.map(h => h.name), ...m.rows.map(r => r.d.staff || ''), ...Object.keys(m.man).filter(k => ['sales', 'expect', 'pay', 'memo'].some(p => !blank(m.man[k][p]))), ...Object.keys(m.divBy).filter(Boolean)])].sort((x, y) => !x - !y).map(name => {
      const l = m.rows.filter(r => (r.d.staff || '') === name), typed = n(m.man[name]?.sales), deals = sum(l, r => r.sales), auto = sum(l, r => r.staff) + (name && !m.typed ? Math.round(typed * rateOf(b, name, m.ym) / 100) : 0), fix = !!name && !blank(m.man[name]?.pay), pay = fix ? n(m.man[name].pay) : auto, div = name ? m.div.filter(x => x.k === name) : [], share = sum(div, x => x.amt), t = [hold(pay), ...div.map(x => hold(x.amt, x.tax))], on = !!name && !!at(b.who?.[name]?.hold, m.ym), tax = sum(t, x => x.tax), local = sum(t, x => x.local);
      return { name, count: l.length, deals, typed, sales: deals + typed, hope: sum(m.hopes.filter(h => h.name === name), h => n(h.amt)), hopes: m.hopes.filter(h => h.name === name).length, expect: n(m.man[name]?.expect) + sum(m.hopes.filter(h => h.name === name), h => n(h.amt)), memo: m.man[name]?.memo || '', pct: rateOf(b, name, m.ym), own: l.filter(r => String(r.d.pay ?? '') !== '' || String(r.d.rate ?? '') !== '').length, auto, fix, pay, share, on, tax, local, held: on ? tax + local : 0, get: pay + share - (on ? tax + local : 0) };
    });
  }
  const add = l => ({ own: sum(l, x => x.own), sales: sum(l, x => x.sales), cost: sum(l, x => x.cost), profit: sum(l, x => x.profit), share: sum(l, x => x.share), count: sum(l, x => x.count), staff: sum(l, x => x.staff), vat: sum(l, x => x.vat), cats: CATS.map((k, i) => [k, sum(l, x => x.cats[i][1])]) });
  function year(b, y) { const l = Array.from({ length: 12 }, (_, i) => month(b, `${y}-${String(i + 1).padStart(2, 0)}`)); return { l, h1: add(l.slice(0, 6)), h2: add(l.slice(6)), all: add(l) }; }
  const prev = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, 0)}`; };
  // 전월비. 전월이 0이면 비율을 낼 수 없다
  const ratio = (a, b) => (b ? `${a >= b ? '+' : '−'}${Math.abs(Math.round((a - b) / Math.abs(b) * 1000) / 10)}%` : '');
  const years = (b, now) => { const l = [...(b.deals || []).map(d => monthOf(d, b.by).slice(0, 4)), ...Object.keys(b.months || {}).map(k => k.slice(0, 4)), now].filter(x => /^20\d\d$/.test(x)).sort(); const out = []; for (let y = +l.at(-1); y >= +l[0] && out.length < 40; y--) out.push(String(y)); return out; };
  // 계약기간(개월)과 만기일, 남은 날
  const ends = d => { if (d.end) return d.end; const m = n(d.term), s = d.rest || d.date; if (!m || !/^\d{4}-\d\d-\d\d$/.test(s || '')) return ''; const [y, mo, da] = s.split('-').map(Number), last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate(), e = new Date(Date.UTC(y, mo - 1 + m, Math.min(da, last))); e.setUTCDate(e.getUTCDate() - 1); return e.toISOString().slice(0, 10); };
  const leftDays = (end, today) => (end ? Math.round((Date.parse(end) - Date.parse(today)) / 86400000) : null);
  return { CATS, COSTS, BANKS, bals, n, catOf, deal, rateOf, hold, staff, monthOf, month, year, prev, ratio, years, ends, leftDays };
})();

globalThis.Biz = (() => {
  const B = Books, won = v => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('ko-KR')}`, r = v => `<td class="r">${v}</td>`, mt = m => `${m.slice(0, 4)}년 ${+m.slice(5)}월`;
  let ym = '', year = '', people = [], outside = [];
  const bk = () => { DB.books ||= {}; DB.books.deals ||= []; DB.books.months ||= {}; DB.books.rate ??= 70; DB.books.by ||= 'date'; if (!DB.books.banks) split(DB.books); return DB.books; };
  // 통장을 나누기 전에 적은 잔고는 주통장으로, 예전 엑셀에서 메모로 옮긴 ‘세금통장 2,000,000’은 세금통장 잔고로
  function split(b) {
    b.banks = structuredClone(B.BANKS);
    for (const m of Object.values(b.months)) { if (!m.bal) m.bal = String(m.balance ?? '') === '' ? {} : { b1: m.balance }; delete m.balance; const t = /^세금\s*통장 (-?[\d,]+)$/.exec(m.memo || ''); if (t && !m.bal.b2) { m.bal.b2 = B.n(t[1]); m.memo = ''; } }
  }
  const save = () => persist('books');
  const grid = (head, rows, none) => table(head, rows, none).replace(/<th scope="col">>/g, '<th scope="col" class="r">');
  const head = (t, more) => `<div class="head"><h2>${t}</h2><div class="row">${more}</div></div>`;

  async function draw() {
    ym ||= today().slice(0, 7); year ||= ym.slice(0, 4);
    people = ((await Gate.get('people')) || []).filter(p => p.code !== '관리자');
    // 담당자 PC의 계약은 서버의 매출 기록에서 날짜, 담당, 금액만 온다
    const w = await Gate.call('workAll'); if (w.people) people = w.people.filter(p => p.code !== '관리자' && p.use); outside = w.deals ? Work.unique(w.deals) : [];
    if (tab !== 'biz') return; paint(); await Firm.load(); if (tab === 'biz' && Firm.list().some(c => c.hope?.amt)) again();
  }
  // 계약관리에 적은 예상매출. 해제한 계약은 뺀다
  const full = () => ({ ...bk(), hopes: [...DB.contracts, ...Firm.list()].filter(c => c.hope?.amt && c.state !== '해제').map(c => ({ src: c.id, name: c.staff ? nameOf(c.staff) : people.find(p => p.name === c.by)?.name || '', date: c.hope.date, amt: c.hope.amt })) });
  const nameOf = c => (c === '관리자' ? '' : people.find(p => p.code === c)?.name || c || '');
  const fresh = () => { const have = new Set(bk().deals.map(d => d.src).filter(Boolean)), mine = DB.contracts.filter(c => ['계약완료', '잔금완료'].includes(c.state) && !have.has(c.id)), ids = new Set(DB.contracts.map(c => c.id)); return { mine, other: outside.filter(x => !have.has(x.id) && !ids.has(x.id)) }; };

  const crew = () => [...new Set(people.map(p => p.name).filter(Boolean))], whom = k => k || '받는 사람 안 적음';

  // ---------- 표 안에서 바로 적기 ----------
  let painting = false;
  const inp = (f, i, p, v, label, o = {}) => `<input class="bzIn${o.won ? ' bzWon' : ''}" id="bz-${f}-${esc(i)}-${p}" data-f="${f}" data-i="${esc(i)}" data-p="${p}" value="${esc(o.won ? (String(v ?? '') === '' ? '' : B.n(v).toLocaleString('ko-KR')) : v ?? '')}" aria-label="${esc(label)}" autocomplete="off"${o.won ? ' inputmode="numeric" maxlength="18"' : ' maxlength="100"'}${o.hint ? ` placeholder="${o.hint}"` : ''}${o.list ? ' list="bzNames"' : ''}>`;
  const monthRaw = () => (bk().months[ym] ||= {});
  // 이번 달에 적은 줄 + 지난달에 금액이 있던 항목의 빈 줄
  function rowsOf(kind) {
    const raw = bk().months[ym] || {}, last = B.month(bk(), B.prev(ym)), l = (kind === 'cost' ? raw.cost || [] : raw.div || (B.n(raw.share) ? [{ k: '', amt: raw.share, tax: '배당' }] : [])).map(q => ({ ...q }));
    for (const q of kind === 'cost' ? last.fixed : last.div) if (q.k && q.amt && !l.some(z => z.k === q.k)) l.push(kind === 'cost' ? { k: q.k, amt: '', memo: '' } : { k: q.k, amt: '', tax: q.tax });
    return l.length || kind === 'div' ? l : B.COSTS.map(k => ({ k, amt: '', memo: '' }));
  }
  const keep = (kind, l) => { const m = monthRaw(); m[kind] = l; if (kind === 'div') delete m.share; };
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
      if (f === 'cost' || f === 'div') { const l = rowsOf(f); if (!l[at]) return; l[at][p] = v; keep(f, l); }
      else if (f === 'bank') { if (p === 'name') bk().banks.find(q => q.id === at).name = v; else { m.bal ||= {}; if (v === '') delete m.bal[at]; else m.bal[at] = v; } }
      else if (f === 'cat') (m.sales ||= {})[B.CATS[at]] = v;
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
    const b = full(), now = today().slice(0, 7), ms = Array.from({ length: 12 }, (_, i) => B.month(b, chartYm(i)));
    return [...(b.chart || [])].sort((a, c) => a.slot - c.slot).map(({ k, slot }) => { const v = ms.map(m => { const q = B.staff(b, m, [k]).find(z => z.name === k); return { sales: q.sales, expect: m.ym >= now ? q.expect : 0 }; }); return { k, name: k || '관리자', color: HUE[slot], v, sum: v.reduce((a, q) => a + q.sales, 0) }; });
  }
  const short = v => (v >= 1e8 ? `${+(v / 1e8).toFixed(2)}억` : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('ko-KR')}만` : String(v));
  function chart() {
    const l = series(), W = 940, L = 62, R = 12, wide = t => [...t].reduce((a, c) => a + (c.charCodeAt(0) > 255 ? 13 : 7.5), 0), t = s => esc(String(s).replace(/[\x00-\x1f]/g, ' ')), hope = l.some(q => q.v.some(v => v.expect > 0));
    // 이름표: 색 네모, 이름, 한 해 합계. 넘치면 다음 줄로
    let x = L, y = 58, keys = ''; for (const q of l) { const n = [...q.name].length > 12 ? `${[...q.name].slice(0, 11).join('')}…` : q.name, s = `${won(q.sum)}원`, w = 18 + wide(n) + 8 + wide(s) + 26; if (x > L && x + w > W - R) { x = L; y += 24; } keys += `<rect x="${x}" y="${y - 11}" width="12" height="12" rx="3" fill="${q.color}"/><text x="${x + 18}" y="${y}"><tspan font-weight="700">${t(n)}</tspan><tspan dx="8" fill="#666">${s}</tspan></text>`; x += w; }
    if (hope) { y += 24; keys += `<rect x="${L}" y="${y - 11}" width="12" height="12" rx="3" fill="#666" opacity=".35"/><text x="${L + 18}" y="${y}" fill="#666">연한 색은 아직 받지 않은 예상수수료</text>`; }
    const T = y + 26, H = 250, base = T + H, top = Math.max(1, ...l.flatMap(q => q.v.map(v => Math.max(0, v.sales) + Math.max(0, v.expect)))), e = 10 ** Math.floor(Math.log10(top / 4)), step = Math.max(1, [1, 2, 2.5, 5, 10].map(k => k * e).find(k => k * 4 >= top)), Y = v => base - v / (step * 4) * H, band = (W - L - R) / 12, bw = Math.min(24, (band * .84 - 2 * (l.length - 1)) / l.length);
    const bar = (bx, a, c, fill, dim) => { const h = c - a; if (h < .5) return ''; const q = Math.min(4, h, bw / 2); return `<path d="M${bx} ${c}V${a + q}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}V${c}z" fill="${fill}"${dim ? ' opacity=".35"' : ''}/>`; };
    const grids = [0, 1, 2, 3, 4].map(k => `<path d="M${L} ${Y(k * step)}H${W - R}" stroke="${k ? '#e4e4e4' : '#999'}"/><text x="${L - 8}" y="${Y(k * step) + 4}" text-anchor="end" fill="#666">${k ? short(k * step) : 0}</text>`).join('');
    const cols = Array.from({ length: 12 }, (_, i) => { const mid = L + band * (i + .5), from = mid - (bw * l.length + 2 * (l.length - 1)) / 2, tip = [`${i + 1}월`, ...l.map(q => `${q.name} ${won(q.v[i].sales)}원${q.v[i].expect ? ` (예상수수료 ${won(q.v[i].expect)}원)` : ''}`)].join('\n'); return `<g>${l.map((q, k) => { const v = q.v[i], bx = from + k * (bw + 2), a = Y(Math.max(0, v.sales)), c = v.sales > 0 ? a - 2 : base, z = c - (base - Y(Math.max(0, v.expect))); return bar(bx, a, base, q.color) + (v.expect > 0 ? bar(bx, z, c, q.color, 1) : '') + (l.length === 1 && v.sales > 0 ? `<text x="${mid}" y="${(v.expect > 0 ? z : a) - 6}" text-anchor="middle">${short(v.sales)}</text>` : ''); }).join('')}<text x="${mid}" y="${base + 20}" text-anchor="middle" fill="#666">${i + 1}월</text><rect data-tip="${t(tip.replaceAll('\n', '|'))}" x="${L + band * i}" y="${T}" width="${band}" height="${H + 26}" fill="transparent"/></g>`; }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${base + 34}" width="${W}" height="${base + 34}" role="img" aria-label="${ym.slice(0, 4)}년 담당자별 매출 그래프" font-family="'Malgun Gothic','Noto Sans KR',sans-serif" font-size="13" fill="#191919"><rect width="100%" height="100%" fill="#fff"/><text x="${L}" y="28" font-size="17" font-weight="700">${ym.slice(0, 4)}년 담당자별 매출</text>${keys}${grids}${cols}</svg>`;
  }
  async function shot() {
    const url = URL.createObjectURL(new Blob([chart()], { type: 'image/svg+xml' })), img = new Image();
    try {
      img.src = url; await img.decode(); const c = document.createElement('canvas'); c.width = img.naturalWidth * 2; c.height = img.naturalHeight * 2; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const b = await new Promise(ok => c.toBlob(ok, 'image/png')); if (!b) throw Error(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `담당자별매출_${ym.slice(0, 4)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); say('그래프를 그림으로 저장했습니다.');
    } catch { say('그래프를 저장하지 못했습니다. 다시 눌러 주세요.'); } finally { URL.revokeObjectURL(url); }
  }

  function paint() {
    const b = full(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), f = fresh(), nNew = f.mine.length + f.other.length;
    const line = (t, a, c, memo = '', cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${cls ? `<b>${esc(t)}</b>` : esc(t)}</td>${r(won(a))}${r(c === null ? '' : won(c))}${r(c === null ? '' : B.ratio(a, c))}<td>${esc(memo)}</td></tr>`;
    const was = (l, k) => l.filter(q => q.k === k).reduce((a, q) => a + q.amt, 0), names = [...new Set([...Object.keys(m.by), ...Object.keys(p.by)])], raw = b.months[ym] || {}, st = B.staff(b, m, ['', ...crew(), ...(b.extra || [])]), pays = st.filter(q => q.name && (crew().includes(q.name) || q.fix || q.pay || q.share || q.held)), all = (k, l = st) => l.reduce((a, q) => a + q[k], 0), on = st.filter(q => q.on), held = on.reduce((a, q) => a + q.tax, 0), local = on.reduce((a, q) => a + q.local, 0), mon = `${+ym.slice(5)}월`, pic = new Set((b.chart || []).map(q => q.k));
    // 비용과 배당은 줄마다 이름, 금액, 비고를 바로 적는다. 지난달에 있던 항목은 빈 줄로 미리 나온다
    const list = (kind, t, last) => rowsOf(kind).map((q, i, l) => { const lead = q.k && l.findIndex(z => z.k === q.k) === i, c = lead ? was(last, q.k) : null, a = B.n(q.amt); return `<tr><td>${kind === 'div' ? '<div class="bzTag">배당 ' : ''}${inp(kind, i, 'k', q.k, `${t} ${i + 1} ${kind === 'div' ? '받는 사람' : '항목'}`, { hint: kind === 'div' ? '받는 사람' : '항목 이름', list: kind === 'div' })}${kind === 'div' ? '</div>' : ''}</td>${r(inp(kind, i, 'amt', q.amt, `${q.k || t} ${mon} 금액(원)`, { won: 1 }))}${r(c === null ? '' : won(c))}${r(c === null ? '' : B.ratio(a, c))}<td><div class="bzMemo">${kind === 'div' ? `<select class="bzIn" id="bz-div-${i}-tax" data-f="div" data-i="${i}" data-p="tax" aria-label="${esc(q.k || t)} 원천징수 종류">${[['배당', '배당소득 15.4%'], ['사업', '사업소득 3.3%'], ['없음', '떼지 않음']].map(([v, n]) => `<option value="${v}"${v === (q.tax || '배당') ? ' selected' : ''}>${n}</option>`).join('')}</select>` : inp(kind, i, 'memo', q.memo, `${q.k || t} 비고`, { hint: '비고' })}${c && !a ? '' : `<button type="button" data-act="bzCut" data-id="${kind}.${i}" aria-label="${esc(q.k || t)} 빼기">빼기</button>`}</div></td></tr>`; });
    const more = (kind, t) => `<tr><td colspan="5"><button type="button" data-act="bzMore" data-id="${kind}">+ ${t} 추가</button></td></tr>`, banks = [...new Map([...m.banks, ...p.banks].map(q => [q.id, q.name]))];
    const cat = ([k, v], i) => (m.typed ? `<tr><td>${esc(k)}</td>${r(`${inp('cat', i, 'amt', raw.sales?.[k], `${k} 매출(원)`, { won: 1 })}${v - B.n(raw.sales?.[k]) ? `<small>거래내역 더해 ${won(v)}</small>` : ''}`)}${r(won(p.cats[i][1]))}${r(B.ratio(v, p.cats[i][1]))}<td></td></tr>` : line(k, v, p.cats[i][1]));
    const yr = (t, x, prev, cls) => `<tr${cls ? ' class="sum"' : ''}><td>${cls ? `<b>${t}</b>` : `<button type="button" data-act="bzGo" data-id="${x.ym}">${t}</button>`}</td>${r(x.count)}${x.cats.map(c => r(won(c[1]))).join('')}${y.all.own ? r(won(x.own)) : ''}${r(`<b>${won(x.sales)}</b>`)}${r(won(x.cost))}${r(`<b>${won(x.profit)}</b>`)}${r(prev ? B.ratio(x.profit, prev.profit) : '')}${r(`${won(x.share)}${Object.entries(x.divBy || {}).map(([k, v]) => `<small>${esc(whom(k))} ${won(v)}</small>`).join('')}`)}${r(x.balance === undefined || x.balance === null ? '' : `${won(x.balance)}${x.banks.filter(q => q.amt !== null).map(q => `<small>${esc(q.name)} ${won(q.amt)}</small>`).join('')}`)}</tr>`;
    painting = true; view.innerHTML = `<div class="biz"><datalist id="bzNames">${[...new Set([...crew(), DB.shop?.owner, ...(b.extra || [])].filter(Boolean))].map(k => `<option value="${esc(k)}">`).join('')}</datalist><div class="bizTop"><section>${head('월별 손익', `<input type="month" id="bzYm" aria-label="달" value="${ym}"><button type="button" data-act="bzXl">엑셀 저장</button>`)}
<dl class="tot"><div><dt>매출</dt><dd>${won(m.sales)}원</dd></div><div><dt>비용</dt><dd>${won(m.cost)}원</dd></div><div><dt>순이익</dt><dd${m.profit < 0 ? ' class="minus"' : ''}>${won(m.profit)}원</dd></div></dl>
<p class="help">표 안의 칸에 바로 적으면 저장됩니다.</p>
${grid(['항목', `>${mon}(원)`, '>전월(원)', '>전월비', '비고'], [...m.cats.map(cat), ...(m.own || p.own ? [line('담당자별로 적은 매출', m.own, p.own)] : []), line('매출 합계', m.sales, p.sales, `${m.count}건`, 'sum'),
      ...list('cost', '비용', p.fixed), more('cost', '비용'), line('거래에 든 비용', m.dealCost, p.dealCost), ...names.map(k => line(`담당자 지급 ${k}`, m.by[k] || 0, p.by[k] || 0)), line('비용 합계', m.cost, p.cost, '', 'sum'),
      line('순이익', m.profit, p.profit, '매출 − 비용', 'sum'), ...list('div', '배당', p.div), more('div', '배당'), line('배당 합계', m.share, p.share), line('배당 뒤 남은 금액', m.left, p.left),
      ...banks.map(([k, t]) => { const a = m.banks.find(q => q.id === k), c = p.banks.find(q => q.id === k)?.amt ?? null; return a ? `<tr><td><div class="bzTag">잔고 ${inp('bank', k, 'name', t, '통장 이름', { hint: '통장 이름' })}</div></td>${r(inp('bank', k, 'amt', a.amt ?? '', `${t} 월말 잔고(원)`, { won: 1, hint: '월말 잔고' }))}${r(c === null ? '' : won(c))}<td></td><td><div class="bzMemo"><span></span><button type="button" data-act="bzCut" data-id="bank.${esc(k)}" aria-label="${esc(t)} 빼기">빼기</button></div></td></tr>` : `<tr><td>잔고 ${esc(t)}</td><td></td>${r(c === null ? '' : won(c))}<td></td><td></td></tr>`; }), more('bank', '통장'),
      `<tr class="sum"><td><b>월말 잔고 합계</b></td>${r(m.balance === null ? '' : won(m.balance))}${r(p.balance === null ? '' : won(p.balance))}${r(m.balance === null || p.balance === null ? '' : B.ratio(m.balance, p.balance))}<td>${inp('memo', 0, 'memo', raw.memo, `${mon} 메모`, { hint: '메모' })}</td></tr>`], '')}
<p class="help">참고: 매출에 들어 있는 부가가치세 10%는 ${won(m.vat)}원, 순이익의 5%로 잡은 종합소득세는 ${won(m.tax)}원입니다. 어림값이고 비용에는 넣지 않았습니다.</p></section>
<section>${head(`${mon} 담당자별 매출현황`, '<button type="button" data-act="bzMan">사람 추가</button>')}
<dl class="tot"><div><dt>${mon} 예상 매출</dt><dd id="bzHope">${won(m.sales + m.expect)}원</dd></div><div><dt>지금까지 매출</dt><dd>${won(m.sales)}원</dd></div><div><dt>예상수수료</dt><dd>${won(m.expect)}원</dd></div></dl>
${grid(['담당자', '>거래내역 매출', '>직접 적는 매출(원)', '>예상수수료(원)', '>예상 매출', '메모', '그래프'], [...st.map(q => { const t = q.name || '관리자', cell = (k, v, n, o) => inp('man', q.name, k, v, `${t} ${n}`, o); return `<tr><td><b>${esc(t)}</b></td>${r(`${won(q.deals)}${q.count ? `<small>${q.count}건</small>` : ''}`)}${r(cell('sales', raw.man?.[q.name]?.sales, '매출(원)', { won: 1 }))}${r(cell('expect', raw.man?.[q.name]?.expect, '예상수수료(원)', { won: 1 }) + (q.hopes ? `<small>계약 ${q.hopes}건 ${won(q.hope)}</small>` : ''))}${r(`<b>${won(q.sales + q.expect)}</b>`)}<td class="bzNote">${cell('memo', q.memo, '메모', { hint: '메모' })}</td><td><div class="row"><button type="button" class="bzPic" id="bzPic-${esc(q.name)}" data-act="bzPic" data-id="${esc(q.name)}" aria-pressed="${pic.has(q.name)}" aria-label="${esc(t)} 그래프에 ${pic.has(q.name) ? '넣음' : '추가'}">${pic.has(q.name) ? '✓ 넣음' : '추가'}</button>${(b.extra || []).includes(q.name) && !crew().includes(q.name) ? btn('bzGone', q.name, '빼기') : ''}</div></td></tr>`; }), `<tr class="sum"><td><b>합계</b></td>${r(won(all('deals')))}${r(won(all('typed')))}${r(won(all('expect')))}${r(won(all('sales') + all('expect')))}<td></td><td></td></tr>`], '')}
<p class="help">${m.typed ? '이 달은 예전 엑셀에서 옮긴 구분별 매출이 있어, 여기에 적는 담당자별 매출은 나눠 보기만 하고 월별 손익에 다시 더하지 않습니다.' : '거래내역에 넣은 매출은 저절로 나옵니다. 거래내역에 없는 매출만 적으세요. 적은 매출은 월별 손익에 더하고 지급율대로 담당자 몫을 계산합니다.'} 예상수수료는 아직 받지 않은 돈이라 월별 손익에는 넣지 않습니다. 받으면 매출에 적고 예상수수료는 지워 주세요. 계약관리의 ‘매출기재’에 적은 금액은 칸 아래에 따로 나오고, 그 계약을 거래내역으로 가져오면 저절로 빠집니다.</p>
<h3>${mon} 담당자 지급</h3>${grid(['담당자', '>지급율(%)', '>담당자 몫', '>배당', '>원천징수', '>실지급액'], [...pays.map((q, i) => `<tr><td><b>${esc(q.name)}</b></td>${r(`<input class="bzRate" id="bzRate${i}" data-name="${esc(q.name)}" inputmode="decimal" maxlength="5" value="${q.pct}" aria-label="${esc(q.name)} 지급율(%)">${q.own ? `<small>따로 정한 거래 ${q.own}건</small>` : ''}`)}${r(inp('man', q.name, 'pay', raw.man?.[q.name]?.pay, `${q.name} 담당자 몫(원)`, { won: 1, hint: won(q.auto) }) + `<small>${q.fix ? `직접 입력, 지급율로는 ${won(q.auto)}` : '지급율대로'}</small>`)}${r(won(q.share))}${r(`<button type="button" class="bzHold" id="bzHold${i}" data-act="bzHold" data-id="${esc(q.name)}" aria-pressed="${q.on}" aria-label="${esc(q.name)} 원천징수 ${won(q.tax + q.local)}원">${won(q.tax + q.local)}<small>${q.on ? '✓ 뗌' : '눌러서 떼기'}</small></button>`)}${r(`<b>${won(q.get)}</b>`)}</tr>`), ...(pays.length ? [`<tr class="sum"><td><b>합계</b></td><td></td>${['pay', 'share', 'held', 'get'].map(k => r(won(all(k, pays)))).join('')}</tr>`] : [])], '지급할 담당자가 없습니다.')}
${on.length ? `<p><b>뗀 세금 ${won(held + local)}원</b> (소득세 ${won(held)}원, 지방소득세 ${won(local)}원)<br>지급한 달의 다음 달 10일까지 소득세는 홈택스, 지방소득세는 위택스에 직접 신고하고 내야 합니다.</p>` : ''}
<p class="help">담당자 몫은 지급율대로 저절로 나옵니다. 다르게 줄 때만 칸에 금액을 적으세요. 적은 금액은 ${mt(ym)}에만 쓰고, 지우면 다시 지급율대로 계산합니다. 지급율을 고치거나 원천징수를 누르면 ${mt(ym)}부터 적용되고 다음 달에도 이어집니다. 담당자 몫은 3.3%, 배당은 15.4%로 계산하고, 배당의 세금 종류는 월별 손익의 배당 줄에서 바꿉니다. 월급을 받는 4대보험 가입자는 계산이 다르니 누르지 마세요.</p>
${head(`${ym.slice(0, 4)}년 담당자별 매출 그래프`, pic.size ? '<button type="button" data-act="bzShot">그래프 저장</button>' : '')}
${pic.size ? `<div class="bzChart">${chart()}<div class="bzTip" hidden></div></div><details><summary>숫자로 보기</summary>${grid(['담당자', ...Array.from({ length: 12 }, (_, i) => `>${i + 1}월`), '>합계'], series().map(q => `<tr><td><b>${esc(q.name)}</b></td>${q.v.map(v => r(`${won(v.sales)}${v.expect ? `<small>예상 ${won(v.expect)}</small>` : ''}`)).join('')}${r(`<b>${won(q.sum)}</b>`)}</tr>`), '')}</details>` : '<p>위 표에서 그래프 ‘추가’를 누르면 그 사람만 그래프로 나옵니다.</p>'}</section></div>
${head(`${mt(ym)} 거래내역`, `<button type="button" class="main" data-act="bzAdd">거래 적기</button><button type="button" data-act="bzPull"${nNew ? '' : ' disabled'}>계약관리에서 가져오기 (${nNew}건)</button>`)}
${grid(['계약일', '담당', '거래', '주소와 이름', '잔금일', '만기', '>매출', '>비용', '>실매출', '>공급금액', '>부가세', '>담당자 몫', '>회사 몫', '확인', '할 일'], [...m.rows].sort((a, c) => String(a.d.date).localeCompare(String(c.d.date))).map(x => { const d = x.d, e = B.ends(d), l = B.leftDays(e, today()); return `<tr><td>${esc(d.date)}</td><td>${esc(d.staff || '관리자')}</td><td>${esc([d.trade, d.side].filter(Boolean).join(' '))}<small>${esc(d.cat)}</small></td><td><b>${esc(d.addr || '주소 없음')}</b><small>${esc([d.a, d.b].filter(Boolean).join(' / '))}</small></td><td>${esc(d.rest)}</td><td>${esc(e)}${l === null ? '' : `<small>${l < 0 ? '지남' : `${l}일 남음`}</small>`}</td>${[x.sales, x.cost, x.net, x.supply, x.vat].map(v => r(won(v))).join('')}${r(`${won(x.staff)}<small>${String(d.pay ?? '') !== '' ? '직접 입력' : `${x.pct}%`}</small>`)}${r(won(x.office))}<td>${esc([d.paid === '확인' ? '입금' : '미입금', d.bill].filter(Boolean).join(', '))}</td><td><div class="row">${btn('bzEdit', d.id, '수정')}${btn('bzDel', d.id, '삭제')}</div></td></tr>`; }).concat(m.count ? [`<tr class="sum"><td colspan="6"><b>${+ym.slice(5)}월 마감 ${m.count}건</b></td>${['sales', 'cost', 'net', 'supply', 'vat', 'staff', 'office'].map(k => r(`<b>${won(m.rows.reduce((a, q) => a + q[k], 0))}</b>`)).join('')}<td></td><td></td></tr>`] : []), '이 달에 적은 거래가 없습니다.')}
${head('연도별 손익', `<select id="bzYear" aria-label="연도">${B.years(b, today().slice(0, 4)).map(v => `<option${v === year ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
${grid(['달', '>거래', ...B.CATS.map(k => '>' + k), ...(y.all.own ? ['>담당자별로 적음'] : []), '>매출', '>비용', '>순이익', '>전월비', '>배당', '>월말 잔고'], [...y.l.slice(0, 6).map((x, i) => yr(`${i + 1}월`, x, i ? y.l[i - 1] : B.month(b, `${year - 1}-12`))), yr('상반기', y.h1, null, 1), ...y.l.slice(6).map((x, i) => yr(`${i + 7}월`, x, y.l[i + 5])), yr('하반기', y.h2, null, 1), yr(`${year}년 합계`, y.all, null, 1)], '')}
<h2>해마다 비교</h2>${grid(['연도', '>거래', '>매출', '>비용', '>순이익', '>전년비'], B.years(b, today().slice(0, 4)).map(v => { const a = B.year(b, v).all, q = B.year(b, String(v - 1)).all; return `<tr><td>${v}년</td>${r(a.count)}${r(won(a.sales))}${r(won(a.cost))}${r(`<b>${won(a.profit)}</b>`)}${r(B.ratio(a.profit, q.profit))}</tr>`; }), '')}
<p class="help">손익 자료는 이 PC에만 저장하고 서버로 보내지 않습니다. 설정의 백업에 함께 들어갑니다. ${b.by === 'rest' ? '잔금일' : '계약일'}이 든 달의 매출로 셉니다.</p></div>`; painting = false;
  }

  // ---------- 입력 ----------
  const RATES = ['100', '95', '90', '85', '80', '75', '70', '65', '60', '55', '50', '45', '40', '35', '30', '25', '20', '15', '10', '5', '0'], rates = (v, first) => { const s = String(v ?? ''); return [...first, ...(s && !RATES.includes(s) ? [[s, `${s}%`]] : []), ...RATES.map(x => [x, `담당자 ${x}% / 회사 ${100 - x}%`])]; };
  const FIELDS = d => [['거래', [['date', '계약일', 'must date1'], ['staff', '담당자', [['', '관리자 (전부 회사 몫)'], ...[...new Set([...people.map(p => p.name), d.staff].filter(Boolean))].map(x => [x, x])]], ['cat', '구분', B.CATS], ['trade', '거래', ['매매', '전세', '월세', '기타']], ['side', '중개', ['', '양타', '단타', '공동중개'].map(x => [x, x || '적지 않음'])], ['addr', '주소', 'wide'], ['a', '매도인·임대인'], ['b', '매수인·임차인'], ['rest', '잔금일', 'date'], ['term', '계약기간(개월)', 'num'], ['end', '만기일 (비우면 기간으로 계산)', 'date'], ['amount', '거래금액·보증금(원)', 'won'], ['rent', '월세(원)', 'won'], ['report', '거래신고일', 'date']]],
    ['매출과 나누기', [['sales', '매출, 입금액(원, 부가세 포함)', 'won'], ['cost', '이 거래에 든 비용(원)', 'won'], ['rate', '담당자 몫 비율', rates(d.rate, [['', '담당자 지급 표에 적은 지급율대로']])], ['pay', '담당자 몫을 금액으로 정할 때(원)', 'won'], ['paid', '입금 확인', [['', '아직'], ['확인', '확인']]], ['bill', '영수처리', [['', '적지 않음'], '현금영수증', '세금계산서', '카드', '간이영수증']], ['memo', '비고', 'area']]]];
  // 계약관리의 계약 하나를 거래 한 건으로. 담당자 PC의 계약은 날짜, 담당, 매출만 안다
  const fromPaper = c => ({ src: c.id, date: c.date, staff: nameOf(outside.find(x => x.id === c.id)?.c || c.staff || ''), cat: B.catOf(c.prop?.type), trade: c.trade, side: c.agents?.length ? '공동중개' : '양타', addr: F.full(c.prop || {}), a: F.names(c, 0), b: F.names(c, 1), rest: c.restDate || '', end: c.trade === '매매' ? '' : c.end || '', amount: c.price || '', rent: c.rent || '', sales: Work.income(c) || '' });
  const fromStaff = x => ({ src: x.id, date: x.d, staff: nameOf(x.c), cat: B.CATS[1], trade: '기타', sales: x.s || '', memo: '담당자 PC의 계약' });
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
      say(c ? '계약서 내용을 채웠습니다. 비용과 담당자 몫을 확인하고 저장하세요.' : '날짜, 담당자, 매출을 채웠습니다. 주소와 이름은 직접 적어 주세요.');
    };
  }
  async function one(d) {
    const wait = edit(d.id ? '거래 수정' : '거래 적기', FIELDS(d).map(([h, f]) => [h, f.map(q => (q[2] === 'must date1' ? [q[0], q[1], 'date'] : q))]), { ...d, rate: String(d.rate ?? '') }, papers(d)), x = (link(), await wait); if (!x) return;
    if (!/^\d{4}-\d\d-\d\d$/.test(x.date || '')) return say('계약일을 넣어 주세요. 저장하지 않았습니다.');
    const l = bk().deals, i = l.findIndex(q => q.id === x.id); x.id ||= Gate.id(); if (i < 0) l.push(x); else l[i] = x;
    ym = B.monthOf(x, bk().by) || ym; year = ym.slice(0, 4); await save(); paint(); say('저장했습니다.');
  }
  async function pull() {
    const f = fresh(), l = bk().deals;
    if (!await Gate.form(`<h2>계약관리에서 가져오기</h2><p>이 PC의 계약 ${f.mine.length}건과 담당자 PC의 계약 ${f.other.length}건을 거래내역에 넣습니다.</p><p class="help">담당자 PC의 계약은 날짜, 담당자, 매출만 옵니다. 주소와 이름은 직접 적어 주세요. 가져온 뒤에 계약을 고쳐도 여기는 바뀌지 않습니다.</p>`, async () => ({ ok: true }), true)) return;
    for (const v of [...f.mine.map(fromPaper), ...f.other.map(fromStaff)]) l.push({ id: Gate.id(), ...v });
    await save(); paint(); say(`${f.mine.length + f.other.length}건을 가져왔습니다. 구분과 담당자 몫을 확인해 주세요.`);
  }
  async function excel() {
    const b = full(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), rows = y.l.flatMap(x => x.rows), line = (k, a, c, memo = '') => [k, a, c, B.ratio(a, c), memo];
    const t = await Gate.excel({ what: `손익 ${year}년`, file: `손익_${ym}`, sheet: { name: `손익계산서 ${ym}`, head: ['항목', '이번 달(원)', '전월(원)', '전월비', '비고'], widths: [24, 16, 16, 10, 40], rows: [...m.cats.map(([k, v], i) => line(k, v, p.cats[i][1])), ...(m.own || p.own ? [line('담당자별로 적은 매출', m.own, p.own)] : []), line('매출 합계', m.sales, p.sales), ...m.fixed.map(x => line(x.k, x.amt, p.fixed.filter(q => q.k === x.k).reduce((a, q) => a + q.amt, 0), x.memo)), line('거래에 든 비용', m.dealCost, p.dealCost), ...Object.entries(m.by).map(([k, v]) => line(`담당자 지급 ${k}`, v, p.by[k] || 0)), line('비용 합계', m.cost, p.cost), line('순이익', m.profit, p.profit), ...[...new Set([...Object.keys(m.divBy), ...Object.keys(p.divBy)])].map(k => line(`배당 ${whom(k)}`, m.divBy[k] || 0, p.divBy[k] || 0)), line('배당 합계', m.share, p.share), line('배당 뒤 남은 금액', m.left, p.left), ...[...new Map([...m.banks, ...p.banks].map(x => [x.id, x.name]))].map(([k, t]) => [`월말 잔고 ${t}`, ...[m, p].map(q => q.banks.find(x => x.id === k)?.amt ?? ''), '', '']), ['월말 잔고 합계', m.balance ?? '', p.balance ?? '', '', m.memo]] },
      more: [{ name: `담당자별 ${ym}`, head: ['담당자', '거래', '거래내역 매출', '직접 적은 매출', '예상수수료', '예상 매출', '메모', '지급율(%)', '담당자 몫', '배당', '원천징수 소득세', '지방소득세', '실지급액'], widths: [14, 8, 16, 16, 16, 16, 30, 10, 16, 16, 16, 14, 16], rows: B.staff(b, m, ['', ...crew(), ...(b.extra || [])]).map(x => [x.name || '관리자', x.count, x.deals, x.typed, x.expect, x.sales + x.expect, x.memo, x.name ? x.pct : '', x.pay, x.share, x.on ? x.tax : 0, x.on ? x.local : 0, x.get]) },
        { name: `연도별 ${year}`, head: ['달', '거래', ...B.CATS, '담당자별로 적음', '매출', '비용', '순이익', '배당', '월말 잔고'], widths: [12, 8, ...B.CATS.map(() => 16), 16, 16, 16, 16, 16, 16], rows: [...y.l.map((x, i) => [`${i + 1}월`, x]), ['상반기', y.h1], ['하반기', y.h2], ['합계', y.all]].map(([k, x]) => [k, x.count, ...x.cats.map(c => c[1]), x.own, x.sales, x.cost, x.profit, x.share, x.balance ?? '']) },
        { name: `거래내역 ${year}`, head: ['계약일', '담당자', '구분', '거래', '중개', '주소', '매도인·임대인', '매수인·임차인', '잔금일', '계약기간(개월)', '만기일', '잔여(일)', '금액', '월세', '거래신고일', '매출', '비용', '실매출', '공급금액', '부가세', '담당자 %', '담당자 몫', '회사 몫', '영수처리', '입금확인', '비고'], widths: [12, 10, 12, 8, 10, 36, 14, 14, 12, 10, 12, 10, 16, 14, 12, 14, 12, 14, 14, 12, 8, 14, 14, 12, 10, 30],
          rows: rows.map(({ d, ...x }) => { const e = B.ends(d); return [d.date, d.staff || '관리자', d.cat, d.trade, d.side, d.addr, d.a, d.b, d.rest, d.term, e, B.leftDays(e, today()) ?? '', B.n(d.amount) || '', B.n(d.rent) || '', d.report, x.sales, x.cost, x.net, x.supply, x.vat, x.pct, x.staff, x.office, d.bill, d.paid, d.memo].map(v => v ?? ''); }) }] });
    if (t) say(t);
  }
  async function act(b) {
    const { act: a, id } = b.dataset, d = bk().deals.find(x => x.id === id);
    if (a === 'bzAdd') return one({ date: ym === today().slice(0, 7) ? today() : `${ym}-01`, cat: B.CATS[0], trade: '월세', staff: '' });
    if (a === 'bzEdit') return one(d);
    if (a === 'bzDel') { if (await Gate.form(`<h2>삭제할까요?</h2><p>${esc(d.date)} ${esc(d.addr || '')}</p><p>거래내역에서만 지웁니다. 계약관리의 계약은 그대로 남습니다.</p>`, async () => ({ ok: true }), true)) { bk().deals = bk().deals.filter(x => x !== d); await save(); paint(); say('삭제했습니다.'); } return; }
    if (a === 'bzMore') { let to; if (id === 'bank') { const t = { id: Gate.id(), name: `통장 ${bk().banks.filter(q => !q.off).length + 1}` }; bk().banks.push(t); to = `bz-bank-${t.id}-name`; } else { const l = rowsOf(id); l.push(id === 'cost' ? { k: '', amt: '', memo: '' } : { k: '', amt: '', tax: '배당' }); keep(id, l); to = `bz-${id}-${l.length - 1}-k`; } await save(); paint(); const e = document.getElementById(to); e.focus(); return e.select(); }
    if (a === 'bzCut') { const i = id.indexOf('.'), kind = id.slice(0, i), at = id.slice(i + 1); if (kind === 'bank') { bk().banks.find(q => q.id === at).off = true; const m = bk().months[ym]; if (m?.bal) delete m.bal[at]; } else { const l = rowsOf(kind); l.splice(+at, 1); keep(kind, l); } await save(); paint(); return say(kind === 'bank' ? '통장을 뺐습니다. 다른 달에 적은 잔고는 그대로입니다.' : '뺐습니다.'); }
    if (a === 'bzMan') { let name = ''; if (!await Gate.form('<h2>사람 추가</h2><p>직원관리에 없는 사람도 매출현황에 넣을 수 있습니다.</p><label>이름<input name="n" maxlength="20" required autocomplete="off"></label>', async v => { name = String(v('n') || '').trim(); return !name ? { error: '이름을 적어 주세요' } : name === '관리자' || crew().includes(name) || (bk().extra || []).includes(name) ? { error: '이미 있는 이름입니다' } : { ok: true }; }, true)) return; (bk().extra ||= []).push(name); await save(); paint(); return say(`${name} 님을 추가했습니다.`); }
    if (a === 'bzGone') { const b2 = bk(); b2.extra = (b2.extra || []).filter(q => q !== id); b2.chart = (b2.chart || []).filter(q => q.k !== id); await save(); paint(); return say(`${id} 님을 뺐습니다. 매출을 적은 달에는 그대로 나옵니다.`); }
    if (a === 'bzPic') { const l = (bk().chart ||= []), i = l.findIndex(q => q.k === id); if (i >= 0) l.splice(i, 1); else { if (l.length >= HUE.length) return say('그래프에는 8명까지 넣을 수 있습니다. 한 명을 빼고 다시 눌러 주세요.'); l.push({ k: id, slot: HUE.findIndex((_, s) => !l.some(q => q.slot === s)) }); } await save(); return again(); }
    if (a === 'bzShot') return shot();
    if (a === 'bzHold') { const w = mine(id), was = B.staff(bk(), B.month(bk(), ym), [id]).find(x => x.name === id); (w.hold ||= {})[ym] = !was.on; const key = b.id; await save(); paint(); document.getElementById(key)?.focus({ preventScroll: true }); return say(was.on ? `${id} 님은 ${mt(ym)}부터 원천징수하지 않습니다.` : `${id} 님의 지급액에서 ${mt(ym)}부터 원천징수합니다.`); }
    if (a === 'bzPull') return pull();
    if (a === 'bzXl') return excel();
    if (a === 'bzGo') { ym = id; paint(); scrollTo(0, 0); }
  }
  const mine = name => ((bk().who ||= {})[name] ||= {});
  // 지급율을 고친 뒤 다른 단추를 누르는 중이면, 손을 뗀 뒤에 다시 그려야 그 단추가 눌린다
  let down = false; const lifted = () => (down ? new Promise(ok => addEventListener('pointerup', () => setTimeout(ok), { once: true })) : new Promise(ok => setTimeout(ok)));
  async function rate(i) {
    const v = i.value.trim().replace(/%$/, ''), name = i.dataset.name, bad = v !== '' && !(/^\d{1,3}(\.\d{1,2})?$/.test(v) && +v <= 100);
    if (!bad) { (mine(name).rate ||= {})[ym] = v === '' ? '' : +v; await save(); }
    await lifted(); if (tab !== 'biz' || !i.isConnected) return; const key = document.activeElement?.id; paint(); if (key) document.getElementById(key)?.focus({ preventScroll: true });
    say(bad ? '지급율은 0부터 100까지 숫자로 넣어 주세요. 저장하지 않았습니다.' : v === '' ? `${name} 님은 ${mt(ym)}부터 기본 비율 ${bk().rate}%입니다.` : `${name} 님의 지급율은 ${mt(ym)}부터 ${+v}%입니다.`);
  }
  const start = () => { addEventListener('pointerdown', () => { down = true; }, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { down = false; }, true); view.addEventListener('change', e => { const v = e.target.value; if (e.target.classList.contains('bzRate')) return void rate(e.target); if (e.target.classList.contains('bzIn')) return void commit(e.target); if (e.target.id === 'bzYm') { if (!/^20\d\d-\d\d$/.test(v)) return; ym = v; } else if (e.target.id === 'bzYear') year = v; else return; const k = e.target.id; paint(); $('#' + k).focus({ preventScroll: true }); });
    view.addEventListener('focusout', e => { if (e.target.classList?.contains('bzIn') && e.target.tagName === 'INPUT') commit(e.target); });
    view.addEventListener('input', e => { const i = e.target; if (i.classList.contains('bzWon') && /^-?[\d,]+$/.test(i.value) && i.selectionStart === i.value.length) i.value = B.n(i.value).toLocaleString('ko-KR'); });
    view.addEventListener('pointermove', e => { const box = view.querySelector('.bzTip'); if (!box) return; const t = e.target.dataset?.tip; box.hidden = !t; if (!t) return; box.textContent = t.replaceAll('|', '\n'); const q = box.parentElement.getBoundingClientRect(), w = box.offsetWidth; box.style.left = `${Math.max(0, Math.min(e.clientX - q.left + 14, q.width - w))}px`; box.style.top = `${e.clientY - q.top + 16}px`; });
  };
  // 데모: 지어낸 거래
  function demo(day) {
    const m = day.slice(0, 7), p = B.prev(m), d = (id, date, staff, cat, trade, side, addr, sales, cost, more = {}) => ({ id, date, staff, cat, trade, side, addr, a: '예시임대', b: '예시임차', rest: date, sales, cost, paid: '확인', ...more });
    return { rate: 70, by: 'date', chart: [{ k: '예시직원', slot: 0 }, { k: '예시실장', slot: 1 }], who: { 예시직원: { rate: { [p]: 60 }, hold: { [m]: true } } }, deals: [d('z1', `${m}-01`, '예시직원', '상가·사무실', '월세', '양타', '성동구 예시동 31-1', 6600000, 100000, { term: 24, amount: 100000000, rent: 6500000 }), d('z2', `${m}-01`, '', '아파트', '매매', '공동중개', '성동구 예시동 10', 4400000, 0, { paid: '' }), d('z3', `${p}-12`, '예시실장', '오피·빌라', '전세', '양타', '성동구 예시동 12-7', 3300000, 0)],
      months: { [m]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 250000 }, { k: '광고', amt: 600000, memo: '네이버 광고' }], div: [{ k: '예시직원', amt: 1000000, tax: '배당' }], bal: { b1: 12000000, b2: 1500000 }, man: { 예시실장: { sales: 2200000, expect: 1500000, memo: '예시동 사무실 잔금 예정' } } }, [p]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 230000 }, { k: '광고', amt: 400000 }], bal: { b1: 10500000, b2: 1200000 } } } };
  }
  return { draw, act, start, demo };
})();
