// 자료 출처: 검색 화면이나 목록 화면을 탭으로 열어, 화면에 보이는 글의 제목과 주소와 날짜만 읽는다.
import { dropNewWin } from './util.js';
const K = '{검색어}', enc = t => encodeURIComponent(t).replace(/%20/g, '+'), z = n => String(n).padStart(2, '0');
const ymd = (t, sep) => { const d = new Date(t); return [d.getFullYear(), z(d.getMonth() + 1), z(d.getDate())].join(sep); };
export const DAYS = [10, 30, 60, 90, 180];
const nso = (from, to) => encodeURIComponent(`so:r,p:from${ymd(from, '')}to${ymd(to, '')}`), us = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`; };
// needWord: 검색어가 있어야 하는 곳, pages: 한 번에 읽는 쪽수, only: 글 제목 링크, own: 그 검색 사이트의 메뉴라서 뺄 주소
export const SOURCES = [
  { id: 'seoul', name: '서울시 뉴스', needWord: true, pages: 3, only: 'a.title', url: (w, from, to, p) => `https://newsearch.seoul.go.kr/ksearch/search.do?category=news&kwd=${enc(w)}&categorize=true&page=0&pageNum=${p}&sort=d&notkwd=false&autospc=y&tr_code=snews_more&srch_opt=y` },
  { id: 'sbiz', name: '소상공인24', needWord: true, pages: 1, only: '.s-con-type li a[href]', url: w => `https://www.sbiz24.kr/#/search/?keyword=${encodeURIComponent(w)}` },
  { id: 'naver', name: '네이버 뉴스', needWord: true, pages: 2, own: /^(?!n\.news|m\.news).*\.naver\.com$/, url: (w, from, to, p) => `https://search.naver.com/search.naver?where=news&ie=utf8&sm=nws_hty&query=${enc(w)}&pd=3&ds=${ymd(from, '.')}&de=${ymd(to, '.')}&nso=${nso(from, to)}&start=${p * 10 - 9}` },
  { id: 'google', name: '구글 뉴스', needWord: true, pages: 2, own: /(^|\.)google\.(com|co\.kr)$/, url: (w, from, to, p) => `https://www.google.com/search?q=${enc(w)}&tbm=nws&hl=ko&tbs=${encodeURIComponent(`cdr:1,cd_min:${us(from)},cd_max:${us(to)}`)}&start=${p * 10 - 10}` },
];
// 사용자가 추가한 주소. 주소에 {검색어}가 있으면 그 자리에 검색어를 넣는다.
export const mySource = x => ({ id: x.url, name: x.name, pages: 1, needWord: x.url.includes(K), url: w => x.url.replaceAll(K, encodeURIComponent(w)) });
export const originOf = src => `${new URL(src.url('a', 0, 0, 1)).origin}/*`;

const DATES = /(20\d\d)\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})|(\d+)\s?(분|시간|일|주|개월|달) 전|어제/g;
// 화면에 적힌 날짜. day: 처음 적힌 날짜(등록일, 접수시작일), last: 가장 늦은 날짜(수정일, 접수종료일)
export function readDate(text, now = Date.now()) {
  const all = [...(text || '').matchAll(DATES)].map(m => {
    if (m[1]) { const d = new Date(+m[1], m[2] - 1, +m[3]); return d.getMonth() === m[2] - 1 ? +d : NaN; }
    return now - (m[4] ? m[4] * { 분: 1 / 1440, 시간: 1 / 24, 일: 1, 주: 7, 개월: 30, 달: 30 }[m[5]] : 1) * 86400000;
  }).filter(x => !isNaN(x));
  return all.length ? { day: ymd(all[0], '-'), last: ymd(Math.max(...all), '-') } : { day: '', last: '' };
}
export const since = (days, now = Date.now()) => ymd(now - days * 86400000, '-');
export const inTime = (x, days) => !x.last || x.last >= since(days);
// 같은 글인지 비교하는 값. 주소 뒤에 붙는 추적용 값과 http/https, www/m 차이는 보지 않는다.
export function urlKey(href) {
  try {
    const u = new URL(href);
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|tr_code$|sid$|from$|ref$)/i.test(k)) u.searchParams.delete(k);
    return `${u.host.replace(/^(www|m)\./, '')}${u.pathname.replace(/\/$/, '')}${u.search}${/^#[!/]|^#view/.test(u.hash) ? u.hash.replace(/\?tr_code=\w+$/, '') : ''}`;
  } catch { return href; }
}
export const titleKey = t => t.replace(/^\s*(?:[([（][^)\]）]{1,12}[)\]）]\s*)+/, '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase().slice(0, 40);
// 기사가 아니라 사이트의 첫 화면인 주소 (검색 결과의 언론사 이름 링크 등)
export function isHome(href) {
  try { const u = new URL(href); return /^\/(?:(?:index|main|home|default)(?:\.\w+)?\/?)?$/i.test(u.pathname) && !/\d{3,}/.test(u.search + u.hash) && !/^#!?\/./.test(u.hash); } catch { return true; }
}
export const posted = x => !!x.done && !/임시저장|확인/.test(x.state || ''); // 발행했거나 예약한 자료
// 가져온 글을 목록에 더한다. 이미 포스팅한 글만 빼고, 전에 가져온 글은 다시 보여 준다. 주소나 제목이 같으면 같은 글로 본다.
export function mergeLeads(list, found, seen = Date.now()) {
  const urls = new Map(list.map(x => [urlKey(x.url), x])), titles = new Map(list.map(x => [titleKey(x.title), x])), add = [], n = { added: 0, again: 0, done: 0 };
  for (const x of found) {
    const u = urlKey(x.url), t = titleKey(x.title), old = urls.get(u) || (t.length >= 8 && titles.get(t));
    if (old) {
      if (posted(old)) n.done++;
      else if (old.seen !== seen) { n.again++; old.seen = seen; old.off = false; if (x.day) Object.assign(old, { day: x.day, last: x.last }); }
      continue;
    }
    const y = { ...x, seen };
    urls.set(u, y); titles.set(t, y); add.push(y); n.added++;
  }
  return { list: [...add, ...list], ...n };
}

// 출처 하나를 읽는다. 사람인지 확인하는 화면이 나오면 넘기지 않고 탭을 남겨 사용자가 직접 확인하게 한다.
export async function readSource(src, word, days, ctl) {
  const w = word.trim(), to = Date.now(), from = to - days * 86400000, out = [];
  if (src.needWord && !w) throw new Error('검색어를 넣어 주세요.');
  const tab = (await chrome.tabs.create({ url: 'about:blank', active: true })).id; // 가려진 탭은 느리게 열리므로 앞에 열어 둔다
  let keep = false;
  try {
    for (let p = 1; p <= src.pages; p++) {
      await chrome.tabs.update(tab, { url: src.url(w, from, to, p) });
      let best = [], same = 0;
      for (let i = 0; i < 30 && same < (best.length ? 3 : p > 1 ? 8 : 24); i++) {
        await ctl.sleep(500);
        const t = await chrome.tabs.get(tab).catch(() => { throw new Error('자료를 읽던 탭이 닫혔습니다.'); });
        if (t.pendingUrl || !/^https?:/.test(t.url || '') || (t.status !== 'complete' && i < 6)) { same = 0; continue; } // 광고나 그림이 덜 받아졌어도 3초 뒤에는 읽는다
        const [r] = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab }, func: pageItems, args: [src.only || ''] }).catch(() => []), new Promise(ok => setTimeout(ok, 5000, []))]);
        if (r?.result?.robot) { keep = true; throw Object.assign(new Error('사람인지 확인하는 화면이 나왔습니다. 열린 탭에서 직접 확인한 뒤 다시 눌러 주세요.'), { tab }); }
        const got = (r?.result?.items || []).map(x => ({ ...x, title: dropNewWin(x.title).trim() })).filter(x => x.title.length >= 10 && !isHome(x.url) && !src.own?.test(new URL(x.url).hostname) && !out.some(y => y.url === x.url)); // 앞쪽에서 읽은 글은 뺀다
        if (got.length > best.length) { best = got; same = 0; } else same++;
      }
      if (!best.length) break;
      out.push(...best);
      if (p < src.pages) await ctl.sleep(1500);
    }
  } finally { if (!keep) chrome.tabs.remove(tab).catch(() => {}); }
  let items = out.map(({ when, ...x }) => ({ ...x, ...readDate(when) }));
  if (items.filter(x => x.day).length >= 3 && !src.only) items = items.filter(x => x.day); // 날짜가 없는 것은 메뉴나 광고로 본다
  return { total: items.length, items: items.filter(x => inTime(x, days)).map(x => ({ ...x, src: src.name })) };
}

// ── 페이지 안에서 실행된다. ──
export function pageItems(only) {
  const tidy = t => (t || '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim(), here = location.href.split('#')[0];
  const shown = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 0 && r.height > 0 && c.visibility !== 'hidden'; };
  const DATE = /(20\d\d)\s?[.\-/년]\s?(\d{1,2})\s?[.\-/월]\s?(\d{1,2})|(\d+)\s?(분|시간|일|주|개월|달) 전|어제/;
  const found = new Map();
  for (const a of document.querySelectorAll(only || 'a[href]')) {
    if (!/^https?:/.test(a.href) || a.closest('nav,header,footer,[role=navigation],[role=banner],[role=contentinfo]') || !shown(a)) continue;
    if (a.href.split('#')[0] === here && !/#[!/]/.test(a.href)) continue;
    const t = tidy((a.querySelector('[role=heading],h1,h2,h3,h4,dt,strong.title,.title,.tit,.subject') || a).textContent);
    const u = new URL(a.href), home = u.pathname === '/' && !/\d{3,}/.test(u.search + u.hash) && !/^#!?\/./.test(u.hash); // 언론사 이름처럼 첫 화면으로 가는 링크
    if (home || t.replace(/새\s?창\s?(열림|열기)/g, '').trim().length < 10) continue;
    if (!found.has(a.href)) found.set(a.href, { a, title: t });
  }
  const all = [...found.values()], out = [];
  for (const { a, title } of all) {
    let when = '';
    for (let e = a, i = 0; e && e !== document.body && i < 9; e = e.parentElement, i++) {
      if (i && all.some(x => x.a !== a && x.title.length >= 10 && x.a.href !== a.href && e.contains(x.a) && new URL(x.a.href).host + x.title !== new URL(a.href).host + title && !x.title.includes(title) && !title.includes(x.title))) break;
      const small = [...e.querySelectorAll('*')].map(x => tidy(x.textContent)).find(x => x.length < 70 && x !== title && DATE.test(x)), m = (small || (e.contains(a) && e !== a ? tidy(e.innerText).replace(title, '') : '')).match(DATE);
      if (m) { when = small || m[0]; break; }
    }
    out.push({ title: title.slice(0, 150), url: a.href, when });
  }
  return { items: out, robot: /captcha|\/sorry\//i.test(location.href) || !!document.querySelector('form#captcha-form, iframe[src*="recaptcha/"][title]') };
}
