// 웹 AI(제미나이, 클로드, 챗GPT)로 글쓰기. 제미나이는 입력, 전송, 복사까지 자동이고 나머지는 사용자가 직접 누른다.
import { buildPrompt, parseArticle, pickLine, THUMB_RULE } from './gemini.js';
import { dropNewWin } from './util.js';
import { SEO_RULES, SEO_INFO, SEO_LISTING, fill } from './prompts.js';

export const WEB_AI = {
  // fill: 프롬프트 입력, 전송, 답변 복사를 자동으로 한다. seo: 검색 노출에 맞게 다시 쓰기를 고를 수 있다.
  gemini: { name: '제미나이', url: 'https://gemini.google.com/app', fill: true },
  claude: { name: '클로드', url: 'https://claude.ai/new', seo: true },
  chatgpt: { name: '챗GPT', url: 'https://chatgpt.com/', seo: true },
};
const GEMINI_INPUT = ['div.ql-editor[contenteditable="true"][role="textbox"]', 'rich-textarea [contenteditable="true"]', '[contenteditable="true"][role="textbox"]'];

export const webPrompt = args => `${buildPrompt(args)}
6. 글을 별도 문서(캔버스, 아티팩트)로 만들지 말고 대화창에 바로 출력하세요.
7. TITLE 줄 바로 위에 썸네일 문구 두 줄을 추가하세요. ${THUMB_RULE}. 줄마다 후보를 3개씩 | 로 구분하세요.
THUMB1: 핵심 문구 후보1 | 후보2 | 후보3
THUMB2: 보완 문구 후보1 | 후보2 | 후보3
8. THUMB1, THUMB2, TITLE, BODY 이름표는 번역하거나 빼지 말고 각각 빈 줄로 구분하세요.${WEB_AI[args.s.engine]?.seo && args.s.seoOn ? fill(SEO_RULES, { facts: args.listing ? SEO_LISTING : SEO_INFO }) : ''}`;

// 서식 있는 복사(HTML)에서 소제목과 줄바꿈을 살려 글자로 바꾼다.
export function htmlToText(html) {
  const out = [], skip = /^(SCRIPT|STYLE|BUTTON|SVG)$/i;
  const walk = n => {
    if (n.nodeType === 3) { out.push(n.data.replace(/\s+/g, ' ')); return; }
    if (n.nodeType !== 1 || skip.test(n.nodeName)) return;
    if (n.nodeName === 'BR') { out.push('\n'); return; }
    const block = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|HR|TR|SECTION|ARTICLE)$/.test(n.nodeName);
    if (block) out.push('\n\n');
    if (/^H[1-6]$/.test(n.nodeName)) out.push(n.nodeName > 'H2' && n.ownerDocument.querySelector('h1,h2') ? '### ' : '## ');
    if (n.nodeName === 'PRE') out.push(n.textContent); else n.childNodes.forEach(walk);
    if (block) out.push('\n\n');
  };
  walk(new DOMParser().parseFromString(html, 'text/html').body);
  return dropNewWin(out.join('')).replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// 웹 검색을 쓴 답변에 붙는 출처 표시와 링크를 뺀다.
export const dropCites = t => t.replace(/\ue200[^\ue201]*\ue201/g, '').replace(/[\ue000-\uf8ff]/g, '')
  .replace(/:contentReference\[[^\]]*\](?:\{[^}]*\})?/g, '').replace(/【\d+[^】]*】/g, '')
  .replace(/^[ \t]*\[\d+\]:[ \t]*https?:.*$/gm, '')
  .replace(/[ \t]*\((?:\s*[,;]?\s*\[[^\]\n]*\](?:\(https?:[^)\n]*\)|\[\d+\]))+\s*\)/g, '')
  .replace(/[ \t]*\[\d+\]\(https?:[^)\n]*\)/g, '')
  .replace(/\[([^\]\n]+)\](?:\(https?:[^)\n]*\)|\[\d+\])/g, '$1');

const hasHeading = t => /^\s*#{1,6}\s+\S/m.test(t);

// copied: { text, html }
export function parseWebAnswer({ text = '', html = '' }, prompt) {
  const squeeze = t => t.replace(/\s/g, '');
  let t = text.replace(/\r/g, '').trim();
  if (html && !hasHeading(t)) { const h = htmlToText(html); if (hasHeading(h) || !t) t = h; }
  if (!t) throw new Error('복사된 답변이 없습니다. AI 답변 아래의 복사 버튼을 먼저 눌러 주세요.');
  if (squeeze(t) === squeeze(prompt) || t.includes('[출력 형식 필수 규칙]')) throw new Error('답변이 아니라 프롬프트가 복사되어 있습니다. AI 답변 아래의 복사 버튼을 눌러 주세요.');
  const shown = t.replace(/\s+/g, ' ').slice(0, 60);
  t = t.replace(/\\([#*_\-.[\]()>~`])/g, '$1').replace(/^```.*$/gm, '').replace(/\u00a0/g, ' ');
  t = dropCites(t)
    // 이름표가 한 줄에 붙어 있거나, 굵게·제목 표시·전각 콜론이 섞여도 줄을 나눠 통일한다.
    .replace(/(?:^|[ \t]|[#*_]+)[#*_ \t]*\b(THUMB ?[12]|TITLE|BODY)[*_ \t]*[:：][*_ \t]*/gm, (m, k) => `\n${k.replace(' ', '')}: `)
    .replace(/^[#*_ \t]*(TITLE|BODY)[*_ \t]*$/gm, '$1: ')
    .replace(/^[#*_ \t]*제목[*_ \t]*[:：][*_ \t]*/m, (m) => (/^TITLE:/m.test(t) ? m : 'TITLE: '))
    .replace(/^[#*_ \t]*본문[*_ \t]*[:：][*_ \t]*/m, (m) => (/BODY/.test(t) ? m : 'BODY: '))
    .replace(/^((?:THUMB[12]|TITLE): .*?)[*_ \t]+$/gm, '$1');
  const g = n => pickLine(t.match(new RegExp(`^THUMB${n}: *(.+)`, 'm'))?.[1] || '');
  const thumb = [g(1), g(2)];
  let rest = t.replace(/^THUMB[12]:.*$/gm, '').trim();
  if (!/^TITLE:/m.test(rest) || !/^BODY:/m.test(rest)) {
    // 이름표가 빠졌어도 소제목이 있는 긴 글이면 첫 줄을 제목으로 본다.
    const fail = why => new Error(`${why} 지금 복사된 내용: "${shown}${t.length > 60 ? '…' : ''}" (${t.length}자)`);
    if (t.length < 300) throw fail('복사된 내용이 글로 보기에는 너무 짧습니다. 답변이 끝난 뒤 답변 아래의 복사 버튼을 눌러 주세요.');
    if (!hasHeading(t)) throw fail('답변에서 제목과 소제목을 찾지 못했습니다.');
    rest = rest.replace(/^BODY:\s*/m, '');
    if (/^TITLE:/m.test(rest)) rest = rest.slice(rest.search(/^TITLE:/m));
    else {
      const lines = rest.split('\n').map(l => l.trim()).filter(Boolean);
      const h1 = lines.find(l => /^#\s+\S/.test(l)), first = h1 || lines.find(l => !/(습니다|세요|입니다|네요|까요)[.!:?]*$/.test(l));
      if (!first) throw fail('답변에서 제목을 찾지 못했습니다.');
      rest = `TITLE: ${first.replace(/^#+\s*/, '')}\n${rest.slice(rest.indexOf(first) + first.length)}`;
    }
    rest = rest.replace(/^TITLE:\s*(.+)\n?/, 'TITLE: $1\nBODY:\n');
  }
  const art = parseArticle(rest);
  // 소제목만 복사되고 본문 글이 빠진 답변은 받지 않는다.
  if (squeeze(art.body.split('\n').filter(l => !/^\s*#/.test(l)).join('')).length < 150) throw new Error('답변에 본문 글이 거의 없습니다. 답변이 끝난 뒤 다시 복사해 주세요.');
  if (thumb[0] && thumb[1]) art.thumb = thumb;
  return art;
}

export async function readClipboard() {
  const out = { text: '', html: '' };
  for (const item of await navigator.clipboard.read()) {
    if (item.types.includes('text/plain')) out.text = await (await item.getType('text/plain')).text();
    if (item.types.includes('text/html')) out.html = await (await item.getType('text/html')).text();
  }
  return out;
}

// ── 아래 page로 시작하는 함수는 제미나이 페이지 안에서 실행된다. ──
function pageFill(prompt, sels) {
  // 사용자가 페이지의 복사 버튼을 누르면 복사되는 내용을 함께 받아 둔다.
  window.__nabCopied = null; window.__nabSent = false;
  if (!window.__nabHook) {
    window.__nabHook = true;
    const c = navigator.clipboard, wt = c.writeText.bind(c), w = c.write.bind(c);
    const keep = v => { window.__nabCopied = { text: '', html: '', ...v }; };
    c.writeText = t => { keep({ text: String(t) }); return wt(t).catch(() => {}); };
    c.write = items => {
      (async () => {
        const v = {};
        for (const i of items) for (const [k, type] of [['text', 'text/plain'], ['html', 'text/html']]) if (i.types.includes(type)) v[k] = await (await i.getType(type)).text();
        keep(v);
      })().catch(() => {});
      return w(items).catch(() => {});
    };
    document.addEventListener('copy', e => {
      const a = document.activeElement;
      setTimeout(() => {
        const text = e.clipboardData?.getData('text/plain') || (a && 'value' in a ? a.value.slice(a.selectionStart, a.selectionEnd) : '') || String(getSelection());
        if (text.length > 100) keep({ text, html: e.clipboardData?.getData('text/html') || '' });
      }, 0);
    });
  }
  const el = sels.map(s => document.querySelector(s)).find(Boolean);
  if (!el) return 'wait';
  const same = () => el.innerText.replace(/\s/g, '') === prompt.replace(/\s/g, '');
  el.focus();
  getSelection().selectAllChildren(el);
  document.execCommand('insertText', false, prompt);
  if (!same()) {
    el.replaceChildren(...prompt.split('\n').map(l => { const p = document.createElement('p'); if (l) p.textContent = l; else p.append(document.createElement('br')); return p; }));
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
  }
  return same() ? 'ok' : 'bad';
}
// 전송 버튼(화살표)을 누른다. 입력칸이 비면 전송된 것으로 본다.
function pageSend(sels) {
  const el = sels.map(s => document.querySelector(s)).find(Boolean);
  if (!el) return 'wait';
  if (window.__nabSent && !el.innerText.trim()) return 'sent';
  const icon = [...document.querySelectorAll('mat-icon[fonticon="arrow_upward"], mat-icon[data-mat-icon-name="arrow_upward"], mat-icon[fonticon="send"]')].find(i => i.getClientRects().length);
  const b = icon && (icon.closest('button, [role="button"]') || icon);
  if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') return 'wait';
  window.__nabSent = true; window.__nabAnswer = { len: -1, still: 0, done: -1, tries: 0 };
  b.click();
  return 'wait';
}
// 답변이 끝나고 글자 수가 더 늘지 않으면 마지막 답변의 복사 버튼을 누른다.
function pageCopy() {
  const st = window.__nabAnswer, seen = e => e.getClientRects().length > 0;
  if (!st || [...document.querySelectorAll('mat-icon[fonticon="stop"], mat-icon[data-mat-icon-name="stop"]')].some(seen)) { if (st) st.still = 0; return; }
  const b = [...document.querySelectorAll('mat-icon[fonticon="copy"], mat-icon[data-mat-icon-name="copy"], mat-icon[fonticon="content_copy"]')]
    .filter(i => !i.closest('user-query, code-block')).map(i => i.closest('button, [role="button"]') || i).at(-1);
  if (!b) return;
  const len = (b.closest('model-response, response-container, .response-container') || document.body).textContent.length;
  if (len !== st.len) { st.len = len; st.still = 0; return; }
  if (++st.still < 3 || st.done === len || st.tries >= 3) return;
  st.done = len; st.tries++;
  b.click();
}
function pageTake() { const v = window.__nabCopied; window.__nabCopied = null; return v || null; }

const run = async (tabId, func, args = []) => (await chrome.scripting.executeScript({ target: { tabId }, world: 'MAIN', func, args }))[0]?.result;
export async function fillPrompt(tabId, prompt, ctl) {
  let r = 'wait';
  await ctl.sleep(800);
  await ctl.waitFor(async () => {
    if ((await chrome.tabs.get(tabId)).status !== 'complete') return false;
    r = await run(tabId, pageFill, [prompt, GEMINI_INPUT]).catch(() => 'wait');
    return r !== 'wait';
  }, 20000, 500);
  return r === 'ok';
}
export const sendPrompt = async (tabId, ctl) => !!await ctl.waitFor(async () => await run(tabId, pageSend, [GEMINI_INPUT]).catch(() => 'wait') === 'sent', 20000, 700);
export const copyAnswer = tabId => run(tabId, pageCopy).catch(() => {});
export const takeCopied = tabId => run(tabId, pageTake).catch(() => null);

// ── 제미나이 웹에서 그림 만들기 ──
// 새로 나온 답변의 그림을 화면에 보이는 크기 그대로 복사한다. 아직이면 null, 그림 없이 답변이 끝났으면 { text }
function pageImage(before) {
  const seen = e => e.getClientRects().length > 0, all = [...document.querySelectorAll('model-response')], last = all.at(-1);
  if (all.length <= before || !last) return null;
  if ([...document.querySelectorAll('mat-icon[fonticon="stop"], mat-icon[data-mat-icon-name="stop"]')].some(seen)) { window.__nabIdle = 0; return null; }
  const im = [...last.querySelectorAll('generated-image img, single-image img, .generated-images img')].filter(i => i.complete && i.naturalWidth >= 256).at(-1);
  if (im) {
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    c.getContext('2d').drawImage(im, 0, 0);
    try { return { data: c.toDataURL('image/jpeg', 0.94).split(',')[1] }; } catch (e) { return { text: `그림을 복사하지 못했습니다. ${e.message}` }; }
  }
  const text = last.innerText.replace(/\s+/g, ' ').trim();
  window.__nabIdle = window.__nabText === text ? (window.__nabIdle || 0) + 1 : 0; window.__nabText = text;
  return window.__nabIdle >= 20 ? { text: `제미나이가 그림을 만들지 않았습니다. 답변: "${text.slice(0, 80)}"` } : null; // 20초 동안 그대로면 끝난 것으로 본다
}
// 열려 있는 제미나이 탭에 그림 한 장을 부탁하고 받아 온다. 결과는 JPEG의 base64
export async function webImage(tabId, prompt, ctl) {
  if (!await fillPrompt(tabId, `다음 내용에 맞는 이미지를 새로 1장 생성해 주세요. 설명 글은 쓰지 마세요.\n${prompt}`, ctl)) throw new Error('제미나이에 그림 요청을 넣지 못했습니다. 로그인되어 있는지 확인해 주세요.');
  const before = await run(tabId, () => { window.__nabIdle = 0; window.__nabText = ''; return document.querySelectorAll('model-response').length; });
  if (!await sendPrompt(tabId, ctl)) throw new Error('제미나이의 전송 버튼을 누르지 못했습니다.');
  const got = await ctl.waitFor(async () => {
    await chrome.tabs.get(tabId).catch(() => { throw new Error('제미나이 탭이 닫혔습니다.'); });
    return run(tabId, pageImage, [before]).catch(() => null);
  }, 180000, 1000);
  if (!got?.data) throw new Error(got?.text || '3분 동안 그림이 나오지 않았습니다.');
  return got.data;
}
