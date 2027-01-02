import { PERSONAS, PRESETS, LISTING_PROMPT, LISTING_INFO_PROMPT, PRICE_RULE, SOURCE_PROMPT, LINK_RULES, NAVER_RULES, OPINION_RULES, OPINION_RAW, PARA_RULE, BLOG_RULES, AREA_RULES, OUTPUT_RULES, DEFAULT_IMAGE_PROMPT, fill } from './prompts.js';
import { base64ToBlob } from './util.js';
import { describe } from './myblog.js';
import { lacksArea } from './compose.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const TEXT_MODELS = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-pro-preview'];
export const IMAGE_MODELS = ['gemini-3.1-flash-image', 'gemini-3.1-flash-lite-image', 'gemini-3-pro-image'];

async function call(key, path, body, ctl) {
  for (let i = 1; ; i++) {
    let r;
    try {
      r = await fetch(`${API}/${path}`, {
        method: body ? 'POST' : 'GET', signal: ctl?.signal,
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) { ctl?.check(); throw new Error(`Gemini 연결 실패: ${e.message}`); }
    if (r.ok) return r.json();
    const msg = (await r.json().catch(() => ({})))?.error?.message || '';
    if (r.status >= 500 && i < 3 && ctl) { await ctl.sleep(i * 5000); continue; }
    const hint = r.status === 402 ? 'Gemini 선불 크레딧이 모두 소진되었습니다. aistudio.google.com/projects 에서 충전하거나 다른 프로젝트의 API 키를 넣어 주세요.'
      : r.status === 429 ? '사용 한도를 넘었습니다. 잠시 후 다시 시도해 주세요.'
      : r.status === 404 ? '이 모델을 사용할 수 없습니다. 모델 목록을 새로 불러와 다른 모델을 골라 주세요.'
      : /api key/i.test(msg) ? 'API 키가 올바르지 않습니다.' : msg.slice(0, 200);
    throw Object.assign(new Error(`Gemini 오류 ${r.status}: ${hint}`), { status: r.status });
  }
}

export async function listModels(key) {
  const j = await call(key, 'models?pageSize=1000');
  const ids = (j.models || []).filter(m => m.supportedGenerationMethods?.includes('generateContent')).map(m => m.name.replace('models/', ''));
  const image = ids.filter(n => /image|banana/.test(n));
  const text = ids.filter(n => /^gemini/.test(n) && !/image|banana|tts|audio|live|embed|robotics|computer|research/.test(n));
  return { text, image };
}

async function text(key, model, prompt, ctl) {
  const j = await call(key, `models/${model}:generateContent`, { contents: [{ parts: [{ text: prompt }] }] }, ctl);
  const c = j.candidates?.[0];
  const t = (c?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
  if (!t) throw new Error(`AI가 글을 만들지 못했습니다 (${j.promptFeedback?.blockReason || c?.finishReason || '빈 응답'})`);
  if (c.finishReason === 'MAX_TOKENS') throw new Error('AI 응답이 길이 제한으로 중간에 끊겼습니다.');
  return t;
}

export const isTagLine = s => /^#[^\s#]+(\s+#[^\s#]+)*$/.test(s.trim());

export function cleanBody(t) {
  return t.replace(/\r/g, '')
    .replace(/^```.*$/gm, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/^[ \t]*[*\-•>][ \t]+/gm, '')
    .replace(/^[ \t]*\d+\.[ \t]+/gm, '')
    .replace(/^[ \t]*(죄송합니다|물론입니다|요청하신).*$/gm, '')
    .replace(/\n{3,}/g, '\n\n').trim();
}

// ── 제목: 공백 포함 30자 이내, 한글·영문·숫자와 띄어쓰기만 쓴다. ──
export const TITLE_MAX = 30;
// 기호를 그냥 지우면 '1.5억'이 '15억'이 되므로 뜻이 바뀌는 숫자는 풀어 쓰거나 그 낱말을 뺀다.
export function cleanTitle(t) {
  return t.normalize('NFC')
    .replace(/(\d),(?=\d{3})/g, '$1')
    .replace(/(\d+)\.(\d{1,4})\s*억(?:원)?/g, (m, a, b) => `${+a ? `${a}억 ` : ''}${+b.padEnd(4, '0')}만원`)
    .replace(/(\d)\s*[~∼〜～]\s*(?=\d)/g, '$1에서 ')
    .replace(/(\d)\s*%/g, '$1퍼센트')
    .replace(/[^\s|]*\d[.\-:]\d[^\s|]*/g, ' ')
    .replace(/(\d)\s*(?:㎡|m²)/g, '$1제곱미터')
    .replace(/(\p{L})['’](?=\p{L})/gu, '$1')
    .replace(/[^\p{Script=Hangul}A-Za-z0-9\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}
// 후보 중 그대로 들어가는 첫 제목을 고르고, 없으면 낱말 단위로 줄인 뒤 어색하게 끝나는 말을 뗀다.
export function pickTitle(t) {
  const list = t.split('|').map(cleanTitle).filter(Boolean), fit = list.find(x => x.length <= TITLE_MAX && x.length >= 8) || list.find(x => x.length <= TITLE_MAX);
  if (fit || !list.length) return fit || '';
  const words = [];
  for (const w of list[0].split(' ')) { if ([...words, w].join(' ').length > TITLE_MAX) break; words.push(w); }
  if (!words.length) return list[0].slice(0, TITLE_MAX);
  while (words.length > 2 && /^(계약|전|및|꼭|이걸|안|더|약|총|이|그|수|할|한)$|[가-힣](은|는|을|를|의|에|와|과|고|며|면|로|할|한|된|하는|있는|모르면)$/.test(words.at(-1))) words.pop();
  return words.join(' ');
}

export function parseArticle(raw) {
  if (!/^##?\s+\S/m.test(raw)) raw = raw.replace(/^###+(?=\s+\S)/gm, '##'); // ###만 쓴 답변은 소제목으로 본다
  const m = raw.match(/TITLE:\s*(.+?)\s*\n+\s*BODY:\s*([\s\S]+)/);
  let title, body;
  if (m) [, title, body] = m;
  else { const [a, ...b] = raw.trim().split('\n'); title = a; body = b.join('\n'); }
  title = pickTitle(cleanBody(title));
  body = cleanBody(body);
  if (!title || body.length < 100) throw new Error('AI 응답에서 제목과 본문을 찾지 못했습니다.');
  return { title, body };
}

export function overused(body, max = 5) {
  const n = {};
  for (const w of body.replace(/^#.*$/gm, '').match(/[가-힣]{2,}|[A-Za-z]{3,}/g) || []) n[w] = (n[w] || 0) + 1;
  // 지역, 역, 노선, 단지 이름은 바꾸면 뜻이 달라지므로 세지 않는다.
  const name = w => { const b = w.replace(/(에서|으로|까지|부터|은|는|이|가|을|를|의|에|도|와|과)$/, ''); return b.length > 2 && /(역|선|동|구|시|군|읍|대로|단지|지구|아파트|구역|신도시)$/.test(b); };
  return Object.entries(n).filter(([w, c]) => c > max && !name(w)).sort((a, b) => b[1] - a[1]);
}

const headings = b => b.split('\n').filter(l => /^##?\s/.test(l.trim())).length;

// 제목의 핵심 키워드. 조사를 떼고, '확인할'처럼 키워드가 아닌 말은 뺀다.
export function titleKeys(title) {
  // '성수동1가', '경기도', '상가'의 끝 글자는 조사가 아니다
  const bare = w => { if (/\d가$|[가-힣]상가$|^상가$|^(경기|강원|제주|충청[남북]|전라[남북]|경상[남북])도$|(대|신작|간선|종|을지|테헤란)로$|용도$/.test(w)) return w; const b = w.replace(/(에서|으로|까지|부터|은|는|이|가|을|를|의|에|도|로|와|과)$/, ''); return b.length > 1 ? b : w; };
  return [...new Set(title.split(/\s+/).filter(w => w.length > 1 && !/^\d+$/.test(w)).map(bare))]
    .filter(w => !PLAIN.test(w) && !/(할|한|된|될|하는|되는|있는|없는|하기|보기|나요|까요|세요|니다|하게|하면|지만|려면|때|전에|완벽|총정리|가이드|꿀팁|비교)$/.test(w));
}
// 본문(태그 줄 제외)에 나오지 않는 제목 키워드
export function missingKeys({ title, body }) {
  const t = body.split('\n').filter(l => !isTagLine(l)).join(' ').replace(/\s/g, '').toLowerCase();
  return titleKeys(title).filter(w => !t.includes(w.toLowerCase()));
}
// 빠진 제목 키워드를 본문에 넣는다. 숫자가 새로 생기거나 글이 많이 달라지면 원래 글을 쓴다.
async function weaveKeys(key, model, art, ctl, log) {
  const miss = missingKeys(art);
  if (!miss.length) return art.body;
  log(`본문에 없는 제목 키워드를 넣는 중입니다: ${miss.join(', ')}`);
  const out = cleanBody(await text(key, model, `아래 블로그 글은 제목에 쓴 키워드가 본문에 빠져 있습니다: ${miss.join(', ')}
제목: ${art.title}
빠진 키워드를 같은 말로 첫 문단과 어울리는 문단 1~2곳에 자연스럽게 넣어 주세요. 새로운 사실이나 숫자는 추가하지 마세요.
나머지 문장, 문단 순서, ## 소제목, 마지막 태그 줄은 그대로 유지하세요. 고친 본문만 출력하세요.

${art.body}`, ctl).then(t => t.replace(/^\s*TITLE:.*\n+/, '').replace(/^\s*BODY:\s*/, '')));
  const ratio = out.length / art.body.length, nums = t => t.match(/\d[\d,.]*/g) || [], had = new Set(nums(`${art.title} ${art.body}`));
  const heads = b => b.split('\n').filter(l => /^#+\s/.test(l.trim())).join();
  if (heads(out) !== heads(art.body) || ratio < 0.85 || ratio > 1.4 || nums(out).some(n => !had.has(n))) { log('키워드를 넣은 글이 원문과 많이 달라 원래 글을 유지합니다.', 'warn'); return art.body; }
  return out;
}

async function reduceRepetition(key, model, art, ctl, log) {
  const { body, title } = art, keep = titleKeys(title);
  const over = overused(body).filter(([w]) => !keep.some(k => w.startsWith(k))); // 제목 키워드는 다른 말로 바꾸지 않는다
  if (!over.length) return body;
  log(`반복 단어 정리: ${over.slice(0, 6).map(([w, c]) => `${w}(${c}회)`).join(', ')}`);
  // 단어만 기계적으로 바꾸면 조사와 합성어가 깨지므로 문장 단위로 다듬게 한다.
  const out = cleanBody(await text(key, model, `아래 블로그 본문에서 다음 단어가 너무 자주 나옵니다: ${over.map(([w, c]) => `${w}(${c}회)`).join(', ')}
각 단어가 5회 이하가 되도록 문맥에 맞는 다른 표현으로 바꾸고 조사도 자연스럽게 고치세요.${keep.length ? `\n제목 키워드(${keep.join(', ')})는 바꾸거나 빼지 마세요.` : ''}
나머지 문장, 사실, 문단 순서, ## 소제목 개수, 마지막 태그 줄은 그대로 유지하세요. 고친 본문만 출력하세요.

${body}`, ctl).then(t => t.replace(/^\s*TITLE:.*\n+/, '').replace(/^\s*BODY:\s*/, '')));
  const ratio = out.length / body.length;
  if (headings(out) !== headings(body) || ratio < 0.7 || ratio > 1.4) { log('반복 단어 정리 결과가 원문과 많이 달라 원래 글을 유지합니다.', 'warn'); return body; }
  return out;
}

// 지침 칸에서 고친 내용. 글 종류마다 따로 저장한다. _listing: 매물 글, _source: 직접 쓴 내용과 링크 글
export const basePrompt = k => ({ _listing: LISTING_PROMPT, _listinfo: LISTING_INFO_PROMPT, _source: SOURCE_PROMPT }[k] || PRESETS[k].prompt);
const promptOf = (s, k) => (s.customPrompts?.[k]?.trim() ? s.customPrompts[k] : basePrompt(k));
// 고친 지침에서 꼭 필요한 자리표시를 지웠으면 그 내용을 끝에 붙인다.
const withData = (tpl, need) => tpl + need.filter(([k]) => !tpl.includes(`{${k}}`)).map(([k, name]) => `\n\n[${name}]\n{${k}}`).join('');

const day = d => `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
export function traits(blog) {
  const d = describe(blog);
  return [d.length && `문장 평균 ${d.length}자`, d.ending && `주로 '${d.ending}' 말투`, d.ask && '질문을 자주 던짐', d.topics.length && `자주 다루는 말: ${d.topics.join(', ')}`].filter(Boolean).join(' / ') || '뚜렷한 특징 없음';
}
const blogRules = blog => fill(BLOG_RULES, { n: blog.length, traits: traits(blog), posts: blog.map((p, i) => `${i + 1}. ${p.title}\n   ${p.content.slice(0, 450)}`).join('\n') });
export function buildPrompt({ keyword, source, posts, memo, listing, link, opinion = null, blog = null, area = null, s }) {
  // 지침을 고쳐도 항상 붙는 규칙
  const RULES = (listing ? '' : fill(NAVER_RULES, { today: day(new Date()) })) + (blog?.length ? blogRules(blog) : '') + (area ? fill(AREA_RULES, { area: area.name, info: area.info || '(없음)' }) : '') + (opinion ? fill(opinion.raw ? OPINION_RAW : OPINION_RULES, { opinion: opinion.memo || '(없음)' }) : '') + OUTPUT_RULES + (s.layoutOn ? fill(PARA_RULE, { para: s.paraLen }) : '');
  const persona = PERSONAS[s.tone] || PERSONAS['전문가형'];
  if (listing) return fill(withData(promptOf(s, listing.info ? '_listinfo' : '_listing'), [['facts', '매물 정보'], ['note', '중개사 설명']]), { facts: listing.facts.filter(f => !/: 확인 필요$/.test(f)).join('\n'), note: listing.note || '(없음)', extra: source || '(없음)', persona, keyword }) + (listing.info ? fill(PRICE_RULE, { price: listing.price.text }) : '') + RULES;
  if (source) return fill(withData(promptOf(s, '_source'), [['source', '입력 내용']]), { source, persona }) + (link ? LINK_RULES : '') + RULES;
  const tpl = promptOf(s, s.preset);
  return fill(tpl, {
    keyword, persona, post_count: posts.length, first_title: posts[0].title, first_content: posts[0].content,
    scrap_data: posts.slice(1).map((p, i) => `[${i + 2}번 글]\n제목: ${p.title}\n내용: ${p.content}`).join('\n\n'),
    memo: memo || '(없음)', image_instruction: '',
  }) + (memo && !tpl.includes('{memo}') ? `\n\n[작성자 메모]\n${memo}` : '') + RULES;
}

// 지역 이야기가 빠진 소제목이 있으면 한 번만 더 고친다.
async function weaveArea(key, model, art, area, ctl, log) {
  const miss = lacksArea(art.body, area);
  if (!miss.length) return art.body;
  log(`지역 이야기가 없는 소제목 ${miss.length}개에 넣는 중입니다.`);
  const out = cleanBody(await text(key, model, `아래 블로그 글에서 다음 소제목의 설명에는 ${area.name} 이야기가 빠져 있습니다: ${miss.join(' / ')}
지역 특징 메모: ${area.info || '(없음)'}
이 소제목들의 설명에, 그 내용이 ${area.name}의 집주인, 세입자, 매수자에게 어떤 뜻인지 또는 무엇을 먼저 확인하면 좋은지를 한두 문장씩 넣어 주세요. 문장마다 다른 점을 짚으세요. 메모에 없는 이 지역의 가격, 거래량, 거리, 개발 계획은 지어내지 마세요. 새로운 숫자는 추가하지 마세요.
나머지 문장, 문단 순서, ## 소제목, 마지막 태그 줄은 그대로 유지하세요. 고친 본문만 출력하세요.

${art.body}`, ctl).then(t => t.replace(/^\s*TITLE:.*\n+/, '').replace(/^\s*BODY:\s*/, '')));
  const ratio = out.length / art.body.length, nums = t => t.match(/\d[\d,.]*\d|\d/g) || [], had = new Set(nums(`${area.name} ${area.info || ''} ${art.body}`)), heads = b => b.split('\n').filter(l => /^#+\s/.test(l.trim())).join();
  if (heads(out) !== heads(art.body) || ratio < 0.9 || ratio > 1.6 || nums(out).some(n => !had.has(n))) { log('지역 이야기를 넣은 글이 원문과 많이 달라 원래 글을 유지합니다.', 'warn'); return art.body; }
  return out;
}

export async function writeArticle(args, ctl, log) {
  const { s, keyword } = args;
  const art = parseArticle(await text(s.apiKey, s.model, buildPrompt(args), ctl));
  if (s.reduceRepeat) {
    try { art.body = await reduceRepetition(s.apiKey, s.model, art, ctl, log); }
    catch (e) { ctl.check(); log(`반복 단어 정리 건너뜀: ${e.message}`, 'warn'); }
  }
  try { art.body = await weaveKeys(s.apiKey, s.model, art, ctl, log); }
  catch (e) { ctl.check(); log(`제목 키워드 넣기 건너뜀: ${e.message}`, 'warn'); }
  if (args.area) {
    try { art.body = await weaveArea(s.apiKey, s.model, art, args.area, ctl, log); }
    catch (e) { ctl.check(); log(`지역 이야기 넣기 건너뜀: ${e.message}`, 'warn'); }
  }
  art.keywords = boldWords(art, keyword, args.listing);
  return art;
}

// 본문에서 굵게 할 말. 키워드 전체를 먼저, 그다음 키워드를 이루는 낱말을 쓴다. 본문에 없으면 제목의 낱말로 대신한다.
const PLAIN = /^(이유|방법|정리|소개|안내|추천|확인|매물|글|것|것들|오늘|지금|모든|그리고|하는|있는|위한|대한|좋은|새로운)$/;
export function boldWords({ title, body }, keyword = '', listing = null) {
  const words = t => t.split(/[^\p{L}\p{N}㎡.%]+/u).map(w => w.replace(/^[.]+|[.]+$/g, '')).filter(w => w.length > 1 && !PLAIN.test(w));
  const seen = w => boldSpots(body, [w], Infinity).length, uniq = l => [...new Set(l)];
  let list = uniq([listing ? '' : keyword.trim(), ...(listing?.words || []), ...words(listing ? '' : keyword)].filter(w => w && seen(w)));
  if (!list.length) list = uniq(words(title).map(w => (seen(w) ? w : w.replace(/(에서|으로|까지|부터|은|는|이|가|을|를|의|에|도|로|와|과)$/, '')))).filter(w => w.length > 1 && seen(w)).slice(0, 5);
  return list;
}
// 문단에서 굵게 할 자리. 낱말 중간에서 시작하지 않고, 서로 겹치거나 문단 끝에 닿지 않게 고른다.
export function boldSpots(text, words, max = 2) {
  const out = [];
  for (const w of words) {
    if (out.length >= max) break;
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*')}`, 'iu'), m = re.exec(text);
    if (!m) continue;
    const a = m.index, b = a + m[0].length;
    if (b < text.length && !out.some(o => a < o.b && b > o.a)) out.push({ a, b });
  }
  return out.sort((x, y) => x.a - y.a);
}

// ── 썸네일 문구: 한 줄은 공백 포함 10자 이내이고 단어 중간에서 자르지 않는다. ──
export const THUMB_MAX = 10;
const tidy = t => t.replace(/[^\p{L}\p{N}\s%.,~]/gu, ' ').replace(/\s+/g, ' ').trim();
export function fitLine(t, max = THUMB_MAX) {
  let out = '';
  for (const w of tidy(t).split(' ')) {
    const next = out ? `${out} ${w}` : w;
    if (next.length > max) break;
    out = next;
  }
  return out;
}
// '후보1 | 후보2 | 후보3' 중 그대로 들어가는 첫 문구를 고르고, 없으면 단어 단위로 줄인다.
export function pickLine(t) {
  const c = t.split('|').map(tidy).filter(Boolean);
  return c.find(x => x.length <= THUMB_MAX) || c.map(x => fitLine(x)).find(Boolean) || '';
}
export function splitTitle(title) {
  const words = tidy(title).split(' ').filter(w => w && w.length <= THUMB_MAX), lines = [];
  while (words.length && lines.length < 2) {
    let l = words.shift();
    while (words.length && !l.endsWith(',') && `${l} ${words[0]}`.length <= THUMB_MAX) l += ` ${words.shift()}`;
    lines.push(l.replace(/[.,~]+$/, ''));
  }
  return [lines[0] || '', lines[1] || ''];
}
export const THUMB_RULE = '공백을 포함해 10자를 절대 넘기지 말고, 중간에 끊기지 않은 완성된 문구로 쓰세요. 특수문자와 이모지 금지, 제목에 없는 사실 추가 금지';

export async function thumbText(s, title, keyword, ctl) {
  try {
    const t = await text(s.apiKey, s.model, `블로그 썸네일 문구를 만들어 주세요.\n제목: ${title}\n핵심 키워드: ${keyword || title}\n규칙: ${THUMB_RULE}. 행마다 후보를 3개씩 | 로 구분하세요.\n출력 형식:\n1행: 후보1 | 후보2 | 후보3\n2행: 후보1 | 후보2 | 후보3`, ctl);
    const g = n => pickLine(t.match(new RegExp(`${n}행\\s*:\\s*(.+)`))?.[1] || '');
    if (g(1) && g(2)) return [g(1), g(2)];
  } catch { ctl.check(); }
  return splitTitle(title);
}

export const imagePromptFor = (s, vars) => fill(s.imagePrompt || DEFAULT_IMAGE_PROMPT, vars) + (s.imgPeople ? '' : '\nNo people in the image.');
export async function makeImage(s, vars, ctl) {
  const prompt = imagePromptFor(s, vars);
  const j = await call(s.apiKey, `models/${s.imageModel}:generateContent`,
    { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }, ctl);
  const d = (j.candidates?.[0]?.content?.parts || []).map(p => p.inlineData || p.inline_data).find(Boolean);
  if (!d) throw new Error('이미지가 생성되지 않았습니다.');
  return base64ToBlob(d.data, d.mimeType || d.mime_type || 'image/png');
}
