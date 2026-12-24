// 제미나이 웹 화면에 프롬프트를 넣고, 보내고, 답변을 가져온다. (블로그 자동 포스팅 확장의 lib/webai.js에서 가져옴)
export const GEMINI_URL = 'https://gemini.google.com/app';
const GEMINI_INPUT = ['div.ql-editor[contenteditable="true"][role="textbox"]', 'rich-textarea [contenteditable="true"]', '[contenteditable="true"][role="textbox"]'];

// 서식 있는 복사(HTML)에서 소제목과 줄바꿈을 살려 글자로 바꾼다.
export function htmlToText(html) {
  const out = [], skip = /^(SCRIPT|STYLE|BUTTON|SVG)$/i;
  const walk = n => {
    if (n.nodeType === 3) { out.push(n.data.replace(/\s+/g, ' ')); return; }
    if (n.nodeType !== 1 || skip.test(n.nodeName)) return;
    if (n.nodeName === 'BR') { out.push('\n'); return; }
    const block = /^(P|DIV|H[1-6]|LI|UL|OL|BLOCKQUOTE|PRE|HR|TR|SECTION|ARTICLE)$/.test(n.nodeName);
    if (block) out.push('\n\n');
    if (/^H[1-6]$/.test(n.nodeName)) out.push('## ');
    if (n.nodeName === 'PRE') out.push(n.textContent); else n.childNodes.forEach(walk);
    if (block) out.push('\n\n');
  };
  walk(new DOMParser().parseFromString(html, 'text/html').body);
  return out.join('').replace(/[ \t]*\n[ \t]*/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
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
