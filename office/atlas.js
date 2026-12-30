/* 지도 보기 (PC와 휴대폰이 함께 쓴다). 지도는 관리자 서버의 ?pins 화면을 창 안에 띄운 것이고,
   로그인한 이 프로그램이 자기 업소의 물건만 넘긴다. 그래서 로그인하지 않으면 볼 수 없고 업소마다 따로 나온다.
   지도 화면에는 번호표에 쓰는 금액과 위치만 보내고 의뢰인, 전화, 메모는 보내지 않는다. */
globalThis.Atlas = (() => {
  const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0, py = p => (num(p.area) ? num(p.area) / 3.305785 : 0);
  const won = v => { const m = Math.round(num(v) / 10000); return m >= 10000 ? `${+(m / 10000).toFixed(2)}억` : m ? m.toLocaleString('ko-KR') + '만' : '0'; };
  // 번호표에 쓰는 짧은 금액. 예: 매매 18.5억, 월세 5,000만/300만
  const tag = p => (p.trade === '월세' ? `월 ${won(p.price)}/${won(p.rent)}` : num(p.price) ? `${p.trade === '전세' ? '전' : '매'} ${won(p.price)}` : p.trade || '금액 없음');
  const first = () => ({ q: '', type: '', trade: '', state: '', fav: '', lo: '', hi: '', pl: '', ph: '' });
  let f = first(), X = null; // f: 고른 조건. 메뉴를 옮겨 다녀도 남는다

  // 금액은 만원으로 견준다. 월세는 다달이 내는 금액이 기준이다
  function match(p, c, me) {
    const m = num(p.trade === '월세' ? p.rent : p.price) / 10000, a = py(p), q = c.q.trim().toLowerCase();
    return (c.state ? p.state === c.state : p.state !== '광고종료') && (!c.type || p.type === c.type) && (!c.trade || p.trade === c.trade) && Paper.picked(p, c.fav, me)
      && (!c.trade || ((!num(c.lo) || m >= num(c.lo)) && (!num(c.hi) || (m > 0 && m <= num(c.hi))))) && (!num(c.pl) || a >= num(c.pl)) && (!num(c.ph) || (a > 0 && a <= num(c.ph)))
      && (!q || [p.addr, p.road, p.name, p.dong, p.ho, p.title, p.naver, p.map?.no, ...Paper.favs(p).map(x => x.n)].join(' ').toLowerCase().includes(q));
  }

  /* o: src 지도 화면 주소, props() 물건들, home 우리 사무소 주소, me 내 코드, types, states, full, price, esc, pic(p) 사진 그림, look() 사진 불러오기,
     open(p) 물건 보기, fav(p) 즐겨찾기 묻기(끝나면 다시 그린다), live 데모가 아닌지, small 휴대폰인지, extra 덧붙일 단추 */
  function open(el, o) {
    if (X?.el === el && el.querySelector('.atlas')) { X.o = o; return refresh(); }
    if (X) removeEventListener('message', X.hear);
    const { esc } = o, opt = (l, v, none) => `<option value="">${none}</option>${l.map(x => `<option${x === v ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
    const x = X = { el, o, box: null, only: null, ready: false, bad: '', many: 60, spot: X?.spot || new Map(), fit: true, sent: '' };
    el.innerHTML = `<form class="abar${o.small ? ' shut' : ''}"><label>찾기<input type="search" name="q" value="${esc(f.q)}" placeholder="주소, 건물 이름, 별칭"></label>${o.small ? '<button type="button" data-cond aria-expanded="false">조건 고르기</button>' : ''}<label>종류<select name="type">${opt(o.types, f.type, '모든 종류')}</select></label><label>거래<select name="trade">${opt(['매매', '전세', '월세'], f.trade, '모든 거래')}</select></label><label>즐겨찾기<select name="fav"></select></label><label>상태<select name="state">${opt(o.states, f.state, '광고종료 빼고 모두')}</select></label><fieldset class="two3" data-won><legend></legend><input name="lo" inputmode="numeric" value="${esc(f.lo)}" placeholder="최소" aria-label="최소 금액, 만원"><span>~</span><input name="hi" inputmode="numeric" value="${esc(f.hi)}" placeholder="최대" aria-label="최대 금액, 만원"></fieldset><fieldset class="two3"><legend>면적 (평)</legend><input name="pl" inputmode="decimal" value="${esc(f.pl)}" placeholder="최소" aria-label="최소 면적, 평"><span>~</span><input name="ph" inputmode="decimal" value="${esc(f.ph)}" placeholder="최대" aria-label="최대 면적, 평"></fieldset><button type="button" data-clear>조건 지우기</button>${o.extra || ''}</form>
<div class="atlas"><div class="amap">${o.live ? `<iframe src="${esc(o.src)}" title="매물 지도"></iframe>` : ''}<p class="anote" role="status">${o.live ? '지도를 여는 중입니다.' : '데모에서는 지도를 보여 드리지 않습니다. 조건과 목록은 그대로 쓸 수 있습니다.'}</p></div><section class="aside" aria-label="매물 목록"><div class="ahead"></div><ul class="alist"></ul></section></div>`;
    if (!o.live) x.bad = 'demo'; else setTimeout(() => { if (X === x && !x.ready && !x.bad) fail('지도를 열지 못했습니다. 인터넷을 확인하고 이 메뉴를 다시 눌러 주세요.'); }, 15000);
    x.hear = e => { const w = x.el.querySelector('.amap iframe')?.contentWindow; if (w && e.source === w && e.data?.seven === 'pins') hear(e.data); };
    addEventListener('message', x.hear);
    const form = el.querySelector('form'); form.onsubmit = e => e.preventDefault();
    form.oninput = e => { if (e.target.name in f) { f[e.target.name] = e.target.value; again(e.target.name === 'q'); } };
    const c = form.querySelector('[data-cond]'); if (c) c.onclick = () => { const shut = form.classList.toggle('shut'); c.setAttribute('aria-expanded', !shut); cond(); };
    form.querySelector('[data-clear]').onclick = () => { f = first(); for (const k of Object.keys(f)) form.elements[k].value = ''; again(); };
    el.querySelector('.aside').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; const p = x.o.props().find(p => p.id === b.closest('li')?.dataset.id);
      if ('all' in b.dataset) { x.only = null; return draw(); } if ('more' in b.dataset) { x.many += 60; return draw(); }
      if (!p) return; if ('fav' in b.dataset) return void x.o.fav(p); if ('go' in b.dataset) { x.el.querySelector('.amap').scrollIntoView({ block: 'nearest' }); return tell({ go: key(p) }); } x.o.open(p);
    };
    refresh();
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
    if (Array.isArray(d.pick)) { x.only = new Set(d.pick.map(String)); x.many = 60; draw(); x.el.querySelector('.alist').scrollTop = 0; return; }
    if (Array.isArray(d.box)) { x.box = d.box.map(Number); if (x.only && !hits().some(p => x.only.has(key(p)) && inside(at(p)))) x.only = null; x.many = 60; draw(); }
  }
  const hits = () => X.o.props().filter(p => match(p, f, X.o.me)), inside = s => !!s && !!X.box && s.x >= X.box[0] && s.x <= X.box[2] && s.y >= X.box[1] && s.y <= X.box[3];
  function send() {
    if (!X.ready || X.bad) return;
    const pins = hits().map(p => { const s = at(p), q = s === undefined ? asks(p) : []; return s || q.length ? { id: key(p), t: tag(p), k: p.trade, s: Paper.favs(p).length ? 1 : 0, ...(s ? { x: s.x, y: s.y } : { q }) } : null; }).filter(Boolean), sig = JSON.stringify(pins);
    if (sig === X.sent && !X.fit) return; X.sent = sig; tell({ pins, fit: X.fit }); X.fit = false;
  }
  let wait = 0; const again = slow => { clearTimeout(wait); X.only = null; X.many = 60; wait = setTimeout(() => { X.fit = true; refresh(); }, slow ? 300 : 0); };
  function refresh() {
    if (!X?.el.isConnected || !X.el.querySelector('.atlas')) return;
    const form = X.el.querySelector('form'), w = form.querySelector('[data-won]'); form.elements.fav.innerHTML = Paper.favOpts(X.o.props(), X.o.me, f.fav, X.o.esc);
    w.disabled = !f.trade; w.firstElementChild.textContent = f.trade === '월세' ? '월세 (만원)' : f.trade ? `${f.trade}금액 (만원)`.replace('전세금액', '보증금') : '금액 (거래를 고르세요)';
    cond(); send(); draw();
  }
  // 휴대폰은 조건을 접어 두고, 몇 가지를 골랐는지 단추에 적는다
  function cond() { const c = X.el.querySelector('[data-cond]'), n = Object.entries(f).filter(([k, v]) => k !== 'q' && v).length; if (c) c.textContent = c.getAttribute('aria-expanded') === 'true' ? '조건 접기' : `조건 고르기${n ? ` (${n}가지 적용 중)` : ''}`; }
  function draw() {
    if (!X?.el.isConnected) return; const { o } = X, { esc } = o, all = hits(), on = X.ready && !X.bad, lost = on ? all.filter(p => { const s = at(p); return s === 0 || (s === undefined && !asks(p).length); }) : [];
    const l = X.only ? all.filter(p => X.only.has(key(p))) : on ? [...all.filter(p => inside(at(p))), ...lost] : all;
    X.el.querySelector('.ahead').innerHTML = X.only ? `<b>고른 자리의 매물 ${l.length}건</b><button type="button" data-all>지도 안 매물 모두 보기</button>` : `<b>${on ? '지도 안 매물' : '매물'} ${(l.length - lost.length).toLocaleString()}건</b>${on ? `<small>조건에 맞는 매물 ${all.length.toLocaleString()}건${lost.length ? `, 위치를 찾지 못한 매물 ${lost.length}건은 맨 아래` : ''}</small>` : ''}`;
    X.el.querySelector('.alist').innerHTML = l.slice(0, X.many).map(p => { const s = Paper.favs(p), mine = !!p[Paper.favKey(o.me)]?.n; return `<li data-id="${esc(p.id)}"><button type="button" class="acard"><span class="apic">${o.pic(p) || '사진 없음'}</span><span><b>${esc([p.trade, o.price(p)].filter(Boolean).join(' '))}</b><span>${esc(o.full(p))}</span><small>${esc([p.type, p.floor && `${p.floor}층`, py(p) && `${py(p).toFixed(1)}평`, p.state].filter(Boolean).join(' · '))}</small>${s.length ? `<small class="stars">${s.map(v => `★ ${esc(v.n)} (${esc(v.by)})`).join('<br>')}</small>` : ''}</span></button><span class="aact"><button type="button" data-fav class="star" aria-pressed="${mine}" aria-label="즐겨찾기">${mine ? '★' : '☆'}</button>${on && at(p) ? '<button type="button" data-go>위치</button>' : ''}</span></li>`; }).join('') + (l.length > X.many ? '<li class="amore"><button type="button" data-more>더 보기</button></li>' : '') || `<li class="amore">${all.length ? '지도를 움직이거나 줄이면 매물이 보입니다.' : '조건에 맞는 매물이 없습니다.'}</li>`;
    o.look?.();
  }
  return { open, refresh: () => { if (X) refresh(); }, match, tag };
})();
