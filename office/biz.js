/* 손익관리(관리자). 거래마다 매출, 비용, 직원 몫을 적고 월별·연도별 손익을 낸다.
   이 PC에만 저장한다(biz_books). 서버로 보내지 않고, 백업에는 들어간다.
   books: { deals: [거래], months: { '2027-01': { cost: [{ k, amt, memo }], pay: [..], share, balance, memo } }, rate: 직원 몫 %, by: 'date' | 'rest' } */
globalThis.Books = (() => {
  const CATS = ['아파트', '상가·사무실', '오피·빌라', '영업외'], COSTS = ['임대료', '관리비', '세금', '광고'];
  const n = v => { const s = String(v ?? '').replace(/[^\d.-]/g, ''); return Math.round(Number(s) || 0); };
  const catOf = t => (/아파트|주상복합|분양권|재건축/.test(t || '') ? CATS[0] : /오피스텔|빌라|연립|단독|다가구|원룸/.test(t || '') ? CATS[2] : CATS[1]);
  // 거래 한 건. 실매출 = 매출 − 비용. 공급금액 = 매출 ÷ 1.1. 직원 몫은 직접 적은 금액이 있으면 그것을 쓴다
  function deal(d, rate = 70) {
    const sales = n(d.sales), cost = n(d.cost), net = sales - cost, supply = Math.round(sales / 1.1), pct = d.rate === '' || d.rate === undefined || d.rate === null ? (d.staff ? rate : 0) : Math.max(0, Math.min(100, Number(d.rate) || 0));
    const staff = String(d.pay ?? '') !== '' ? n(d.pay) : Math.round(net * pct / 100);
    return { sales, cost, net, supply, vat: sales - supply, pct, staff, office: net - staff };
  }
  const monthOf = (d, by) => String((by === 'rest' ? d.rest || d.date : d.date) || '').slice(0, 7);
  const sum = (l, f) => l.reduce((a, x) => a + f(x), 0);
  // 한 달. 비용 = 적은 비용 + 거래마다 든 비용 + 직원 몫. 순이익 = 매출 − 비용. 배당은 순이익에서 따로 뺀다
  function month(b, ym) {
    const rows = (b.deals || []).filter(d => monthOf(d, b.by) === ym).map(d => ({ d, ...deal(d, b.rate ?? 70) })), m = (b.months || {})[ym] || {};
    const cats = CATS.map(k => [k, sum(rows.filter(r => (r.d.cat || CATS[1]) === k), r => r.sales)]), sales = sum(rows, r => r.sales), by = {};
    for (const r of rows) if (r.d.staff && r.staff) by[r.d.staff] = (by[r.d.staff] || 0) + r.staff;
    const fixed = (m.cost || []).filter(x => x.k || n(x.amt)).map(x => ({ k: x.k || '기타', amt: n(x.amt), memo: x.memo || '' })), dealCost = sum(rows, r => r.cost), staff = sum(rows, r => r.staff);
    const cost = sum(fixed, x => x.amt) + dealCost + staff, profit = sales - cost, vat = sum(rows, r => r.vat);
    return { ym, rows, cats, sales, fixed, dealCost, by, staff, cost, profit, share: n(m.share), left: profit - n(m.share), vat, tax: Math.max(0, Math.round(profit * .05)), balance: String(m.balance ?? '') === '' ? null : n(m.balance), memo: m.memo || '', count: rows.length };
  }
  const add = l => ({ sales: sum(l, x => x.sales), cost: sum(l, x => x.cost), profit: sum(l, x => x.profit), share: sum(l, x => x.share), count: sum(l, x => x.count), staff: sum(l, x => x.staff), vat: sum(l, x => x.vat), cats: CATS.map((k, i) => [k, sum(l, x => x.cats[i][1])]) });
  function year(b, y) { const l = Array.from({ length: 12 }, (_, i) => month(b, `${y}-${String(i + 1).padStart(2, 0)}`)); return { l, h1: add(l.slice(0, 6)), h2: add(l.slice(6)), all: add(l) }; }
  const prev = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, 0)}`; };
  // 전월비. 전월이 0이면 비율을 낼 수 없다
  const ratio = (a, b) => (b ? `${a >= b ? '+' : '−'}${Math.abs(Math.round((a - b) / Math.abs(b) * 1000) / 10)}%` : '');
  const years = (b, now) => { const l = [...(b.deals || []).map(d => monthOf(d, b.by).slice(0, 4)), ...Object.keys(b.months || {}).map(k => k.slice(0, 4)), now].filter(x => /^20\d\d$/.test(x)).sort(); const out = []; for (let y = +l.at(-1); y >= +l[0] && out.length < 40; y--) out.push(String(y)); return out; };
  // 계약기간(개월)과 만기일, 남은 날
  const ends = d => { if (d.end) return d.end; const m = n(d.term), s = d.rest || d.date; if (!m || !/^\d{4}-\d\d-\d\d$/.test(s || '')) return ''; const [y, mo, da] = s.split('-').map(Number), last = new Date(Date.UTC(y, mo - 1 + m + 1, 0)).getUTCDate(), e = new Date(Date.UTC(y, mo - 1 + m, Math.min(da, last))); e.setUTCDate(e.getUTCDate() - 1); return e.toISOString().slice(0, 10); };
  const leftDays = (end, today) => (end ? Math.round((Date.parse(end) - Date.parse(today)) / 86400000) : null);
  return { CATS, COSTS, n, catOf, deal, monthOf, month, year, prev, ratio, years, ends, leftDays };
})();

globalThis.Biz = (() => {
  const B = Books, won = v => `${v < 0 ? '−' : ''}${Math.abs(v).toLocaleString('ko-KR')}`, r = v => `<td class="r">${v}</td>`, mt = m => `${m.slice(0, 4)}년 ${+m.slice(5)}월`;
  let ym = '', year = '', people = [], outside = [];
  const bk = () => { DB.books ||= {}; DB.books.deals ||= []; DB.books.months ||= {}; DB.books.rate ??= 70; DB.books.by ||= 'date'; return DB.books; };
  const save = () => persist('books');
  const grid = (head, rows, none) => table(head, rows, none).replace(/<th scope="col">>/g, '<th scope="col" class="r">');
  const head = (t, more) => `<div class="head"><h2>${t}</h2><div class="row">${more}</div></div>`;

  async function draw() {
    ym ||= today().slice(0, 7); year ||= ym.slice(0, 4);
    people = ((await Gate.get('people')) || []).filter(p => p.code !== '관리자');
    // 직원 PC의 계약은 서버의 매출 기록에서 날짜, 담당, 금액만 온다
    const w = await Gate.call('workAll'); if (w.people) people = w.people.filter(p => p.code !== '관리자' && p.use); outside = w.deals ? Work.unique(w.deals) : [];
    if (tab === 'biz') paint();
  }
  const nameOf = c => (c === '관리자' ? '' : people.find(p => p.code === c)?.name || c || '');
  const fresh = () => { const have = new Set(bk().deals.map(d => d.src).filter(Boolean)), mine = DB.contracts.filter(c => ['계약완료', '잔금완료'].includes(c.state) && !have.has(c.id)), ids = new Set(DB.contracts.map(c => c.id)); return { mine, other: outside.filter(x => !have.has(x.id) && !ids.has(x.id)) }; };

  function paint() {
    const b = bk(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), f = fresh(), nNew = f.mine.length + f.other.length;
    const line = (t, a, c, memo = '', cls = '') => `<tr${cls ? ` class="${cls}"` : ''}><td>${cls ? `<b>${esc(t)}</b>` : esc(t)}</td>${r(won(a))}${r(c === null ? '' : won(c))}${r(c === null ? '' : B.ratio(a, c))}<td>${esc(memo)}</td></tr>`;
    const was = k => p.fixed.filter(x => x.k === k).reduce((a, x) => a + x.amt, 0), names = [...new Set([...Object.keys(m.by), ...Object.keys(p.by)])];
    const kept = [...new Set(m.fixed.map(x => x.k))], gone = [...new Set(p.fixed.map(x => x.k))].filter(k => !kept.includes(k));
    const yr = (t, x, prev, cls) => `<tr${cls ? ' class="sum"' : ''}><td>${cls ? `<b>${t}</b>` : `<button type="button" data-act="bzGo" data-id="${x.ym}">${t}</button>`}</td>${r(x.count)}${x.cats.map(c => r(won(c[1]))).join('')}${r(`<b>${won(x.sales)}</b>`)}${r(won(x.cost))}${r(`<b>${won(x.profit)}</b>`)}${r(prev ? B.ratio(x.profit, prev.profit) : '')}${r(won(x.share))}${r(x.balance === undefined || x.balance === null ? '' : won(x.balance))}</tr>`;
    view.innerHTML = `<div class="biz">${head('월별 손익', `<input type="month" id="bzYm" aria-label="달" value="${ym}"><button type="button" data-act="bzCost">비용, 배당, 잔고 적기</button><button type="button" data-act="bzXl">엑셀 저장</button><button type="button" data-act="bzSet">기준 설정</button>`)}
<dl class="tot"><div><dt>매출</dt><dd>${won(m.sales)}원</dd></div><div><dt>비용</dt><dd>${won(m.cost)}원</dd></div><div><dt>순이익</dt><dd${m.profit < 0 ? ' class="minus"' : ''}>${won(m.profit)}원</dd></div></dl>
${grid(['항목', `>${+ym.slice(5)}월(원)`, '>전월(원)', '>전월비', '비고'], [...m.cats.map(([k, v], i) => line(k, v, p.cats[i][1])), line('매출 합계', m.sales, p.sales, `${m.count}건`, 'sum'),
      ...m.fixed.map((x, i) => line(x.k, x.amt, m.fixed.findIndex(q => q.k === x.k) === i ? was(x.k) : null, x.memo)), ...gone.map(k => line(k, 0, was(k))), line('거래에 든 비용', m.dealCost, p.dealCost), ...names.map(k => line(`직원 지급 ${k}`, m.by[k] || 0, p.by[k] || 0)), line('비용 합계', m.cost, p.cost, '', 'sum'),
      line('순이익', m.profit, p.profit, '매출 − 비용', 'sum'), line('배당', m.share, p.share), line('배당 뒤 남은 금액', m.left, p.left), `<tr><td>월말 잔고</td>${r(m.balance === null ? '적지 않음' : won(m.balance))}${r(p.balance === null ? '' : won(p.balance))}<td></td><td>${esc(m.memo)}</td></tr>`], '')}
<p class="help">참고: 매출에 들어 있는 부가가치세 10%는 ${won(m.vat)}원, 순이익의 5%로 잡은 종합소득세는 ${won(m.tax)}원입니다. 어림값이고 비용에는 넣지 않았습니다.</p>
${head(`${mt(ym)} 거래내역`, `<button type="button" class="main" data-act="bzAdd">거래 적기</button><button type="button" data-act="bzPull"${nNew ? '' : ' disabled'}>계약관리에서 가져오기 (${nNew}건)</button>`)}
${grid(['계약일', '담당', '거래', '주소와 이름', '잔금일', '만기', '>매출', '>비용', '>실매출', '>공급금액', '>부가세', '>직원 몫', '>회사 몫', '확인', '할 일'], [...m.rows].sort((a, c) => String(a.d.date).localeCompare(String(c.d.date))).map(x => { const d = x.d, e = B.ends(d), l = B.leftDays(e, today()); return `<tr><td>${esc(d.date)}</td><td>${esc(d.staff || '관리자')}</td><td>${esc([d.trade, d.side].filter(Boolean).join(' '))}<small>${esc(d.cat)}</small></td><td><b>${esc(d.addr || '주소 없음')}</b><small>${esc([d.a, d.b].filter(Boolean).join(' / '))}</small></td><td>${esc(d.rest)}</td><td>${esc(e)}${l === null ? '' : `<small>${l < 0 ? '지남' : `${l}일 남음`}</small>`}</td>${[x.sales, x.cost, x.net, x.supply, x.vat].map(v => r(won(v))).join('')}${r(`${won(x.staff)}<small>${String(d.pay ?? '') !== '' ? '직접 입력' : `${x.pct}%`}</small>`)}${r(won(x.office))}<td>${esc([d.paid === '확인' ? '입금' : '미입금', d.bill].filter(Boolean).join(', '))}</td><td><div class="row">${btn('bzEdit', d.id, '수정')}${btn('bzDel', d.id, '삭제')}</div></td></tr>`; }).concat(m.count ? [`<tr class="sum"><td colspan="6"><b>${+ym.slice(5)}월 마감 ${m.count}건</b></td>${['sales', 'cost', 'net', 'supply', 'vat', 'staff', 'office'].map(k => r(`<b>${won(m.rows.reduce((a, q) => a + q[k], 0))}</b>`)).join('')}<td></td><td></td></tr>`] : []), '이 달에 적은 거래가 없습니다.')}
${head('연도별 손익', `<select id="bzYear" aria-label="연도">${B.years(b, today().slice(0, 4)).map(v => `<option${v === year ? ' selected' : ''}>${v}</option>`).join('')}</select>`)}
${grid(['달', '>거래', ...B.CATS.map(k => '>' + k), '>매출', '>비용', '>순이익', '>전월비', '>배당', '>월말 잔고'], [...y.l.slice(0, 6).map((x, i) => yr(`${i + 1}월`, x, i ? y.l[i - 1] : B.month(b, `${year - 1}-12`))), yr('상반기', y.h1, null, 1), ...y.l.slice(6).map((x, i) => yr(`${i + 7}월`, x, y.l[i + 5])), yr('하반기', y.h2, null, 1), yr(`${year}년 합계`, y.all, null, 1)], '')}
<h2>해마다 비교</h2>${grid(['연도', '>거래', '>매출', '>비용', '>순이익', '>전년비'], B.years(b, today().slice(0, 4)).map(v => { const a = B.year(b, v).all, q = B.year(b, String(v - 1)).all; return `<tr><td>${v}년</td>${r(a.count)}${r(won(a.sales))}${r(won(a.cost))}${r(`<b>${won(a.profit)}</b>`)}${r(B.ratio(a.profit, q.profit))}</tr>`; }), '')}
<p class="help">손익 자료는 이 PC에만 저장하고 서버로 보내지 않습니다. 설정의 백업에 함께 들어갑니다. ${b.by === 'rest' ? '잔금일' : '계약일'}이 든 달의 매출로 셉니다.</p></div>`;
  }

  // ---------- 입력 ----------
  const RATES = ['100', '95', '90', '85', '80', '75', '70', '65', '60', '55', '50', '45', '40', '35', '30', '25', '20', '15', '10', '5', '0'], rates = (v, first) => { const s = String(v ?? ''); return [...first, ...(s && !RATES.includes(s) ? [[s, `${s}%`]] : []), ...RATES.map(x => [x, `직원 ${x}% / 회사 ${100 - x}%`])]; };
  const FIELDS = d => [['거래', [['date', '계약일', 'must date1'], ['staff', '담당자', [['', '관리자 (전부 회사 몫)'], ...[...new Set([...people.map(p => p.name), d.staff].filter(Boolean))].map(x => [x, x])]], ['cat', '구분', B.CATS], ['trade', '거래', ['매매', '전세', '월세', '기타']], ['side', '중개', ['', '양타', '단타', '공동중개'].map(x => [x, x || '적지 않음'])], ['addr', '주소', 'wide'], ['a', '매도인·임대인'], ['b', '매수인·임차인'], ['rest', '잔금일', 'date'], ['term', '계약기간(개월)', 'num'], ['end', '만기일 (비우면 기간으로 계산)', 'date'], ['amount', '거래금액·보증금(원)', 'won'], ['rent', '월세(원)', 'won'], ['report', '거래신고일', 'date']]],
    ['매출과 나누기', [['sales', '매출, 입금액(원, 부가세 포함)', 'won'], ['cost', '이 거래에 든 비용(원)', 'won'], ['rate', '직원 몫 비율', rates(d.rate, [['', `기본 (직원 ${bk().rate}% / 회사 ${100 - bk().rate}%)`]])], ['pay', '직원 몫을 금액으로 정할 때(원)', 'won'], ['paid', '입금 확인', [['', '아직'], ['확인', '확인']]], ['bill', '영수처리', [['', '적지 않음'], '현금영수증', '세금계산서', '카드', '간이영수증']], ['memo', '비고', 'area']]]];
  // 계약관리의 계약 하나를 거래 한 건으로. 직원 PC의 계약은 날짜, 담당, 매출만 안다
  const fromPaper = c => ({ src: c.id, date: c.date, staff: nameOf(outside.find(x => x.id === c.id)?.c || c.staff || ''), cat: B.catOf(c.prop?.type), trade: c.trade, side: c.agents?.length ? '공동중개' : '양타', addr: F.full(c.prop || {}), a: F.names(c, 0), b: F.names(c, 1), rest: c.restDate || '', end: c.trade === '매매' ? '' : c.end || '', amount: c.price || '', rent: c.rent || '', sales: Work.income(c) || '' });
  const fromStaff = x => ({ src: x.id, date: x.d, staff: nameOf(x.c), cat: B.CATS[1], trade: '기타', sales: x.s || '', memo: '직원 PC의 계약' });
  const others = () => { const ids = new Set(DB.contracts.map(c => c.id)); return outside.filter(x => !ids.has(x.id)); };
  function papers(d) {
    const used = new Set(bk().deals.filter(x => x.id !== d.id).map(x => x.src).filter(Boolean)), opt = (id, t) => `<option value="${esc(id)}"${id === d.src ? ' selected' : ''}${used.has(id) ? ' disabled' : ''}>${esc(t)}${used.has(id) ? ' (이미 적은 계약)' : ''}</option>`, day = (a, b) => String(b.date || b.d || '').localeCompare(String(a.date || a.d || ''));
    const mine = [...DB.contracts].sort(day), rest = others().sort(day);
    return `<label class="wide">계약서에서 불러오기<select id="bzPaper"${mine.length + rest.length ? '' : ' disabled'}><option value="">${mine.length + rest.length ? '계약서를 고르면 아래 칸이 채워집니다' : '계약관리에 작성한 계약서가 없습니다'}</option>${mine.length ? `<optgroup label="이 PC의 계약서">${mine.map(c => opt(c.id, [c.date, F.full(c.prop || {}), c.trade, [F.names(c, 0), F.names(c, 1)].filter(Boolean).join(' / '), c.state].filter(Boolean).join(' · '))).join('')}</optgroup>` : ''}${rest.length ? `<optgroup label="직원 PC의 계약 (날짜, 담당, 매출만)">${rest.map(x => opt(x.id, `${x.d} · ${nameOf(x.c) || '관리자'} · ${won(x.s || 0)}원`)).join('')}</optgroup>` : ''}</select></label><input type="hidden" name="src" value="${esc(d.src || '')}">`;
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
      say(c ? '계약서 내용을 채웠습니다. 비용과 직원 몫을 확인하고 저장하세요.' : '날짜, 담당자, 매출을 채웠습니다. 주소와 이름은 직접 적어 주세요.');
    };
  }
  async function one(d) {
    const wait = edit(d.id ? '거래 수정' : '거래 적기', FIELDS(d).map(([h, f]) => [h, f.map(q => (q[2] === 'must date1' ? [q[0], q[1], 'date'] : q))]), { ...d, rate: String(d.rate ?? '') }, papers(d)), x = (link(), await wait); if (!x) return;
    if (!/^\d{4}-\d\d-\d\d$/.test(x.date || '')) return say('계약일을 넣어 주세요. 저장하지 않았습니다.');
    const l = bk().deals, i = l.findIndex(q => q.id === x.id); x.id ||= Gate.id(); if (i < 0) l.push(x); else l[i] = x;
    ym = B.monthOf(x, bk().by) || ym; year = ym.slice(0, 4); await save(); paint(); say('저장했습니다.');
  }
  async function costs() {
    const old = bk().months[ym] || {}, last = bk().months[B.prev(ym)]?.cost, start = { ...old, cost: old.cost?.length ? old.cost : (last?.length ? last.map(x => ({ k: x.k, amt: '', memo: '' })) : B.COSTS.map(k => ({ k, amt: '', memo: '' }))) };
    const x = await edit(`${mt(ym)} 비용, 배당, 잔고`, c => [...(c.cost || []).map((_, i) => [`비용 ${i + 1}`, [[`cost.${i}.k`, '항목'], [`cost.${i}.amt`, '금액(원)', 'won'], [`cost.${i}.memo`, '비고', 'wide']], { rem: `cost.${i}` }]), ['비용 더하기', [], { note: '고객 선물, 회식, 회원비처럼 필요한 항목을 더하세요. 직원 몫과 거래에 든 비용은 거래내역에서 저절로 들어갑니다.', add: [['cost', '비용 항목 추가', 40]] }], ['그 밖에', [['share', '배당(원)', 'won'], ['balance', '월말 잔고(원)', 'won'], ['memo', '메모', 'wide']]]], start);
    if (!x) return; x.cost = (x.cost || []).filter(q => q.k || q.amt); bk().months[ym] = x; await save(); paint(); say('저장했습니다.');
  }
  async function pull() {
    const f = fresh(), l = bk().deals;
    if (!await Gate.form(`<h2>계약관리에서 가져오기</h2><p>이 PC의 계약 ${f.mine.length}건과 직원 PC의 계약 ${f.other.length}건을 거래내역에 넣습니다.</p><p class="help">직원 PC의 계약은 날짜, 담당자, 매출만 옵니다. 주소와 이름은 직접 적어 주세요. 가져온 뒤에 계약을 고쳐도 여기는 바뀌지 않습니다.</p>`, async () => ({ ok: true }), true)) return;
    for (const v of [...f.mine.map(fromPaper), ...f.other.map(fromStaff)]) l.push({ id: Gate.id(), ...v });
    await save(); paint(); say(`${f.mine.length + f.other.length}건을 가져왔습니다. 구분과 직원 몫을 확인해 주세요.`);
  }
  async function settings() {
    const b = bk(), x = await edit('손익 기준', [['기준', [['rate', '직원 몫 기본 비율', rates(b.rate, [])], ['by', '매출을 잡는 달', [['date', '계약일이 든 달'], ['rest', '잔금일이 든 달']]]], { note: '직원 몫은 매출에서 그 거래에 든 비용을 뺀 금액의 비율입니다. 나머지가 회사 몫입니다. 비율을 바꾸면 비율을 따로 적지 않은 지난 거래도 새 비율로 계산합니다.' }]], { rate: String(b.rate), by: b.by });
    if (!x) return; b.rate = Math.max(0, Math.min(100, Number(x.rate) || 0)); b.by = x.by; await save(); paint(); say('저장했습니다.');
  }
  async function excel() {
    const b = bk(), m = B.month(b, ym), p = B.month(b, B.prev(ym)), y = B.year(b, year), rows = y.l.flatMap(x => x.rows), line = (k, a, c, memo = '') => [k, a, c, B.ratio(a, c), memo];
    const t = await Gate.excel({ what: `손익 ${year}년`, file: `손익_${ym}`, sheet: { name: `손익계산서 ${ym}`, head: ['항목', '이번 달(원)', '전월(원)', '전월비', '비고'], widths: [24, 16, 16, 10, 40], rows: [...m.cats.map(([k, v], i) => line(k, v, p.cats[i][1])), line('매출 합계', m.sales, p.sales), ...m.fixed.map(x => line(x.k, x.amt, p.fixed.filter(q => q.k === x.k).reduce((a, q) => a + q.amt, 0), x.memo)), line('거래에 든 비용', m.dealCost, p.dealCost), ...Object.entries(m.by).map(([k, v]) => line(`직원 지급 ${k}`, v, p.by[k] || 0)), line('비용 합계', m.cost, p.cost), line('순이익', m.profit, p.profit), line('배당', m.share, p.share), line('배당 뒤 남은 금액', m.left, p.left), ['월말 잔고', m.balance ?? '', p.balance ?? '', '', m.memo]] },
      more: [{ name: `연도별 ${year}`, head: ['달', '거래', ...B.CATS, '매출', '비용', '순이익', '배당', '월말 잔고'], widths: [12, 8, ...B.CATS.map(() => 16), 16, 16, 16, 16, 16], rows: [...y.l.map((x, i) => [`${i + 1}월`, x]), ['상반기', y.h1], ['하반기', y.h2], ['합계', y.all]].map(([k, x]) => [k, x.count, ...x.cats.map(c => c[1]), x.sales, x.cost, x.profit, x.share, x.balance ?? '']) },
        { name: `거래내역 ${year}`, head: ['계약일', '담당자', '구분', '거래', '중개', '주소', '매도인·임대인', '매수인·임차인', '잔금일', '계약기간(개월)', '만기일', '잔여(일)', '금액', '월세', '거래신고일', '매출', '비용', '실매출', '공급금액', '부가세', '직원 %', '직원 몫', '회사 몫', '영수처리', '입금확인', '비고'], widths: [12, 10, 12, 8, 10, 36, 14, 14, 12, 10, 12, 10, 16, 14, 12, 14, 12, 14, 14, 12, 8, 14, 14, 12, 10, 30],
          rows: rows.map(({ d, ...x }) => { const e = B.ends(d); return [d.date, d.staff || '관리자', d.cat, d.trade, d.side, d.addr, d.a, d.b, d.rest, d.term, e, B.leftDays(e, today()) ?? '', B.n(d.amount) || '', B.n(d.rent) || '', d.report, x.sales, x.cost, x.net, x.supply, x.vat, x.pct, x.staff, x.office, d.bill, d.paid, d.memo].map(v => v ?? ''); }) }] });
    if (t) say(t);
  }
  async function act(b) {
    const { act: a, id } = b.dataset, d = bk().deals.find(x => x.id === id);
    if (a === 'bzAdd') return one({ date: ym === today().slice(0, 7) ? today() : `${ym}-01`, cat: B.CATS[0], trade: '월세', staff: '' });
    if (a === 'bzEdit') return one(d);
    if (a === 'bzDel') { if (await Gate.form(`<h2>삭제할까요?</h2><p>${esc(d.date)} ${esc(d.addr || '')}</p><p>거래내역에서만 지웁니다. 계약관리의 계약은 그대로 남습니다.</p>`, async () => ({ ok: true }), true)) { bk().deals = bk().deals.filter(x => x !== d); await save(); paint(); say('삭제했습니다.'); } return; }
    if (a === 'bzCost') return costs();
    if (a === 'bzPull') return pull();
    if (a === 'bzSet') return settings();
    if (a === 'bzXl') return excel();
    if (a === 'bzGo') { ym = id; paint(); scrollTo(0, 0); }
  }
  const start = () => view.addEventListener('change', e => { const v = e.target.value; if (e.target.id === 'bzYm') { if (!/^20\d\d-\d\d$/.test(v)) return; ym = v; } else if (e.target.id === 'bzYear') year = v; else return; const k = e.target.id; paint(); $('#' + k).focus({ preventScroll: true }); });
  // 데모: 지어낸 거래
  function demo(day) {
    const m = day.slice(0, 7), p = B.prev(m), d = (id, date, staff, cat, trade, side, addr, sales, cost, more = {}) => ({ id, date, staff, cat, trade, side, addr, a: '예시임대', b: '예시임차', rest: date, sales, cost, paid: '확인', ...more });
    return { rate: 70, by: 'date', deals: [d('z1', `${m}-01`, '예시직원', '상가·사무실', '월세', '양타', '성동구 예시동 31-1', 6600000, 100000, { term: 24, amount: 100000000, rent: 6500000 }), d('z2', `${m}-01`, '', '아파트', '매매', '공동중개', '성동구 예시동 10', 4400000, 0, { paid: '' }), d('z3', `${p}-12`, '예시실장', '오피·빌라', '전세', '양타', '성동구 예시동 12-7', 3300000, 0)],
      months: { [m]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 250000 }, { k: '광고', amt: 600000, memo: '네이버 광고' }], share: 1000000, balance: 12000000 }, [p]: { cost: [{ k: '임대료', amt: 1500000 }, { k: '관리비', amt: 230000 }, { k: '광고', amt: 400000 }], balance: 10500000 } } };
  }
  return { draw, act, start, demo };
})();
