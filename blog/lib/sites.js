// 부동산서브와 부동산뱅크에 등록한 내 매물을 읽는다. 로그인은 사용자가 직접 하고, 저장·수정·전송은 하지 않는다.
import { collectLand, describe, loadDone, withAliases, pickNew, photos } from './land.js';

// 매물 목록을 열고, 로그인이 필요하면 사용자가 로그인할 때까지 기다린다.
async function openSite({ name, url, host, path, ready }, ctl, log) {
  const tab = (await chrome.tabs.create({ url, active: true })).id;
  const where = async () => {
    const t = await chrome.tabs.get(tab).catch(() => { throw new Error(`${name} 탭이 닫혔습니다.`); });
    return t.status === 'complete' && /^https?:/.test(t.url || '') ? new URL(t.url) : null;
  };
  // 사이트가 안내 창을 띄우면 답이 오지 않으므로 오래 기다리지 않는다.
  const inTab = async (func, args = [], ms = 4000) => {
    const [r] = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab }, func, args }).catch(() => []), new Promise(k => setTimeout(k, ms, []))]);
    return r?.result;
  };
  const state = async () => {
    const u = await where();
    if (!u || !host.test(u.hostname)) return null;
    if (u.pathname.startsWith(path) && await inTab(ready)) return 'ok';
    return await inTab(() => !!document.querySelector('input[type=password]')) ? 'login' : `at:${u.pathname}`;
  };
  try {
    let now = await ctl.waitFor(async () => { const s = await state(); return s === 'ok' || s === 'login' ? s : null; }, 15000, 700);
    if (now !== 'ok') {
      log(`${name} 로그인이 필요합니다. 열린 탭에서 직접 로그인해 주세요. (5분 대기)`, 'warn');
      let moves = 0, last = Date.now();
      now = await ctl.waitFor(async () => {
        const s = await state();
        if (s === 'ok') return s;
        // 로그인 뒤 첫 화면으로 가면 매물 목록으로 옮긴다. 가입, 본인확인 화면은 건드리지 않는다.
        if (s?.startsWith('at:') && !/login|join|member|auth|cert|agree|find/i.test(s) && moves < 6 && Date.now() - last > 5000) { moves++; last = Date.now(); await chrome.tabs.update(tab, { url }); }
        return null;
      }, 300000, 1000);
      if (now !== 'ok') throw new Error(`${name} 로그인 대기 시간이 지났습니다. 로그인한 뒤 다시 시작해 주세요.`);
    }
    return { tab, where, inTab, close: () => chrome.tabs.remove(tab).catch(() => {}) };
  } catch (e) { chrome.tabs.remove(tab).catch(() => {}); throw e; }
}
// 이미 쓴 매물을 빼고 최신순으로 놓는다. 재등록해 번호가 바뀌어도 주소, 거래, 가격, 면적이 같으면 같은 매물로 본다.
function fresh(list, done, name, max, log) {
  const used = new Set(Object.values(done).map(v => v.sig).filter(Boolean));
  const queue = pickNew(list, {}).filter(r => !done[r.key] && !done[r.naver] && !used.has(r.sig) && used.add(r.sig));
  log(`${name} 서비스중 ${list.length}건 중 이미 쓴 매물 ${list.length - queue.length}건을 빼고 최신순으로 최대 ${Math.min(max, queue.length)}건을 작업합니다.`, 'ok');
  return queue;
}

// ── 부동산서브: 목록에서 네이버 매물번호와 번지를 읽고, 설명과 사진은 그 번호의 네이버 부동산 화면에서 읽는다. ──
function serveRows() {
  const line = t => t.replace(/\s+/g, ' ').trim();
  const SIDO = '(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|충청북|충청남|전북|전남|전라북|전라남|경북|경남|경상북|경상남|제주)[가-힣]*';
  const ADDR = new RegExp(`^${SIDO}(?: [가-힣\\d]+(?:시|군|구|읍|면|동|리|가|로))+ (?:산 ?)?\\d+(?:-\\d+)?(?= |$)`);
  return [...document.querySelectorAll('a[href*="fin.land.naver.com/articles/"]')].map(a => {
    const tr = a.closest('tr'), cells = [...(tr?.cells || [])], info = cells.find(c => /매물특징|입주정보/.test(c.innerText)) || cells[2];
    const lines = (info?.innerText || '').split('\n').map(line).filter(Boolean), stop = lines.findIndex(l => /^(매물특징|입주정보|관리자메모)/.test(l));
    const head = stop < 0 ? lines.slice(0, 5) : lines.slice(0, stop);
    return { naver: a.href.match(/articles\/(\d{8,12})/)?.[1] || '', no: tr?.innerText.match(/\d{7,12}/)?.[0] || '', place: head.map(l => l.match(ADDR)?.[0]).find(Boolean) || '', sig: `serve|${head.join('|')}`, on: /서비스중/.test(cells.at(-1)?.innerText || '') };
  }).filter(r => r.naver && r.on);
}
export async function collectServe(opt, ctl, log) {
  const done = withAliases(await loadDone());
  const site = await openSite({ name: '부동산서브', url: 'https://ma.serve.co.kr/good/articleRegistList', host: /(^|\.)serve\.co\.kr$/, path: '/good/articleRegistList',
    ready: () => !!document.querySelector('a[href*="fin.land.naver.com/articles/"]') || /전체\s*\(0\)/.test(document.body.innerText) }, ctl, log);
  const rows = new Map();
  try {
    log('부동산서브 등록 매물 목록을 읽는 중입니다.');
    await ctl.sleep(800);
    const total = +(await site.inTab(() => document.body.innerText.match(/서비스중\s*\(([\d,]+)\)/)?.[1].replace(/,/g, '')) || 0);
    for (let n = 1; n <= 40; n++) {
      for (const r of await site.inTab(serveRows) || []) rows.set(r.naver, r);
      if (rows.size >= total) break;
      const first = await site.inTab(() => { const b = document.querySelector('.v-pagination__next button:not([disabled])'), a = document.querySelector('a[href*="fin.land.naver.com/articles/"]')?.href || ''; b?.click(); return b ? a : ''; });
      if (!first || !await ctl.waitFor(() => site.inTab(f => { const a = document.querySelector('a[href*="fin.land.naver.com/articles/"]')?.href; return !!a && a !== f; }, [first]), 10000, 400)) break;
    }
    if (!rows.size) {
      if (total) throw new Error('부동산서브 매물 목록을 읽지 못했습니다. 등록 매물 화면에 서비스중 매물이 보이는지 확인해 주세요.');
      log('부동산서브에 서비스중인 매물이 없습니다.', 'warn'); return [];
    }
    if (rows.size < total) log(`서비스중 ${total}건 중 ${rows.size}건만 읽었습니다.`, 'warn');
  } finally { site.close(); }
  const queue = fresh([...rows.values()], done, '부동산서브', opt.max, log);
  if (!queue.length) return [];
  log('매물설명과 사진은 네이버 부동산에 올라간 내 매물 화면에서 가져옵니다.');
  return collectLand({ ...opt, url: '', office: '', items: queue.map(r => ({ no: r.naver, place: r.place, sig: r.sig })) }, ctl, log);
}

// ── 부동산뱅크: 로그인된 관리자 화면에서 목록과 상세를 읽는다. (land/bank.js) ──
export async function collectBank({ max, withPhotos, withPlace, style }, ctl, log) {
  const done = withAliases(await loadDone());
  const site = await openSite({ name: '부동산뱅크', url: 'https://agency.neonet.co.kr/novo-agency/view/offerings/NaverOfferingsList.neo?status_gbn=70', host: /(^|\.)neonet\.co\.kr$/, path: '/novo-agency/view/offerings/NaverOfferingsList.neo',
    ready: () => !!document.getElementById('list_cnt') }, ctl, log);
  const run = async (name, arg) => {
    if (!await site.inTab(() => !!globalThis.__nblBk)) await chrome.scripting.executeScript({ target: { tabId: site.tab }, files: ['land/common.js', 'land/bank.js'] });
    const r = await site.inTab(async (n, a) => { try { return { ok: await globalThis.__nblBk[n](a) }; } catch (e) { return { error: e.message }; } }, [name, arg], 30000);
    if (!r) { await site.where(); throw new Error('부동산뱅크 화면을 읽지 못했습니다.'); }
    if (r.error) throw new Error(r.error);
    return r.ok;
  };
  try {
    log('부동산뱅크 서비스중 매물 목록을 읽는 중입니다.');
    const rows = new Map();
    for (let n = 1; n <= 20; n++) {
      const before = rows.size, p = await run('page', n);
      for (const r of p.rows) rows.set(r.no, r);
      if (rows.size === before || rows.size >= p.expected) { if (rows.size < p.expected) log(`서비스중 ${p.expected}건 중 ${rows.size}건만 읽었습니다.`, 'warn'); break; }
      await ctl.sleep(300);
    }
    if (!rows.size) { log('부동산뱅크에 서비스중인 매물이 없습니다. 등록종료된 매물은 가져오지 않습니다.', 'warn'); return []; }
    const queue = fresh([...rows.values()], done, '부동산뱅크', max, log), out = [];
    for (const row of queue.slice(0, max * 3 + 5)) {
      if (out.length >= max) break;
      ctl.check();
      const name = `뱅크 매물 ${row.no}`;
      let d;
      try { d = await run('detail', row); } catch (e) { await site.where(); if (/로그인/.test(e.message)) throw e; log(`${name}: 건너뜁니다. ${e.message}`, 'warn'); continue; }
      const x = describe(row.naver, d.listing, d.values, d);
      Object.assign(x, { memo: d.listing.description, raw: d.listing, no: row.key, naver: row.naver, sig: row.sig, office: d.office });
      if (!x.memo.trim()) log(`${name}: 매물설명이 비어 있습니다.`, 'warn');
      x.place = d.law.lot && d.listing.dongArea ? `${d.listing.city} ${d.listing.dongArea} ${d.law.lot}`.trim() : '';
      if (withPlace && !x.place) log(`${name}: 뱅크에 번지가 없어 장소는 넣지 않습니다.`, 'warn');
      if (withPhotos) { x.photos = await photos(d.images, ctl, log, style); if (!x.photos.length) log(`${name}: 등록된 사진이 없습니다.`, 'warn'); }
      log(`${name}: ${x.name} ${d.values.가격.replace(/^(매매|전세) /, '')}${withPhotos ? `, 사진 ${x.photos.length}장` : ''}`);
      out.push(x);
      await ctl.sleep(300);
    }
    return out;
  } finally { site.close(); }
}
