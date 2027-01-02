// 주소에 있는 글의 본문만 가져온다. 메뉴, 광고, 댓글은 뺀다.
import { htmlToText } from './webai.js';
import { parseLandUrl } from './land.js';
import { dropNewWin } from './util.js';

export const LINK_MAX = 12000;
const LAND_MSG = '네이버 부동산 주소입니다. 매물 글은 위의 [네이버부동산] 버튼에서 써 주세요.';
export function linkUrl(text) {
  const t = (text || '').trim(), raw = t.match(/https?:\/\/[^\s<>"']+/)?.[0] || (/^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(t) ? `https://${t}` : '');
  let u;
  try { u = new URL(raw); } catch { return null; }
  if (!u.hostname.includes('.')) return null;
  // 네이버 블로그는 본문이 액자(iframe) 안에 있어 모바일 주소로 연다.
  if (/^(m\.)?blog\.naver\.com$/.test(u.hostname)) {
    const m = u.pathname.match(/^\/([\w-]+)\/(\d{6,})/), id = m?.[1] || u.searchParams.get('blogId'), no = m?.[2] || u.searchParams.get('logNo');
    if (id && no) return new URL(`https://m.blog.naver.com/${id}/${no}`);
  }
  return u;
}
// 네이버 블로그는 이미 허용되어 있고, 짧은 주소(naver.me)는 옮겨 간 뒤의 주소만 보면 되므로 따로 묻지 않는다.
const origins = u => (/^naver\.me$|^(m\.)?blog\.naver\.com$/.test(u.hostname) ? ['https://blog.naver.com/*', 'https://m.blog.naver.com/*'] : [`${u.protocol}//${u.hostname}/*`]);
// 한 줄에 하나씩 적은 주소. 주소가 아닌 줄은 bad에 담는다.
// 기사 제목과 주소를 함께 붙여 넣어도 주소만 쓴다. 주소가 하나도 없으면 모든 줄이 bad다.
export const LINKS = 10, LINK_TOTAL = 25000;
export function linkList(text) {
  const rows = (text || '').split(/\n|\s+(?=https?:\/\/)/).map(t => t.trim()).filter(Boolean), urls = [], raw = [], rest = [];
  let dup = 0;
  for (const t of rows) { const u = linkUrl(t); if (!u) rest.push(t); else if (urls.some(x => x.href === u.href)) dup++; else { urls.push(u); raw.push(t.match(/https?:\/\/[^\s<>"']+/)?.[0] || t); } }
  // 띄어쓰기 없이 주소처럼 생겼는데 읽지 못한 줄은 잘못 적은 주소로 본다.
  return { urls, raw, bad: urls.length ? rest.filter(t => /^[\x21-\x7e]+$/.test(t) && /:\/\/|\.\w+\//.test(t)) : rest, extra: rest.length, dup };
}
// 가져온 본문을 '[자료 n] 제목: …' 표시로 기사마다 나눈다. 사용자가 고치거나 지운 것도 그대로 따른다.
export function linkParts(text, src = []) {
  const t = text.trim(), at = [...t.matchAll(/^\[자료 (\d+)\] (?=제목: )/gm)];
  if (!at.length) return [{ text: t, src: src.length === 1 ? src[0] : null }];
  return at.map((m, i) => ({ text: t.slice(m.index + m[0].length, at[i + 1]?.index).trim(), src: src[m[1] - 1] || null })).filter(p => p.text.length >= 20);
}
// 그 사이트를 읽을 권한. 버튼을 누른 직후에만 크롬이 물어볼 수 있다.
export const askLink = urls => chrome.permissions.request({ origins: [...new Set(urls.flatMap(origins))] });

// ── 페이지 안에서 실행된다. ──
function pageArticle() {
  const size = e => (e?.textContent || '').replace(/\s/g, '').length, all = (r, q) => [...r.querySelectorAll(q)];
  const BAD = 'script,style,noscript,template,iframe,svg,button,select,input,textarea,nav,header,footer,aside,ins,[role=navigation],[role=banner],[role=contentinfo],[aria-hidden=true],[hidden],.se-module-oglink,.se-placeholder,.u_cbox,[class*="comment" i],[id*="comment" i],[class*="share" i],[class*="related" i],[class*="recommend" i],[class*="advert" i]';
  const KNOWN = ['.se-main-container', '#viewTypeSelector', '#postViewArea', '.post_ct', '#dic_area', '.form-group:has(:is(.f_pbancDtlCn, .f_bizOutlCn) :is(p, span, td))', '#newsct_article', '#articeBody', '#articleBodyContents', '[itemprop=articleBody]', '#article-view-content-div', '.article_view', '.article-body', '.article_body', '.tt_article_useless_p_margin', '.contents_style', '.entry-content', '.post-content', '.ContentRenderer'];
  // 화면에 보이지 않는 글은 읽지 않는다.
  const shown = e => { const c = getComputedStyle(e); return c.display !== 'none' && c.visibility !== 'hidden'; };
  if (!document.body) return null;
  let root = KNOWN.map(q => all(document, q).filter(shown).sort((a, b) => size(b) - size(a))[0]).find(e => size(e) >= 100);
  const known = !!root;
  if (!root) { const a = all(document, 'article').filter(shown); if (a.length === 1 && size(a[0]) >= 200) [root] = a; }
  if (!root) { // 글이 가장 많이 모인 상자를 고른다. 링크가 대부분인 상자는 메뉴로 본다.
    const score = new Map(), add = (e, n) => e && e !== document.documentElement && score.set(e, (score.get(e) || 0) + n);
    for (const p of all(document.body, 'p,div,section,td,li,pre,blockquote,h2,h3')) {
      if (p.closest(BAD) || !shown(p)) continue;
      const own = [...p.childNodes].filter(n => n.nodeType === 3 || /^(B|STRONG|EM|I|SPAN|FONT|U|MARK)$/.test(n.nodeName)).map(n => n.textContent).join('').replace(/\s+/g, ' ').trim().length;
      if (own < 20) continue;
      add(p.parentElement, own); add(p.parentElement?.parentElement, own / 2); if (p.nodeName !== 'P') add(p, own);
    }
    const links = e => all(e, 'a').reduce((n, a) => n + size(a), 0) / (size(e) || 1);
    root = [...score].map(([e, n]) => [e, n * (1 - links(e))]).sort((a, b) => b[1] - a[1])[0]?.[0];
  }
  if (!root) return null;
  const c = root.cloneNode(true), total = size(c), from = all(root, '*'), to = all(c, '*');
  from.forEach((e, i) => { if (getComputedStyle(e).display === 'none') to[i].setAttribute('data-nab-off', ''); });
  for (const e of all(c, `${BAD},[data-nab-off]`)) if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(e.nodeName) || size(e) < total / 2) e.remove();
  all(c, 'td,th').forEach(e => e.append(' '));
  const title = document.querySelector('meta[property="og:title"]')?.content || document.querySelector('h1')?.textContent || document.title;
  const site = document.querySelector('meta[property="og:site_name"]')?.content || '';
  return { site: site.replace(/\s+/g, ' ').trim().slice(0, 40), title: title.replace(/\s+/g, ' ').trim().slice(0, 150), html: c.outerHTML, size: size(c), known };
}

export async function readLink(u, ctl) {
  if (parseLandUrl(u.href)) throw new Error(LAND_MSG);
  const tab = (await chrome.tabs.create({ url: u.href, active: false })).id;
  try {
    const now = () => chrome.tabs.get(tab).catch(() => { throw new Error('링크를 연 탭이 닫혔습니다.'); });
    await ctl.waitFor(async () => { const t = await now(); return t.status === 'complete' && /^https?:/.test(t.url || '') ? t : null; }, 20000, 400);
    const at = linkUrl((await now()).url);
    if (!at) throw new Error('이 주소를 열지 못했습니다. 주소를 확인해 주세요.');
    if (parseLandUrl(at.href)) throw new Error(LAND_MSG);
    if (!await chrome.permissions.contains({ origins: origins(at) })) throw Object.assign(new Error('다른 주소로 옮겨지는 링크입니다. 실제 주소로 바꿔 넣었으니 [본문 가져오기]를 다시 눌러 주세요.'), { moved: at.href });
    let best = null, same = 0;
    // 늦게 나타나는 글도 있어 길이가 더 늘지 않을 때까지 본다.
    // 주소에 #/가 있는 사이트(소상공인24)는 화면이 열린 뒤에 글을 따로 받아 오므로(5~8초) 더 오래 본다.
    const late = /^#!?\//.test(at.hash);
    for (let i = 0; i < (late ? 32 : 16) && ((late && i < 20 && !best?.known) || same < (best?.size > 200 ? 2 : 10)); i++) {
      const got = await Promise.race([chrome.scripting.executeScript({ target: { tabId: tab, allFrames: true }, func: pageArticle }).catch(() => []), new Promise(r => setTimeout(r, 5000, []))]);
      const top = got.map(r => r.result).filter(Boolean).sort((a, b) => b.known - a.known || b.size - a.size)[0];
      if (top && (top.known === !!best?.known ? top.size > (best?.size || 0) : top.known)) { best = { ...top, title: got[0]?.result?.title || top.title, site: got[0]?.result?.site || top.site }; same = 0; } else same++;
      await ctl.sleep(500);
    }
    const text = best ? htmlToText(best.html).replace(/[\u200b\u200c\ufeff]/g, '').replace(/\u00a0/g, ' ').replace(/[ \t]+\n/g, '\n').replace(/^https?:\/\/\S{60,}$/gm, '').replace(/\n{3,}/g, '\n\n').trim() : '';
    if (text.replace(/\s/g, '').length < 100) throw new Error('이 주소에서 본문을 찾지 못했습니다. 로그인이 필요하거나, 글이 그림으로 되어 있거나, 목록 화면일 수 있습니다. 본문을 복사해 아래 칸에 직접 붙여 넣어도 됩니다.');
    best.title = dropNewWin(best.title).trim();
    const full = `제목: ${best.title}\n\n${text}`;
    return { title: best.title, site: /blog\.naver\.com$/.test(at.hostname) ? '네이버 블로그' : best.site.replace(/^(Daum|다음|네이버 뉴스|Naver)\s*\|\s*/i, '') || at.hostname.replace(/^(www|m)\./, ''), text: full.slice(0, LINK_MAX), cut: full.length > LINK_MAX };
  } finally { chrome.tabs.remove(tab).catch(() => {}); }
}
// 글마다 쓸 글자 수. 짧은 글에서 남은 몫은 긴 글에 나눠 준다.
export function shareRoom(sizes, total = LINK_TOTAL) {
  const out = sizes.map(() => 0);
  let left = total, open = sizes.map((_, i) => i);
  while (open.length) {
    const each = Math.floor(left / open.length), small = open.filter(i => sizes[i] <= each);
    if (!small.length) { for (const i of open) out[i] = each; break; }
    for (const i of small) { out[i] = sizes[i]; left -= sizes[i]; }
    open = open.filter(i => !small.includes(i));
  }
  return out;
}
