/* 지도 보기 (PC와 휴대폰이 함께 쓴다). 지도는 관리자 서버의 ?pins 화면을 창 안에 띄운 것이고,
   로그인한 이 프로그램이 자기 업소의 물건만 넘긴다. 그래서 로그인하지 않으면 볼 수 없고 업소마다 따로 나온다.
   지도 화면에는 번호표에 쓰는 금액과 위치만 보내고 의뢰인, 전화, 메모는 보내지 않는다. */
globalThis.Atlas = (() => {
  const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0, py = p => (num(p.area) ? num(p.area) / 3.305785 : 0);
  const won = v => { const m = Math.round(num(v) / 10000); return m >= 10000 ? `${+(m / 10000).toFixed(2)}억` : m ? m.toLocaleString('ko-KR') + '만' : '0'; };
  // 번호표에 쓰는 짧은 금액. 예: 매매 18.5억, 월세 5,000만/300만
  const tag = p => (p.trade === '월세' ? `월 ${won(p.price)}/${won(p.rent)}` : num(p.price) ? `${p.trade === '전세' ? '전' : '매'} ${won(p.price)}` : p.trade || '금액 없음');
  const first = () => ({ q: '', type: '', trade: '', state: '', fav: '', lo: '', hi: '', pl: '', ph: '' });
  let f = first(), X = null, full = false, brief = false, sel = new Set(); // sel: 고른 매물(고른 차례대로), f: 고른 조건, full: 전체 보기, brief: 브리핑 모드. 메뉴를 옮겨 다녀도 남는다
  // 종류마다 다른 색. 모두 흰 글씨가 또렷하게 보이는 진한 색이다
  const COLOR = { 아파트: '#0b3b8c', 주상복합: '#9c1f86', 오피스텔: '#b34700', 분양권: '#c42a63', '재건축/재개발': '#5d4037', '빌라/연립': '#4f6600', '단독/다가구': '#00687f', 원룸: '#6f4bd1', 상가주택: '#8c1d18', 상가: '#d3202b', 사무실: '#1a63e0', 지식산업센터: '#007a6a', '공장/창고': '#8a5a00', 건물: '#5a1a96', 토지: '#27791f', 기타: '#56606b' };
  const color = p => (Object.hasOwn(COLOR, p.type || '') ? COLOR[p.type] : COLOR.기타), end = p => ({ 계약중: '계약중', 거래완료: '계약완료' })[p.state] || '';

  // 물건 종류의 색은 지도, 물건관리, 계약관리가 함께 쓴다. data-tone에 종류를 적으면 --k에 그 색이 들어간다
  if (globalThis.CSSStyleSheet?.prototype.replaceSync) { const s = new CSSStyleSheet(); s.replaceSync(Object.entries(COLOR).map(([k, c]) => `[data-tone="${k}"]{--k:${c}}`).join('')); document.adoptedStyleSheets = [...document.adoptedStyleSheets, s]; }
  // 전용면적 구간. 목록에 보이는 것처럼 반올림한 평수로 나눈다. 가장 넓은 물건의 구간까지 만들고, 100평부터는 물건이 있는 구간만 넣는다
  const pyOf = p => Math.round(py(p)), band = p => { const n = pyOf(p); return !n ? '' : n <= 20 ? '10' : String(Math.floor(n / 10) * 10); }, bandName = b => (b === '10' ? '20평 이하' : `${Number(b).toLocaleString('ko-KR')}평대`);
  function bandOpts(props, now) {
    const has = new Set(props.map(band)), top = Math.max(10, ...[...has].map(Number)), l = []; for (let b = 10; b <= top; b += 10) if (b < 100 || has.has(String(b)) || now === String(b)) l.push(String(b)); if (now && !l.includes(now)) l.push(now);
    return `<option value="">모든 전용평</option>${l.map(b => `<option value="${b}"${b === now ? ' selected' : ''}>${bandName(b)}</option>`).join('')}`;
  }

  const MANY = 100, kind = p => (Object.hasOwn(COLOR, p.type || '') ? p.type : '기타'); // f.type은 종류를 |로 이어 여럿 담을 수 있다

  // 금액은 만원으로 견준다. 월세는 다달이 내는 금액이 기준이다
  function match(p, c, me) {
    const m = num(p.trade === '월세' ? p.rent : p.price) / 10000, a = py(p), q = c.q.trim().toLowerCase();
    return (c.state ? p.state === c.state : p.state !== '광고종료') && (!c.type || c.type.split('|').some(t => t === p.type || (t === '기타' && kind(p) === '기타'))) && (!c.trade || p.trade === c.trade) && Paper.picked(p, c.fav, me)
      && (!c.trade || ((!num(c.lo) || m >= num(c.lo)) && (!num(c.hi) || (m > 0 && m <= num(c.hi))))) && (!num(c.pl) || a >= num(c.pl)) && (!num(c.ph) || (a > 0 && a <= num(c.ph)))
      && (!q || [p.addr, p.road, p.name, p.dong, p.ho, p.title, p.naver, p.map?.no, ...Paper.favs(p).map(x => x.n)].join(' ').toLowerCase().includes(q));
  }

  /* o: src 지도 화면 주소, props() 물건들, home 우리 사무소 주소, me 내 코드, types, states, full, price, esc, pic(p) 사진 그림, look() 사진 불러오기,
     open(p) 물건 보기, fav(p 또는 고른 물건들) 즐겨찾기 묻기(끝나면 다시 그린다), report(고른 물건들) 한꺼번에 보고서, mapOut(그림) 지도 출력, live 데모가 아닌지, small 휴대폰인지, photos(p) 브리핑 창의 사진들 */
  function open(el, o) {
    if (X?.el === el && el.querySelector('.atlas')) { X.o = o; return refresh(); }
    if (X) { removeEventListener('message', X.hear); removeEventListener('resize', X.fitH); X.ro?.disconnect(); if (X.o.me !== o.me) sel.clear(); }
    const { esc } = o, opt = (l, v, none) => `<option value="">${none}</option>${l.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
    const x = X = { el, o, box: null, only: null, ready: false, bad: '', many: 60, spot: X?.spot || new Map(), fit: true, sent: '' };
    el.innerHTML = `<div class="aroot"><div class="atop"><form class="abar${o.small ? ' shut' : ''}"><label>찾기<input type="search" name="q" value="${esc(f.q)}" placeholder="주소, 건물 이름, 별칭"></label><label>종류<select name="type"></select></label><label>거래<select name="trade">${opt(['매매', '전세', '월세'], f.trade, '모든 거래')}</select></label><label>즐겨찾기<select name="fav"></select></label><label>상태<select name="state">${opt(o.states, f.state, '광고종료 빼고 모두')}</select></label><fieldset class="two3" data-won><legend></legend><input name="lo" inputmode="numeric" value="${esc(f.lo)}" placeholder="최소" aria-label="최소 금액, 만원"><span>~</span><input name="hi" inputmode="numeric" value="${esc(f.hi)}" placeholder="최대" aria-label="최대 금액, 만원"></fieldset><fieldset class="two3"><legend>면적 (평)</legend><input name="pl" inputmode="decimal" value="${esc(f.pl)}" placeholder="최소" aria-label="최소 면적, 평"><span>~</span><input name="ph" inputmode="decimal" value="${esc(f.ph)}" placeholder="최대" aria-label="최대 면적, 평"></fieldset><button type="button" data-clear>조건 지우기</button><div class="abtns">${o.small ? '<button type="button" data-cond aria-expanded="false">조건</button>' : ''}<button type="button" data-side aria-pressed="false">목록</button><button type="button" data-brief aria-pressed="false">브리핑 모드</button><button type="button" data-full aria-pressed="false">전체 보기</button></div></form><div class="aline"><div class="akey" role="group" aria-label="물건종류로 고르기"></div><div class="apick" role="group" aria-label="선택한 매물" hidden><b role="status"></b><button type="button" class="main" data-rep>보고서</button><button type="button" data-star>즐겨찾기</button><button type="button" data-none>선택 해제</button></div><button type="button" class="aout" data-out>지도 출력</button></div></div>
<div class="atlas"><div class="amap">${o.live ? `<iframe src="${esc(o.src)}" title="매물 지도"></iframe>` : ''}<p class="anote" role="status">${o.live ? '지도를 여는 중입니다.' : '데모에서는 지도를 보여 드리지 않습니다. 조건과 목록은 그대로 쓸 수 있습니다.'}</p></div><section class="aside" aria-label="매물 목록"><div class="ahead"></div><ul class="alist"></ul></section></div></div>`;
    if (!o.live) x.bad = 'demo'; else setTimeout(() => { if (X === x && !x.ready && !x.bad) fail('지도를 열지 못했습니다. 인터넷을 확인하고 이 메뉴를 다시 눌러 주세요.'); }, 15000);
    x.hear = e => { const w = x.el.querySelector('.amap iframe')?.contentWindow; if (w && e.source === w && e.data?.seven === 'pins') hear(e.data); };
    addEventListener('message', x.hear);
    const form = el.querySelector('form'); form.onsubmit = e => e.preventDefault();
    form.oninput = e => { if (e.target.name in f) { f[e.target.name] = e.target.value; again(e.target.name === 'q'); } };
    form.querySelector('[data-full]').onclick = () => wide(!full); form.querySelector('[data-side]').onclick = () => side(!x.side);
    form.querySelector('[data-brief]').onclick = () => { brief = !brief; x.only = null; x.many = 60; mode(); refresh(); };
    const c = form.querySelector('[data-cond]'); if (c) c.onclick = () => { const shut = form.classList.toggle('shut'); c.setAttribute('aria-expanded', !shut); cond(); };
    form.querySelector('[data-clear]').onclick = () => { f = first(); for (const k of Object.keys(f)) form.elements[k].value = ''; again(); };
    const out = el.querySelector('[data-out]'); out.hidden = !o.live;
    out.onclick = async () => {
      if (!x.ready || x.bad) return o.say?.('지도가 열린 뒤에 눌러 주세요.'); if (out.disabled) return; out.disabled = true; o.say?.('지도를 그림으로 만드는 중입니다.');
      const b = await new Promise(ok => { x.shot = ok; setTimeout(ok, 15000, 0); tell({ shot: 1 }); }); x.shot = null; out.disabled = false; if (X !== x || !out.isConnected) return; if (!b) return o.say?.('지도를 그림으로 만들지 못했습니다. 인터넷을 확인하고 다시 눌러 주세요.'); o.say?.(''); o.mapOut(b);
    };
    // 색 안내를 누르면 그 종류만 보인다. 여럿을 함께 누를 수 있다
    el.querySelector('.akey').onclick = e => { const t = e.target.closest('button')?.dataset.t; if (!t) return; const s = new Set(f.type.split('|').filter(Boolean)); s.has(t) ? s.delete(t) : s.add(t); f.type = [...s].join('|'); again(); };
    el.querySelector('.apick').onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('none' in b.dataset) { sel.clear(); return chosen(); } const l = picks(); if (!l.length) return; if ('rep' in b.dataset) x.o.report(l); else x.o.fav(l); };
    el.querySelector('.aside').onchange = e => {
      const c = e.target; if (!c.matches('[data-pick],[data-every]')) return; const ids = 'pick' in c.dataset ? [c.closest('li').dataset.id] : x.shown.map(key); let over = false;
      for (const i of ids) if (!c.checked) sel.delete(i); else if (sel.size < MANY || sel.has(i)) sel.add(i); else over = true;
      chosen(); if (over) x.o.say?.(`한 번에 ${MANY}건까지 선택할 수 있습니다.`);
    };
    const fitH = () => { const a = el.querySelector('.atlas'); if (a && !full && !o.small) a.style.setProperty('--ah', `${Math.max(420, Math.floor(innerHeight - a.getBoundingClientRect().top - scrollY))}px`); if (a) oneLine(); }; x.fitH = fitH; addEventListener('resize', fitH);
    x.ro = new ResizeObserver(fitH); x.ro.observe(el.querySelector('.atop')); x.ro.observe(document.documentElement);
    el.querySelector('.aside').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const p = x.o.props().find(p => p.id === b.closest('li')?.dataset.id);
      if ('all' in b.dataset) { x.only = null; return draw(); } if ('more' in b.dataset) { x.many += 60; return draw(); }
      if (!p) return; if ('fav' in b.dataset) return void x.o.fav(p); if ('go' in b.dataset) { x.el.querySelector('.amap').scrollIntoView({ block: 'nearest' }); return tell({ go: key(p) }); } if (brief) return sheet(p); x.o.open(p);
    };
    mode(); refresh();
  }
  // 전체 보기: 조건 칸을 맨 위에 두고 지도를 화면에 꽉 채운다. 목록은 ‘목록’이나 말풍선을 누르면 나온다
  function wide(on) {
    full = on; X.side = false; mode(); const r = document.documentElement;
    if (on) r.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }
  function side(on) { X.side = on; mode(); }
  function mode() {
    const r = X.el.querySelector('.aroot'), b = (k, on, t) => { const e = r.querySelector(`[data-${k}]`); e.setAttribute('aria-pressed', on); if (t) e.textContent = t; };
    r.classList.toggle('full', full); r.classList.toggle('side', !!X.side); r.classList.toggle('brief', brief); b('full', full, full ? (X.o.small ? '닫기' : '전체 보기 닫기') : '전체 보기'); b('brief', brief); b('side', !!X.side, X.side ? '목록 닫기' : '목록 보기'); X.fitH();
  }
  // Esc나 휴대폰의 뒤로 단추로 전체 화면을 끝내면 함께 닫는다
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && full) { full = false; if (X?.el.querySelector('.aroot')) { X.side = false; mode(); } } });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && full && !document.querySelector('dialog[open]') && X?.el.querySelector('.aroot')) wide(false); });

  // 브리핑 모드에서 매물을 누르면 손님에게 보여도 되는 것만 큰 창에 보인다. 의뢰인, 전화, 메모, 별칭, 동·호수는 넣지 않는다
  const place = p => [p.addr, p.name].filter(Boolean).join(' ');
  function sheet(p) {
    const { esc } = X.o, m = p.map || {}, rows = [['위치', place(p)], ['종류', p.type], ['층', p.floor && `${p.floor}층`], ['전용면적', py(p) && `${num(p.area)}㎡ (${py(p).toFixed(1)}평)`], ['관리비', num(p.fee) && `${won(p.fee)}원`], ['방향', m.direction], ['주차', m.parking_count && `${m.parking_count}대`]].filter(([, v]) => v);
    const d = document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'abrief' }));
    d.innerHTML = `<h2>${esc([p.trade, X.o.price(p)].filter(Boolean).join(' '))}</h2><div class="abpics">${X.o.photos?.(p) || ''}</div><dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><button type="button" class="main">닫기</button>`;
    d.onclose = () => d.remove(); d.querySelector('.main').onclick = () => d.close(); d.showModal(); X.o.look?.(d);
  }
  /* 목록의 주소에서는 우리 사무소가 있는 시·도와 시·군·구를 뺀다. 다른 구의 매물은 구 이름을 남긴다.
     사무소 주소가 없으면 물건에 가장 많은 곳을 우리 지역으로 본다 */
  const AREA = /^(?:(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청북|충청남|전라북|전라남|경상북|경상남)(?:특별자치시|특별자치도|특별시|광역시|시|도)?\s+)?((?:\S+시\s+)?\S+[시군구])\s+(?=\S)/;
  function region() {
    const h = AREA.exec(`${String(X.o.home || '').trim()} `); if (h) return [h[1] || '', h[2]];
    const m = new Map(); for (const p of X.o.props()) { const a = AREA.exec(String(p.addr || '').trim()); if (a) { const k = `${a[1] || ''}|${a[2]}`; m.set(k, (m.get(k) || 0) + 1); } } return ([...m].sort((a, b) => b[1] - a[1])[0]?.[0] || '|').split('|');
  }
  const near = (s, [si, gu]) => { const t = String(s).trim(), a = AREA.exec(t); return !a ? t : a[2] === gu && (!a[1] || !si || a[1] === si) ? t.slice(a[0].length) : a[1] && a[1] === si ? t.slice(t.indexOf(a[2])) : t; };
  // 주소와 종류·층·평수는 한 줄로. 넘치면 글자를 줄이고, 그래도 넘치면 끝을 …로 줄인다
  function oneLine() {
    const l = [...X.el.querySelectorAll('.alist .one')]; l.forEach(e => { e.style.fontSize = ''; });
    const m = l.map(e => [e, e.clientWidth, e.scrollWidth, e.scrollWidth > e.clientWidth ? parseFloat(getComputedStyle(e).fontSize) : 0]); m.forEach(([e, w, s, z]) => { if (w && z) e.style.fontSize = `${Math.max(10, Math.floor(z * w / s * 9.8) / 10)}px`; });
  }
  const key = p => String(p.id), tell = d => X?.el.querySelector('.amap iframe')?.contentWindow?.postMessage({ seven: 'pins', ...d }, '*'); // 지도 화면은 sandbox라 받는 주소를 정할 수 없다
  function fail(t) { X.bad = t; const n = X.el.querySelector('.anote'); if (n) { n.hidden = false; n.textContent = t; } draw(); }
  // 소재지가 같으면 같은 자리다. 한 번 찾은 자리는 기억한다
  const asks = p => Paper.spot(p, X.o.home), at = p => { const l = asks(p); if (l[0]?.x) return l[0]; const k = l.map(q => q.addr).join('|'); return k ? X.spot.get(k) : 0; };
  function hear(d) {
    const x = X;
    if (d.error) return fail(d.error === 'auth' ? `네이버 지도에 이 프로그램의 주소가 아직 등록되지 않아 지도를 그리지 못했습니다. 프로그램 개발자가 네이버 클라우드에 ${new URL(x.o.src, location.href).origin} 을 한 번만 등록하면 모든 업소에서 나옵니다.` : '네이버 지도를 열지 못했습니다. 인터넷을 확인하고 이 메뉴를 다시 눌러 주세요.');
    if (d.ready) { x.ready = true; x.bad = ''; x.el.querySelector('.anote').hidden = true; x.sent = ''; return send(); }
    if (d.found) { const by = new Map(x.o.props().map(p => [key(p), p])); for (const [i, v] of Object.entries(d.found)) { const p = by.get(i); if (p) x.spot.set(asks(p).map(q => q.addr).join('|'), Array.isArray(v) ? { x: Number(v[0]), y: Number(v[1]) } : 0); } return draw(); }
    if ('shot' in d) return x.shot?.(d.shot instanceof ArrayBuffer ? new Blob([d.shot], { type: 'image/png' }) : 0);
    if (Array.isArray(d.pick)) { x.only = new Set(d.pick.map(String)); x.many = 60; if (full) side(true); draw(); x.el.querySelector('.alist').scrollTop = 0; return; }
    if (Array.isArray(d.box)) { x.box = d.box.map(Number); if (x.only && !hits().some(p => x.only.has(key(p)) && inside(at(p)))) x.only = null; x.many = 60; draw(); }
  }
  const hits = () => X.o.props().filter(p => !(brief && end(p)) && match(p, f, X.o.me)), inside = s => !!s && !!X.box && s.x >= X.box[0] && s.x <= X.box[2] && s.y >= X.box[1] && s.y <= X.box[3];
  function send() {
    if (!X.ready || X.bad) return;
    const pins = hits().map(p => { const s = at(p), q = s === undefined ? asks(p) : []; return s || q.length ? { id: key(p), t: (sel.has(key(p)) ? '✓ ' : '') + tag(p), k: p.trade, c: color(p), e: end(p), s: !brief && Paper.favs(p).length ? 1 : 0, ...(s ? { x: s.x, y: s.y } : { q }) } : null; }).filter(Boolean), sig = JSON.stringify(pins);
    if (sig === X.sent && !X.fit) return; X.sent = sig; tell({ pins, fit: X.fit }); X.fit = false;
  }
  let wait = 0; const again = slow => { clearTimeout(wait); X.only = null; X.many = 60; wait = setTimeout(() => { X.fit = true; refresh(); }, slow ? 300 : 0); };
  function refresh() {
    if (!X?.el.isConnected || !X.el.querySelector('.atlas')) return;
    const form = X.el.querySelector('form'), w = form.querySelector('[data-won]'); form.elements.fav.innerHTML = Paper.favOpts(X.o.props(), X.o.me, f.fav, X.o.esc);
    const ts = f.type.split('|').filter(Boolean), ty = form.elements.type; ty.innerHTML = `<option value="">모든 종류</option>${ts.length > 1 ? `<option value="${X.o.esc(f.type)}">${ts.length}가지 종류</option>` : ''}${X.o.types.map(t => `<option>${X.o.esc(t)}</option>`).join('')}`; ty.value = f.type;
    w.disabled = !f.trade; w.firstElementChild.textContent = f.trade === '월세' ? '월세 (만원)' : f.trade ? `${f.trade}금액 (만원)`.replace('전세금액', '보증금') : '금액 (거래 먼저)';
    cond(); send(); draw();
  }
  // 휴대폰은 조건을 접어 두고, 몇 가지를 골랐는지 단추에 적는다
  function cond() { const c = X.el.querySelector('[data-cond]'), n = Object.entries(f).filter(([k, v]) => k !== 'q' && v).length; if (c) c.textContent = c.getAttribute('aria-expanded') === 'true' ? '조건 접기' : n ? `조건 ${n}가지` : '조건'; }
  // 지운 물건은 선택에서도 뺀다. 브리핑 모드에서는 계약건을 넣지 않는다
  const picks = () => { const by = new Map(X.o.props().map(p => [key(p), p])); for (const i of sel) if (!by.has(i)) sel.delete(i); return [...sel].map(i => by.get(i)).filter(p => !(brief && end(p))); };
  function chosen(quiet) {
    const n = picks().length, b = X.el.querySelector('.apick'), ev = X.el.querySelector('[data-every]'); b.hidden = !n; b.querySelector('b').textContent = `${n}건 선택`; b.querySelector('[data-star]').hidden = brief;
    X.el.querySelectorAll('.alist [data-pick]').forEach(c => { c.checked = sel.has(c.closest('li').dataset.id); }); if (ev) { const k = X.shown.filter(p => sel.has(key(p))).length; ev.checked = !!k && k === X.shown.length; ev.indeterminate = !!k && k < X.shown.length; ev.disabled = !X.shown.length; } if (!quiet) send();
  }
  function draw() {
    if (!X?.el.isConnected) return; const { o } = X, { esc } = o, all = hits(), on = X.ready && !X.bad, lost = on ? all.filter(p => { const s = at(p); return s === 0 || (s === undefined && !asks(p).length); }) : [];
    const l = X.only ? all.filter(p => X.only.has(key(p))) : on ? [...all.filter(p => inside(at(p))), ...lost] : all;
    const area = region(); X.shown = l; X.el.querySelector('.ahead').innerHTML = '<label class="apk"><input type="checkbox" data-every><span>모두 선택</span></label>' + (X.only ? `<b>고른 매물</b><button type="button" data-all>지도 안 매물 모두 보기</button>` : `<b>${on ? '지도 안 매물' : '매물'} ${(l.length - lost.length).toLocaleString()}건</b>${on ? `<small>조건에 맞는 매물 ${all.length.toLocaleString()}건${lost.length ? `, 위치를 찾지 못한 매물 ${lost.length}건은 맨 아래` : ''}</small>` : ''}`);
    X.el.querySelector('.alist').innerHTML = l.slice(0, X.many).map(p => { const s = Paper.favs(p), mine = !!p[Paper.favKey(o.me)]?.n; return `<li data-id="${esc(p.id)}"><button type="button" class="acard"><span class="apic">${o.pic(p) || '사진 없음'}</span><span><b class="one">${esc([p.trade, o.price(p)].filter(Boolean).join(' '))}</b><span class="one" title="${esc(brief ? place(p) : o.full(p))}">${esc(near(brief ? place(p) : o.full(p), area))}</span><small class="one"><i class="dot" data-c="${color(p)}"></i>${esc([p.type, p.floor && `${p.floor}층`, py(p) && `${py(p).toFixed(1)}평`, brief || end(p) || p.state === '광고중' ? '' : p.state].filter(Boolean).join(' · '))}</small>${end(p) ? `<strong class="aend">${end(p)}</strong>` : ''}${s.length && !brief ? `<small class="stars">${s.map(v => `★ ${esc(v.n)} (${esc(v.by)})`).join('<br>')}</small>` : ''}</span></button><span class="aact"><span class="ahalf"><label class="apk"><input type="checkbox" data-pick aria-label="${esc(tag(p))} 선택"></label>${brief ? '' : `<button type="button" data-fav class="star" aria-pressed="${mine}" aria-label="즐겨찾기">${mine ? '★' : '☆'}</button>`}</span>${on && at(p) ? '<button type="button" data-go>위치</button>' : ''}</span></li>`; }).join('') + (l.length > X.many ? '<li class="amore"><button type="button" data-more>더 보기</button></li>' : '') || `<li class="amore">${all.length ? '지도를 움직이거나 줄이면 매물이 보입니다.' : '조건에 맞는 매물이 없습니다.'}</li>`;
    const any = { ...f, type: '' }, picked = f.type.split('|').filter(Boolean), types = [...new Set([...picked.filter(t => Object.hasOwn(COLOR, t)), ...o.props().filter(p => !(brief && end(p)) && match(p, any, o.me)).map(kind)])].sort((a, b) => Object.keys(COLOR).indexOf(a) - Object.keys(COLOR).indexOf(b)), k = X.el.querySelector('.akey'); at0 = k.contains(document.activeElement) && document.activeElement.dataset.t; k.innerHTML = types.map(t => `<button type="button" data-t="${esc(t)}" aria-pressed="${picked.includes(t)}"><i></i>${esc(t)}</button>`).join(''); if (at0) [...k.children].find(b => b.dataset.t === at0)?.focus({ preventScroll: true }); k.querySelectorAll('i').forEach((i, n) => { i.style.background = COLOR[types[n]]; });
    X.el.querySelectorAll('.alist .dot').forEach(i => { i.style.background = i.dataset.c; });
    chosen(true); oneLine(); o.look?.();
  }
  return { kind, band, bandOpts, COLOR, open, refresh: () => { if (X) refresh(); }, match, tag };
})();
