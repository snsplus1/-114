/* 고른 매물 여러 건을 한꺼번에 보고서로 (PC와 휴대폰이 함께 쓴다). A4 한 쪽에 1건에서 8건까지 넣는다.
   의뢰인, 전화, 메모, 동과 호수는 넣지 않는다.
   o: shop() 사무소 정보, set() 매물 보고서의 설정, keep { get, set } 이 화면의 설정, photos(p) 사진들, grab(s, id) 사진을 data URL로, map(p) 지도 그림,
      print PC에서 인쇄, pdf(pages, long) 휴대폰에서 PDF 파일 만들기, small 휴대폰인지 */
globalThis.Many = (() => {
  let D = null, turn = 0;
  const close = () => { if (D?.open) D.close(); };
  // 여러 개를 한꺼번에 하되 동시에 n개까지만
  async function each(l, n, f) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, l.length) }, async () => { while (i < l.length) { const k = i++; await f(l[k], k); } })); }
  // shot: 지도 그림. 있으면 매물 보고서 대신 지도 한 장을 만든다
  async function open(list, o, shot) {
    close(); const { esc } = o, d = D = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'mr' })), first = ++turn;
    const [kept, rp, shop] = await Promise.all([o.keep.get(), o.set(), o.shop()]); if (first !== turn) return d.remove();
    const set = { per: 4, color: rp.color, ...kept }, says = { desc: true, head: false, tail: false, ...rp, hide: Array.isArray(rp.hide) ? rp.hide : [] }; if (!Paper.THEMES[set.color]) set.color = 'blue'; if (!(set.per >= 1 && set.per <= 8)) set.per = 4;
    d.setAttribute('aria-label', shot ? '지도 출력' : '선택한 매물 보고서');
    d.innerHTML = `<h2>${shot ? '지도 출력' : `선택한 매물 ${list.length}건 보고서`}</h2><div class="mrset"><label${shot ? ' hidden' : ''}>한 쪽에<select name="per">${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}"${n === set.per ? ' selected' : ''}>${n}건씩</option>`).join('')}</select></label><label>색상<select name="color">${Object.entries(Paper.THEMES).map(([k, t]) => `<option value="${k}"${k === set.color ? ' selected' : ''}>${t[0]}</option>`).join('')}</select></label>${shot ? '<label class="mrt">제목<input name="title" maxlength="40" value="매물 지도" autocomplete="off"></label>' : ''}<p class="help">${shot ? '지금 화면에 보이는 지도와 말풍선이 그대로 들어갑니다.' : '의뢰인, 전화, 메모, 동과 호수는 들어가지 않습니다.'}</p></div><p role="status"></p><div class="mrout" tabindex="0" aria-label="보고서 미리보기"></div>
<div class="mrbtn">${o.print ? '<button type="button" class="main" data-m="print">PDF 저장, 인쇄</button><button type="button" data-m="save">이미지로 저장</button>' : '<button type="button" class="main" data-m="pdf">PDF 보내기</button><button type="button" data-m="send">사진 보내기</button><button type="button" data-m="save">이미지 저장</button>'}<button type="button" data-m="close">닫기</button></div>`;
    const q = s => d.querySelector(s), tell = t => { q('[role=status]').textContent = t; }, pics = new Map(), maps = new Map(); let pages = [], my = 0;
    const free = () => { pages.forEach(p => URL.revokeObjectURL(p.url)); pages = []; };
    d.onclose = () => { my = -1; free(); d.remove(); if (D === d) D = null; };
    const pic = (s, id) => { const k = s.id || s.u; if (!pics.has(k)) pics.set(k, Promise.resolve(o.grab(s, id)).catch(() => '')); return pics.get(k); }, map = p => { if (!maps.has(p.id)) maps.set(p.id, Promise.resolve(o.map(p)).catch(() => '')); return maps.get(p.id); };
    const buttons = on => { const f = on && pages.length ? files() : null; d.querySelectorAll('.mrbtn button').forEach(b => { const m = b.dataset.m; b.disabled = m !== 'close' && (!f || ((m === 'send' || m === 'pdf') && !navigator.canShare?.({ files: m === 'send' ? f : [new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })] }))); }); };
    const name = `${shot ? '매물지도' : `매물보고서_${list.length}건`}_${new Date().toLocaleDateString('sv')}`, files = () => pages.map((p, i) => new File([p.blob], `${name}${pages.length > 1 ? `_${i + 1}` : ''}.jpg`, { type: 'image/jpeg' }));
    async function make() {
      const t = ++my, here = () => t === my && d.open, per = set.per, total = Math.ceil(list.length / per); let lost = 0, blur = false; free(); q('.mrout').innerHTML = ''; buttons(false);
      const put = async (c, n) => { const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .93)), width = c.width, height = c.height; c.width = c.height = 0; if (!here()) return false; if (!blob) { tell('만들지 못했습니다. 다시 눌러 주세요.'); return false; } const url = URL.createObjectURL(blob); pages.push({ url, blob, width, height }); q('.mrout').append(Object.assign(new Image(), { src: url, alt: `${n}쪽` })); return true; };
      if (shot) { if (await put(await Paper.mapPage(shot, { shop, color: set.color, title: q('[name=title]').value.trim() || '매물 지도' }), 1)) { buttons(true); tell(shop.name ? '지도를 만들었습니다.' : '지도를 만들었습니다. 업소 이름과 전화는 설정의 사무소 정보를 적으면 나옵니다.'); } return; }
      tell('사진을 불러오는 중입니다.');
      for (let n = 0; n < total; n++) {
        const l = list.slice(n * per, (n + 1) * per), its = [];
        await each(l, 4, async (p, i) => {
          const ss = o.photos(p).slice(0, per === 1 ? 6 : 1), photos = (await Promise.all(ss.map(s => pic(s, p.id)))), good = photos.filter(Boolean); lost += photos.length - good.length;
          if (!blur) for (const [k, u] of photos.entries()) if (u && ss[k].id && await Paper.tiny(u)) blur = true;
          its[i] = { p, photos: good, photo: good[0], map: per === 1 || !good.length ? await map(p) : '', other: !!p.office && !Paper.same(shop, p.office), title: String(p.rpTitle ?? p.title ?? '').trim() || p.name || '', desc: Paper.said(p.rpDesc ?? p.map?.desc ?? '', says, shop, p).text };
        });
        if (!here()) return; tell(`보고서를 만드는 중입니다. ${n + 1} / ${total}쪽`);
        const x = its[0], c = per === 1 ? await Paper.alone(x.p, { shop, other: x.other, color: set.color, title: x.title || `${x.p.type || '매물'} ${x.p.trade || ''}`, desc: x.desc, photos: x.photos, map: x.map }) : await Paper.sheet(its, { shop, color: set.color, per, start: n * per, no: n + 1, total });
        if (!await put(c, n + 1)) return;
      }
      buttons(true); tell([`모두 ${total}쪽입니다.`, lost && '불러오지 못한 사진은 빼고 만들었습니다.', blur && Paper.TINY, !shop.name && '업소 이름과 전화는 설정의 사무소 정보를 적으면 나옵니다.'].filter(Boolean).join(' '));
    }
    const run = () => make().catch(() => { if (d.open) tell(shot ? '지도를 만들지 못했습니다. 닫고 다시 눌러 주세요.' : '보고서를 만들지 못했습니다. 선택한 매물 수를 줄여 주세요.'); });
    q('.mrset').onchange = e => { if (e.target.name === 'title') return void run(); set[e.target.name] = e.target.name === 'per' ? +e.target.value : e.target.value; o.keep.set({ per: set.per, color: set.color }); run(); };
    const share = async f => { try { await navigator.share({ files: f }); } catch (e) { if (e.name !== 'AbortError') tell('보내기 창을 열지 못했습니다. ‘이미지 저장’을 이용해 주세요.'); } };
    q('.mrbtn').onclick = async e => {
      const m = e.target.closest('button')?.dataset.m; if (m === 'close') return d.close(); if (!m || !pages.length) return;
      if (m === 'send') return share(files()); if (m === 'save') { for (const f of files()) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); await new Promise(ok => setTimeout(ok, 250)); } return tell(o.small ? '이미지를 저장했습니다. 저장되지 않으면 미리보기를 길게 눌러 저장하세요.' : '이미지로 저장했습니다. 다운로드 폴더를 확인해 주세요.'); }
      if (m === 'pdf') { const l = await Promise.all(pages.map(async p => ({ width: p.width, height: p.height, b: new Uint8Array(await p.blob.arrayBuffer()) }))); return share([new File([o.pdf(l, !!shot)], `${name}.pdf`, { type: 'application/pdf' })]); }
      const b = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'mrPrint' })); b.append(...pages.map(p => Object.assign(new Image(), { src: p.url, alt: '' }))); await Promise.all([...b.children].map(i => i.decode().catch(() => {}))); const wide = pages[0].width > pages[0].height; document.body.classList.add('mrp'); document.body.classList.toggle('mrw', wide); print(); document.body.classList.remove('mrp', 'mrw'); b.remove();
    };
    d.showModal(); run();
  }
  return { open, close, map: (shot, o) => open([], o, shot) };
})();
