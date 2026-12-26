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
    if (!r.ok || !d) throw new Error(d?.error || `세븐지도 응답 오류 ${r.status}`);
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
  const kept = p => p.owner || p.phone || p.memo || ['계약중', '거래완료'].includes(p.state) || p.map.exclusivity;

  /* 지도의 모든 매물과 사진 주소를 받아 물건 목록에 반영한다. 바뀐 것만 상세를 다시 읽는다. */
  async function pull(base, props, { full = false, log = () => {} } = {}) {
    const rows = new Map(); let total = null;
    for (let n = 1; n <= 60; n++) {
      const d = await json(base, `/api/products?limit=300&page=${n}`), before = rows.size;
      total = d.total ?? total;
      for (const r of d.items || []) rows.set(r.no, r);
      if (rows.size === before || rows.size >= total) break;
    }
    const old = new Map(props.filter(p => p.map).map(p => [p.map.no, p]));
    if (total === null || rows.size < total * 0.8 || (!rows.size && old.size)) throw new Error(`지도 목록을 일부만 읽었습니다(${rows.size}/${total ?? '?'}건). 물건은 그대로 두었습니다`);
    const stat = { new: 0, changed: 0, same: 0, removed: 0, ended: 0, errors: 0 }, got = new Map(), todo = [];
    for (const r of rows.values()) { const sig = JSON.stringify(r), o = old.get(r.no); if (o && o.map.sig === sig && !full) { got.set(r.no, o); stat.same++; } else todo.push([r, sig, o]); }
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
      if (!p.map) out.push(p);
      else if (got.has(p.map.no)) { out.push(got.get(p.map.no)); got.delete(p.map.no); }
      else if (kept(p)) { if (p.state === '광고중') { out.push({ ...p, state: '광고종료' }); stat.ended++; } else out.push(p); }
      else stat.removed++;
    }
    return { props: [...got.values(), ...out], stat, total: rows.size };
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
      const x = all.find(y => y.no === k.no);
      if (k.mine && x) { if (x.exclusivity || x.contract_status || x.contract_completed) continue; const a = await post(base, `/api/listings/${encodeURIComponent(k.no)}`, undefined, 'DELETE'); if (a.error) { stat.errors.push(a.error); continue; } stat.removed++; }
      delete links[key];
    }
    log('');
    return stat;
  }
  return { SITES, DAY, toProp, pull, push, record, twin, status, due, ieSync, clean: u => { const x = url(u); return /^https:/.test(x) ? new URL(x).origin : ''; } };
})();
