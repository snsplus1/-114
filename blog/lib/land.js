// 네이버 부동산 또는 매경 이실장에서 새 매물을 골라 상세 정보를 읽는다.
import { preparePhoto } from './image.js';
import { cleanOffice } from './clean.js';

const SCRIPTS = [
  { id: 'nbl-hook', js: ['land/hook.js'], world: 'MAIN' },
  { id: 'nbl-read', js: ['land/common.js', 'land/extract.js', 'land/list.js'], world: 'ISOLATED' },
].map(x => ({ ...x, matches: ['https://*.land.naver.com/*', 'https://land.naver.com/*'], runAt: 'document_start', persistAcrossSessions: false }));
const digits = t => (t || '').replace(/\D/g, '');
// '제니공인중개사사무소'와 '제니 공인중개사무소'처럼 표기가 조금 달라도 같은 사무소로 본다. 등록번호나 전화번호가 같아도 된다.
export function sameOffice(mine, office) {
  const key = t => squeeze(t).replace(/주식회사|\(주\)|㈜|부동산|공인|중개사사무소|중개사무소|중개사|중개|법인|사무소|사무실/g, ''), b = squeeze(office.name);
  const same = (x, y) => digits(x).length >= 8 && digits(x) === digits(y);
  if (same(mine.reg, office.reg) || same(mine.tel, office.tel)) return true;
  return (mine.names || []).map(squeeze).filter(Boolean).some(a => b && (b.includes(a) || a.includes(b) || (key(a).length > 1 && key(a) === key(b))));
}
const squeeze = t => (t || '').replace(/\s/g, '');

export function parseLandUrl(text) {
  let u;
  try { u = new URL(text.trim()); } catch { return null; }
  return /^https?:$/.test(u.protocol) && /(^|\.)land\.naver\.com$/.test(u.hostname) ? u : null;
}
// 공유하기로 복사한 글에서 네이버 부동산 주소를 꺼낸다. 짧은 주소(naver.me)도 받는다.
export function landLink(text) {
  const t = (text || '').trim(), url = t.match(/https?:\/\/[^\s<>"']+/)?.[0] || (/^([\w-]+\.)*land\.naver\.com\//.test(t) ? `https://${t}` : '');
  if (/^https?:\/\/naver\.me\/\w+/.test(url)) return new URL(url);
  return parseLandUrl(url);
}
// 지도 주소의 layer 값(LZ-string 압축)을 푼다.
export function unpack(t) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+-$', src = [...t.replace(/ /g, '+')].map(c => A.indexOf(c));
  let at = 0, bit = 32;
  const read = n => { let v = 0; for (let i = 0; i < n; i++) { if (at >= src.length) throw new Error('끝'); if (src[at] & bit) v |= 1 << i; bit >>= 1; if (!bit) { bit = 32; at++; } } return v; };
  try {
    const dict = [0, 1, 2], lit = k => String.fromCharCode(read(k ? 16 : 8));
    let size = 3, grow = 4, c = read(2);
    if (c === 2) return '';
    let w = lit(c), out = w;
    dict.push(w);
    for (;;) {
      c = read(size);
      if (c === 2) return out;
      if (c < 2) { dict.push(lit(c)); c = dict.length - 1; if (!--grow) { grow = 2 ** size; size++; } }
      const e = dict[c] ?? (c === dict.length ? w + w[0] : null);
      if (e === null) return '';
      out += e; dict.push(w + e[0]); w = e;
      if (!--grow) { grow = 2 ** size; size++; }
    }
  } catch { return ''; }
}
const opened = u => unpack(u.searchParams.get('layer') || '').match(/article(?:Number|No|Id)?\W{1,8}(\d{8,12})/i)?.[1] || '';
// 매물 하나만 가리키는 주소인지. 목록이나 지도 주소에서 열려 있는 매물은 1건만 작업할 때만 사용한다.
export function singleNo(u, max) {
  return u.pathname.match(/articles?\/(?:info\/)?(\d{8,12})/)?.[1] || (max === 1 && (u.searchParams.get('articleNo') || opened(u))) || '';
}

// 지금 보고 있는 탭에서 열어 둔 매물의 주소. 열린 매물이 없으면 그 화면(목록)의 주소를 준다.
export async function screenLand() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }), u = parseLandUrl(tab?.url || '');
  if (!u) throw new Error('지금 화면이 네이버 부동산이 아닙니다. 네이버 부동산에서 매물을 연 화면을 띄운 채로 시작하거나, 주소 또는 글로 만들 내용(20자 이상)을 넣어 주세요.');
  const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
    const find = e => e?.innerText.match(/매물\s*번호\s*:?\s*(\d{8,12})(?!\d)/)?.[1];
    return find(document.querySelector('#article_detail')) || find(document.body) || '';
  } }).catch(() => []);
  const no = r?.result || singleNo(u, 1);
  return { no, url: no ? `https://fin.land.naver.com/articles/${no}` : u.href };
}

export const loadDone = async () => (await chrome.storage.local.get('landDone')).landDone || {};
export async function markDone(no, info) { const d = await loadDone(); d[no] = info; await chrome.storage.local.set({ landDone: d }); }
export const clearDone = () => chrome.storage.local.remove(['landDone', 'landFloor']);

// 매경 기록에 함께 남긴 네이버 매물번호도 작업한 것으로 본다.
export function withAliases(done) {
  const all = { ...done };
  for (const v of Object.values(done)) if (v.naver) all[v.naver] = v;
  return all;
}
// 이미 작업한 매물번호를 빼고 최신(매물번호가 큰) 순으로 놓는다.
export function pickNew(items, done) {
  return items.filter(i => !done[i.no]).sort((a, b) => b.no - a.no);
}

let regions = null;
// 법정동 코드로 정확한 '시 구'와 '동'을 찾는다.
async function setRegion(L) {
  regions ??= await (await fetch(chrome.runtime.getURL('land/regions.json'))).json();
  const code = String(L.cortarNo || ''), r = regions[code.slice(0, 5)], dong = r?.[1][code.slice(5, 10)];
  if (dong) Object.assign(L, { city: r[0], gu: '', dongArea: dong });
}
const HOME = ['AP', 'JS', 'OP', 'RB', 'RC', 'AB', 'JB', 'OB', 'VL', 'DD', 'JW', 'SJ', 'OR'];
// 네이버 매물 값을 공인중개사법 시행령 제17조의2 표시사항에 맞춘다. (매경은 land/maekyung.js가 같은 일을 한다)
export const floorsOf = L => (L.groundFloor ? `${L.underFloor ? `지하 ${L.underFloor}층 / ` : ''}지상 ${L.groundFloor}층` : '');
function naverLaw(L, v) {
  const code = L.offeringsGbn, home = HOME.includes(code), land = code === 'TJ', whole = land || !!L.groundFloor || (!L.exclusiveSpace && ['BD', 'SG', 'SJ', 'DD', 'JW', 'GJ'].includes(code));
  const single = code === 'JW' || (code === 'DD' && !/다가구/.test(L.buildingUse));
  // 단지가 아닌 매물은 '일반상가' 같은 분류 이름이 건물 이름 자리에 온다.
  if (/^(일반|대형|중형|중소형|소형|복합|단지내|근린)?\s*(상가|상가점포|점포|사무실|사무소|건물|빌딩|상가건물|상가주택|공장|창고|공장\/창고|토지|임야|토지\/임야|단독|다가구|단독\/다가구|빌라|연립|다세대|빌라\/연립|주택|원룸|전원주택|지식산업센터)$/.test(L.complexName || '')) L.complexName = '';
  if (whole) { v.해당층 = ''; if (L.landArea || L.totalArea) { v.계약면적 = L.landArea; v.계약평 = ''; } }
  if (/^[저중고]$/.test(v.해당층)) v.해당층 += '층';
  const fee = /^[\d.]+만원$/.test(v.관리비) ? parseFloat(v.관리비) * 10000 : 0, dong = home && L.dong ? `${L.dong}동` : '';
  return {
    supLabel: whole && L.landArea ? '대지면적' : HOME.slice(0, 8).includes(code) ? '공급면적' : '계약면적', total: L.totalArea || '', options: L.facilities || [],
    law: { home, land, whole, loan: L.loanText || '', level: whole && L.groundFloor ? floorsOf(L) : '', needLot: home && !single, lot: L.addressHidden ? '' : L.jibun || '', dong, state: L.illegal ? '위반건축물' : '', base: L.baseText, dateName: { B: '사용검사일', C: '준공인가일' }[L.buildDateType] || '사용승인일',
      parking: L.totalParking ? `총 ${L.totalParking}대` : L.parkingPossible === 'N' ? '주차 불가' : '', fee },
  };
}

// items: 서브 목록에서 고른 내 매물 [{ no: 네이버 매물번호, place, sig }]. 있으면 주소 대신 이 매물들을 읽는다.
export async function collectLand({ url, max, office, mine, withPhotos, withPlace, style, again, items }, ctl, log) {
  let u = items ? null : landLink(url), tab = null;
  const done = again ? {} : withAliases(await loadDone());
  await chrome.scripting.unregisterContentScripts({ ids: SCRIPTS.map(x => x.id) }).catch(() => {});
  await chrome.scripting.registerContentScripts(SCRIPTS);
  if (u?.hostname === 'naver.me') { // 짧은 주소는 열어서 실제 주소를 확인한다
    tab = (await chrome.tabs.create({ url: u.href, active: true })).id;
    u = await ctl.waitFor(async () => parseLandUrl((await chrome.tabs.get(tab).catch(() => null))?.url || ''), 15000, 500).catch(e => { chrome.tabs.remove(tab).catch(() => {}); throw e; });
    if (!u) { chrome.tabs.remove(tab).catch(() => {}); throw new Error('이 짧은 주소는 네이버 부동산으로 연결되지 않습니다.'); }
  }
  const one = items ? '' : singleNo(u, max);
  if (one && done[one]) { if (tab) chrome.tabs.remove(tab).catch(() => {}); throw new Error(`매물 ${one}은 이미 작업한 매물입니다. 다시 쓰려면 작업 기록을 지워 주세요.`); }
  tab ??= (await chrome.tabs.create({ url: one || items ? 'about:blank' : u.href, active: true })).id;
  const ask = msg => chrome.tabs.sendMessage(tab, msg, { frameId: 0 }).catch(async () => {
    await chrome.tabs.get(tab).catch(() => { throw new Error('네이버 부동산 탭이 닫혔습니다.'); });
    return null;
  });
  try {
    let queue;
    if (items) queue = items.map(i => ({ name: '', broker: '', ...i }));
    else if (one) queue = [{ no: one, name: '', broker: '' }];
    else {
      log('네이버 부동산 목록을 읽는 중입니다.');
      let list = [], still = 0;
      const end = Date.now() + 60000;
      // 새 매물이 더 안 나올 때까지 목록을 내린다.
      while (Date.now() < end && list.length < 500 && still < (list.length ? 4 : 25)) {
        await ctl.sleep(1000);
        const now = await ask({ type: 'NBL_LIST' }) || [];
        still = now.length > list.length ? 0 : still + 1;
        if (now.length >= list.length) list = now;
      }
      if (!list.length) throw new Error('이 주소에서 매물 목록을 찾지 못했습니다. 매물 목록이 보이는 화면의 주소를 넣어 주세요.');
      const name = squeeze(office), ours = name ? list.filter(i => !i.broker || squeeze(i.broker).includes(name)) : list;
      queue = pickNew(ours, done);
      log(`매물 ${list.length}건 중 ${name ? `우리 사무소 ${ours.length}건, ` : ''}이미 쓴 매물 ${ours.length - queue.length}건을 빼고 최신순으로 최대 ${Math.min(max, queue.length)}건을 작업합니다.`, 'ok');
    }
    const out = [];
    for (const item of queue.slice(0, max * 3 + 5)) {
      if (out.length >= max) break;
      await chrome.tabs.update(tab, { url: `https://fin.land.naver.com/articles/${item.no}` });
      await ctl.sleep(1200);
      const L = await ctl.waitFor(async () => {
        const r = await ask({ type: 'N2M_EXTRACT' }), x = r?.ok && r.listing;
        return x && String(x.articleNo) === item.no && x.offerGbn && (x.dealPrice || x.deposit || x.rent) ? x : null;
      }, 20000, 800);
      if (!L) { log(`매물 ${item.no}: 상세 정보를 읽지 못해 건너뜁니다. 거래가 끝났거나 내려간 매물일 수 있습니다.`, 'warn'); continue; }
      // 사진은 상세 글보다 늦게 온다. 사진 수가 더 늘지 않을 때까지 기다린다.
      let full = L, same = 0, opened = false;
      for (let k = 0; k < 30 && same < ((full.photos || []).length > 1 ? 3 : withPhotos && full.hasPhotos ? 12 : 4); k++) {
        await ctl.sleep(500);
        const now = (await ask({ type: 'N2M_EXTRACT' }))?.listing;
        if (!now || String(now.articleNo) !== item.no) continue;
        same = (now.photos || []).length > (full.photos || []).length ? 0 : same + 1; full = now;
        if (withPhotos && !opened && same === 6 && (full.photos || []).length < 2) { opened = await ask({ type: 'NBL_GALLERY' }); if (opened) same = 0; }
      }
      await setRegion(full);
      const v = await ask({ type: 'NBL_VALUES', listing: full });
      if (!v) { log(`매물 ${item.no}: 화면을 읽지 못해 건너뜁니다.`, 'warn'); continue; }
      if (office && !squeeze(v.page).includes(squeeze(office))) { log(`매물 ${item.no}: '${office}' 매물이 아니어서 건너뜁니다.`, 'warn'); continue; }
      const name = full.office?.name || item.broker || '', own = !!items || !!office || sameOffice(mine, full.office || { name });
      if (!own) { // 다른 사무소의 이름과 연락처는 글, 템플릿, AI에 넘기는 내용 어디에도 넣지 않는다
        const of = { ...full.office, name }, a = cleanOffice(full.description, of, mine), b = cleanOffice(full.feature, of, mine);
        full = { ...full, description: a.text, feature: b.text };
        if (a.removed + b.removed) log(`매물 ${item.no}: 매물설명에서 다른 사무소의 이름과 연락처 ${a.removed + b.removed}곳을 뺐습니다.`);
      }
      const x = describe(item.no, full, v.values, naverLaw(full, v.values));
      // 매물설명은 원문이나 템플릿으로 넣는다(sidepanel.js). 사무소 정보는 내 사무소 매물일 때만 네이버 값으로 채운다.
      x.memo = full.description || ''; x.raw = full;
      if (!x.memo.trim()) log(`매물 ${item.no}: 네이버에서 매물설명을 찾지 못했습니다.`, 'warn');
      if (own) x.office = full.office;
      else log(`매물 ${item.no}: '${name || '이름 없는 사무소'}' 매물입니다. 내 사무소가 맞으면 중개사무소 정보의 명칭에 이 이름을 적어 주세요. 다른 사무소 매물이면 사진과 설명의 사용 허락을 받아야 합니다.`, 'warn');
      x.place = full.jibun && !full.addressHidden && full.dongArea ? [full.city, full.gu, full.dongArea, full.jibun].filter(Boolean).join(' ') : item.place || '';
      if (item.sig) x.sig = item.sig;
      if (withPlace && !x.place) log(`매물 ${item.no}: 번지가 공개되지 않아 장소는 넣지 않습니다.`, 'warn');
      if (withPhotos) x.photos = await photos(full.photos || [], ctl, log, style);
      if (withPhotos && !x.photos.length) log(`매물 ${item.no}: 등록된 사진을 찾지 못했습니다.`, 'warn');
      log(`매물 ${item.no}: ${x.name} ${v.values.가격.replace(/^(매매|전세) /, '')}${withPhotos ? `, 사진 ${x.photos.length}장` : ''}`);
      out.push(x);
    }
    return out;
  } finally {
    chrome.tabs.remove(tab).catch(() => {});
    chrome.scripting.unregisterContentScripts({ ids: SCRIPTS.map(x => x.id) }).catch(() => {});
  }
}

const MK_LIST = 'https://www.aipartner.com/offerings/ad_list';
// 매경 이실장의 광고중 매물. 로그인은 사용자가 직접 한다.
export async function collectMaekyung({ max, withPhotos, withPlace, style }, ctl, log) {
  const done = withAliases(await loadDone());
  const tab = (await chrome.tabs.create({ url: MK_LIST, active: true })).id;
  const where = async () => {
    const t = await chrome.tabs.get(tab).catch(() => { throw new Error('매경 탭이 닫혔습니다.'); });
    return t.status === 'complete' && /^https:/.test(t.url || '') ? new URL(t.url) : null;
  };
  // 페이지 안에서 land/maekyung.js의 함수를 실행한다.
  const run = async (name, arg) => {
    if (!await loaded()) await chrome.scripting.executeScript({ target: { tabId: tab }, files: ['land/common.js', 'land/ieseljang.js', 'land/maekyung.js'] });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab }, args: [name, arg], func: async (n, a) => { try { return { ok: await globalThis.__nblMk[n](a) }; } catch (e) { return { error: e.message }; } } });
    if (!r?.result) throw new Error('매경 화면을 읽지 못했습니다.');
    if (r.result.error) throw new Error(r.result.error);
    return r.result.ok;
  };
  const loaded = async () => (await chrome.scripting.executeScript({ target: { tabId: tab }, func: () => !!globalThis.__nblMk }))[0].result;
  const ready = async () => {
    const u = await where();
    if (!u || u.hostname !== 'www.aipartner.com' || !u.pathname.startsWith('/offerings/ad_list')) return null;
    return (await chrome.scripting.executeScript({ target: { tabId: tab }, func: () => !!document.querySelector('[name=_token]')?.value }).catch(() => []))[0]?.result;
  };
  try {
    const first = await ctl.waitFor(async () => await ready() ? 'ok' : /login/.test((await where())?.pathname || '') ? 'login' : null, 30000, 500);
    if (!first) throw new Error('매경 매물관리 화면을 열지 못했습니다. 매경에 로그인한 뒤 다시 시작해 주세요.');
    if (first === 'login') {
      log('매경 로그인이 필요합니다. 열린 탭에서 직접 로그인해 주세요. (5분 대기)', 'warn');
      const ok = await ctl.waitFor(async () => {
        if (await ready()) return true;
        const u = await where();
        // 로그인 뒤 첫 화면으로 가면 매물 목록으로 옮긴다. 가입, 본인확인 화면은 건드리지 않는다.
        if (u?.hostname === 'www.aipartner.com' && /^\/(home|main|index)?\/?$|^\/offerings/.test(u.pathname) && !u.pathname.startsWith('/offerings/ad_list')) { await chrome.tabs.update(tab, { url: MK_LIST }); await ctl.sleep(2000); }
        return null;
      }, 300000, 1000);
      if (!ok) throw new Error('매경 로그인 대기 시간이 지났습니다.');
    }
    log('매경 광고중 매물 목록을 읽는 중입니다.');
    const rows = new Map();
    let expected = null;
    for (let n = 1; n <= 40; n++) {
      const p = await run('page', n), before = rows.size;
      expected ??= p.expected;
      for (const r of p.rows) rows.set(r.seq, r);
      if (rows.size === before || (expected !== null && rows.size >= expected)) break;
      await ctl.sleep(200);
    }
    if (!rows.size) { if (expected === 0) { log('매경에 광고중인 매물이 없습니다.', 'warn'); return []; } throw new Error('매경 매물 목록을 읽지 못했습니다. 매물관리의 광고중 목록이 보이는지 확인해 주세요.'); }
    if (expected && rows.size < expected) log(`광고중 ${expected}건 중 ${rows.size}건만 읽었습니다.`, 'warn');
    const list = [...rows.values()].filter(r => !r.ad_status || r.ad_status.includes('광고중')).map(r => ({ ...r, no: r.seq.replace(/\D/g, '') }));
    // 재광고하면 번호가 새로 붙는다. 주소, 거래, 가격, 면적이 모두 같으면 같은 매물로 본다.
    for (const r of list) r.sig = [r.category, r.dong, r.full_name, r.deal_type, r.price_text, ...r.areas.map(a => a.value)].join('|');
    const used = new Set(Object.values(done).map(v => v.sig).filter(Boolean));
    const queue = pickNew(list.filter(r => !done[`mk:${r.seq}`] && !done[r.naver_no]), {}).filter(r => !used.has(r.sig) && used.add(r.sig));
    log(`매경 광고중 ${list.length}건 중 이미 쓴 매물 ${list.length - queue.length}건을 빼고 최신순으로 최대 ${Math.min(max, queue.length)}건을 작업합니다.`, 'ok');
    const out = [];
    for (const row of queue.slice(0, max * 3 + 5)) {
      if (out.length >= max) break;
      ctl.check();
      const name = `매경 매물 ${row.mk_no || row.seq}`;
      let d;
      try { d = await run('detail', row); } catch (e) {
        await where();
        if (/로그인/.test(e.message)) throw e;
        log(`${name}: 건너뜁니다. ${e.message}`, 'warn'); continue;
      }
      const x = describe(row.naver_no, d.listing, d.values, d);
      x.memo = d.listing.description; x.raw = d.listing; x.mk = true; // 템플릿을 끄면 memo를 그대로 넣는다
      x.place = d.law.lot && d.listing.dongArea ? `${d.listing.city} ${d.listing.dongArea} ${d.law.lot}`.trim() : '';
      if (withPlace && !x.place) log(`매경 매물 ${row.seq}: 번지를 읽지 못해 장소는 넣지 않습니다.`, 'warn');
      Object.assign(x, { no: `mk:${row.seq}`, naver: row.naver_no, sig: row.sig, office: d.office });
      if (withPhotos) x.photos = await photos(d.images, ctl, log, style);
      log(`${name}: ${x.name} ${d.values.가격.replace(/^(매매|전세) /, '')}${withPhotos ? `, 사진 ${x.photos.length}장` : ''}`);
      out.push(x);
      await ctl.sleep(300);
    }
    return out;
  } finally { chrome.tabs.remove(tab).catch(() => {}); }
}

// 매물 정보표. law가 있으면 공인중개사법 시행령 제17조의2의 표시사항을 모두 넣고, 빈 항목은 missing에 남긴다.
export function describe(no, L, v, { supLabel = '', total = '', options = [], law = null } = {}) {
  const area = (m2, py) => (m2 ? `${m2}${py ? ` (${py})` : ''}` : ''), missing = [], g = law || {};
  const region = [L.city, L.gu, L.dongArea].filter(Boolean).join(' '), floor = [g.level || v.해당층, v.총층 && !/지상/.test(g.level || '') && `총 ${v.총층}`].filter(Boolean).join(' / ');
  const building = !g.land, must = (k, x, need = true) => { if (law && need && !x) { missing.push(k); return [k, '확인 필요']; } return [k, x]; };
  const rows = [
    must('소재지', region && [region, g.needLot && g.lot, g.needLot && g.dong].filter(Boolean).join(' ')), ['단지·건물명', L.complexName],
    must('중개대상물 종류', g.land ? '' : [L.buildingUse || (law ? '' : v.매물종류), g.state].filter(Boolean).join(', ')), ['매물 유형', v.매물종류],
    must('거래 형태', v.거래유형 === '단기임대' ? '월세 (단기임대)' : v.거래유형), must('가격', v.가격),
    g.whole ? (g.land ? ['', ''] : must('연면적', total)) : must('전용면적', area(v.전용면적, v.전용평)), g.land ? must('면적', area(v.계약면적, v.계약평)) : [supLabel || '공급·계약면적', area(v.계약면적, v.계약평)],
    must('층수', floor, building && !!(!v.총층 || (!g.whole && !v.해당층))),
    must('입주가능일', v.입주가능일, building),
    law && !g.home ? ['화장실 수', L.baths ? `${L.baths}개` : ''] : must('방 수 / 욕실 수', L.rooms && (!law || L.baths) ? `${L.rooms}개 / ${L.baths || '-'}개` : '', building),
    must(g.dateName || '사용승인일', v.사용승인일, building), must('주차대수', law ? g.parking : v.주차, building),
    must('관리비', v.관리비 && `월 ${v.관리비}`, !!g.home),
    must('방향', v.방향 && `${v.방향}${law ? ` (${g.base || (g.home ? '거실 등 주실 기준' : '주된 출입구 기준')})` : ''}`, building),
    ['융자', g.loan], ['임차권등기명령', g.lease ? '있음 (기존 임차인의 권리 확인 필요)' : ''], ['시설', options.join(', ')], ['네이버 매물번호', no],
  ];
  if (law && building && floor && (!v.총층 || (!g.whole && !v.해당층))) missing.push(v.총층 ? '해당 층' : '총 층수');
  if (g.needLot && !g.lot) missing.push('소재지의 지번');
  if (g.home && g.fee >= 100000) missing.notes = ['관리비가 월 10만원 이상입니다. 정액 관리비라면 비목별 금액(일반관리비, 전기료, 수도료 등)도 표시해야 하니 글에서 확인해 주세요.'];
  const facts = rows.filter(([k, x]) => k && x).map(([k, x]) => `${k}: ${String(x).replace(/\s+/g, ' ').trim()}`);
  const place = L.complexName || v.매물종류 || '매물';
  return {
    no, photos: [], strict: !!law, missing, notes: missing.notes || [], name: [L.dongArea, place, v.거래유형].filter((x, i, a) => x && !(i === 0 && place.includes(x))).join(' '),
    words: [L.dongArea, L.complexName, ...String(v.매물종류 || '').split('/'), v.매물종류 === '상가점포' ? '상가' : '', v.거래유형, v.전용면적].filter(Boolean),
    facts, note: [L.feature, L.description].filter((x, i, a) => x && a.indexOf(x) === i).join('\n').replace(/(?<![\d-])\(?0\d{1,2}\)?[-.\s]?\d{3,4}[-.\s]?\d{4}/g, ''),
  };
}

export async function photos(urls, ctl, log, style) {
  const out = [];
  for (const u of urls) {
    try {
      let r = await fetch(u, { signal: ctl.signal, credentials: 'omit' });
      if (!r.ok && /landthumb/.test(u)) r = await fetch(`${u}?type=m562`, { signal: ctl.signal, credentials: 'omit' });
      if (r.ok) out.push(await preparePhoto(await r.blob(), style));
    } catch { ctl.check(); }
  }
  if (out.length < urls.length) log(`매물 사진 ${urls.length}장 중 ${out.length}장만 받았습니다.`, 'warn');
  return out;
}

// AI가 숫자를 바꿔 쓰더라도 정확한 값이 남도록 매물 정보와 사무소 정보는 원본 그대로 덧붙인다. 편집기에는 표로 들어간다.
export const OFFICE = [['중개사무소 명칭', 'name'], ['개업공인중개사', 'owner'], ['등록번호', 'reg'], ['사무소 소재지', 'addr'], ['연락처', 'tel']];
// office가 null이면 사무소 정보 표를 넣지 않는다.
export function addFacts(body, item, office = {}, extra = '', deals = '') {
  const lines = body.trim().split('\n'), tag = /^#[^\s#]+(\s+#[^\s#]+)*$/.test(lines.at(-1).trim()) ? lines.pop() : '';
  const rows = !office ? [] : OFFICE.map(([k, f]) => [k, (office[f] || '').trim() || (item.strict ? '확인 필요' : '')]).filter(r => r[1]).map(r => r.join(': '));
  const info = office && [rows.join('\n'), extra.trim()].filter(Boolean).join('\n\n');
  return [lines.join('\n').trim(), `## 매물 정보\n\n${item.facts.join('\n')}`, deals, info && `## 중개사무소 정보\n\n${info}`, tag].filter(Boolean).join('\n\n');
}
