// 계약서, 확인·설명서 작성본, 영수증, 개인정보 동의서의 글. 값은 모두 esc를 거친다.
globalThis.Forms = (() => {
  const esc = RankCore.esc, n = v => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;
  // 1억 2,000만 원 → 일억이천만
  function han(v) {
    const D = '영일이삼사오육칠팔구', U = ['', '십', '백', '천'], B = ['', '만', '억', '조'];
    let x = n(v), out = '';
    if (!x) return '영';
    for (let b = 0; x; b++, x = Math.floor(x / 10000)) {
      const p = x % 10000; let t = '';
      for (let i = 0; i < 4; i++) { const d = Math.floor(p / 10 ** i) % 10; if (d) t = D[d] + U[i] + t; }
      if (t) out = t + B[b] + out;
    }
    return out;
  }
  // 적은 금액 읽기: 120000000, 1억 2,000만, 일억이천만 원 → 120000000. 비었으면 0, 읽지 못하면 null
  function amount(v) {
    let s = String(v ?? '').replace(/[\s,₩]|^금|원?정?$/g, ''); if (!s) return 0;
    s = s.replace(/[영일이삼사오육칠팔구]/g, d => '영일이삼사오육칠팔구'.indexOf(d));
    const part = t => { // 만 아래 네 자리: 2천5백, 천이백, 1.5
      if (/^\d+(\.\d+)?$/.test(t)) return +t; const m = /^(?:(\d*)천)?(?:(\d*)백)?(?:(\d*)십)?(\d*)$/.exec(t); if (!t || !m) return NaN;
      return [1000, 100, 10].reduce((x, u, i) => x + (m[i + 1] === undefined ? 0 : (m[i + 1] === '' ? 1 : +m[i + 1]) * u), 0) + +(m[4] || 0); };
    let out = 0;
    for (const [u, k] of [['조', 1e12], ['억', 1e8], ['만', 1e4]]) { const i = s.indexOf(u); if (i < 0) continue; out += (i ? part(s.slice(0, i)) : 1) * k; s = s.slice(i + 1); }
    if (s) out += part(s);
    return Number.isSafeInteger(out = Math.round(out * 1e4) / 1e4) ? out : null;
  }
  const won = v => (n(v) ? `금 ${han(v)}원정 (₩${n(v).toLocaleString('ko-KR')})` : '금 <u class="b"></u>원정 (₩<u class="b"></u>)');
  const day = v => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(v || ''); return m ? `${m[1]}년 ${+m[2]}월 ${+m[3]}일` : '<u class="s"></u>년 <u class="s"></u>월 <u class="s"></u>일'; };
  const t = v => (String(v ?? '').trim() ? esc(v).replace(/\n/g, '<br>') : '&nbsp;');
  const HOME = ['아파트', '주상복합', '오피스텔', '분양권', '재건축/재개발', '빌라/연립', '단독/다가구', '원룸', '상가주택'];
  const kind = p => (p.type === '토지' ? '토지' : HOME.includes(p.type) ? '주거용' : '비주거용');
  const sides = c => (c.trade === '매매' ? ['매도인', '매수인'] : ['임대인', '임차인']);
  const full = p => [p.addr, p.name, p.dong && `${p.dong}동`.replace('동동', '동'), p.ho && `${p.ho}호`.replace('호호', '호')].filter(Boolean).join(' ');
  const row = (...c) => `<tr>${c.map(([a, b, s]) => `<th>${a}</th><td${s ? ` colspan="${s}"` : ''}>${b}</td>`).join('')}</tr>`;
  // 당사자: who 개인/법인, by 본인/대리인, agent 대리인
  const corp = p => p?.who === '법인', deputy = p => p?.by === '대리인', side = (c, i) => c[i ? 'b' : 'a'] || {};
  // 공동명의: 첫 사람은 a/b, 나머지는 aa/bb. 계약의 당사자 모두를 순서대로 준다
  const parties = c => [0, 1].flatMap(i => { const k = i ? 'b' : 'a', more = c[k + k] || [], label = sides(c)[i]; return [side(c, i), ...more].map((p, m) => ({ i, p, path: m ? `${k + k}.${m - 1}` : k, label: more.length ? `${label} ${m + 1}` : label })); });
  const names = (c, i) => { const m = (c[i ? 'bb' : 'aa'] || []).length, s = side(c, i).name || ''; return m ? `${s} 외 ${m}명` : s; };
  /* 주민등록번호(외국인등록번호) 확인. ok: 형식과 날짜가 맞다, sure: 검증번호까지 맞다.
     2020년 10월부터 새로 받거나 바꾼 번호는 뒷자리가 임의 번호라 검증번호가 맞지 않을 수 있다. */
  function rrn(v, now = new Date()) {
    const s = String(v ?? '').replace(/[\s-]/g, ''), bad = msg => ({ ok: false, msg });
    if (!/^\d{13}$/.test(s)) return bad('숫자 13자리를 넣어 주세요');
    const g = +s[6], y = (g === 9 || g === 0 ? 1800 : [1, 2, 5, 6].includes(g) ? 1900 : 2000) + +s.slice(0, 2), m = +s.slice(2, 4), d = +s.slice(4, 6), at = new Date(y, m - 1, d);
    if (at.getMonth() !== m - 1 || at.getDate() !== d || at > now) return bad('앞자리 생년월일이나 뒷자리 첫 숫자가 잘못되었습니다');
    const birth = `${y}-${s.slice(2, 4)}-${s.slice(4, 6)}`, alien = g >= 5 && g <= 8, sum = [...'234567892345'].reduce((t, w, i) => t + w * s[i], 0), sure = ((alien ? 13 : 11) - sum % 11) % 10 === +s[12];
    return { ok: true, sure, birth, text: `${s.slice(0, 6)}-${s.slice(6)}`, msg: sure ? `${alien ? '외국인등록번호' : '주민등록번호'} 규칙에 맞습니다. 본인인지는 신분증으로 확인하세요` : '마지막 검증번호가 맞지 않습니다. 잘못 넣었거나, 2020년 10월 이후에 새로 받은 번호일 수 있으니 신분증과 대조하세요' };
  }
  const party = (label, p, seal = '(서명 또는 인)', idName = '생년월일') => {
    const g = p.agent || {}, sign = x => ` <span class="seal">${x}</span>`, mine = deputy(p) ? '' : sign(corp(p) ? '(법인 인감)' : seal);
    const rows = [`<th>${corp(p) ? '본점 소재지' : '주소'}</th><td colspan="5">${t(p.addr)}</td>`,
      ...(corp(p) ? [`<th>법인등록번호</th><td>${t(p.corp)}</td><th>전화</th><td>${t(p.phone)}</td><th>법인명</th><td>${t(p.name)}</td>`, `<th>사업자번호</th><td colspan="3">${t(p.biz)}</td><th>대표자</th><td>${t(p.ceo)}${mine}</td>`]
        : [`<th>${idName}</th><td style="width:21%;white-space:nowrap">${t(p.birth)}</td><th>전화</th><td style="width:19%">${t(p.phone)}</td><th>성명</th><td>${t(p.name)}${mine}</td>`]),
      ...(deputy(p) ? [`<th>대리인 주소</th><td colspan="3">${t(g.addr)}</td><th>관계</th><td>${t(g.rel)}</td>`, `<th>${idName}</th><td>${t(g.birth)}</td><th>전화</th><td>${t(g.phone)}</td><th>대리인</th><td>${t(g.name)}${sign('(서명 또는 인)')}</td>`] : [])];
    return `<table class="p">${rows.map((r, i) => `<tr>${i ? '' : `<th rowspan="${rows.length}">${label}</th>`}${r}</tr>`).join('')}</table>`;
  };
  // 모든 서식의 맨 아래에 들어가는 글
  const RIGHTS = '<p class="rights">모든 양식의 제작 권한은 주식회사 세븐텔비즈에 있으며, 프로그램 사용자의 중개업무 외에는 허락 없이 복제, 수정, 배포, 판매할 수 없습니다.</p>';
  const agent = (o, both) => `<table class="p"><tr><th rowspan="${both ? 4 : 3}">개업공인<br>중개사</th><th>사무소 소재지</th><td colspan="3">${t(o.addr)}</td></tr><tr><th>사무소 명칭</th><td>${t(o.name)}</td><th>등록번호</th><td>${t(o.reg)}</td></tr><tr><th>대표자</th><td>${t(o.owner)} <span class="seal">(서명 및 날인)</span></td><th>전화</th><td>${t(o.tel)}</td></tr>${both ? `<tr><th>소속공인중개사</th><td colspan="3">${t(o.sub)} <span class="seal">(서명 및 날인)</span></td></tr>` : ''}</table>`;
  const property = p => `<table class="prop">${row(['소재지', t(full(p)), 5])}<tr><th>토지</th><td>지목 ${t(p.jimok)}</td><th>면적</th><td>${t(p.land)}㎡</td><th>대지권</th><td>${t(p.right)}</td></tr><tr><th>건물</th><td>구조 ${t(p.struct)}</td><th>면적</th><td>${t(p.area)}㎡</td><th>용도</th><td>${t(p.use || p.type)}</td></tr></table>`;

  // 영수증에 저절로 들어갈 값. 명목마다 계약의 금액과 날짜를 가져온다
  const PAID = { 계약금: ['down', 'date'], 중도금: ['mid', 'midDate'], 잔금: ['rest', 'restDate'], 월세: ['rent', ''], 중개보수: ['brokerFee', 'restDate'] };
  // 영수인: 매매는 매도인, 전세와 월세는 임대인. 법인은 생년월일 대신 법인등록번호를 쓴다
  const taker = c => { const a = side(c, 0); return { toName: names(c, 0), toCeo: corp(a) ? a.ceo || '' : '', toBirth: (corp(a) ? a.corp : a.birth) || '', toPhone: a.phone || '', toAddr: a.addr || '' }; };
  const paid = (c, what) => ({ amount: String(n(c[PAID[what][0]]) || ''), date: c[PAID[what][1]] || '', from: names(c, 1), memo: '', ...taker(c) });
  function receipt(c, p, o, r = {}) {
    const [A] = sides(c), what = r.what || '계약금', fee = what === '중개보수', old = paid(c, what), val = r.amount ?? old.amount; r = { ...old, ...r };
    const one = () => `<section class="half"><h1>영 수 증</h1><p class="to">${t(r.from)} 귀하</p><p class="big">${won(val)}</p><table>${row(['명목', `${esc(c.trade)} 계약의 ${esc(what)}`])}${row(['부동산의 표시', t(r.place || full(p))])}${r.memo ? row(['비고', t(r.memo)]) : ''}</table><p>위 금액을 정히 영수합니다.</p><p class="date">${day(r.date)}</p>${fee ? agent(o) : party(`영수인<br>(${A})`, { ...side(c, 0), name: r.toName, ceo: r.toCeo, birth: r.toBirth, corp: r.toBirth, phone: r.toPhone, addr: r.toAddr })}</section>`;
    return one() + '<hr class="cut">' + one() + RIGHTS;
  }
  function privacy(who, o) {
    const agree = x => `<p class="agree">${x} &nbsp; ☐ 동의함 &nbsp;&nbsp; ☐ 동의하지 않음</p>`;
    return `<h1>개인정보 수집·이용 동의서</h1><p>${t(o.name)}(이하 ‘사무소’)는 부동산 중개를 위해 아래와 같이 개인정보를 수집·이용합니다. 내용을 읽고 동의 여부를 표시해 주세요.</p>
<h2>1. 수집·이용 (필수)</h2><table>${row(['목적', '중개 상담과 중개계약, 거래계약서와 중개대상물 확인·설명서의 작성과 교부, 계약 이행 연락'])}${row(['항목', '성명, 생년월일, 주소, 전화번호, 거래 조건과 계약 내용'])}${row(['보유 기간', '거래계약서 5년, 확인·설명서 3년. 계약하지 않은 상담 정보는 상담이 끝난 날부터 1년'])}</table><p>동의를 거부할 수 있습니다. 거부하면 중개 상담과 계약서 작성이 어려울 수 있습니다.</p>${agree('위 개인정보의 수집·이용에')}
<h2>2. 제3자 제공 (필수)</h2><table>${row(['받는 자', '거래 상대방, 공동중개에 참여한 개업공인중개사'])}${row(['목적', '거래계약의 체결과 이행'])}${row(['항목', '성명, 생년월일, 주소, 전화번호, 계약 내용'])}${row(['보유 기간', '계약 이행이 끝날 때까지. 법령에서 정한 기간이 있으면 그 기간'])}</table><p>동의를 거부할 수 있습니다. 거부하면 계약 체결이 어려울 수 있습니다.</p>${agree('위 제3자 제공에')}
<h2>3. 새 매물 안내 (선택)</h2><table>${row(['목적', '조건에 맞는 매물 소개와 안내 문자·전화'])}${row(['항목', '성명, 전화번호, 희망 조건'])}${row(['보유 기간', '동의한 날부터 1년 또는 동의를 거둘 때까지'])}</table><p>동의하지 않아도 중개를 받을 수 있습니다.</p>${agree('위 안내를 받는 것에')}
${o.hosted ? '<p class="note"><b>처리위탁 안내:</b> 사무소는 세븐매물관리프로그램을 제공하는 주식회사 세븐텔비즈에 위 개인정보의 보관과 프로그램 지원 업무를 맡깁니다.</p>' : ''}<p class="note">부동산 거래신고처럼 법령에 따라 처리하는 정보는 그 법령에서 정한 범위에서만 씁니다.</p><p class="date">${day(new Date().toLocaleDateString('sv'))}</p><table class="p">${row(['성명', `${t(corp(who) ? who.ceo : who.name)}${corp(who) ? ` (${t(who.name)} 대표자)` : ''} <span class="seal">(서명 또는 인)</span>`], ['생년월일', t(who.birth)])}${row(['전화', t(who.phone)], ['사무소', `${t(o.name)} ${t(o.tel)}`])}</table>${RIGHTS}`;
  }
  // 동의서를 받을 사람: 계약 당사자와 대리인
  const persons = c => parties(c).flatMap(({ p }) => (deputy(p) ? [p, p.agent || {}] : [p]));
  // 위임장. i: 0 매도인·임대인, 1 매수인·임차인. 돈은 위임인 계좌로만 받는 것을 기본으로 둔다
  const powers = (c, i) => [`위 부동산의 ${c.trade === '매매' ? (i ? '매수' : '매도') : (i ? '임차' : '임대')} 계약 체결과 계약서의 작성, 서명 및 날인`, i ? '계약금, 중도금, 잔금의 지급' : '계약금, 중도금, 잔금의 수령 확인 (대금은 위임인 명의의 계좌로만 받는다)', '계약의 이행에 필요한 서류의 제출과 수령'].map((x, k) => `${k + 1}. ${x}`).join('\n');
  function proxy(c, p, i) {
    const P = side(c, i), g = P.agent || {}, papers = corp(P) ? ['위임인의 법인인감증명서 1통', '법인등기사항증명서 1통', '사업자등록증 사본 1통', '수임인의 신분증 사본 1통'] : ['위임인의 인감증명서 1통', '수임인의 신분증 사본 1통'];
    return `<div class="proxy"><h1>위 임 장</h1><h2>1. 부동산의 표시</h2>${property(p)}<h2>2. 위임인 (${sides(c)[i]})</h2>${party('위임인', { ...P, by: '본인' }, '(인감 날인)')}<h2>3. 수임인 (대리인)</h2><table class="p"><tr><th>성명</th><td>${t(g.name)}</td><th>생년월일</th><td>${t(g.birth)}</td></tr><tr><th>주소</th><td colspan="3">${t(g.addr)}</td></tr><tr><th>전화</th><td>${t(g.phone)}</td><th>위임인과의 관계</th><td>${t(g.rel)}</td></tr></table><h2>4. 위임하는 내용</h2><div class="memo">${t(g.power || powers(c, i))}</div><p>위임인은 위 수임인을 대리인으로 정하고, 위 부동산에 관한 위 권한을 위임합니다. 여기에 적지 않은 권한은 위임하지 않습니다.</p><p class="date">${day(g.date || c.date)}</p><p class="big">위임인 ${t(corp(P) ? `${P.name || ''} 대표자 ${P.ceo || ''}` : P.name)} (인)</p><h2>붙이는 서류</h2><p>${papers.map((x, k) => `${k + 1}. ${x}`).join('<br>')}</p>${RIGHTS}</div>`;
  }
  return { rrn, parties, names, party, agent, proxy, powers, persons, corp, deputy, han, amount, won, PAID, paid, n, kind, sides, full, day, receipt, privacy };
})();
