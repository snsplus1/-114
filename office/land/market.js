// 부동산서브와 부동산뱅크에서 서비스 중인 내 매물을 읽는다. 로그인은 사용자가 직접 하고, 두 사이트에 저장이나 수정 요청은 보내지 않는다.
// 읽는 방법은 쇼츠 자동화, 자동 포스팅 확장과 같다. (bank.js, extract.js, list.js는 그대로 가져왔다)
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitFor(fn, timeout, step = 400) { const end = Date.now() + timeout; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return null; await sleep(step); } }

const BANK = { name: '부동산뱅크', url: 'https://agency.neonet.co.kr/novo-agency/view/offerings/NaverOfferingsList.neo?status_gbn=70', host: /(^|\.)neonet\.co\.kr$/, path: '/novo-agency/view/offerings/NaverOfferingsList.neo', ready: () => !!document.getElementById('list_cnt') };
const SERVE = { name: '부동산서브', url: 'https://ma.serve.co.kr/good/articleRegistList', host: /(^|\.)serve\.co\.kr$/, path: '/good/articleRegistList', ready: () => !!document.querySelector('a[href*="fin.land.naver.com/articles/"]') || /전체\s*\(0\)/.test(document.body.innerText) };

// quiet: 자동으로 돌 때. 화면을 앞으로 띄우지 않고, 로그인이 풀려 있으면 기다리지 않는다
async function openSite({ name, url, host, path, ready }, log, quiet) {
  const tab = (await chrome.tabs.create({ url, active: !quiet })).id;
  const where = async () => { const t = await chrome.tabs.get(tab).catch(() => { throw new Error(`${name} 탭이 닫혔습니다`); }); return t.status === 'complete' && /^https?:/.test(t.url || '') ? new URL(t.url) : null; };
  const inTab = async (func, args = [], ms = 4000) => { const [r] = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab }, func, args }).catch(() => []), new Promise(k => setTimeout(k, ms, []))]); return r?.result; };
  const state = async () => {
    const u = await where();
    if (!u || !host.test(u.hostname)) return null;
    if (u.pathname.startsWith(path) && await inTab(ready)) return 'ok';
    return await inTab(() => !!document.querySelector('input[type=password]')) ? 'login' : `at:${u.pathname}`;
  };
  const close = () => chrome.tabs.remove(tab).catch(() => {});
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

async function bank(known, onItem, onError, log, quiet) {
  const site = await openSite(BANK, log, quiet), rows = new Map(); let total = 0;
  const run = async (name, arg) => {
    if (!await site.inTab(() => !!globalThis.__nblBk)) await chrome.scripting.executeScript({ target: { tabId: site.tab }, files: ['land/common.js', 'land/bank.js'] });
    const r = await site.inTab(async (n, a) => { try { return { ok: await globalThis.__nblBk[n](a) }; } catch (e) { return { error: e.message }; } }, [name, arg], 30000);
    if (!r) { await site.where(); throw new Error('부동산뱅크 화면을 읽지 못했습니다'); }
    if (r.error) throw new Error(r.error.replace(/\.$/, ''));
    return r.ok;
  };
  try {
    log('부동산뱅크 매물 목록을 읽는 중입니다.');
    for (let n = 1; n <= 40; n++) {
      const before = rows.size, p = await run('page', n); total = p.expected;
      for (const r of p.rows) rows.set(r.key, { ...r, label: r.sig.replace(/^bank\|/, '').split('|').filter(Boolean).slice(0, 4).join(' ') });
      if (rows.size === before || rows.size >= total) break;
      await sleep(300);
    }
    const todo = [...rows.values()].filter(r => !known(r)); let n = 0;
    for (const row of todo) {
      log(`부동산뱅크 매물을 지도에 올리는 중입니다. ${++n}/${todo.length}`);
      try { const d = await run('detail', row); await onItem(row, { ...d, lot: d.law?.lot }); } catch (e) { if (/로그인|탭이 닫/.test(e.message)) throw e; onError(row, e.message); }
      await sleep(300);
    }
  } finally { site.close(); }
  return { keys: new Set(rows.keys()), complete: total > 0 && rows.size >= total };
}

// 부동산서브 목록에서 네이버 매물번호와 번지를 읽고, 내용과 사진은 네이버에 올라간 내 매물 화면에서 읽는다.
function serveRows() {
  const line = t => t.replace(/\s+/g, ' ').trim();
  const SIDO = '(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북|충청남|전북|전남|전라북|전라남|경북|경남|경상북|경상남|제주)[가-힣]*';
  const ADDR = new RegExp(`^${SIDO}(?: [가-힣\\d]+(?:시|군|구|읍|면|동|리|가|로))+ (?:산 ?)?\\d+(?:-\\d+)?(?= |$)`);
  return [...document.querySelectorAll('a[href*="fin.land.naver.com/articles/"]')].map(a => {
    const tr = a.closest('tr'), cells = [...(tr?.cells || [])], info = cells.find(c => /매물특징|입주정보/.test(c.innerText)) || cells[2];
    const lines = (info?.innerText || '').split('\n').map(line).filter(Boolean), stop = lines.findIndex(l => /^(매물특징|입주정보|관리자메모)/.test(l));
    const head = stop < 0 ? lines.slice(0, 5) : lines.slice(0, stop), naver = a.href.match(/articles\/(\d{8,12})/)?.[1] || '';
    return { naver, key: `sv:${naver}`, place: head.map(l => l.match(ADDR)?.[0]).find(Boolean) || '', sig: `serve|${head.join('|')}`, label: head.slice(0, 3).join(' '), on: /서비스중/.test(cells.at(-1)?.innerText || '') };
  }).filter(r => r.naver && r.on);
}
let regions = null;
async function region(L) {
  regions ??= await (await fetch(chrome.runtime.getURL('land/regions.json'))).json();
  const code = String(L.cortarNo || ''), r = regions[code.slice(0, 5)], dong = r?.[1][code.slice(5, 10)];
  if (dong) Object.assign(L, { city: r[0], gu: '', dongArea: dong });
}
const SCRIPTS = [{ id: 'nbl-hook', js: ['land/hook.js', 'geo_main.js'], world: 'MAIN' }, { id: 'nbl-read', js: ['land/common.js', 'land/extract.js', 'land/list.js'], world: 'ISOLATED' }]
  .map(x => ({ ...x, matches: ['https://*.land.naver.com/*', 'https://land.naver.com/*'], runAt: 'document_start', persistAcrossSessions: false }));

async function serve(known, onItem, onError, log, quiet) {
  const site = await openSite(SERVE, log, quiet), rows = new Map(); let total = 0;
  try {
    log('부동산서브 매물 목록을 읽는 중입니다.');
    await sleep(800);
    total = +(await site.inTab(() => document.body.innerText.match(/서비스중\s*\(([\d,]+)\)/)?.[1].replace(/,/g, '')) || 0);
    for (let n = 1; n <= 40; n++) {
      for (const r of await site.inTab(serveRows) || []) rows.set(r.key, r);
      if (rows.size >= total) break;
      const first = await site.inTab(() => { const b = document.querySelector('.v-pagination__next button:not([disabled])'), a = document.querySelector('a[href*="fin.land.naver.com/articles/"]')?.href || ''; b?.click(); return b ? a : ''; });
      if (!first || !await waitFor(() => site.inTab(f => { const a = document.querySelector('a[href*="fin.land.naver.com/articles/"]')?.href; return !!a && a !== f; }, [first]), 10000)) break;
    }
  } finally { site.close(); }
  const todo = [...rows.values()].filter(r => !known(r));
  if (todo.length) {
    const ids = SCRIPTS.map(x => x.id);
    await chrome.scripting.unregisterContentScripts({ ids }).catch(() => {});
    await chrome.scripting.registerContentScripts(SCRIPTS);
    const tab = (await chrome.tabs.create({ url: 'about:blank', active: !quiet })).id;
    const ask = msg => chrome.tabs.sendMessage(tab, msg, { frameId: 0 }).catch(async () => { await chrome.tabs.get(tab).catch(() => { throw new Error('네이버 부동산 탭이 닫혔습니다'); }); return null; });
    try {
      let n = 0;
      for (const row of todo) {
        log(`부동산서브 매물을 지도에 올리는 중입니다. ${++n}/${todo.length}`);
        try {
          await chrome.tabs.update(tab, { url: `https://fin.land.naver.com/articles/${row.naver}` });
          await sleep(1200);
          const read = async () => { const r = await ask({ type: 'NBL_EXTRACT' }), x = r?.ok && r.listing; return x && String(x.articleNo) === row.naver && x.offerGbn && (x.dealPrice || x.deposit || x.rent) ? x : null; };
          let L = await waitFor(read, 20000, 800);
          if (!L) throw new Error('네이버에서 상세를 읽지 못했습니다');
          // 사진은 글보다 늦게 온다. 사진 보기를 한 번 열고, 수가 더 늘지 않을 때까지 기다린다
          for (let k = 0, same = 0, opened = false; k < 40 && same < (L.hasPhotos && (L.photos || []).length < 2 ? 12 : 5); k++) {
            await sleep(500);
            const now = await read(); if (!now) continue;
            same = (now.photos || []).length > (L.photos || []).length ? 0 : same + 1; L = now;
            if (!opened && same === 4) { opened = await ask({ type: 'NBL_GALLERY' }); if (opened) same = 0; }
          }
          await region(L);
          await onItem(row, { listing: L, images: L.photos || [], options: L.facilities || [], office: L.office, lot: L.addressHidden ? '' : L.jibun });
        } catch (e) { if (/탭이 닫/.test(e.message)) throw e; onError(row, e.message); }
      }
    } finally { chrome.tabs.remove(tab).catch(() => {}); chrome.scripting.unregisterContentScripts({ ids }).catch(() => {}); }
  }
  return { keys: new Set(rows.keys()), complete: total > 0 && rows.size >= total };
}
export const collect = { 부동산서브: serve, 부동산뱅크: bank };
