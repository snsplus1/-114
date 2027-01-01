// 부동산매경(이실장), 부동산서브, 부동산뱅크에서 서비스 중인 내 매물을 읽는다. 로그인은 사용자가 직접 하고, 사이트에 저장이나 수정 요청은 보내지 않는다.
// 읽는 방법은 쇼츠 자동화, 자동 포스팅 확장과 같다. (bank.js, extract.js, list.js, ieseljang.js, maekyung.js는 그대로 가져왔다)
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, timeout, step = 400) { const end = Date.now() + timeout; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

const BANK = { name: '부동산뱅크', url: 'https://agency.neonet.co.kr/novo-agency/view/offerings/NaverOfferingsList.neo?status_gbn=70', host: /(^|\.)neonet\.co\.kr$/, path: '/novo-agency/view/offerings/NaverOfferingsList.neo', ready: () => !!document.getElementById('list_cnt') };
const MK = { name: '부동산매경', url: 'https://www.aipartner.com/offerings/ad_list', host: /^www\.aipartner\.com$/, path: '/offerings/ad_list', ready: () => !!document.querySelector('[name=_token]')?.value && !document.querySelector('input[type=password]') };
const SERVE = { name: '부동산서브', url: 'https://ma.serve.co.kr/good/articleRegistList', host: /(^|\.)serve\.co\.kr$/, path: '/good/articleRegistList', ready: () => /전체\s*\([\d,]+\)/.test(document.body.innerText), hook: { js: ['land/serve.js'], matches: ['https://ma.serve.co.kr/*'] } };

// quiet: 자동으로 돌 때. 화면을 앞으로 띄우지 않고, 로그인이 풀려 있으면 기다리지 않는다
// hook: 사이트 화면이 열리기 전에 넣어 둘 코드
async function openSite({ name, url, host, path, ready, hook }, log, quiet) {
  const id = hook && `nbl-site-${Math.random().toString(36).slice(2, 10)}`, off = () => id && chrome.scripting.unregisterContentScripts({ ids: [id] }).catch(() => {});
  if (hook) await chrome.scripting.registerContentScripts([{ id, ...hook, world: 'MAIN', runAt: 'document_start', persistAcrossSessions: false }]);
  const tab = (await chrome.tabs.create({ url, active: !quiet }).catch(e => { off(); throw e; })).id;
  const where = async () => { const t = await chrome.tabs.get(tab).catch(() => { throw new Error(`${name} 탭이 닫혔습니다`); }); return t.status === 'complete' && /^https?:/.test(t.url || '') ? new URL(t.url) : null; };
  const inTab = async (func, args = [], ms = 4000, world = 'ISOLATED') => { const [r] = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab }, func, args, world }).catch(() => []), new Promise(k => setTimeout(k, ms, []))]); return r?.result; };
  const state = async () => {
    const u = await where();
    if (!u || !host.test(u.hostname)) return null;
    if (u.pathname.startsWith(path) && await inTab(ready)) return 'ok';
    return await inTab(() => !!document.querySelector('input[type=password]')) ? 'login' : `at:${u.pathname}`;
  };
  const close = () => { off(); return chrome.tabs.remove(tab).catch(() => {}); };
  try {
    let now = await waitFor(async () => { const s = await state(); return s === 'ok' || s === 'login' ? s : null; }, 15000, 700);
    if (now !== 'ok') {
      if (quiet) throw new Error(`${name} 로그인이 풀려 있어 건너뛰었습니다`);
      log(`${name}에 로그인해 주세요. 열린 탭에서 5분 동안 기다립니다.`);
      let moves = 0, last = Date.now();
      now = await waitFor(async () => {
        const s = await state();
        if (s === 'ok') return s;
        if (s?.startsWith('at:') && !/login|join|member|auth|cert|agree|find/i.test(s) && moves < 6 && Date.now() - last > 5000) { moves++; last = Date.now(); await chrome.tabs.update(tab, { url }); }
        return null;
      }, 300000, 1000);
      if (now !== 'ok') throw new Error(`${name} 로그인 대기 시간이 지났습니다`);
    }
    return { tab, where, inTab, close };
  } catch (e) { close(); throw e; }
}

// 로그인된 관리 화면 안에서 목록과 상세를 읽는다 (부동산매경, 부동산뱅크)
const manager = (conf, api, files, tidy) => async (known, onItem, onError, log, quiet) => {
  const site = await openSite(conf, log, quiet), rows = new Map(), seen = new Set(); let total = 0;
  const run = async (name, arg) => {
    if (!await site.inTab(k => !!globalThis[k], [api])) await chrome.scripting.executeScript({ target: { tabId: site.tab }, files });
    const r = await site.inTab(async (k, n, a) => { try { return { ok: await globalThis[k][n](a) }; } catch (e) { return { error: e.message }; } }, [api, name, arg], 30000);
    if (!r) { await site.where(); throw new Error(`${conf.name} 화면을 읽지 못했습니다`); }
    if (r.error) throw new Error(r.error.replace(/\.$/, ''));
    return r.ok;
  };
  try {
    log(`${conf.name} 매물 목록을 읽는 중입니다.`);
    for (let n = 1; n <= 40; n++) {
      const before = seen.size, p = await run('page', n); total = p.expected || 0;
      for (const x of p.rows) { const r = tidy(x); seen.add(r.key); if (r.on !== false) rows.set(r.key, r); }
      if (seen.size === before || (total && rows.size >= total)) break; // 광고가 끝난 매물은 세지 않는다
      await sleep(300);
    }
    const todo = [...rows.values()].filter(r => !known(r)); let n = 0;
    for (const row of todo) {
      log(`${conf.name} 매물을 가져오는 중입니다. ${++n}/${todo.length}`);
      try { const d = await run('detail', row); await onItem(row, { ...d, lot: d.law?.lot }); } catch (e) { if (/로그인|탭이 닫/.test(e.message)) throw e; onError(row, e.message); }
      await sleep(300);
    }
  } finally { site.close(); }
  return { keys: new Set(rows.keys()), complete: total > 0 && rows.size >= total };
};
const bank = manager(BANK, '__nblBk', ['land/common.js', 'land/bank.js'], r => ({ ...r, label: r.sig.replace(/^bank\|/, '').split('|').filter(Boolean).slice(0, 4).join(' ') }));
const maekyung = manager(MK, '__nblMk', ['land/common.js', 'land/ieseljang.js', 'land/maekyung.js'], r => { const l = [r.category, r.dong, r.full_name, r.deal_type, r.price_text]; return { ...r, key: `mk:${r.seq}`, naver: r.naver_no || '', sig: `mk|${l.join('|')}`, label: l.filter(Boolean).join(' '), on: !r.ad_status || r.ad_status.includes('광고중') }; });

// 부동산서브는 목록, 내용, 사진을 모두 서브 사이트에서 읽는다 (land/serve.js). 네이버는 열지 않는다.
const SV_DIR = { 1: 'E', 2: 'W', 3: 'S', 4: 'N', 5: 'SE', 6: 'SW', 7: 'NE', 8: 'NW' };
// 건축물 용도 코드. 부동산뱅크와 같다
const SV_USE = { USG01: '단독주택', USG02: '공동주택', USG03: '제1종 근린생활시설', USG04: '제2종 근린생활시설', USG05: '문화 및 집회시설', USG06: '종교시설', USG07: '판매시설', USG08: '운수시설', USG09: '의료시설', USG10: '교육연구시설', USG11: '노유자시설', USG13: '운동시설', USG14: '업무시설', USG15: '숙박시설', USG17: '공장', USG18: '창고시설' };
/* 서브의 면적과 층은 종류마다 칸의 뜻이 다르다
   토지: 대지 / 재개발: 대지, 연, 건축 / 건물·공장창고·주택(건물): 연, 대지, 건축, 전용, 층은 지상·지하 총층 / 나머지: 공급(계약), 전용, 층은 해당층·총층 */
export function serveItem(d) {
  const [a1, a2, , a4] = d.area, code = N2M.offeringsCode(d.kindDtl) || N2M.offeringsCode(d.kind) || (d.kindCd === 'HOU' ? 'DD' : ''), trade = N2M.tradeCode(d.deal);
  const land = d.kindCd === 'LAD', red = d.kindCd === 'RED', whole = ['BUD', 'FAC'].includes(d.kindCd) || (['HOU', 'ONE'].includes(d.kindCd) && d.part === '2');
  const space = land ? ['', a1] : red ? [a2, a1] : whole ? [a4 || a1, a2] : [d.exus || a2, a1];
  const L = {
    offeringsGbn: code, offerGbn: trade, city: d.sido, gu: d.sgg, dongArea: [d.emd, d.li].filter(Boolean).join(' '), jibun: d.lot, lat: d.lat, lng: d.lng, complexName: land ? '' : d.apt,
    dealPrice: trade === 'S' ? d.amt : '', deposit: trade === 'S' ? '' : d.amt || 0, rent: trade === 'M' || trade === 'T' ? d.rent : '',
    exclusiveSpace: space[0], supplySpace: space[1], floor: land || red || whole ? '' : d.flr1, totalFloor: land || red ? '' : whole ? (d.flr1 === '0' ? '' : d.flr1) : d.flr2,
    rooms: d.rooms, baths: d.baths, direction: SV_DIR[d.dir] || '', managementFee: d.fee ? `${d.fee / 10000}만` : '', totalParking: d.park, parkingPossible: d.parkOk, buildDate: d.built, moveIn: d.move.replace(/P$/, ''), moveInNegotiable: d.moveTalk, buildingUse: land ? '' : SV_USE[d.usage] || '', feature: d.feature,
    description: d.desc.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/\r/g, '').trim(),
  };
  if (!{ S: L.dealPrice, L: L.deposit, M: L.rent, T: L.rent }[trade]) throw new Error('가격을 읽지 못했습니다');
  return { listing: L, images: [...new Set(d.photos)], options: [], office: { name: d.office, tel: d.tel }, lot: d.lot };
}
async function serve(known, onItem, onError, log, quiet) {
  const site = await openSite(SERVE, log, quiet), rows = new Map(); let complete = false;
  const run = async (name, arg) => {
    const r = await site.inTab(async (n, a) => { try { return { ok: await window.__nblSv[n](a) }; } catch (e) { return { error: e.message }; } }, [name, arg], 30000, 'MAIN');
    if (!r) { await site.where(); throw new Error('부동산서브 화면을 읽지 못했습니다'); }
    if (r.error) throw new Error(r.error); return r.ok;
  };
  try {
    log('부동산서브 매물 목록을 읽는 중입니다.');
    if (!await waitFor(() => site.inTab(() => !!window.__nblSv?.ready(), [], 4000, 'MAIN'), 15000)) throw new Error('부동산서브 목록 화면을 읽지 못했습니다. 화면이 바뀌었을 수 있습니다');
    for (let n = 1; n <= 40; n++) {
      const p = await run('page', n);
      for (const r of p.rows) { const key = `sv:${r.naver || `S${r.no}`}`; rows.set(key, { ...r, key, place: '', sig: `serve2|${[r.kind, r.addr, r.area, r.deal, r.price, r.photo].join('|')}`, label: [r.kind, r.addr, r.deal, r.price].join(' ') }); }
      if (n >= p.pages || !p.got) { complete = true; break; }
      await sleep(300);
    }
    const todo = [...rows.values()].filter(r => !known(r)); let n = 0;
    for (const row of todo) {
      log(`부동산서브 매물을 가져오는 중입니다. ${++n}/${todo.length}`);
      try { await onItem(row, serveItem(await run('detail', row.no))); } catch (e) { if (/로그인|탭이 닫/.test(e.message)) throw e; onError(row, e.message); }
      await sleep(300);
    }
  } finally { site.close(); }
  return { keys: new Set(rows.keys()), complete: complete && rows.size > 0 };
}
export const collect = { 이실장: maekyung, 부동산서브: serve, 부동산뱅크: bank };
