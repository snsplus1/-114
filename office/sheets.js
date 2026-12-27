/* 법정 서식과 계약서 양식 위에 값을 얹는다. 위치는 sheet/spec.js, 그림은 sheet/*.png.
   칸에 저절로 들어가는 값(base)은 계약 내용에서 만들고, 사용자가 고친 것만 { 칸: [값, 그때의 base] }로 저장한다.
   계약 내용이 바뀌어 base가 달라지면 고친 값 대신 새 값을 쓴다.
   금액, 날짜, 당사자, 특약처럼 계약 자료에 있는 것은 양식에서 고쳐도 계약 자료에 적는다(back). 그래야 둘이 어긋나지 않는다. */
globalThis.Sheets = (() => {
  const F = Forms, n = F.n, txt = v => String(v ?? '').trim(), won = v => (n(v) ? `${n(v).toLocaleString('ko-KR')}원` : '');
  const PAGES = { home: 4, shop: 3, land: 2, sale: 1, lease: 1 };
  const LABEL = { asked: '대상물건의 상태에 관한 자료요구 사항', addr: '소재지', landArea: '토지 면적', jimokDoc: '공부상 지목', jimokReal: '실제 이용 상태', area: '전용면적', share: '대지지분', built: '준공년도', useDoc: '건축물대장상 용도', useReal: '실제 용도', struct: '구조', quake: '내진설계 적용여부', quakeAb: '내진능력', illegalT: '위반내용', ownL: '소유권에 관한 사항(토지)', ownB: '소유권에 관한 사항(건축물)', lienL: '소유권 외의 권리사항(토지)', lienB: '소유권 외의 권리사항(건축물)', zone: '용도지역', dist: '용도지구', sect: '용도구역', facil: '도시·군계획시설', plan: '지구단위계획구역 등', limit: '그 밖의 이용제한 및 거래규제사항', bc: '건폐율 상한', vl: '용적률 상한', face: '방향', faceBase: '방향의 기준', docEtc: '그 밖의 자료', price: '금액', landPrice: '개별공시지가', housePrice: '건물(주택) 공시가격', real: '실제 권리관계 또는 공시되지 않은 물건의 권리 사항', etcF: '그 밖의 시설물', disT: '비선호시설의 종류와 위치', pay: '중개보수', cost: '실비', total: '중개보수와 실비의 계', payWhen: '지급시기', payCalc: '중개보수 산출내역', costCalc: '실비 산출내역', special: '특약사항', structUse: '구조·용도', part: '임대할 부분', partArea: '임대할 부분의 면적', aAddr: '매도(임대)인 주소', bAddr: '매수(임차)인 주소', aName: '매도(임대)인 성명', bName: '매수(임차)인 성명', agName: '매도(임대)인의 대리인', bgName: '매수(임차)인의 대리인', aTel: '매도(임대)인 전화', bTel: '매수(임차)인 전화', agAddr: '매도(임대)인 대리인의 주소', bgAddr: '매수(임차)인 대리인의 주소', oAddr: '개업공인중개사 사무소 소재지', oName: '개업공인중개사 사무소 명칭', pAddr: '공동중개 사무소 소재지', pName: '공동중개 사무소 명칭', feeEtc: '관리비의 그 밖의 비목', levyEtc: '그 밖의 부과 방식', parkEtc: '그 밖의 주차시설' };
  const ymd = (p, d, short) => { const m = /^(\d\d)(\d\d)-(\d\d)-(\d\d)$/.exec(d || ''); return m ? { [p + 'Y']: short ? m[2] : m[1] + m[2], [p + 'M']: String(+m[3]), [p + 'D']: String(+m[4]) } : {}; };
  const formOf = (c, p, what) => (what === 'contract' ? (c.trade === '매매' ? 'sale' : 'lease') : { 토지: 'land', 주거용: 'home', 비주거용: 'shop' }[F.kind(p)]);
  const name = x => (F.corp(x) ? [x.name, x.ceo && `대표자 ${x.ceo}`].filter(Boolean).join(' ') : x.name);
  const id = x => (F.corp(x) ? x.corp : x.birth);
  // 주민등록번호 칸: 앞자리만 찍고 뒷자리는 손으로 쓴다. 프로그램은 주민등록번호를 저장하지 않는다
  const front = d => { const m = /^\d\d(\d\d)-(\d\d)-(\d\d)$/.exec(d || ''); return m ? `${m[1]}${m[2]}${m[3]} -` : d; };

  // 계약과 물건, 사무소 정보에서 만든 값
  // ids: 이 화면에만 두는 주민등록번호 { 'a.rrn': 번호 }. 저장하는 자료에는 들어 있지 않다
  const full13 = (ids, path, birth) => ids?.[path + '.rrn'] || front(birth);
  // 양식에 칸이 없는 약정. 특약사항의 앞에 저절로 적는다. 양식에서 지우거나 고친 줄은 c.autoOff에 두고 다시 적지 않는다
  const autoLines = (c, p, lease, won, neat) => [...(lease ? ['임차인은 위 부동산에 존재하는 선순위 권리(근저당권, 임차권 등)로 인하여 경매 등이 실행될 경우 임차보증금의 전부 또는 일부를 반환받지 못할 수도 있음을 확인한다.', p.area && '임대할 부분의 면적은 공부상 전용면적이다.'] : []),
    c.trade === '월세' && ['별도', '포함'].includes(c.vat) && (c.vat === '별도' ? '차임의 부가가치세는 별도로 지급한다.' : '차임에는 부가가치세가 포함되어 있다.'), lease && n(c.fee) && `관리비는 월 ${won(c.fee)}으로 한다${txt(c.feeNote) ? `(${txt(c.feeNote)})` : ''}.`,
    n(c.brokerFee) && !neat && `중개보수는 각 ${won(c.brokerFee)}(부가가치세 ${c.brokerVat || '별도'})으로 한다.`, F.parties(c).some(x => F.deputy(x.p)) && '대리인이 서명한 당사자는 위임장과 인감증명서를 이 계약서에 첨부한다.'].filter(Boolean);
  function base(c, p, o, what, ids) {
    const form = formOf(c, p, what), a = c.a || {}, b = c.b || {}, v = {}; let auto = []; const set = x => { for (const [k, t] of Object.entries(x)) if (txt(t)) v[k] = txt(t); };
    set({ addr: F.full(p), area: p.area, landArea: p.land, jimokDoc: p.jimok, struct: p.struct, useDoc: p.use, share: p.right, oAddr: o.addr, oName: o.name, oReg: o.reg, oTel: o.tel, oOwner: o.owner, oSub: o.sub, ...ymd('date', c.date) });
    for (const [k, x] of [['a', a], ['b', b]]) {
      const g = F.deputy(x) ? x.agent || {} : null;
      set({ [k + 'Addr']: x.addr, [k + 'Birth']: what === 'contract' && !F.corp(x) ? full13(ids, k, x.birth) : id(x), [k + 'Tel']: x.phone, [k + 'Name']: name(x) });
      const more = (c[k + k] || []).length; if (more) v[k + 'Name'] = `${txt(x.name)} 외 ${more}명`.trim(); // 대표자와 나머지 이름은 별지에
      if (g && what === 'contract') set({ [k + 'gAddr']: g.addr, [k + 'gBirth']: full13(ids, k + '.agent', g.birth), [k + 'gName']: g.name });
      else if (g?.name) v[k + 'Name'] = `${v[k + 'Name'] || ''}\n대리인 ${g.name}`.trim();
    }
    const co = c.agents?.[0]; if (co) set({ pAddr: co.addr, pName: co.name, pReg: co.reg, pTel: co.tel, pOwner: co.owner, pSub: co.sub });
    if (what === 'contract') {
      const lease = form === 'lease', r = /([\d.,]+)\s*분의\s*([\d.,]+)/.exec(p.right || '') || (m => m && [0, m[2], m[1]])(/([\d.,]+)\s*\/\s*([\d.,]+)/.exec(p.right || '')) || [], H = x => (n(x) ? F.han(x) : '');
      const total = lease ? n(c.price) + n(c.rent) * 100 : n(c.price), worth = lease && total < 5e7 ? n(c.price) + n(c.rent) * 70 : total, rate = worth ? Math.round(n(c.brokerFee) / worth * 1e6) / 1e4 : 0, neat = rate && Math.round(worth * rate / 100) === n(c.brokerFee) && Math.round(rate * 100) === rate * 100;
      set({ rightA: r[1], rightB: r[2], structUse: [p.struct, p.use || p.type].filter(Boolean).join(' / '), price: H(c.price), priceN: n(c.price) ? n(c.price).toLocaleString('ko-KR') : '', down: H(c.down), mid: H(c.mid), rest: H(c.rest), ...ymd('mid', n(c.mid) ? c.midDate : ''), ...ymd('rest', c.restDate), ...ymd('start', c.start || (lease ? '' : c.restDate)), ...ymd('end', c.end), ...ymd('give', c.date, true), rate: neat ? rate : '' });
      if (lease) set({ [c.trade === '월세' ? 'lease.m' : 'lease.j']: 1, ...(c.trade === '월세' ? { rent: H(c.rent), rentDay: c.rentDay } : {}), part: p.ho && `${p.ho}호`.replace('호호', '호'), partArea: p.area });
      // 양식에 칸이 없는 약정은 특약사항에 적는다
      auto = autoLines(c, p, lease, won, neat); v.special = [...auto.filter(x => !c.autoOff?.includes(x)), txt(c.special)].filter(Boolean).join('\n');
    } else {
      const T = p.type, old = c.check || {}, L = form === 'land' ? 'L' : 'B';
      set({ [c.trade === '매매' ? 'deal.sale' : 'deal.rent']: 1, price: c.trade === '매매' ? won(c.price) : `보증금 ${won(c.price) || '0원'}${c.trade === '월세' ? ` / 월세 ${won(c.rent)}` : ''}`, pay: n(c.brokerFee) ? `${won(c.brokerFee)} (부가가치세 ${c.brokerVat || '별도'})` : '', feeT: n(c.fee || p.fee) ? n(c.fee || p.fee).toLocaleString('ko-KR') : '' });
      if (form === 'home') set({ [{ '단독/다가구': 'kind.single', 상가주택: 'kind.single', 아파트: 'kind.multi', 주상복합: 'kind.multi', '빌라/연립': 'kind.multi', 오피스텔: 'kind.offi' }[T] || 'none']: 1 });
      if (form === 'shop') set({ [{ 사무실: 'biz.off', 상가: 'biz.shop', '공장/창고': 'biz.fac' }[T] || 'none']: 1 }); delete v.none;
      // 예전 작성본에 적어 둔 값
      set({ landArea: old.landArea, jimokDoc: txt(old.jimok).replace(/^공부상\s*/, ''), share: old.share, built: old.built, useDoc: txt(old.useOf).replace(/^건축물대장:\s*/, ''), struct: old.structOf, face: old.face, illegalT: old.illegal, ['own' + L]: old.owner, ['lien' + L]: old.liens, zone: old.zone, plan: old.plan, limit: old.limit, landPrice: old.landPrice, housePrice: old.housePrice, real: old.real, etcF: old.etc, payCalc: old.payNote, cost: old.cost, asked: old.asked, disT: old.dislike });
      if (!co) for (const [k, x] of Object.entries(c.deed || {})) if (/^p[A-Z][a-z]+$/.test(k)) set({ [k]: x[0] }); // 계약서에 적은 공동중개 사무소
    }
    return { form, v, auto };
  }
  const DATES = { mid: 'midDate', rest: 'restDate', start: 'start', end: 'end', date: 'date' }, MONEY = { price: '총액', down: '계약금', mid: '중도금', rest: '잔금', rent: '월세' };
  // 생년월일이나 주민등록번호로 적은 글 → { birth, rrn }. 번호는 저장하지 않고 화면에만 둔다
  function birthOf(x) {
    const d = x.replace(/[\s-]/g, ''), iso = (y, m, d) => { const t = new Date(y, m - 1, d); return t.getMonth() === m - 1 && t.getDate() === +d && t <= new Date() ? `${y}-${String(m).padStart(2, 0)}-${String(d).padStart(2, 0)}` : ''; };
    if (/^\d{13}$/.test(d)) { const r = F.rrn(d); return r.ok ? { birth: r.birth, rrn: r.text, note: r.sure ? '' : r.msg } : { error: `주민등록번호를 확인해 주세요. ${r.msg}` }; }
    let m = /^(\d{4})\D*(\d{1,2})\D+(\d{1,2})\D*$/.exec(x) || /^(\d{4})(\d\d)(\d\d)$/.exec(d), y = m && +m[1];
    if (!m && (m = /^(\d\d)(\d\d)(\d\d)([1-8]?)[*\d]{0,6}$/.exec(d))) y = +m[1] + (m[4] ? (/[1256]/.test(m[4]) ? 1900 : 2000) : +m[1] > new Date().getFullYear() % 100 ? 1900 : 2000);
    const birth = m && iso(y, +m[2], +m[3]); return birth ? { birth } : { error: '생년월일은 700101이나 1970-01-01처럼 적어 주세요' };
  }
  /* 양식에서 고친 값을 계약 자료에 적는다. true: 적었다, false: 자료에 없는 칸이라 양식에만 저장한다, { error }: 읽지 못했다, { note }: 적었고 알릴 것이 있다 */
  function back(c, k, x, { what, auto = [], ids = {} }) {
    const deed = what === 'contract'; let m;
    if (deed && (k in MONEY || k === 'priceN')) {
      const f = k === 'priceN' ? 'price' : k, a = F.amount(x), sum = () => n(c.down) + n(c.mid) + n(c.rest); if (a === null) return { error: '금액은 1억 2천만이나 120000000처럼 적어 주세요' };
      if (f === 'rent') { if (c.trade !== '월세') return { error: '먼저 양식의 월세에 표시해 주세요' }; c.rent = a || ''; return true; }
      const fit = sum() === n(c.price); c[f] = a || '';
      if (fit && f !== 'rest') { const r = n(c.price) - n(c.down) - n(c.mid); if (r >= 0) { const was = n(c.rest); c.rest = r || ''; return was === r ? true : { note: `잔금을 ${won(r) || '0원'}으로 맞췄습니다.` }; } }
      return sum() === n(c.price) ? true : { note: '계약금, 중도금, 잔금의 합이 총액과 다르니 확인해 주세요.' };
    }
    if (deed && k === 'rentDay') { if (c.trade !== '월세') return { error: '먼저 양식의 월세에 표시해 주세요' }; c.rentDay = x; return true; }
    if (deed && k === 'special') {
      const rest = x.split('\n').map(s => s.trimEnd()); const off = new Set(c.autoOff || []);
      for (const line of auto) { const i = rest.indexOf(line); if (i >= 0) { rest.splice(i, 1); off.delete(line); } else off.add(line); }
      c.autoOff = [...off]; c.special = rest.join('\n').trim(); return true;
    }
    if ((m = /^p(Addr|Name|Reg|Tel|Owner|Sub)$/.exec(k)) && c.agents?.length) { c.agents[0][m[1].toLowerCase()] = x; return true; }
    if ((m = /^([ab])(g?)(Addr|Birth|Tel|Name)$/.exec(k))) {
      const side = c[m[1]] ||= {}, key = { Addr: 'addr', Birth: 'birth', Tel: 'phone', Name: 'name' }[m[3]], path = m[1] + (m[2] ? '.agent' : '') + '.rrn'; let b;
      if (key === 'birth' && (m[2] || !F.corp(side))) { b = x ? birthOf(x) : { birth: '' }; if (b.error) return b; }
      if (m[2] && !F.deputy(side)) { if (!x) return true; side.by = '대리인'; side.agent = {}; }
      const to = m[2] ? side.agent ||= {} : side;
      if (b) { to.birth = b.birth; if (b.rrn) ids[path] = b.rrn; else delete ids[path]; }
      else if (key === 'birth') to.corp = x;
      else if (key === 'name' && !m[2]) {
        const more = (c[m[1] + m[1]] || []).length, [first, ...next] = x.split('\n'), g = /^대리인\s*(.*)$/.exec(next.join(' ').trim());
        if (!deed && F.deputy(side) && side.agent?.name) { if (!g) return false; side.agent.name = g[1]; } else if (next.length) return false;
        let t = first.trim(); if (more) t = t.replace(/\s*외\s*\d+명$/, ''); else if (F.corp(side)) { const q = /^(.*?)\s*대표자\s*(.*)$/.exec(t); side.ceo = q ? q[2] : ''; if (q) t = q[1]; }
        side.name = t;
      } else to[key] = x;
      if (m[2] && !['name', 'addr', 'birth', 'phone'].some(q => txt(to[q]))) side.by = '본인';
      return b?.note ? { note: b.note } : true;
    }
    return false;
  }
  // 연, 월, 일이 모두 맞게 적히면 계약 자료의 날짜로 옮긴다. 아직 덜 적은 날짜는 양식에만 남는다
  function dates(c, now, saved) {
    for (const [g, f] of Object.entries(DATES)) {
      const ks = ['Y', 'M', 'D'].map(x => g + x); if (!ks.some(k => k in saved) || (g === 'mid' && !n(c.mid))) continue;
      const [y0, m, d] = ks.map(k => +now[k] || 0), y = y0 && y0 < 100 ? 2000 + y0 : y0, t = new Date(y, m - 1, d), none = ks.every(k => !now[k]);
      if (none ? g === 'date' : !(y > 1999 && y < 2200 && t.getMonth() === m - 1 && t.getDate() === d)) continue;
      c[f] = none ? '' : `${y}-${String(m).padStart(2, 0)}-${String(d).padStart(2, 0)}`; ks.forEach(k => delete saved[k]);
    }
  }
  const merge = (v, saved = {}) => { const out = { ...v }; for (const [k, [x, b]] of Object.entries(saved)) if ((v[k] || '') === b) out[k] = x; return out; };

  /* 화면. o: { c, p, shop, what, save(고친 값) } save가 없으면 보기만 한다 */
  function open(host, { c, p, shop, what, save, ids, note }) {
    let { form, v, auto } = base(c, p, shop || {}, what, ids), saved = structuredClone(c[what === 'contract' ? 'deed' : 'sheet'] || {}), now = merge(v, saved); const spec = SheetSpec[form], deed = what === 'contract';
    host.innerHTML = Array.from({ length: PAGES[form] }, (_, i) => `<section class="sheet"><img src="sheet/${form}${i + 1}.png" alt="${i + 1}쪽">${spec.filter(s => s[1] === i + 1).map(([k, , x, y, w, h, t]) => {
      const pos = `style="left:${x / 100}%;top:${y / 100}%;width:${w / 100}%;height:${h / 100}%"`, off = !save;
      return t === 't' ? `${k === 'special' ? `<div class="lines" ${pos}></div>` : ''}<div class="f${/[YMD]$|^rentDay$/.test(k) && w < 900 ? ' mid' : ''}${k === 'special' ? ' sp' : k === 'real' ? ' top' : ''}${off ? ' off' : ''}" data-k="${k}" ${pos} role="textbox" aria-label="${LABEL[k] || k}"${off ? '' : ' contenteditable="plaintext-only" spellcheck="false"'}></div>` : `<button type="button" class="${t === 'c' ? 'ck' : 'ck ring'}" data-k="${k}" ${pos} role="checkbox"${off ? ' disabled' : ''}></button>`; }).join('')}</section>`).join('') + '<section class="extra"></section>';
    const keys = new Set(spec.map(s => s[0])), all = k => host.querySelectorAll(`[data-k="${k}"]`), get = k => now[k] || '';
    const fit = el => { // 칸에 맞게 글자를 줄인다. 6pt로도 넘치면 별지로 보낸다
      if (el.classList.contains('sp')) { // 특약란: 줄 수를 늘려 가며 맞춘다
        const rows = form === 'lease' ? 6 : 5, mm = form === 'lease' ? 24.6 : 20.8;
        for (let i = 0; i < 4; i++) { const h = mm / (rows + i); el.style.setProperty('--row', h + 'mm'); const L = el.previousElementSibling; L.style.setProperty('--row', h + 'mm'); L.innerHTML = '<i></i>'.repeat(rows + i); el.style.fontSize = Math.min(8.5, h * 2.45) + 'pt'; if (el.scrollHeight <= el.clientHeight + 3) return false; }
        return true;
      }
      for (let s = 9; s >= 6; s -= .5) { el.style.fontSize = s + 'pt'; if (el.scrollHeight <= el.clientHeight + 1 && el.scrollWidth <= el.clientWidth + 1) return false; }
      return el.scrollHeight > el.clientHeight + 3;
    };
    const paint = k => all(k).forEach(el => { if (el.classList.contains('ck')) { el.textContent = get(k) && !el.classList.contains('ring') ? 'V' : ''; el.setAttribute('aria-checked', !!get(k)); } else { el.textContent = get(k); fit(el); } });
    const extra = () => { // 넘치는 글은 별지에
      const long = [];
      host.querySelectorAll('.f').forEach(el => { if (document.activeElement === el) return; const k = el.dataset.k; el.textContent = get(k); if (get(k) && fit(el)) { if (!long.includes(k)) long.push(k); el.textContent = k === 'special' ? '특약사항은 별지에 적으며, 별지는 이 계약서의 일부로 한다.' : '별지 참조'; fit(el); } });
      // 양식에는 한 사람, 공동중개 한 곳만 적을 수 있다. 나머지는 별지에 서명란과 함께 적는다
      const crowd = i => (c[i ? 'bb' : 'aa'] || []).length > 0, more = F.parties(c).filter(x => crowd(x.i)), brokers = (c.agents || []).slice(1);
      const box = host.querySelector('.extra'), [A, B] = F.sides(c), any = long.length || more.length || brokers.length; box.hidden = !any; if (!any) { box.innerHTML = ''; return; }
      box.innerHTML = '<h1>별지</h1><p class="ex-a"></p>' + long.map(() => '<h2></h2><div class="memo"></div>').join('')
        + (more.length ? `<h3>공동명의 당사자</h3>${more.map(({ p: x, path, label }) => F.party(label, deed ? { ...x, birth: full13(ids, path, x.birth), agent: { ...x.agent, birth: full13(ids, path + '.agent', x.agent?.birth) } } : x, undefined, deed ? '주민등록번호' : '생년월일')).join('')}` : '')
        + (brokers.length ? `<h3>공동중개 개업공인중개사</h3>${brokers.map(x => F.agent(x, true)).join('')}` : '')
        + `<p class="date"></p><table class="p sign"><tr><th>${A}</th><td><span class="seal">(서명 또는 인)</span></td><th>${B}</th><td><span class="seal">(서명 또는 인)</span></td></tr><tr><th>개업공인중개사</th><td><span class="seal">(서명 및 날인)</span></td><th>공동중개</th><td><span class="seal">(서명 및 날인)</span></td></tr></table>`;
      box.querySelector('.ex-a').textContent = `${deed ? '계약서' : '중개대상물 확인·설명서'}의 별지 · ${F.full(p)}`; box.querySelector('.date').innerHTML = F.day(c.date);
      long.forEach((k, i) => { box.querySelectorAll('h2')[i].textContent = LABEL[k] || k; box.querySelectorAll('.memo')[i].textContent = get(k); });
      [0, 1].forEach(i => { if (crowd(i)) box.querySelectorAll('.sign td')[i].textContent = '위 표에 각자 서명 또는 날인'; });
      [crowd(0) ? '' : get('aName'), crowd(1) ? '' : get('bName'), get('oOwner'), get('pOwner')].forEach((x, i) => box.querySelectorAll('.sign td')[i].prepend(x.split('\n')[0]));
    };
    const set = (k, x) => {
      if (!all(k).length || !save) return false;
      now[k] = txt(x); if (now[k] === (v[k] || '')) delete saved[k]; else saved[k] = [now[k], v[k] || '']; paint(k); return true;
    };
    const keep = () => { extra(); save?.(structuredClone(saved)); };
    // 양식에서 고친 칸. 계약 자료에 있는 것은 자료를 고치고, 거기서 나온 다른 칸(한글 금액, 별지 등)까지 다시 그린다
    const commit = (k, x) => {
      const r = back(c, k, txt(x), { what, auto, ids }); if (r?.error) { paint(k); extra(); return note?.(r.error, true); }
      if (r) delete saved[k]; else set(k, x);
      if (/[YMD]$/.test(k)) dates(c, now, saved);
      ({ v, auto } = base(c, p, shop || {}, what, ids)); now = merge(v, saved); keys.forEach(paint); keep(); note?.(r?.note || '저장했습니다.', !!r?.note);
    };
    const toggle = k => { if (deed && /^lease\.[mj]$/.test(k)) { c.trade = k === 'lease.m' ? '월세' : '전세'; delete saved['lease.m']; delete saved['lease.j']; return commit('trade', ''); } const on = !get(k), g = k.includes('.') && k.split('.')[0] + '.'; if (on && g) for (const s of spec) if (s[0].startsWith(g) && s[0] !== k && get(s[0])) set(s[0], ''); set(k, on ? '1' : ''); };
    host.onclick = e => { const b = e.target.closest('.ck'); if (b && !b.disabled) { toggle(b.dataset.k); keep(); } };
    host.addEventListener('focusin', host._in = e => { const el = e.target.closest('.f[contenteditable]'); if (el && el.textContent !== get(el.dataset.k)) el.textContent = get(el.dataset.k); });
    host.addEventListener('focusout', host._out = e => { const el = e.target.closest('.f[contenteditable]'); if (!el) return; const x = txt(el.innerText.replace(/\u00a0/g, ' ')); if (x !== get(el.dataset.k)) commit(el.dataset.k, x); else setTimeout(extra); });
    keys.forEach(paint); extra();
    return { form, get, set, keep, toggle, has: k => all(k).length > 0, mark: k => all(k).forEach(el => el.classList.add('filled')), label: k => LABEL[k] || k, close() { host.removeEventListener('focusin', host._in); host.removeEventListener('focusout', host._out); host.onclick = null; } };
  }
  return { base, merge, back, dates, birthOf, open, formOf, LABEL };
})();
