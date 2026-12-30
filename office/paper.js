/* PC와 휴대폰이 함께 쓰는 서류 그리기. 보고서에 들어갈 값과, 보고서·서약서를 그림으로 그리는 코드.
   서버 파일을 만들 때 휴대폰 화면에도 넣으므로 다른 파일의 것을 쓰지 않는다 */
globalThis.Paper = (() => {
  // 이름, 진한 색, 옅은 바탕, 테두리, 전화 색
  const THEMES = { red: ['빨강', '#d92b2b', '#fdeeee', '#f3c4c4', '#d92b2b'], blue: ['파랑', '#2f63e6', '#eef3ff', '#c9d7fb', '#e03131'], black: ['검정', '#222222', '#f1f2f4', '#d5d7db', '#e03131'], green: ['초록', '#1f7a45', '#eaf7ef', '#bfe6cf', '#1f7a45'], pink: ['핑크', '#d6246e', '#fdeef5', '#f6c3d9', '#d6246e'] };
  const FONT = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif', NOTE = '※ 본 자료는 참고용이며, 계약 전 현장 및 공부(등기부·건축물대장) 확인이 필요합니다.';

  // ---------- 보고서에 들어갈 값 ----------
  const num = v => Number(String(v ?? '').replace(/,/g, '')) || 0;
  function man(won) { const n = Math.round(num(won) / 10000), e = Math.floor(n / 10000), r = n % 10000; return n ? [e && `${e.toLocaleString('ko-KR')}억`, r && `${r.toLocaleString('ko-KR')}만`].filter(Boolean).join(' ') : ''; }
  const price = p => (p.trade === '월세' ? `보증금 ${man(p.price) || '0'}${man(p.rent) ? ` / 월세 ${man(p.rent)}` : ''}` : man(p.price) ? `${p.trade} ${man(p.price)}` : '');
  const area = v => (num(v) ? `${num(v)}m² (${(num(v) / 3.3058).toFixed(1)}평)` : ''), fl = f => { const s = String(f || '').trim(), b = s.match(/^(?:B|지하|-)\s*(\d+)(?:층)?$/i); return b ? `지하${b[1]}층` : s ? s.replace(/층?$/, '층') : ''; };
  const city = a => String(a || '').replace(/^(\S+?)(특별자치시|특별자치도|특별시|광역시)(?=\s)/, '$1').replace(/^서울시(?=\s)/, '서울');
  // 평단가: 땅이 중요한 물건은 토지 면적, 아니면 공급면적, 없으면 전용면적으로 낸다
  function unit(p) { if (p.trade !== '매매' || !num(p.price)) return ''; const land = /빌딩|건물|토지|단독|다가구|전원|상가주택|공장|창고/.test(p.type || '') && num(p.land), [a, t] = land ? [land, '토지'] : num(p.supply) ? [num(p.supply), '공급'] : [num(p.area), '전용']; return a ? `평단가 ${man(num(p.price) / (a / 3.3058))}원 / ${t} 3.3㎡` : ''; }
  function rows(p) {
    const m = p.map || {}, [f, all] = String(p.floor || '').split('/'), sale = p.trade === '매매', dir = String(m.direction || '');
    return [['전용면적', area(p.area)], ['공급면적', area(p.supply)], ...(sale || !num(p.area) ? [['토지면적', area(p.land)]] : []), ['해당층', [fl(f), fl(all) && `전체 ${fl(all)}`].filter(Boolean).join(' / ')], ['방향', dir && dir.replace(/향?$/, '향')], ['방 / 욕실', [m.rooms, m.toilets].filter(Boolean).join(' / ')], ['주차', num(m.parking_count) ? `${num(m.parking_count)}대` : ''],
      ['관리비', num(p.fee) ? `${man(p.fee) || num(p.fee).toLocaleString('ko-KR')}원` : ''], ['입주가능일', m.move_in_date], ...(sale ? [['건물용도', p.use], ['건물구조', p.struct], ['사용승인일', m.completion_date || m.built_date]] : [])].filter(r => r[1]);
  }
  // 네이버 설명에서 ‘주요 매물 정보’의 목록만 남긴다. 없으면 전체를 쓴다
  const item = l => /^\s*(✅|☑️?|✔️?|-|•|·)/.test(l) && /[:：]/.test(l), label = l => l.replace(/^\s*(✅|☑️?|✔️?|-|•|·)\s*/, '').split(/[:：]/)[0].trim();
  function split(text) { // [목록 앞의 문구, 목록, 목록 뒤의 반복문구]
    const l = String(text || '').replace(/\r/g, '').split('\n'), whole = ['', String(text || '').trim(), ''], s = l.findIndex(x => /주요\s*매물\s*정보/.test(x)); let a = s >= 0 ? s + 1 : l.findIndex(item); if (a < 0) return whole;
    while (a < l.length && !l[a].trim()) a++; let e = a; while (e < l.length && item(l[e])) e++; if (e === a) return whole;
    const top = s >= 0 ? s : a; return [l.slice(0, top).join('\n').trim(), l.slice(top, e).filter(x => !item(x) || /[:：].*[가-힣A-Za-z0-9]/.test(x)).map(x => x.trim()).join('\n'), l.slice(e).join('\n').trim()];
  }
  const brief = text => split(text)[1];
  // 설명에서 뺀 항목을 지운 글과, 넣고 뺄 수 있는 항목 이름
  function words(text, hide) { const l = brief(text).split('\n').filter(x => x.trim()), its = l.filter(x => /[:：]/.test(x)), shown = l.filter(x => !/[:：]/.test(x) || !hide.includes(label(x))); return { items: its.map(label), text: its.length && !shown.some(x => /[:：]/.test(x)) ? '' : shown.join('\n') }; }

  /* 보고서에 넣을 설명. set.desc, set.head, set.tail은 설명, 앞 문구, 마지막 반복문구를 넣을지다.
     앞 문구는 물건마다 달라 그 매물의 것을 먼저 쓰고, 마지막 반복문구는 사무소 정보에 적어 둔 것(shop.rep2)을 먼저 쓴다.
     다른 업소가 올린 매물이면 그 업소의 문구는 쓰지 않는다. lack은 넣기로 했지만 적어 둔 글이 없는 것 */
  function said(text, set, shop, p) {
    const m = p.map || {}, o = p.office || (m.office_name ? { name: m.office_name, owner: m.agent_name, tel: m.office_tel } : null), [h, , t] = !o || same(shop, o) ? split(text) : ['', '', ''], w = words(text, set.hide), body = set.desc ? w.text : '';
    const head = h || String(shop.rep1 || '').trim(), tail = String(shop.rep2 || '').trim() || t, again = s => { const l = s.split('\n').find(x => x.trim()); return !!l && body.includes(l.trim()); }; // 설명에 이미 있으면 두 번 넣지 않는다
    return { items: w.items, text: [set.head && !again(head) && head, body, set.tail && !again(tail) && tail].filter(Boolean).join('\n\n'), lack: [set.head && !head && '앞 문구', set.tail && !tail && '마지막 반복문구'].filter(Boolean) };
  }

  // ---------- 물건 화면의 지도와 의뢰 기록 (PC와 휴대폰이 함께 쓴다) ----------
  /* 물건의 위치를 찾는 차례. 좌표가 있으면 좌표를 쓰고, 없거나 못 찾으면 소재지, 도로명주소 순으로 찾는다.
     시·군·구가 빠진 주소는 끝으로 우리 사무소의 시·군·구를 붙여 찾는데, 짐작이므로 번지까지 맞을 때만(exact) 쓴다. */
  function spot(p, home) {
    const t = v => String(v || '').replace(/[|\s]+/g, ' ').trim(), a = t(p.addr), r = t(p.road), x = num(p.lng), y = num(p.lat);
    const near = /^(\S+(?:특별시|광역시|특별자치시|특별자치도|도|시)|서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)\s+((?:\S+[시군구]\s+)?\S+[시군구])(?=\s)/.exec(t(home) + ' ');
    const far = /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청|전라|경상)/.test(a) || /^\S+[시군구]\s/.test(a);
    return [x > 120 && x < 135 && y > 30 && y < 45 && { x, y }, a && { addr: a }, r && r !== a && { addr: r }, a && near && !far && { addr: `${near[0]} ${a}`, exact: true }].filter(Boolean);
  }
  // 네이버 지도 그림. 서버가 대신 받아 준다. 같은 곳은 화면을 새로 열 때까지 다시 묻지 않는다
  const seen = new Map();
  async function pin(p, home, call) {
    let error = '주소가 없습니다';
    for (const q of spot(p, home)) {
      const k = JSON.stringify(q); if (seen.has(k)) return { src: seen.get(k) }; const r = await call('mapPic', q);
      if (/^[\w+/=]+$/.test(r.pic || '')) { const src = `data:${r.type === 'image/png' ? 'image/png' : 'image/jpeg'};base64,${r.pic}`; if (seen.size > 30) seen.clear(); seen.set(k, src); return { src }; }
      error = r.error || '관리자 서버가 아직 새 버전이 아닙니다'; if (!/찾지 못했/.test(error)) break;
    }
    return { error };
  }
  // 의뢰 기록은 한 건마다 ask_로 시작하는 칸 하나를 쓴다. 두 사람이 함께 적어도 서로 지우지 않는다
  const ASK = /^ask_\w+$/, side = trade => (trade === '매매' ? '매도인' : '임대인');
  const asks = p => Object.entries(p).filter(([k, v]) => ASK.test(k) && v && v.at).map(([k, v]) => ({ ...v, k })).sort((a, b) => b.at - a.at);
  const ask = (p, by, name, phone, text, code = '') => { const at = Date.now(), cut = (v, n) => String(v || '').trim().slice(0, n); return ['ask_' + at.toString(36) + [...crypto.getRandomValues(new Uint8Array(4))].map(b => (b % 36).toString(36)).join(''), { at, by: cut(by, 30), side: side(p.trade), name: cut(name, 60), phone: cut(phone, 40), text: cut(text, 2000), staff: cut(code, 30), who: cut(by, 30) }]; };
  // 의뢰의 담당자를 넘긴다. 언제 누가 누구에게 넘겼는지 log에 남는다
  const askHand = ({ k, ...a }, to, by, why = '') => ({ ...a, staff: to.code, who: to.name, log: [...(Array.isArray(a.log) ? a.log : []), { at: Date.now(), by, text: `담당 이관: ${a.who || a.by || '없음'} → ${to.name}${why ? ` (${String(why).slice(0, 200)})` : ''}` }].slice(-50) });
  const askWho = p => asks(p)[0]?.staff || '';

  // 즐겨찾기는 직원마다 fav_로 시작하는 칸 하나를 쓴다. 별칭과 이름은 사무소 직원이 함께 본다
  const FAV = /^fav_\w+$/, favKey = code => { let a = 0xdeadbeef, b = 0x41c6ce57; for (const c of String(code)) { const n = c.codePointAt(0); a = Math.imul(a ^ n, 2654435761); b = Math.imul(b ^ n, 1597334677); } return 'fav_' + (a >>> 0).toString(36) + (b >>> 0).toString(36); };
  const favs = p => Object.entries(p).filter(([k, v]) => FAV.test(k) && v?.n).map(([k, v]) => ({ ...v, k })).sort((a, b) => a.at - b.at), fav = (code, by, n) => ({ code: String(code), by, n: String(n).trim().slice(0, 40), at: Date.now() });
  // 목록에서 고른 것: my 내 즐겨찾기, all 직원 모두의 즐겨찾기, ask 내가 맡은 의뢰, 그 밖은 그 직원의 즐겨찾기
  const picked = (p, how, me) => !how || (how === 'ask' ? asks(p).some(a => a.staff === me) : how === 'all' ? favs(p).length > 0 : how.startsWith('n:') ? favs(p).some(f => f.n === how.slice(2)) : favs(p).some(f => f.code === (how === 'my' ? me : how.slice(2))));
  const stamp = at => new Date(at + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  // 쓰고 있는 별칭들. 내 것을 먼저, 많이 쓴 순서로
  function names(props, me) { const m = new Map(); for (const f of props.flatMap(favs)) { const o = m.get(f.n) || { n: f.n, count: 0, mine: false }; o.count++; o.mine ||= f.code === me; m.set(f.n, o); } return [...m.values()].sort((a, b) => b.mine - a.mine || b.count - a.count || a.n.localeCompare(b.n)); }
  // 즐겨찾기 고르기 칸. PC와 휴대폰이 같이 쓴다
  function favOpts(props, me, how, esc) {
    const by = new Map(props.flatMap(favs).filter(f => f.code !== me).map(f => [f.code, f.by])), o = ([k, t]) => `<option value="${esc(k)}"${k === how ? ' selected' : ''}>${esc(t)}</option>`, g = (t, l) => (l.length ? `<optgroup label="${t}">${l.map(o).join('')}</optgroup>` : ''), l = names(props, me); if (how.startsWith('n:') && !l.some(x => x.n === how.slice(2))) l.push({ n: how.slice(2), count: 0 });
    return [['', '즐겨찾기 상관없이'], ['my', '★ 내 즐겨찾기'], ['all', '★ 직원 모두의 즐겨찾기'], ['ask', '내가 맡은 의뢰']].map(o).join('') + g('별칭별로 모아 보기', l.map(x => [`n:${x.n}`, `★ ${x.n} (${x.count})`])) + g('직원별로 보기', [...by].map(([c, n]) => [`s:${c}`, `★ ${n}의 즐겨찾기`]));
  }
  // 내가 그 별칭으로 저장한 물건들
  const favMine = (props, me, how) => (how.startsWith('n:') ? props.filter(p => p[favKey(me)]?.n === how.slice(2)) : []);
  const favPick = (props, me, esc) => { const l = names(props, me); return l.length ? `<label>쓰던 별칭에서 고르기<select name="old"><option value="">새 별칭 적기</option>${l.map(x => `<option value="${esc(x.n)}">${esc(x.n)} (${x.count}건)</option>`).join('')}</select></label>` : ''; };
  const bare = p => Object.fromEntries(Object.entries(p).filter(([k]) => !ASK.test(k) && !FAV.test(k) && !/^keeper/.test(k))); // 계약서로 옮길 때는 의뢰 기록과 관리인을 뺀다

  // ---------- 네이버에서 읽은 매물 ----------
  // 광고를 올린 업소가 우리 사무소인지. 이름 표기가 조금 달라도 같게 보고, 등록번호나 전화가 같아도 된다
  function same(mine, office) {
    const d = v => String(v || '').replace(/\D/g, ''), k = v => String(v || '').replace(/\s|주식회사|\(주\)|㈜|부동산|공인|중개사사무소|중개사무소|중개사|중개|법인|사무소|사무실/g, ''), eq = (a, b) => d(a).length >= 8 && d(a) === d(b);
    return eq(mine.reg, office.reg) || eq(mine.tel, office.tel) || (k(mine.name).length > 1 && k(mine.name) === k(office.name));
  }
  // 다른 업소의 이름과 전화가 든 줄은 설명에서 뺀다
  const clean = (text, office) => { const n = [office.name, office.owner].map(v => String(v || '').replace(/\s/g, '')).filter(v => v.length > 1); return String(text || '').split('\n').filter(l => { const s = l.replace(/\s/g, ''); return !/(?<!\d)0\d{1,2}[-.)]?\d{3,4}[-.]?\d{4}(?!\d)/.test(s) && !/공인중개사|중개사무소/.test(s) && !n.some(x => s.includes(x)); }).join('\n').trim(); };
  const FROM = '※ 네이버 부동산에 올라온 매물 정보입니다. ';

  // ---------- 그리기 ----------
  const load = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
  // 큰 사진을 받지 못해 목록용 작은 사진만 있는지
  const TINY = '큰 사진을 받지 못해 흐리게 나오는 사진이 있습니다. 그 사진을 등록한 PC에서 프로그램을 열어 두거나 사진을 다시 넣어 주세요.', tiny = async src => { const i = await load(src); return !!i && Math.max(i.naturalWidth, i.naturalHeight) <= 260; };
  // 너비에 맞춰 줄을 나눈다. 띄어쓰기에서 먼저 나누고, 한 낱말이 길면 글자에서 나눈다
  function wrap(g, text, w) {
    const out = []; for (const para of String(text).split('\n')) { let line = ''; for (const word of para.split(/(?<= )/)) { if (g.measureText((line + word).trimEnd()).width <= w) { line += word; continue; } if (line) out.push(line.trimEnd()); line = ''; for (const ch of word) { if (line && g.measureText(line + ch).width > w) { out.push(line); line = ''; } line += ch; } } out.push(line.trimEnd()); } return out;
  }
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.textBaseline = 'top'; g.imageSmoothingQuality = 'high'; return [c, g]; };
  const box = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  function cover(g, i, x, y, w, h) { const k = Math.max(w / i.naturalWidth, h / i.naturalHeight), sw = w / k, sh = h / k; g.save(); box(g, x, y, w, h, 7); g.clip(); g.drawImage(i, (i.naturalWidth - sw) / 2, (i.naturalHeight - sh) / 2, sw, sh, x, y, w, h); g.restore(); }

  /* 휴대폰의 보고서. PC의 보고서와 같은 모양이다. 아이폰은 화면을 그대로 그림으로 바꾸지 못해 하나씩 그린다.
     o: { shop, color, title, desc, photos: [data URL], map: data URL } */
  async function report(p, o) {
    const [, C, tint, line, phone] = THEMES[o.color] || THEMES.blue, W = 800, L = 30, R = W - 30, name = o.shop.name || '업소명', map = o.map ? await load(o.map) : null, pics = (await Promise.all(o.photos.map(load))).filter(Boolean), tags = (p.map?.options || []).slice(0, 10).map(String), list = rows(p), day = new Date().toLocaleDateString('sv').replace(/-/g, '.');
    const draw = (g, real) => {
      let y = 30; const f = (s, w = 400) => { g.font = `${w} ${s}px ${FONT}`; }, put = (t, x, yy, c, a = 'left') => { g.textAlign = a; g.fillStyle = c; if (real) g.fillText(t, x, yy); }, para = (t, x, w, size, lh, c, weight) => { f(size, weight); for (const l of wrap(g, t, w)) { put(l, x, y, c); y += lh; } }, rule = (yy, c, h, x = L, x2 = R) => { g.fillStyle = c; if (real) g.fillRect(x, yy, x2 - x, h); };
      f(11.5); const meta = `${p.naver ? `매물번호 ${p.naver} · ` : ''}${day}`, mw = g.measureText(meta).width; put(meta, R, y + 6, '#666', 'right'); f(17, 800); let head = name; while (g.measureText(head + ' 매물 보고서').width > R - L - mw - 16 && head.length > 4) head = head.slice(0, -1); put(head, L, y, C); const nw = g.measureText(head + ' ').width; f(17, 600); put('매물 보고서', L + nw, y, '#333'); y += 32; rule(y, C, 3); y += 17;
      const badge = [p.type, p.trade].filter(Boolean).join(' · '); if (badge) { f(12, 700); const w = g.measureText(badge).width + 18; if (real) { g.fillStyle = C; box(g, L, y, w, 24, 5); g.fill(); } put(badge, L + 9, y + 6, '#fff'); y += 33; }
      para(o.title, L, R - L, 22, 30, '#111', 800); y += 3; para(`주소: ${city(p.addr)}`, L, R - L, 13, 20, '#555'); y += 10;
      const top = y, ix = map ? L + 415 : L, iw = R - ix; const pt = price(p), ut = unit(p); if (pt) { f(20, 800); const pl = wrap(g, pt, iw - 28), bh = 24 + pl.length * 27 + (ut ? 20 : 0); if (real) { g.fillStyle = tint; g.strokeStyle = line; box(g, ix + .5, y + .5, iw - 1, bh, 8); g.fill(); g.stroke(); } let yy = y + 14; for (const l of pl) { put(l, ix + 14, yy, C); yy += 27; } if (ut) { f(13, 600); put(ut, ix + 14, yy, '#444'); } y += bh + 8; }
      for (const [k, v] of list) { f(13, 600); const l = wrap(g, String(v), iw * .64 - 12); l.forEach((t, i) => put(t, ix + iw * .36 + 6, y + 8 + i * 19, '#222')); f(13); put(k, ix + 6, y + 8, '#666'); y += 14 + l.length * 19; rule(y, '#e6e6e6', 1, ix); y += 1; }
      if (map) { const h = Math.max(270, y - top); if (real) cover(g, map, L, top, 399, h); y = top + h; }
      const n = pics.length; if (n) { y += 12; const cols = n === 1 ? 1 : n === 2 || n === 4 ? 2 : 3, w = (R - L - 7 * (cols - 1)) / cols, h = w * (n === 1 ? 7 / 16 : cols === 2 ? .625 : .65); pics.forEach((i, k) => { const x = L + (k % cols) * (w + 7), yy = y + Math.floor(k / cols) * (h + 7); if (!real) return; cover(g, i, x, yy, w, h); if (o.other) return; let s = cols === 1 ? 30 : cols === 2 ? 24 : 19; f(s, 800); while (g.measureText(name).width > w - 16 && s > 9) f(--s, 800); g.save(); g.globalAlpha = .85; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 5; put(name, x + w / 2, yy + h / 2 - s / 2, '#fff', 'center'); g.restore(); }); y += Math.ceil(n / cols) * (h + 7) - 7; }
      if (tags.length) { y += 10; let x = L; f(12); for (const t of tags) { const w = g.measureText(t).width + 20; if (x + w > R) { x = L; y += 32; } if (real) { g.fillStyle = tint; box(g, x, y, w, 26, 13); g.fill(); } put(t, x + 10, y + 7, C); x += w + 6; } y += 26; }
      if (o.desc) { y += 12; rule(y, '#ccc', 1); y += 11; para(o.desc, L, R - L, 13, 20, '#333'); }
      y += 14; rule(y, '#222', 2); y += 12; const s = o.shop; f(21, 800); const tel = s.tel ? `☎ ${s.tel}` : ''; put(tel, R, y + 8, phone, 'right'); const fw = R - L - g.measureText(tel).width - 16, fy = y; para(name, L, fw, 15, 22, '#222', 800); const sub = [s.owner && `대표 공인중개사 ${s.owner}`, s.reg && `등록번호 ${s.reg}`].filter(Boolean).join(' · '); if (sub) para(sub, L, fw, 12, 18, '#444'); y = Math.max(y, fy + 32) + 6; para((o.other ? FROM : '') + NOTE, L, R - L, 10.5, 16, '#767676');
      return Math.ceil(y + 22);
    };
    const [, t] = canvas(8, 8), H = draw(t, false), k = Math.min(3, Math.sqrt(16e6 / (W * H))), [c, g] = canvas(Math.round(W * k), Math.round(H * k)); g.scale(k, k); // 아이폰은 1,677만 화소가 넘는 그림을 만들지 못한다
    draw(g, true); return c;
  }

  /* 고른 매물 여러 건을 A4 한 쪽에 그린다. l: [{ p, title, desc, photo, map, other }], o: { shop, color, per 한 쪽에 넣을 수, start 앞쪽까지의 건수, no, total 쪽수 }
     글이 칸보다 길면 줄여서 …로 끝낸다. 의뢰인, 전화, 메모, 동·호수는 여기에 오지 않는다 */
  const GRID = [0, [1, 1], [1, 2], [1, 3], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4]];
  async function sheet(l, o) {
    const [, C, tint, line, phone] = THEMES[o.color] || THEMES.blue, W = 1240, H = 1754, L = 60, R = W - L, [c, g] = canvas(W * 2, H * 2), s = o.shop, name = s.name || '업소명', other = l.some(x => x.other); g.scale(2, 2);
    const f = (z, w = 400) => { g.font = `${w} ${z}px ${FONT}`; }, put = (t, x, y, k, a = 'left') => { g.textAlign = a; g.fillStyle = k; g.fillText(t, x, y); }, cut = (t, w) => { if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trimEnd() + '…'; };
    // 위아래 줄
    f(20); const meta = `${new Date().toLocaleDateString('sv').replace(/-/g, '.')}${o.total > 1 ? `  ${o.no} / ${o.total}쪽` : ''}`, mw = g.measureText(meta).width; put(meta, R, 62, '#555', 'right'); f(30, 600); const tw = g.measureText(' 매물 보고서').width; f(30, 800); const head = cut(name, R - L - mw - tw - 30), nw = g.measureText(head).width; put(head, L, 52, C); f(30, 600); put(' 매물 보고서', L + nw, 52, '#333'); g.fillStyle = C; g.fillRect(L, 98, R - L, 4);
    g.fillStyle = '#222'; g.fillRect(L, 1624, R - L, 3); f(34, 800); const tel = s.tel ? `☎ ${s.tel}` : ''; put(tel, R, 1642, phone, 'right'); const fw = R - L - g.measureText(tel).width - 24; f(24, 800); put(cut(name, fw), L, 1638, '#222'); f(18); put(cut([s.owner && `대표 공인중개사 ${s.owner}`, s.reg && `등록번호 ${s.reg}`].filter(Boolean).join(' · '), fw), L, 1669, '#444'); f(15); put(cut((other ? FROM : '') + NOTE, R - L), L, 1700, '#666');
    const [cols, rs] = GRID[o.per], G = 18, top = 120, w = (R - L - G * (cols - 1)) / cols, h = (1608 - top - G * (rs - 1)) / rs, z = { 1: 23, 2: 23, 3: 21, 4: 20, 5: 18, 6: 18, 7: 17, 8: 17 }[o.per], flat = cols === 1 || rs === 4, pad = 14;
    for (const [i, it] of l.entries()) {
      const p = it.p, x0 = L + (i % cols) * (w + G), y0 = top + Math.floor(i / cols) * (h + G), pw = flat ? w * (cols === 1 ? .47 : .44) : w, ph = flat ? h : h * .46, pic = (it.photo && await load(it.photo)) || null, map = !pic && it.map ? await load(it.map) : null;
      g.fillStyle = '#fff'; g.strokeStyle = line; g.lineWidth = 2; box(g, x0, y0, w, h, 10); g.fill(); g.stroke();
      if (pic || map) cover(g, pic || map, x0 + 2, y0 + 2, pw - 4, ph - 4); else { g.fillStyle = tint; box(g, x0 + 2, y0 + 2, pw - 4, ph - 4, 7); g.fill(); f(z); put('사진 없음', x0 + pw / 2, y0 + ph / 2 - z / 2, '#666', 'center'); }
      if (pic && !it.other) { let k = z + 4; f(k, 800); while (g.measureText(name).width > pw - 24 && k > 10) f(--k, 800); g.save(); g.globalAlpha = .85; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 8; put(name, x0 + pw / 2, y0 + ph / 2 - k / 2, '#fff', 'center'); g.restore(); }
      f(z, 800); const no = String(o.start + i + 1), bw = Math.max(z * 1.8, g.measureText(no).width + 18); g.fillStyle = C; box(g, x0 + 10, y0 + 10, bw, z * 1.7, 6); g.fill(); put(no, x0 + 10 + bw / 2, y0 + 10 + z * .38, '#fff', 'center');
      const x = flat ? x0 + pw + pad - 2 : x0 + pad, tx = (flat ? w - pw : w) - pad * 2 + 2, end = y0 + h - pad; let y = flat ? y0 + pad : y0 + ph + 10;
      const say = (t, size, weight, color, max) => { if (!t) return; f(size, weight); const lh = Math.round(size * 1.42), room = Math.min(max, Math.floor((end - y) / lh)), a = wrap(g, t, tx); a.slice(0, room).forEach((v, n) => { put(n === room - 1 && a.length > room ? cut(v + '…'.repeat(g.measureText(v + '…').width <= tx), tx) : v, x, y, color); y += lh; }); };
      say([p.type, p.trade].filter(Boolean).join(' · '), z, 700, '#444', 1); f(z + 6, 800); const won = price(p); say(g.measureText(won).width > tx ? won.replace(' / ', '\n') : won, z + 6, 800, C, 2); say(it.title, z + 1, 800, '#111', rs === 4 ? 1 : 2); say(city(p.addr), z, 400, '#444', 2); y += 5;
      f(z); const kw = g.measureText('입주가능일').width + 14; for (const [k, v] of rows(p)) { const lh = Math.round(z * 1.55); if (y + lh > end) break; f(z); put(k, x, y + 3, '#666'); f(z, 600); put(cut(String(v), tx - kw), x + kw, y + 3, '#222'); y += lh; }
      if (it.desc && end - y > z * 3.4) { y += 8; g.fillStyle = '#ccc'; g.fillRect(x, y, tx, 1); y += 9; say(it.desc.replace(/^\s*[\[【<]?\s*주요\s*매물\s*정보\s*[\]】>]?\s*\n/, ''), z, 400, '#333', 99); }
    }
    return c;
  }
  // 한 쪽에 한 건이면 매물 보고서를 그대로 A4에 맞춰 넣는다
  async function alone(p, o) { const r = await report(p, o), W = 2480, H = 3508, [c, g] = canvas(W, H), k = Math.min(W / r.width, H / r.height), w = r.width * k; g.drawImage(r, (W - w) / 2, 0, w, r.height * k); r.width = r.height = 0; return c; }

  /* 지도 그림 한 장을 A4에. 지도가 넓으면 가로, 길면 세로로 놓는다. o: { shop, color, title } */
  async function mapPage(blob, o) {
    const u = URL.createObjectURL(blob), i = await load(u); URL.revokeObjectURL(u); if (!i) throw Error('그림');
    const [, C, , , phone] = THEMES[o.color] || THEMES.blue, wide = i.naturalWidth > i.naturalHeight, [W, H] = wide ? [1754, 1240] : [1240, 1754], L = 44, R = W - L, [c, g] = canvas(W * 2, H * 2), s = o.shop; g.scale(2, 2);
    const f = (z, w = 400) => { g.font = `${w} ${z}px ${FONT}`; }, put = (t, x, y, k, a = 'left') => { g.textAlign = a; g.fillStyle = k; g.fillText(t, x, y); }, cut = (t, w) => { if (g.measureText(t).width <= w) return t; while (t && g.measureText(t + '…').width > w) t = t.slice(0, -1); return t.trimEnd() + '…'; };
    f(20); put(new Date().toLocaleDateString('sv').replace(/-/g, '.'), R, 46, '#555', 'right'); f(30, 800); put(cut(o.title, R - L - 160), L, 36, C); g.fillStyle = C; g.fillRect(L, 80, R - L, 4);
    const top = 96, bot = H - 108, k = Math.min((R - L) / i.naturalWidth, (bot - top) / i.naturalHeight), w = i.naturalWidth * k, h = i.naturalHeight * k, x = (W - w) / 2, y = top + (bot - top - h) / 2; g.drawImage(i, x, y, w, h); g.strokeStyle = '#bbb'; g.lineWidth = 1; g.strokeRect(x, y, w, h);
    g.fillStyle = '#222'; g.fillRect(L, H - 96, R - L, 3); f(34, 800); const tel = s.tel ? `☎ ${s.tel}` : ''; put(tel, R, H - 80, phone, 'right'); const fw = R - L - g.measureText(tel).width - 24; f(24, 800); put(cut(s.name || '업소명', fw), L, H - 84, '#222'); f(17); put(cut([s.owner && `대표 공인중개사 ${s.owner}`, s.reg && `등록번호 ${s.reg}`].filter(Boolean).join(' · '), fw), L, H - 54, '#444');
    return c;
  }

  /* 서명한 서약서를 A4 그림으로. d: 서버가 준 서류 { title, lines, shop, owner, name, code, at, sig } */
  async function pledge(d) {
    const sig = d.sig ? await load(d.sig) : null; let l; for (const k of [1, .95, .9, .85]) { l = pledgeAt(d, sig, k); if (l.length === 1) break; } return l.length === 1 ? l : pledgeAt(d, sig, 1); // 한 장에 들어가면 글자를 조금 줄인다
  }
  function pledgeAt(d, sig, z) {
    const W = 1240, H = 1754, L = 110, R = W - 110, pages = []; let g, y;
    const page = () => { const [c, k] = canvas(W, H); pages.push(c); g = k; y = 110; }, f = (s, w = 400) => { g.font = `${w} ${s}px ${FONT}`; }, para = (t, s, lh, w = 400, x = L) => { f(s, w); g.textAlign = 'left'; for (const l of wrap(g, t, R - x)) { if (y + lh > H - 100) { page(); f(s, w); } g.fillStyle = '#14181f'; g.fillText(l, x, y); y += lh; } };
    page(); f(46, 800); g.textAlign = 'center'; g.fillStyle = '#14181f'; g.fillText(d.title, W / 2, y); y += 90;
    for (const l of d.lines) { const h = /^제\d+조/.test(l); if (h) y += 16 * z; para(l, (h ? 27 : 24) * z, (h ? 42 : 38) * z, h ? 700 : 400, /^\d+\. /.test(l) ? L + 14 : L); if (!h) y += 5 * z; }
    if (y > H - 510) page(); y += 26; const t = new Date(d.at + 9 * 3600000).toISOString(); f(27, 700); g.textAlign = 'center'; g.fillText(`${+t.slice(0, 4)}년 ${+t.slice(5, 7)}월 ${+t.slice(8, 10)}일`, W / 2, y); y += 56;
    f(27, 700); g.textAlign = 'left'; g.fillText(`서약자  ${d.name} (${d.code})`, L + 330, y); g.fillText('서명', L + 330, y + 70); if (sig) { const k = Math.min(420 / sig.naturalWidth, 130 / sig.naturalHeight); g.drawImage(sig, L + 420, y + 44, sig.naturalWidth * k, sig.naturalHeight * k); } y += 190;
    para(`${d.shop || '중개사무소'}${d.owner ? ` 대표 ${d.owner}` : ''} 귀하`, 30, 46, 700); y += 14; para(`휴대폰에서 서명함: ${t.slice(0, 10)} ${t.slice(11, 19)}, 문서번호 ${d.id}`, 18, 28);
    pages.forEach((c, i) => { const k = c.getContext('2d'); k.font = `400 18px ${FONT}`; k.textAlign = 'center'; k.fillStyle = '#525a66'; k.fillText(`${i + 1} / ${pages.length}`, W / 2, H - 62); }); return pages;
  }
  return { spot, pin, side, asks, ask, askHand, askWho, favKey, favs, fav, names, favOpts, favMine, favPick, picked, stamp, bare, THEMES, NOTE, FROM, same, clean, num, man, price, unit, rows, brief, label, words, said, city, tiny, TINY, report, sheet, alone, mapPage, pledge };
})();
