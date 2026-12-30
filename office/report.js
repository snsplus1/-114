/* 매물 보고서. 네이버 부동산 매경 자동등록 프로그램의 보고서와 같은 모양으로 그리고 PNG나 PDF로 저장한다.
   의뢰인, 전화, 메모, 동과 호수는 넣지 않는다. 제목과 설명은 물건에(rpTitle, rpDesc), 색과 업소 사진은 이 PC에(biz_report) 저장한다. */
globalThis.Report = (() => {
  const MAX = 6, { THEMES, NOTE, num, price, unit, rows, city, FROM, same } = Paper;
  // 그림 파일을 만들 때 함께 넣어야 하므로 모양을 글자로 둔다
  const CSS = `.rsheet{--c:#2f63e6;--tint:#eef3ff;--line:#c9d7fb;--phone:#e03131;width:800px;box-sizing:border-box;padding:30px 30px 24px;background:#fff;color:#222;font:13px/1.5 "Pretendard","Malgun Gothic","Apple SD Gothic Neo",sans-serif;text-align:left}
.rsheet *{box-sizing:border-box}.rsheet .head{display:flex;justify-content:space-between;align-items:baseline;margin:0;padding:0 0 10px;border-bottom:3px solid var(--c)}.rsheet .name{font-size:17px;font-weight:800;color:var(--c)}.rsheet .name span{color:#333;font-weight:600}.rsheet .meta{font-size:11.5px;color:#666}
.rsheet .badge{display:inline-block;margin-top:14px;padding:3px 9px;border-radius:5px;background:var(--c);color:#fff;font-weight:700;font-size:12px}.rsheet h1{margin:8px 0 4px;font-size:22px;line-height:1.3;font-weight:800;color:#111;text-align:left;letter-spacing:0}.rsheet .addr{color:#555;font-size:13px;margin-bottom:12px}
.rsheet .top{display:flex;gap:16px;justify-content:flex-start;align-items:stretch;margin:0;padding:0}.rsheet .map{flex:0 0 54%;border:1px solid #ddd;border-radius:8px;overflow:hidden;min-height:270px;background:#f3f3f3;position:relative}.rsheet .map img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.rsheet .info{flex:1;min-width:0}.rsheet .price{border:1px solid var(--line);background:var(--tint);border-radius:8px;padding:12px 14px;font-size:20px;font-weight:800;color:var(--c);line-height:1.3}.rsheet .unit{font-size:13px;font-weight:600;color:#444;margin-top:2px}
.rsheet table{width:100%;border-collapse:collapse;margin:8px 0 0;background:none}.rsheet td{padding:7px 6px;border:0;border-bottom:1px solid #e6e6e6;font-size:13px;background:none;color:#222;vertical-align:top;white-space:normal}.rsheet td:first-child{color:#666;width:36%}.rsheet td:last-child{font-weight:600}
.rsheet .photos{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:12px 0 0}.rsheet .ph{position:relative;display:block;aspect-ratio:4/2.6;border-radius:6px;overflow:hidden;background:#eee}.rsheet .ph img{width:100%;height:100%;max-width:none;object-fit:cover;display:block;border-radius:0}
.rsheet .n1{grid-template-columns:1fr}.rsheet .n1 .ph{aspect-ratio:16/7}.rsheet .n2,.rsheet .n4{grid-template-columns:repeat(2,1fr)}.rsheet .n2 .ph,.rsheet .n4 .ph{aspect-ratio:4/2.5}.rsheet .wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#fff;font-size:19px;font-weight:800;letter-spacing:1px;opacity:.85;text-shadow:0 1px 4px rgba(0,0,0,.55);text-align:center;padding:0 8px}.rsheet .n1 .wm{font-size:30px}.rsheet .n2 .wm,.rsheet .n4 .wm{font-size:24px}
.rsheet .tags{margin-top:10px;display:flex;flex-wrap:wrap;gap:6px}.rsheet .tag{padding:3px 10px;border-radius:14px;background:var(--tint);color:var(--c);font-size:12px}.rsheet .descRow{margin-top:10px;padding-top:10px;border-top:1px dashed #ccc;display:flex;gap:16px;align-items:flex-start}.rsheet .desc{flex:1;min-width:0;margin:0;white-space:pre-wrap;font-size:13px;color:#333}.rsheet .ophoto{flex:0 0 250px}.rsheet .ophoto img{width:100%;max-height:330px;object-fit:cover;border-radius:8px;display:block;border:1px solid #e3e3e3}
.rsheet .foot{margin-top:14px;padding-top:10px;border-top:2px solid #222;display:flex;justify-content:space-between;align-items:center}.rsheet .foot b{font-size:15px}.rsheet .sub{font-size:12px;color:#444}.rsheet .tel{font-size:21px;font-weight:800;color:var(--phone);white-space:nowrap}.rsheet .note{margin-top:6px;font-size:10.5px;color:#767676}.rsheet .hide,.rsheet.nomap .map{display:none}`;
  // ---------- 화면 ----------
  let P = null, set = null, all = [], on = [], data = new Map(), map = '', turn = 0;
  const q = s => document.querySelector('#rpBox ' + s), key = s => s.id || s.u, tell = t => { q('#rpMsg').textContent = t; };
  const WHO = [['name', '업소명'], ['owner', '대표 공인중개사'], ['reg', '등록번호'], ['tel', '전화번호']], shop = () => Object.fromEntries(WHO.map(([k]) => [k, set.shop[k] || DB.shop[k] || '']));
  const keep = () => Gate.set('biz_report', set), other = p => !!p.office && !same(DB.shop, p.office); // 네이버에서 읽은 다른 업소의 매물
  function close() { document.body.classList.remove('rp'); const el = document.querySelector('#rpBox'); if (el) { el.remove(); } P = null; turn++; removeEventListener('keydown', esc1); }
  const esc1 = e => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) close(); };
  async function open(p) {
    close(); const my = ++turn; set = { color: 'blue', n: MAX, desc: true, head: false, tail: false, hide: [], photo: '', ...(await Gate.get('biz_report')) }; if (!THEMES[set.color]) set.color = 'blue'; if (!/^data:image\/jpeg;base64,[\w+/=]+$/.test(set.photo)) set.photo = ''; if (!Array.isArray(set.hide)) set.hide = []; if (typeof set.shop !== 'object' || !set.shop) set.shop = {}; if (my !== turn) return;
    P = p; all = Photos.srcs(p); on = all.slice(0, set.n); data = new Map(); map = '';
    const el = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'rpBox' })); el.setAttribute('role', 'region'); el.setAttribute('aria-label', '매물 보고서');
    el.innerHTML = `<style>${CSS}</style><div class="tools"><p id="rpMsg" role="status"></p><button type="button" class="main" data-r="png">이미지로 저장 (PNG)</button><button type="button" data-r="print">PDF 저장, 인쇄</button><button type="button" data-r="close">닫기</button></div>
<div class="rpSide">${p.office ? `<p><b>광고한 업소:</b> ${esc([p.office.name || '알 수 없음', p.office.owner, p.office.tel].filter(Boolean).join(', '))}</p>${other(p) ? '<p class="help">다른 업소의 매물입니다. 이 줄은 보고서에 나오지 않습니다. 사진에 우리 업소 이름을 넣지 않으며, 사진과 매물을 손님에게 보내기 전에 그 업소의 허락을 받으세요.</p>' : ''}` : ''}<div class="row"><b>색상</b>${Object.entries(THEMES).map(([k, t]) => `<label class="inline"><input type="radio" name="rpColor" value="${k}"${k === set.color ? ' checked' : ''}> ${t[0]}</label>`).join('')}</div>
<div class="row"><b>사진</b><select id="rpN" aria-label="사진 장수">${[1, 2, 3, 4, 5, 6].map(n => `<option>${n}</option>`).join('')}</select>장 <span class="help">${all.length ? '아래 사진을 눌러 넣고 뺍니다.' : p.office ? '네이버에서 사진을 찾지 못했습니다.' : '이 물건에 등록한 사진이 없습니다.'}</span></div><div class="rpPick">${all.map((s, i) => `<button type="button" data-pick="${i}" aria-label="사진 ${i + 1}">${Photos.img(s, '')}</button>`).join('')}</div>
<label>제목<input id="rpTitle" value="${esc(p.rpTitle ?? p.title ?? '')}" placeholder="${esc(p.name || '예: 역에서 3분, 채광 좋은 사무실')}"></label><label>매물 설명<textarea id="rpDesc" rows="4" placeholder="손님에게 보일 내용만 적으세요. 의뢰인과 메모는 보고서에 들어가지 않습니다.">${esc(p.rpDesc ?? p.map?.desc ?? '')}</textarea></label>
<div class="row"><label class="inline"><input type="checkbox" id="rpOn"${set.desc ? ' checked' : ''}> 설명 넣기</label><label class="inline"><input type="checkbox" id="rpHead"${set.head ? ' checked' : ''}> 앞 문구 넣기</label><label class="inline"><input type="checkbox" id="rpTail"${set.tail ? ' checked' : ''}> 마지막 반복문구 넣기</label></div><p class="help" id="rpLack" role="status"></p><div class="row"><span id="rpItems" class="row"></span></div>
<div class="row"><b>업소 사진</b><button type="button" data-r="photo">사진 고르기</button><button type="button" data-r="unphoto">빼기</button><input type="file" id="rpFile" accept="image/*" hidden></div>
<div class="grid">${WHO.map(([k, t]) => `<label>${t}<input data-w="${k}" value="${esc(set.shop[k] || '')}" placeholder="${esc(DB.shop[k] || '적지 않음')}" autocomplete="off"></label>`).join('')}</div><p class="help">비워 두면 설정의 사무소 정보를 씁니다. 여기에 적은 내용은 이 PC의 보고서에만 쓰입니다.</p></div>
<div class="rpWrap"><article class="rsheet nomap" id="rpSheet"></article></div>`;
    document.body.classList.add('rp'); addEventListener('keydown', esc1); bind(el); build(); pick(); tell('사진과 지도를 불러오는 중입니다.');
    const r = await Promise.all([...on.map(load), pin(my)]); if (my !== turn) return; photos(); tell(r.find(Boolean) || '글자를 눌러 바로 고칠 수 있습니다. 여기서 고친 표와 금액은 저장되지 않습니다.');
  }
  function build() {
    const p = P, s = shop(), name = s.name || '업소명', el = q('#rpSheet'), tags = (p.map?.options || []).slice(0, 10), e = 'contenteditable="true" spellcheck="false"';
    el.innerHTML = `<div class="head"><div class="name">${esc(name)} <span>매물 보고서</span></div><div class="meta">${p.naver ? `매물번호 ${esc(p.naver)} · ` : ''}${today().replace(/-/g, '.')}</div></div>
<div class="badge">${esc([p.type, p.trade].filter(Boolean).join(' · '))}</div><h1 ${e}></h1><div class="addr" ${e}>주소: ${esc(city(p.addr))}</div>
<div class="top"><div class="map">${map ? `<img src="${map}" alt="위치 지도">` : ''}</div><div class="info"><div class="price" ${e}>${esc(price(p))}${unit(p) ? `<div class="unit">${esc(unit(p))}</div>` : ''}</div><table>${rows(p).map(([k, v]) => `<tr><td>${esc(k)}</td><td ${e}>${esc(v)}</td></tr>`).join('')}</table></div></div>
<div class="photos"></div><div class="tags${tags.length ? '' : ' hide'}">${tags.map(t => `<span class="tag" ${e}>${esc(t)}</span>`).join('')}</div><div class="descRow"><div class="desc" ${e}></div><div class="ophoto"></div></div>
<div class="foot"><div><b>${esc(name)}</b><div class="sub">${esc([s.owner && `대표 공인중개사 ${s.owner}`, s.reg && `등록번호 ${s.reg}`].filter(Boolean).join(' · '))}</div></div><div class="tel">${s.tel ? `☎ ${esc(s.tel)}` : ''}</div></div><div class="note">${other(p) ? FROM : ''}${NOTE}</div>`;
    paint(); words(); photos();
  }
  function paint() { const [, c, tint, line, phone] = THEMES[set.color], st = q('#rpSheet').style; st.setProperty('--c', c); st.setProperty('--tint', tint); st.setProperty('--line', line); st.setProperty('--phone', phone); }
  function words() {
    q('h1').textContent = q('#rpTitle').value.trim() || P.name || `${P.type || '매물'} ${P.trade || ''}`;
    const { items, text, lack } = Paper.said(q('#rpDesc').value, set, DB.shop, P); q('#rpLack').textContent = lack.length ? `이 매물에는 ${lack.join('와 ')}가 없습니다. 설정의 사무소 정보에 적어 두면 여기에 들어갑니다.` : '';
    q('.desc').textContent = text; const no = !text; q('.desc').classList.toggle('hide', no);
    q('.ophoto').innerHTML = set.photo ? `<img src="${set.photo}" alt="업소 사진">` : ''; q('.ophoto').classList.toggle('hide', !set.photo); q('.descRow').classList.toggle('hide', no && !set.photo); q('[data-r=unphoto]').hidden = !set.photo;
    q('#rpItems').innerHTML = set.desc ? items.map(x => `<button type="button" data-item="${esc(x)}" aria-pressed="${!set.hide.includes(x)}">${esc(x)}</button>`).join('') : '';
  }
  function photos() { const n = esc(shop().name || '업소명'), l = on.filter(s => data.get(key(s))), el = q('.photos'); el.className = `photos n${l.length}${l.length ? '' : ' hide'}`; el.innerHTML = l.map((s, i) => `<div class="ph"><img src="${data.get(key(s))}" alt="매물 사진 ${i + 1}">${other(P) ? '' : `<div class="wm">${n}</div>`}</div>`).join(''); }
  function pick() { q('#rpN').value = String(Math.max(1, on.length)); q('#rpN').disabled = !all.length; document.querySelectorAll('#rpBox [data-pick]').forEach(b => b.setAttribute('aria-pressed', on.includes(all[b.dataset.pick]))); }
  // 사진은 글자(data URL)로 바꿔야 그림 파일에 들어간다. 문제가 있으면 안내 글을 돌려준다
  async function grab(s) { try { if (s.id) return await Photos.full(s.id); if (/^data:image\//.test(s.u)) return s.u; const r = await fetch(s.u); if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return await url(await r.blob()); } catch { /* 부른 쪽에서 알린다 */ } return ''; }
  async function load(s) {
    if (data.get(key(s))) return ''; const u = await grab(s);
    data.set(key(s), u); if (!u) return '불러오지 못한 사진은 빼고 만들었습니다.';
    return s.id && await Paper.tiny(u) ? Paper.TINY : '';
  }
  const url = b => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(b); });
  async function pin(my) {
    if (!Gate.LIVE) return '데모에서는 지도 없이 만듭니다.'; if (!Gate.me?.hosted) return '서버를 연결하지 않아 지도 없이 만들었습니다.'; if (!P.addr && !num(P.lat)) return '주소가 없어 지도 없이 만들었습니다.';
    const r = await Paper.pin(P, DB.shop.addr, Gate.call); if (my !== turn) return ''; if (r.error) return `지도 없이 만들었습니다. ${r.error}.`;
    map = r.src; q('.map').innerHTML = `<img src="${map}" alt="위치 지도">`; q('#rpSheet').classList.remove('nomap'); return '';
  }
  async function png() {
    tell('이미지를 만드는 중입니다.'); const el = q('#rpSheet'), w = el.offsetWidth, h = el.offsetHeight, c = el.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('[contenteditable]').forEach(x => { x.removeAttribute('contenteditable'); x.removeAttribute('spellcheck'); });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject width="${w}" height="${h}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${CSS}</style>${new XMLSerializer().serializeToString(c)}</div></foreignObject></svg>`, img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    try {
      await img.decode(); const k = document.createElement('canvas'); const z = Math.min(3, Math.sqrt(4e7 / (w * h)), 16000 / h); k.width = Math.round(w * z); k.height = Math.round(h * z); const g = k.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, k.width, k.height); g.scale(z, z); g.drawImage(img, 0, 0);
      const b = await new Promise(ok => k.toBlob(ok, 'image/png')); if (!b) throw Error(); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `매물보고서_${(P.naver || F.full({ addr: P.addr, name: P.name }) || '물건').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); tell('PNG로 저장했습니다. 다운로드 폴더를 확인해 주세요.');
    } catch { tell('이미지를 만들지 못했습니다. ‘PDF 저장, 인쇄’를 이용해 주세요.'); }
  }
  // 물건을 다시 읽어 제목과 설명만 바꾼다. 그사이 다른 직원이 고친 내용을 덮지 않는다
  async function store() { const x = P && byId('props', P.id); if (!x) return; const t = q('#rpTitle').value.trim(), d = q('#rpDesc').value.trim(); let same = true; if (t !== (x.rpTitle ?? x.title ?? '')) { x.rpTitle = t; same = false; } if (d !== (x.rpDesc ?? x.map?.desc ?? '').trim()) { x.rpDesc = d; same = false; } if (!same) await persist('props'); }
  function bind(el) {
    el.addEventListener('click', async e => {
      const b = e.target.closest('button'); if (!b) return; const { r, pick: i, item: t } = b.dataset;
      if (r === 'close') return close(); if (r === 'png') return png(); if (r === 'print') { document.activeElement?.blur?.(); setTimeout(print, 80); return; } if (r === 'photo') return q('#rpFile').click(); if (r === 'unphoto') { set.photo = ''; words(); return keep(); }
      if (t !== undefined) { set.hide = set.hide.includes(t) ? set.hide.filter(x => x !== t) : [...set.hide, t]; words(); return keep(); }
      if (i !== undefined) { const s = all[i], my = turn; if (on.includes(s)) { if (on.length < 2) return tell('사진은 한 장 이상 넣어 주세요.'); on = on.filter(x => x !== s); } else { if (on.length >= MAX) return tell(`사진은 ${MAX}장까지 넣을 수 있습니다. 먼저 다른 사진을 빼 주세요.`); on.push(s); } pick(); const m = await load(s); if (my === turn) { photos(); tell(m); } }
    });
    el.addEventListener('input', e => { if (['rpTitle', 'rpDesc'].includes(e.target.id)) words(); });
    el.addEventListener('change', async e => {
      const x = e.target, my = turn;
      if (x.name === 'rpColor') { set.color = x.value; paint(); return keep(); } const on1 = { rpOn: 'desc', rpHead: 'head', rpTail: 'tail' }[x.id]; if (on1) { set[on1] = x.checked; words(); return keep(); } if (['rpTitle', 'rpDesc'].includes(x.id)) return store();
      if (x.dataset.w) { set.shop = { ...set.shop, [x.dataset.w]: x.value.trim() }; build(); if (map) q('#rpSheet').classList.remove('nomap'); return keep(); }
      if (x.id === 'rpN') { const n = +x.value; if (n < on.length) on = on.slice(0, n); else for (const s of all) if (on.length < n && !on.includes(s)) on.push(s); set.n = n; keep(); const r = (await Promise.all(on.map(load))).find(Boolean); if (my !== turn) return; pick(); photos(); tell(on.length < n ? `등록한 사진이 ${on.length}장뿐입니다.` : r || ''); }
      if (x.id === 'rpFile' && x.files[0]) { const f = x.files[0]; x.value = ''; try { const r = await Photos.shrink(f, 800); if (my !== turn) return; set.photo = r.f; words(); await keep(); } catch (err) { tell(err.message + '.'); } }
    });
    // 글자만 붙여 넣는다
    el.addEventListener('paste', e => { if (!e.target.closest?.('[contenteditable]')) return; e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); });
  }
  return { open, close, grab };
})();
