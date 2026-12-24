// 내 블로그의 최근 글을 읽어 글의 성향을 살핀다. 공개된 글만 읽고, 결과는 글쓰기 AI에 참고용으로만 넘긴다.
import { parsePost } from './scraper.js';

export const MINE = 10;
const KEEP = 60 * 60000; // 한 시간 안에는 다시 읽지 않는다
const clean = t => (t || '').replace(/<[^>]*>/g, ' ').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();

// 주소나 아이디에서 블로그 아이디를 꺼낸다.
export function blogId(text) {
  const t = (text || '').trim();
  if (/^[A-Za-z0-9_-]{3,30}$/.test(t)) return t;
  let u;
  try { u = new URL(/^https?:/.test(t) ? t : `https://${t}`); } catch { return ''; }
  if (!/^(m\.)?blog\.naver\.com$/.test(u.hostname)) return '';
  return u.searchParams.get('blogId') || u.pathname.match(/^\/([A-Za-z0-9_-]{3,30})(?:\/|$)/)?.[1] || '';
}

export function parseRss(xml) {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  return [...doc.querySelectorAll('item')].map(e => {
    const v = q => clean(e.querySelector(q)?.textContent), no = `${v('link')} ${v('guid')}`.match(/\/(\d{6,})|logNo=(\d{6,})/);
    return { logNo: no?.[1] || no?.[2] || '', title: v('title'), content: v('description').slice(0, 600) };
  }).filter(p => p.logNo && p.title);
}
// 글 목록 응답. JSON 형식이 어긋나는 경우가 있어 필요한 값만 찾는다.
export const parseTitles = text => [...text.matchAll(/"logNo"\s*:\s*"?(\d{6,})"?\s*,\s*"title"\s*:\s*"([^"]*)"/g)].map(m => {
  let t = m[2];
  try { t = decodeURIComponent(t.replace(/\+/g, ' ')); } catch { /* 그대로 쓴다 */ }
  return { logNo: m[1], title: clean(t.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')), content: '' };
}).filter(p => p.title);

export async function readMyBlog(id, ctl, log, again = false) {
  const old = (await chrome.storage.local.get('myBlog')).myBlog;
  if (!again && old?.id === id && Date.now() - old.at < KEEP) return old.posts;
  const get = async url => {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  };
  let posts = [];
  for (const [url, read] of [[`https://rss.blog.naver.com/${id}.xml`, parseRss], [`https://blog.naver.com/PostTitleListAsync.naver?blogId=${id}&viewdate=&currentPage=1&categoryNo=0&parentCategoryNo=&countPerPage=${MINE}`, parseTitles]]) {
    try { posts = read(await get(url)).slice(0, MINE); } catch { ctl.check(); }
    if (posts.length) break;
  }
  if (!posts.length) throw new Error(`블로그 '${id}'의 최근 글을 읽지 못했습니다. 주소와 글 공개 설정을 확인해 주세요.`);
  for (const p of posts) {
    try { const b = parsePost(await get(`https://m.blog.naver.com/PostView.naver?blogId=${id}&logNo=${p.logNo}`), 1500); if (b.length > p.content.length) p.content = b; } catch { ctl.check(); }
    await ctl.sleep(300);
  }
  await chrome.storage.local.set({ myBlog: { id, at: Date.now(), posts } });
  return posts;
}

const COMMON = /^(그리고|하지만|그래서|또한|때문|경우|정도|이번|오늘|지금|우리|저희|여러분|합니다|입니다|있습니다|습니다|됩니다|있는|하는|없는|되는|대한|위한|통해|따라|이런|그런|어떤|모든|가장|다른|함께|바로|많은|좋은|관련|내용|확인|네이버|블로그|안녕하세요)$/;
// 글 10개에서 셀 수 있는 특징만 뽑는다. 나머지 판단은 글을 함께 본 AI가 한다.
export function describe(posts) {
  const all = posts.map(p => p.content).join(' '), sent = all.split(/(?<=[가-힣][.!?~])\s+/).map(x => x.trim()).filter(x => x.length >= 6 && x.length <= 200);
  const rate = re => sent.filter(x => re.test(x)).length / (sent.length || 1), ends = [['~습니다', /니다[.!~]?$/], ['~요', /요[.!?~]*$/], ['~다', /(?<!니)다[.!]?$/]].map(([k, re]) => [k, rate(re)]).sort((a, b) => b[1] - a[1])[0];
  const n = {};
  for (const p of posts) for (const w of new Set((`${p.title} ${p.content}`.match(/[가-힣A-Za-z]{2,}/g) || []).map(w => (w.length > 2 ? w.replace(/(에서|으로|까지|부터|은|는|이|가|을|를|의|에|도|와|과)$/, '') : w)).filter(w => w.length > 1 && !COMMON.test(w) && !/(니다|세요|어요|아요|해요|하고|하며|하면|에서|지만)$/.test(w)))) n[w] = (n[w] || 0) + 1;
  const topics = Object.entries(n).filter(([, c]) => c >= Math.max(2, posts.length * 0.3)).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x[0]);
  return { length: sent.length ? Math.round(sent.reduce((a, x) => a + x.length, 0) / sent.length) : 0, ending: ends[1] >= 0.4 ? ends[0] : '', ask: rate(/\?$/) >= 0.08, topics };
}
