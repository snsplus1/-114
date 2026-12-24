const POST_URL = /^https?:\/\/(?:m\.)?blog\.naver\.com\/([A-Za-z0-9_-]+)\/(\d{6,})/;
const clean = s => (s || '').replace(/[\u200b\ufeff]/g, '').replace(/\s+/g, ' ').trim();

// 검색 결과의 class 이름은 자주 바뀌므로 글 주소 형태로 찾는다.
export function parseSearch(html, max = 7) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const posts = new Map();
  for (const a of doc.querySelectorAll('a[href]')) {
    const m = a.getAttribute('href').match(POST_URL);
    if (!m) continue;
    const key = `${m[1]}/${m[2]}`, text = clean(a.textContent);
    if (!posts.has(key)) posts.set(key, { blogId: m[1], logNo: m[2], texts: [] });
    if (text.length >= 5 && !/^https?:/.test(text)) posts.get(key).texts.push({ text, head: !!a.querySelector('[class*="headline"]') || /title/.test(a.className) });
  }
  const out = [];
  for (const p of posts.values()) {
    if (!p.texts.length) continue;
    const t = p.texts.find(x => x.head) || p.texts[0];
    const rest = p.texts.filter(x => x !== t).map(x => x.text).sort((a, b) => b.length - a.length)[0] || '';
    out.push({ blogId: p.blogId, logNo: p.logNo, title: t.text.slice(0, 120), content: rest.slice(0, 300) });
    if (out.length >= max) break;
  }
  return out;
}

export function parsePost(html, limit = 1500) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const root = doc.querySelector('.se-main-container, #viewTypeSelector, .post_ct, #postViewArea');
  if (!root) return '';
  root.querySelectorAll('script,style,.se-module-oglink,.se-placeholder').forEach(e => e.remove());
  return clean(root.textContent).slice(0, limit);
}

export async function collect(keyword, ctl, log, max = 7) {
  const get = async url => {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  };
  let posts;
  try {
    posts = parseSearch(await get(`https://search.naver.com/search.naver?ssc=tab.blog.all&sm=tab_jum&query=${encodeURIComponent(keyword)}`), max);
  } catch (e) { ctl.check(); throw new Error(`블로그 검색 실패: ${e.message}`); }
  if (!posts.length) throw new Error('검색 결과에서 블로그 글을 찾지 못했습니다. 키워드를 바꾸거나 소스 입력 모드를 사용해 주세요.');
  let full = 0;
  for (const p of posts) {
    try {
      const body = parsePost(await get(`https://m.blog.naver.com/PostView.naver?blogId=${p.blogId}&logNo=${p.logNo}`));
      if (body.length > p.content.length) { p.content = body; full++; }
    } catch { ctl.check(); }
    await ctl.sleep(300);
  }
  log(`글 ${posts.length}개 수집 (본문까지 읽음 ${full}개)`, 'ok');
  return posts;
}
