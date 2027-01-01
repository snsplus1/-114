/* 세븐지도 연동. 이실장, 부동산서브, 부동산뱅크 → 세븐지도 → 이 프로그램의 물건관리.
   지도 서버의 규칙을 그대로 따른다: 새 매물과 바뀐 매물만 다시 읽고, 하루 한 번은 모두 확인하고,
   목록을 80%보다 적게 읽었으면 아무것도 지우지 않는다. 금액은 지도에서 만원, 여기서는 원이다. */
globalThis.MapSync = (() => {
  const TYPE = { 상가점포: '상가', 상가건물: '건물', '빌딩/건물': '건물', '토지/임야': '토지', '전원/농가': '단독/다가구', 재건축: '재건축/재개발', 재개발: '재건축/재개발', 아파트분양권: '분양권', 주상복합분양권: '분양권', 오피스텔분양권: '분양권', 주택: '단독/다가구', 창고: '공장/창고', 공장: '공장/창고' };
  const SITES = ['이실장', '부동산서브', '부동산뱅크', '세븐지도'];
  const DAY = 86400000, won = v => (Number(v) > 0 ? Math.round(Number(v) * 10000) : '');
  const text = v => (v === null || v === undefined ? '' : String(v));
  const url = (u, base) => { try { const x = new URL(u, base); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch { return ''; } };
  const STATE = { 완료: '거래완료', 진행중: '계약중' };

  async function json(base, path, opt) {
    let r;
    try { r = await fetch(base + path, { credentials: 'omit', ...opt }); } catch { throw new Error('세븐지도 서버에 연결하지 못했습니다'); }
    const d = await r.json().catch(() => null);
    if (!r.ok || !d) throw Object.assign(new Error(d?.error || `세븐지도 응답 오류 ${r.status}`), { status: r.status });
    return d;
  }
  const post = (base, path, body, method = 'POST') => json(base, path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  // 지도 매물 한 건 → 물건관리 한 건. old의 의뢰인, 전화, 메모처럼 여기서만 쓰는 값은 그대로 둔다
  function toProp(d, sig, base, old) {
    const trade = d.trade_type === '매매' || d.trade_type === '전세' ? d.trade_type : '월세', st = d.ad_ended ? '광고종료' : STATE[d.contract_status] || '';
    const p = { ...old, id: old?.id || `m_${d.no}`, trade, type: RankCore.TYPES.includes(d.category) ? d.category : TYPE[d.category] || '기타',
      src: d.source_kind === 'ieseljang' || /^IE_/.test(d.no) ? '이실장' : SITES.includes(d.source) ? d.source : '세븐지도',
      addr: text(d.address), title: text(d.title) === text(d.address) ? '' : text(d.title), lat: d.lat || '', lng: d.lng || '',
      price: won(trade === '매매' ? d.price : d.deposit), rent: trade === '월세' ? won(d.price) : '', fee: won(d.manage_fee),
      floor: [d.floor, d.all_floor].map(text).filter(Boolean).join('/'), area: text(d.real_area), supply: text(d.supply_area), naver: text(d.naver_id) || old?.naver || '',
      use: text(d.building_use) || old?.use || '', images: (Array.isArray(d.images) ? d.images : []).map(u => url(u, base)).filter(Boolean), map: { ...d, sig, st } };
    if (!old) p.state = st || '광고중';
    else if (st !== old.map.st) p.state = st || '광고중';
    return p;
  }
  const kept = p => Object.keys(p).some(k => /^(ask|fav)_/.test(k)) || p.owner || p.phone || p.keeper || p.keeperTel || p.memo || ['계약중', '거래완료'].includes(p.state) || p.map.exclusivity;

  /* 다시 등록하면 매물번호가 바뀌므로 주소(번지까지), 거래와 금액, 면적이 같으면 같은 매물로 본다.
     둘 다 적힌 층이나 동, 호가 서로 다르면 다른 매물이다. */
  const place = a => { const t = text(a).trim().replace(/\s+/g, ' ').replace(/(\d)번지/, '$1').replace(/^([가-힣]{2,}?)(?:특별자치시|특별자치도|특별시|광역시|시|도) /, '$1 '), m = /^.*?[가-힣\d.]+(?:동|가|리|읍|면|로|길)\s*(?:산\s*)?\d+(?:-\d+)?(?!\d|-\d|가|동|길|로|번길|층|호)/.exec(t); return { lot: (m ? m[0] : t).replace(/\s/g, ''), rest: m ? t.slice(m[0].length) : '' }; };
  const unit = (p, k, w) => text(p[k]).replace(/\D/g, '') || new RegExp(`(\\d+)${w}`).exec(place(p.addr).rest)?.[1] || '', story = p => /^(?:B|지하\s*)?\d+/i.exec(text(p.floor).split('/')[0].trim())?.[0].replace(/^지하\s*/, 'B').toUpperCase() || '';
  const num = v => Number(String(v ?? '').replace(/[^\d.]/g, '')) || 0, clash = (a, b) => a && b && a !== b;
  const alike = (a, b) => a.trade === b.trade && num(a.price) === num(b.price) && num(a.rent) === num(b.rent) && !num(a.area) === !num(b.area) && Math.abs(num(a.area) - num(b.area)) < 0.1 && place(a.addr).lot === place(b.addr).lot
    && !clash(story(a), story(b)) && !clash(unit(a, 'dong', '동'), unit(b, 'dong', '동')) && !clash(unit(a, 'ho', '호'), unit(b, 'ho', '호'));

  /* 지도의 모든 매물과 사진 주소를 받아 물건 목록에 반영한다. 바뀐 것만 상세를 다시 읽는다.
     pick이 없으면 지도와 똑같이 맞춘다. pick이 있으면 고른 출처의 새 매물만 더하고, 있던 매물은 지우거나 덮어쓰지 않는다.
     drop: 물건관리에서 지운 매물의 지도 번호.
     srcs: 고르지 않은 출처라 넘긴 매물 { 지도 번호: 출처 }. 다음에 상세를 다시 읽지 않으려고 기억한다 */
  async function pull(base, props, { full = false, log = () => {}, pick = null, srcs = {}, drop = [] } = {}) {
    const rows = new Map(); let total = null;
    for (let n = 1; n <= 60; n++) {
      const d = await json(base, `/api/products?limit=300&page=${n}`), before = rows.size;
      total = d.total ?? total;
      for (const r of d.items || []) rows.set(r.no, r);
      if (rows.size === before || rows.size >= total) break;
    }
    const old = new Map(props.filter(p => p.map?.no).map(p => [p.map.no, p]));
    if (total === null || rows.size < total * 0.8 || (!rows.size && old.size)) throw new Error(`지도 목록을 일부만 읽었습니다(${rows.size}/${total ?? '?'}건). 물건은 그대로 두었습니다`);
    for (let i = drop.length; i--;) if (!rows.delete(drop[i])) drop.splice(i, 1); // 직원이 지운 매물은 다시 받지 않는다. 지도에서도 내려가면 잊는다
    const stat = { new: 0, changed: 0, same: 0, removed: 0, ended: 0, errors: 0, skipped: 0, kept: 0 }, got = new Map(), todo = [];
    if (pick) return add();
    const gone = props.filter(p => p.map?.no && !rows.has(p.map.no)), moved = new Map(); // 다시 등록해 번호만 바뀐 매물은 적어 둔 의뢰인, 메모를 이어 간다
    for (const r of rows.values()) { const sig = JSON.stringify(r); let o = old.get(r.no); if (!o) { const l = toProp(r, sig, base), i = gone.findIndex(p => alike(p, l)); if (i >= 0) { o = gone.splice(i, 1)[0]; moved.set(o.map.no, r.no); } } if (o && o.map.no === r.no && o.map.sig === sig && !full) { got.set(r.no, o); stat.same++; } else todo.push([r, sig, o]); }
    let i = 0, done = 0;
    await Promise.all([0, 1, 2, 3].map(async () => {
      while (i < todo.length) {
        const [r, sig, o] = todo[i++];
        try {
          const d = await json(base, `/api/products/${encodeURIComponent(r.no)}`);
          if (d.no !== r.no) throw new Error('다른 매물');
          const p = toProp({ ...r, ...d }, sig, base, o);
          if (!o) stat.new++; else if (JSON.stringify(p) === JSON.stringify(o)) stat.same++; else stat.changed++;
          got.set(r.no, p);
        } catch { stat.errors++; if (o) got.set(r.no, o); } // 이번에 못 읽은 매물은 있던 것을 그대로 둔다
        if (++done % 10 === 0 || done === todo.length) log(`세븐지도에서 매물을 받는 중입니다. ${done}/${todo.length}`);
      }
    }));
    const out = [];
    for (const p of props) {
      const no = p.map?.no && (moved.get(p.map.no) || p.map.no);
      if (!no) out.push(p);
      else if (got.has(no)) { out.push(got.get(no)); got.delete(no); }
      else if (kept(p)) { if (p.state === '광고중') { out.push({ ...p, state: '광고종료' }); stat.ended++; } else out.push(p); }
      else stat.removed++;
    }
    return { props: [...got.values(), ...out], stat, total: rows.size };

    // 고른 출처의 새 매물만 더한다
    async function add() {
      const naver = new Set([...rows.values()].map(r => text(r.naver_id)).filter(Boolean)), list = [...props], at = new Map(list.map((p, i) => [p.map?.no, i])), fresh = [];
      const what = r => { const l = toProp(r, '', base); return [l.trade, l.price, l.rent, l.area, l.addr, l.map.st].join('|'); };
      const read = async (r, o) => { const d = await json(base, `/api/products/${encodeURIComponent(r.no)}`); if (d.no !== r.no) throw new Error('다른 매물'); return toProp({ ...r, ...d }, JSON.stringify(r), base, o); };
      list.forEach((p, i) => { if (p.map?.no && !rows.has(p.map.no) !== !!p.map.gone) { const { gone, ...m } = p.map; list[i] = { ...p, map: gone ? m : { ...m, gone: true } }; } }); // 지도에서 내려간 표시. 물건은 그대로 두고, 지울 수만 있게 한다
      // 있던 매물과 같으면 건너뛴다. 매물번호가 바뀌었으면 번호만 새것으로 잇는다
      const twin = (l, r) => {
        const same = list.map((p, i) => [p, i]).filter(([p]) => alike(p, l)), hit = same.find(([p]) => p.map?.gone) || same[0]; if (!hit) return false;
        const [p, i] = hit, id = text(r.naver_id), q = { ...p }; if (id && !naver.has(text(p.naver))) q.naver = id;
        if (p.map?.gone) { const { gone, ...m } = p.map; q.map = { ...m, no: r.no, sig: JSON.stringify(r), naver_id: q.naver }; at.set(r.no, i); }
        if (JSON.stringify(q) !== JSON.stringify(p)) list[i] = q;
        stat.skipped++; return true;
      };
      for (const r of rows.values()) {
        const i = at.get(r.no), o = list[i];
        if (o) { if (!pick.includes(o.src) || what(JSON.parse(o.map.sig)) === what(r)) stat.same++; else todo.push([r, o]); } // 금액이나 상태가 바뀐 같은 번호의 매물만 고친다
        else if (srcs[r.no] && !pick.includes(srcs[r.no])) stat.same++;
        else todo.push([r]);
      }
      const work = todo.filter(([r, o]) => o || !(/^IE_/.test(r.no) || r.source_kind === 'ieseljang') || pick.includes('이실장')).filter(([r, o]) => o || !(srcs[r.no] || /^IE_/.test(r.no)) || !twin(toProp(r, '', base), r)), read1 = new Map();
      let i = 0, done = 0;
      await Promise.all([0, 1, 2, 3].map(async () => { while (i < work.length) { const [r, o] = work[i++]; try { read1.set(r.no, await read(r, o)); } catch { stat.errors++; } if (++done % 10 === 0 || done === work.length) log(`세븐지도에서 매물을 받는 중입니다. ${done}/${work.length}`); } }));
      for (const [r, o] of work) {
        const p = read1.get(r.no); if (!p) continue;
        if (o) { list[at.get(r.no)] = p; stat.changed++; continue; }
        if (!pick.includes(p.src)) { srcs[r.no] = p.src; continue; }
        if (twin(p, r)) { srcs[r.no] = p.src; continue; }
        list.push(p); fresh.push(p); stat.new++;
      }
      for (const no of Object.keys(srcs)) if (!rows.has(no)) delete srcs[no];
      stat.kept = list.filter(p => p.map?.gone).length;
      const n = new Set(fresh); return { props: [...fresh, ...list.filter(p => !n.has(p))], stat, total: rows.size };
    }
  }
  const status = base => json(base, '/api/admin/ieseljang/status').then(s => ({ hours: Number(s.auto_hours) || 0, last: (s.last_ok || 0) * 1000, running: !!s.running, error: s.last_error || '', progress: s.progress || {} }));
  // 지도 서버가 새로 가져왔거나 주기가 지났으면 받을 때다
  const due = (st, s, now) => !st.last || (s && s.last > (st.seen || 0)) || now - st.last >= (s?.hours || st.hours || 24) * 3600000;

  // 이실장: 아이디를 저장해 둔 지도 서버가 직접 가져온다
  async function ieSync(base, pw, log, wait = 3000) {
    await post(base, '/api/admin/ieseljang/sync', { admin_password: pw });
    for (let n = 0; n < 400; n++) {
      await new Promise(r => setTimeout(r, wait));
      const s = await status(base);
      if (!s.running) { if (s.error) throw new Error(`이실장을 가져오지 못했습니다: ${s.error}`); return; }
      log(`지도 서버가 이실장 매물을 가져오는 중입니다. ${s.progress.total ? `${s.progress.done}/${s.progress.total}` : ''}`);
    }
    throw new Error('이실장 가져오기가 20분 안에 끝나지 않았습니다');
  }

  /* 부동산서브, 부동산뱅크에서 읽은 매물 하나 → 지도 등록 양식 */
  function record(site, row, d) {
    const L = d.listing, T = N2M.TRADE[L.offerGbn] || '', fee = N2M.manageWon(L.managementFee), n = v => (Number(v) > 0 ? Number(v) : null);
    const lot = d.lot || L.jibun || '', place = row.place || [L.city, L.gu, L.dongArea, lot].filter(Boolean).join(' ');
    return { address: [place, L.complexName].filter(Boolean).join(' '), place, exact: !!(row.place || lot), category: N2M.OFFERINGS[L.offeringsGbn] || '미분류', trade_type: T, title: L.feature || L.complexName || place,
      lat: n(L.lat), lng: n(L.lng), deposit: T === '매매' ? null : n(L.deposit), price: T === '매매' ? n(L.dealPrice) : T === '전세' ? null : n(L.rent), manage_fee: fee ? fee / 10000 : null,
      supply_area: n(L.supplySpace), real_area: n(L.exclusiveSpace), floor: text(L.floor), all_floor: text(L.totalFloor), options: d.options || [], desc: L.description || '',
      agent_name: text(d.office?.owner), office_name: text(d.office?.name), office_tel: text(d.office?.tel), direction: N2M.DIRECTION[L.direction] || '', rooms: n(L.rooms), toilets: n(L.baths), parking_count: n(L.totalParking),
      move_in_date: text(L.moveIn), completion_date: text(L.buildDate), building_use: text(L.buildingUse), naver_id: row.naver || '', source: site };
  }
  /* 세븐지도를 거치지 않고 사이트에서 읽은 매물 하나를 물건 목록(list)에 바로 넣는다. got: { 사이트 매물 열쇠: 서명 }
     이미 가져온 매물은 금액과 사진만 고치고, 같은 매물이 있으면 열쇠만 적어 두어 다음에 다시 읽지 않는다 */
  const back = ({ off, ...p }) => (off && p.state === '광고종료' ? { ...p, state: '광고중' } : p); // 끝났던 광고를 다시 올렸다
  /* 사이트 목록에서 빠진 매물. 그 물건을 올린 다른 사이트도 없으면 ‘광고종료’로 바꾼다. 물건은 지우지 않는다
     pre: 사이트 열쇠의 앞글자, keys: 지금 광고 중인 열쇠. 목록을 끝까지 읽었을 때만 부른다 */
  function ended(list, pre, keys) {
    let n = 0;
    list.forEach((p, i) => {
      const gone = Object.keys(p.got || {}).filter(k => k.startsWith(pre) && p.got[k] && !keys.has(k)); if (!gone.length) return;
      const got = { ...p.got, ...Object.fromEntries(gone.map(k => [k, ''])) }, q = { ...p, got };
      if (!p.map?.no && SITES.includes(p.src) && p.state === '광고중' && Object.values(got).every(v => !v)) { q.state = '광고종료'; q.off = 1; n++; }
      list[i] = q;
    });
    return n;
  }
  const has = (list, row) => list.some(p => p.got?.[row.key] === row.sig);
  // 예전 판이 네이버에서 읽어 둔 사진 주소는 쓰지 않는다. 사진은 매물을 올린 사이트에서만 받는다
  const NV = /^https?:\/\/[\w.-]+\.(?:pstatic\.net|naver\.com|naver\.net)\//, own = l => (l || []).filter(u => !NV.test(u));
  function take(list, site, row, d, id, drop = () => {}) {
    const rec = record(site, row, d); rec.address = rec.place; rec.images = own(d.images).slice(0, 30); delete rec.place; delete rec.exact;
    const p = { ...toProp(rec, '', undefined), id, name: text(d.listing.complexName), got: { [row.key]: row.sig } }, at = list.findIndex(x => x.got && row.key in x.got);
    if (at >= 0) {
      const o = back(list[at]), pics = o.pics || {}, out = p.images.length ? Object.keys(pics).filter(u => !p.images.includes(u)) : [], ids = out.map(u => pics[u]); if (ids.length) drop(ids); // 사이트에서 뺀 사진
      const had = o.pics ? { photos: (o.photos || []).filter(x => !ids.includes(x)), pics: Object.fromEntries(Object.entries(pics).filter(([u]) => !out.includes(u))) } : {};
      list[at] = { ...o, ...had, price: p.price, rent: p.rent, fee: p.fee, naver: p.naver || o.naver, images: p.images.length ? p.images.filter(u => !pics[u]) : own(o.images), map: o.map?.no ? o.map : { ...o.map, ...p.map }, got: { ...o.got, ...p.got } }; return 'changed'; }
    const i = list.findIndex(x => alike(x, p) || (p.naver && text(x.naver) === p.naver));
    if (i >= 0) { const o = back(list[i]); list[i] = { ...o, ...(own(o.images).length || o.photos?.length ? { images: own(o.images) } : { images: p.images }), naver: list[i].naver || p.naver, got: { ...list[i].got, ...p.got } }; return 'skipped'; }
    list.unshift(p); return 'new';
  }
  // 같은 매물이 이미 지도에 있는지 (이실장과 서브에 함께 올린 매물)
  const twin = (list, r) => list.find(x => x.trade_type === r.trade_type && Math.abs(x.lat - r.lat) < 1e-4 && Math.abs(x.lng - r.lng) < 1e-4
    && (x.price || 0) === (r.price || 0) && (x.deposit || 0) === (r.deposit || 0) && Math.abs((x.real_area || 0) - (r.real_area || 0)) < 0.6 && text(x.floor) === r.floor);

  async function photos(base, urls, address, log) {
    const out = [];
    for (const u of [...new Set(urls)].slice(0, 30)) {
      try {
        let r = await fetch(u, { credentials: 'omit' });
        if (!r.ok && /landthumb/.test(u)) r = await fetch(`${u}?type=m562`, { credentials: 'omit' });
        const b = await r.blob(); if (!r.ok || !/^image\//.test(b.type)) throw 0;
        const f = new FormData(); f.append('file', b, `photo.${{ 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[b.type] || 'jpg'}`); f.append('address', address);
        const a = await json(base, '/api/images/upload', { method: 'POST', body: f }); if (!a.url) throw 0;
        out.push(a.url);
      } catch { log.miss = (log.miss || 0) + 1; }
    }
    return out;
  }
  /* 사이트에서 읽은 매물을 지도에 올린다. links: { 사이트 매물 열쇠: { no, sig, mine } }
     collect(known, onItem)은 { keys, complete }를 준다. 광고가 끝난 매물은 내가 올린 것만 지도에서 내린다. */
  async function push(base, site, links, collect, log) {
    const list = (await json(base, '/api/products?limit=300&page=1')), all = [...list.items];
    for (let n = 2; all.length < list.total && n < 60; n++) { const d = await json(base, `/api/products?limit=300&page=${n}`); if (!d.items?.length) break; all.push(...d.items); }
    const live = new Set(all.map(x => x.no)), stat = { new: 0, changed: 0, same: 0, removed: 0, twins: 0, rough: 0, errors: [], miss: 0 };
    const known = row => { const k = links[row.key]; const ok = k && k.sig === row.sig && live.has(k.no); if (ok) stat.same++; return ok; };
    const r = await collect(known, async (row, d) => {
      const rec = record(site, row, d), old = links[row.key];
      if (!rec.lat || !rec.lng) { const g = await json(base, `/api/geocode?query=${encodeURIComponent(rec.place)}`); if (!g.lat) throw new Error('주소의 위치를 찾지 못했습니다'); Object.assign(rec, { lat: +g.lat, lng: +g.lng }); }
      if (!rec.exact) stat.rough++;
      const same = !(old?.mine && live.has(old.no)) && twin(all, rec);
      if (same) { links[row.key] = { no: same.no, sig: row.sig, mine: false }; stat.twins++; return; }
      const address = rec.address; delete rec.place; delete rec.exact;
      rec.images = await photos(base, d.images || [], address, stat);
      if (old?.mine && live.has(old.no)) { await post(base, `/api/listings/${encodeURIComponent(old.no)}`, rec, 'PUT').then(x => { if (x.error) throw new Error(x.error); }); old.sig = row.sig; stat.changed++; return; }
      const a = await post(base, '/api/listings', rec);
      if (a.error) throw new Error(a.error);
      let no = a.no || a.item?.no || a.record?.no || a.listing?.no;
      if (!no) { // 번호를 돌려주지 않으면 새로 생긴 매물에서 찾는다
        const q = await json(base, `/api/products?limit=300&sval=${encodeURIComponent(address)}`);
        no = (q.items || []).find(x => !live.has(x.no) && x.address === address)?.no;
      }
      if (!no) throw new Error('지도에 올렸지만 번호를 확인하지 못했습니다. 지도에서 확인해 주세요');
      live.add(no); links[row.key] = { no, sig: row.sig, mine: true }; stat.new++;
    }, (row, e) => stat.errors.push(`${row.label || row.key}: ${e}`));
    if (r.complete) for (const [key, k] of Object.entries(links)) {
      if (r.keys.has(key)) continue;
      // 다시 등록해 열쇠만 바뀐 매물은 내리지 않고 새 열쇠에 넘긴다. 서명을 비워 다음 업데이트 때 새 매물번호로 고친다
      const heir = Object.entries(links).find(([q, l]) => q !== key && l.no === k.no && r.keys.has(q)); if (heir) { if (k.mine) Object.assign(heir[1], { mine: true, sig: '' }); delete links[key]; continue; }
      const x = all.find(y => y.no === k.no);
      if (k.mine && x) { if (x.exclusivity || x.contract_status || x.contract_completed) continue; const a = await post(base, `/api/listings/${encodeURIComponent(k.no)}`, undefined, 'DELETE'); if (a.error) { stat.errors.push(a.error); continue; } stat.removed++; }
      delete links[key];
    }
    log('');
    return stat;
  }
  return { SITES, DAY, toProp, take, own, has, ended, pull, push, record, twin, status, due, ieSync, alike, clean: u => { const x = url(u); return /^https:/.test(x) ? new URL(x).origin : ''; } };
})();
