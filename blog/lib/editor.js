// 네이버 글쓰기 화면 조작. 클릭과 글자 입력은 chrome.debugger로 브라우저에 직접 전달한다.
import { splitParas, wrapLine, isAddress, findShop } from './compose.js';
import { blobToBase64 } from './util.js';
import { isTagLine, boldSpots } from './gemini.js';
import { postUrl } from './usage.js';

const WRITE_URL = 'https://blog.naver.com/GoBlogWrite.naver', WRITING = /GoBlogWrite|postwrite|PostWriteForm|Redirect=Write/i;

// 네이버 화면이 바뀌면 여기만 고치면 된다. 앞에 있는 선택자부터 시도한다.
export const SEL = {
  title: ['.se-section-documentTitle .se-text-paragraph', '.se-section-documentTitle .se-placeholder', '.se-section-documentTitle'],
  body: ['.se-component.se-text .se-text-paragraph', '.se-section-text .se-placeholder', '.se-section-text'],
  quote: ['button.se-insert-quotation-default-toolbar-button', 'li.se-toolbar-item-insert-quotation button'],
  hr: ['button.se-insert-horizontal-line-default-toolbar-button', 'li.se-toolbar-item-insert-horizontal-line button'],
  bold: ['button.se-bold-toolbar-button', '.se-toolbar-item-bold button'],
  image: ['li.se-toolbar-item-image > button', 'button.se-image-toolbar-button', '[class*="toolbar-item-image"] button'],
  map: ['button.se-map-toolbar-button', 'button[data-name="map"]'],
  placeInput: ['input.react-autosuggest__input', 'input[placeholder*="장소명"]'],
  placeSearch: ['button.se-place-search-button', '[class*="popup"] button[class*="search"]:not(.se-place-add-button)'],
  placeConfirm: ['button.se-popup-button-confirm', '[class*="popup"] button[class*="confirm"]'],
  placeClose: ['button.se-popup-close-button', 'button.se-popup-button-cancel', '[class*="popup"] button[class*="close"]'],
  canvasBottom: ['.se-canvas-bottom'],
  popups: ['.se-popup-alert-confirm .se-popup-button-cancel', '.se-popup-alert .se-popup-button-cancel', '.se-help-panel-close-button', '.se-help-layer-close-button', '.se-guide-close-button'],
  save: ['button[class*="save_btn__"]', '[class*="save_btn_area"] button'],
  publish: ['button[class*="publish_btn__"]', '[class*="publish_btn_area"] button'],
  panelButtons: ['[class*="layer_btn_area"] button', 'button[class*="confirm_btn"]'],
  timeOptions: ['[class*="time_list"] label', '[class*="option_time"] label'],
  date: ['[class*="time_setting"] [class*="date__"] input', '[class*="date__"] input'],
  hour: ['[class*="hour__"] select', 'select[class*="hour"]'],
  minute: ['[class*="minute__"] select', 'select[class*="minute"]'],
};

// 이 함수는 문자열로 바뀌어 글쓰기 페이지 안에서 실행된다.
function pageHelper() {
  const frame = () => document.getElementById('mainFrame');
  const doc = () => { try { return frame()?.contentDocument || document; } catch { return document; } };
  const vis = e => {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const all = sels => {
    for (const d of new Set([doc(), document])) for (const s of sels) { const l = [...d.querySelectorAll(s)].filter(vis); if (l.length) return l; } // 버튼이 프레임 안에 있든 밖에 있든 찾는다
    return [];
  };
  const find = (sels, text) => all(sels).find(x => !text || x.textContent.replace(/\s/g, '').includes(text));
  const bare = e => {
    const c = e.cloneNode(true);
    c.querySelectorAll('.se-placeholder,button').forEach(x => x.remove());
    return c.textContent.replace(/[\u200b\ufeff]/g, '');
  };
  const name = e => (e ? `${e.nodeName.toLowerCase()}.${String(e.className?.baseVal ?? e.className ?? '').trim().split(/\s+/).slice(0, 3).join('.')}` : '없음');
  // 요소에서 다른 창에 가려지지 않은 지점을 찾는다. 끝(atEnd)이면 마지막 줄을 오른쪽부터 살핀다.
  const point = (e, atEnd) => {
    e.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
    const r = e.getBoundingClientRect(), fr = e.ownerDocument !== document && frame(), f = fr ? fr.getBoundingClientRect() : { left: 0, top: 0 };
    const ly = atEnd ? r.bottom - Math.min(8, r.height / 2) : r.top + r.height / 2;
    const xs = atEnd ? [r.right - 4, ...[0.8, 0.6, 0.4, 0.2].map(k => r.left + r.width * k), r.left + 4] : [r.left + r.width / 2];
    let cover = '';
    for (const lx of xs) {
      const hit = e.ownerDocument.elementFromPoint(lx, ly), top = fr && document.elementFromPoint(lx + f.left, ly + f.top);
      if (hit && (e.contains(hit) || hit.contains(e)) && (!fr || top === fr)) return { x: lx + f.left, y: ly + f.top, free: true };
      cover ||= name(hit && (e.contains(hit) || hit.contains(e)) ? top : hit);
    }
    return { x: xs[0] + f.left, y: ly + f.top, free: false, cover };
  };
  const comps = () => [...doc().querySelectorAll('.se-component')].filter(c =>
    !c.matches('.se-documentTitle') && !c.closest('.se-section-documentTitle') && !c.querySelector('.se-section-documentTitle') && !c.parentElement.closest('.se-component'));
  let picked = null;
  window.__nab = {
    wantFile: false,
    count: sels => all(sels).length,
    // 마지막 문단의 글과, 그 안에서 굵은 글자만 남긴 글
    lastPara: () => {
      const l = comps().at(-1), p = l?.matches('.se-text') && [...l.querySelectorAll('.se-text-paragraph')].filter(x => bare(x).trim()).at(-1);
      if (!p) return { bold: '', empty: true };
      const w = doc().createTreeWalker(p, NodeFilter.SHOW_TEXT);
      let bold = '';
      while (w.nextNode()) bold += parseInt(getComputedStyle(w.currentNode.parentElement).fontWeight, 10) >= 600 ? w.currentNode.data : '\n';
      return { bold: bold.replace(/\u00a0/g, ' '), empty: !bare([...l.querySelectorAll('.se-text-paragraph')].at(-1)).trim() };
    },
    locate: (sels, text) => { const e = find(sels, text); return e ? point(e) : null; },
    press: (sels, text) => { const e = find(sels, text); if (e) e.click(); return !!e; },
    ready: () => !!doc().querySelector('.se-section-documentTitle') && !!doc().querySelector('.se-section-text'),
    title: () => { const e = doc().querySelector('.se-section-documentTitle'); return e ? bare(e).trim() : ''; },
    text: () => comps().map(bare).join('\n'),
    // 사진 설명칸에 잘못 들어간 글을 본문으로 세지 않도록 글 문단만, 줄마다 나누어 읽는다.
    prose: () => comps().filter(c => c.matches('.se-text')).flatMap(c => { const l = [...c.querySelectorAll('.se-text-paragraph')]; return (l.length ? l : [c]).map(bare); }),
    tail: () => { const l = comps().at(-1); return l?.matches('.se-text') ? bare(l) : ''; },
    // 커서를 잡지 못했을 때 원인을 알 수 있도록 화면 상태를 짧게 적는다. 글 내용은 넣지 않는다.
    status: () => {
      const d = doc(), pop = [...d.querySelectorAll('[class*="popup"],[class*="layer"],[class*="sidebar"],[class*="panel"],[role="dialog"]')].filter(vis).filter(e => !e.parentElement.closest('[class*="popup"],[class*="layer"],[class*="sidebar"],[class*="panel"],[role="dialog"]'));
      return `끝부분 ${comps().slice(-3).map(name).join(' > ')} / 초점 ${name(d.activeElement)} / 열린 창 ${pop.slice(0, 4).map(name).join(', ') || '없음'}`;
    },
    lastText: () => {
      const l = comps().at(-1);
      return l?.matches('.se-text') ? point([...l.querySelectorAll('.se-text-paragraph')].at(-1) || l, true) : null;
    },
    telLinks: () => comps().reduce((n, c) => n + c.querySelectorAll('a[href^="tel:"]').length, 0),
    comps: cls => comps().filter(c => c.matches(cls)).length,
    // 아직 네이버 서버로 올라가지 않은 사진 수. 하나를 화면에 보이게 해서 처리가 멈추지 않게 한다.
    pending: show => {
      const l = [...doc().querySelectorAll('.se-component.se-image img')].filter(i => !i.src || /^(blob|data):/.test(i.src));
      if (show) l.at(-1)?.scrollIntoView({ block: 'center', behavior: 'instant' });
      return l.length;
    },
    // 창이 좁으면 도구 버튼이 접혀 보이지 않을 수 있다.
    pressHidden: sels => { for (const s of sels) { const e = doc().querySelector(s); if (e) { e.click(); return true; } } return false; },
    // 검색 결과 한 줄에는 추가 버튼이 하나다. 여러 줄을 묶은 바깥 요소의 글을 읽지 않게 한다.
    places: () => [...doc().querySelectorAll('.se-place-add-button')].map(b => {
      const one = e => e.querySelectorAll('.se-place-add-button').length === 1, li = b.closest('li');
      let e = li && one(li) ? li : b.parentElement;
      while (e.parentElement && one(e.parentElement) && e.textContent.trim() === b.textContent.trim()) e = e.parentElement;
      const w = doc().createTreeWalker(e, NodeFilter.SHOW_TEXT), t = [];
      while (w.nextNode()) if (!w.currentNode.parentElement.closest('button')?.matches('.se-place-add-button')) t.push(w.currentNode.data.trim());
      return t.filter(Boolean).join(' ').replace(/\s+/g, ' ');
    }),
    morePlaces: () => { [...doc().querySelectorAll('.se-place-add-button')].at(-1)?.scrollIntoView({ block: 'nearest' }); },
    suggestions: () => [...doc().querySelectorAll('.react-autosuggest__suggestion,[role="option"]')].filter(vis).map(e => e.textContent.trim()),
    pickSuggestion: i => { const e = [...doc().querySelectorAll('.react-autosuggest__suggestion,[role="option"]')].filter(vis)[i]; return e ? point(e) : null; },
    addSpot: i => { const b = doc().querySelectorAll('.se-place-add-button')[i]; return b ? point(b) : null; },
    // 사용자가 추가 버튼을 누르는지 지켜본다
    watchAdd: () => { window.__nab.userAdd = false; const d = doc(); if (!d.__nabWatch) { d.__nabWatch = true; d.addEventListener('click', e => { if (e.target.closest?.('.se-place-add-button')) window.__nab.userAdd = true; }, true); } },
    added: () => !!window.__nab.userAdd,
    addPlace: i => { const b = doc().querySelectorAll('.se-place-add-button')[i]; b?.click(); return !!b; },
    // 사진 버튼이 파일 선택창을 여는 순간 그 입력칸을 넘겨받아 창 없이 파일을 넣는다.
    hookFile: () => {
      picked = null; window.__nab.busy = true;
      const w = doc().defaultView, P = w.HTMLInputElement.prototype;
      if (P.__nab) return;
      P.__nab = true;
      for (const k of ['click', 'showPicker']) {
        const orig = P[k];
        if (orig) P[k] = function (...a) {
          const n = window.__nab;
          if (this.type === 'file' && n.wantFile) { picked = this; n.wantFile = false; return undefined; }
          if (this.type === 'file' && n.busy) return undefined; // 늦게 열린 파일 선택창이 화면을 막지 않게 한다
          return orig.apply(this, a);
        };
      }
    },
    hasInput: () => !!picked,
    cancelFile: () => { window.__nab.wantFile = false; picked = null; },
    setFile: (b64, name, type) => {
      const w = doc().defaultView, bin = atob(b64), u = new w.Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      const dt = new w.DataTransfer(), inp = picked;
      picked = null;
      dt.items.add(new w.File([u], name, { type }));
      inp.files = dt.files;
      inp.dispatchEvent(new w.Event('input', { bubbles: true }));
      inp.dispatchEvent(new w.Event('change', { bubbles: true }));
      return true;
    },
    value: sels => all(sels)[0]?.value ?? null,
    select: (sels, n) => {
      const e = all(sels)[0], o = e && [...e.options].find(x => parseInt(x.value, 10) === n || parseInt(x.textContent, 10) === n);
      if (!o) return false;
      const w = e.ownerDocument.defaultView;
      Object.getOwnPropertyDescriptor(w.HTMLSelectElement.prototype, 'value').set.call(e, o.value);
      e.dispatchEvent(new w.Event('input', { bubbles: true }));
      e.dispatchEvent(new w.Event('change', { bubbles: true }));
      return true;
    },
    calendar: () => {
      const q = s => parseInt(doc().querySelector(s)?.textContent, 10), y = q('.ui-datepicker-year'), m = q('.ui-datepicker-month');
      return y && m ? { y, m } : null;
    },
    day: n => {
      const b = [...doc().querySelectorAll('.ui-datepicker td:not(.ui-state-disabled):not(.ui-datepicker-other-month)')]
        .map(td => td.querySelector('button,a')).find(x => x && x.textContent.trim() === String(n));
      return b ? point(b) : null;
    },
    said: re => [...doc().querySelectorAll('[class*="toast"],[class*="popup"],[class*="alert"],[class*="message"]')]
      .filter(vis).map(e => e.textContent.trim()).find(t => new RegExp(re).test(t)) || null,
  };
  return true;
}

// 문단이 사진보다 적으면 긴 문단을 문장 사이에서 나눈다.
function splitLong(paras, want) {
  while (paras.length < want) {
    const cuts = paras.map(p => p.text.split(/(?<=[가-힣][.!?])\s+/)), k = cuts.reduce((b, c, i) => (c.length > 1 && paras[i].text.length > 70 && (b < 0 || paras[i].text.length > paras[b].text.length) ? i : b), -1);
    if (k < 0) return;
    const half = Math.ceil(cuts[k].length / 2), p = paras[k];
    paras.splice(k, 1, { ...p, text: cuts[k].slice(0, half).join(' '), blank: true }, { ...p, text: cuts[k].slice(half).join(' '), first: false });
  }
}

// 본문을 순서대로 실행할 작업 목록으로 바꾼다. 소제목 → 사진 → 글 순서로, 사진을 문단마다 고르게 나눈다.
export function planBody(body, { thumb, photos = [], aiImages = {}, cards = {}, fixed, memo = '', place = '', shop = null, placeNote = '', placeEnd = false, shape = null, memoHead = '매물 소개' } = {}) {
  const ops = [], pic = (file, label = '본문 이미지') => ({ t: 'image', file, label });
  const all = body.split('\n'), at = all.findLastIndex(l => l.trim() === '## 매물 정보'), isHead = l => /^##?\s+\S/.test(l) && !isTagLine(l);
  const secs = [{ head: '', paras: [] }], tail = [], tags = [];
  for (const [n, raw] of all.entries()) {
    const line = raw.trim(), info = at >= 0 && n >= at;
    if (line && isTagLine(line)) { tags.push(line); continue; }
    if (info) { tail.push(line); continue; }
    const sec = secs.at(-1);
    if (!line) { if (sec.paras.length) sec.paras.at(-1).blank = true; }
    else if (isHead(line)) secs.push({ head: line.replace(/^#+\s+/, ''), paras: [] });
    else { const label = /^###+\s+\S/.test(line); sec.paras.push({ text: label ? `✅ ${line.replace(/^#+\s+/, '')}` : line, label, after: !!sec.paras.at(-1)?.label, first: !sec.paras.length, sec }); }
  }
  if (thumb) ops.push(pic(thumb, '썸네일'));
  const addMap = () => { // 매물 글의 지도는 썸네일 바로 밑에 넣는다. 지도가 들어가지 않으면 설명도 넣지 않는다.
    const map = { t: 'place', query: place, shop };
    ops.push(map);
    if (placeNote.trim()) ops.push(...placeNote.replace(/\r/g, '').trim().split('\n').map(l => (l.trim() ? { t: 'p', text: l.trim(), raw: true, of: map } : { t: 'blank', of: map })), { t: 'blank', of: map });
  };
  if (place && !placeEnd) addMap();
  // 네이버 부동산과 매경의 매물설명은 '매물 소개' 바로 밑에 고치지 않고 줄바꿈 그대로 넣는다.
  if (memo.trim()) {
    let sec = secs.find(x => /매물\s*소개/.test(x.head));
    if (!sec) { sec = { head: memoHead, paras: [] }; secs.splice(1, 0, sec); }
    sec.paras.forEach(p => { p.first = false; });
    sec.paras.unshift({ text: '', lines: memo.replace(/\r/g, '').trim().split('\n').map(l => l.trim()), first: true, blank: true, sec });
  }
  const main = secs.length > 1 ? secs.slice(1) : secs;
  let slots = main.flatMap(x => x.paras);
  splitLong(slots, photos.length);
  for (const x of main) x.paras = slots.filter(p => p.sec === x);
  main.forEach(x => { x.ai = cards[x.head] || aiImages[x.head]; if (cards[x.head]) x.end = aiImages[x.head]; }); // 카드와 AI 이미지가 다 있으면 카드는 소제목 밑, 이미지는 그 소제목 글 끝에 따로 넣는다
  if (slots.some(p => !p.after)) slots = slots.filter(p => !p.after); // 항목 이름과 설명 사이에는 사진을 넣지 않는다
  if (slots.length && photos.length < slots.length) {
    const order = [...slots.filter(p => p.first && !p.sec.ai), ...slots.filter(p => !p.first), ...slots.filter(p => p.first && p.sec.ai)], use = new Set(order.slice(0, photos.length));
    slots = slots.filter(p => use.has(p));
  }
  slots.forEach((p, i) => { p.pics = photos.slice(Math.floor(i * photos.length / slots.length), Math.floor((i + 1) * photos.length / slots.length)); });
  const heading = t => ops.push({ t: 'heading', text: t }, { t: 'hr' });
  for (const x of secs) {
    if (x.head) heading(x.head);
    if (x.ai) ops.push(pic(x.ai));
    for (const p of x.paras) {
      const pics = (p.pics || []).map(f => pic(f));
      if (p.lines) ops.push(...p.lines.map(l => (l ? { t: 'p', text: l, raw: true } : { t: 'blank' })), { t: 'blank' }, ...pics); // 매물설명은 소제목 바로 밑, 사진은 그 다음
      else if (shape && !p.label && !/^[①-⑩✔·]/.test(p.text)) { // 문단을 정한 길이로 나누고, 한 줄도 정한 글자 수에 맞춰 띄어쓰기에서 바꾼다
        ops.push(...pics);
        const next = x.paras[x.paras.indexOf(p) + 1];
        splitParas(p.text, shape.para).forEach((t, i, l) => { const g = {}; ops.push(...wrapLine(t, shape.min, shape.max).map(text => ({ t: 'p', text, g }))); if (i < l.length - 1 || p.blank || (next && !/^[①-⑩]/.test(next.text))) ops.push({ t: 'blank' }); });
      } else if (shape && !p.label) { ops.push(...pics, ...wrapLine(p.text, shape.min, shape.max).map(text => ({ t: 'p', text, raw: true }))); if (p.blank) ops.push({ t: 'blank' }); }
      else { ops.push(...pics, { t: 'p', text: p.text, raw: p.label }); if (p.blank && !p.label) ops.push({ t: 'blank' }); }
    }
    if (x.end) ops.push(pic(x.end));
  }
  if (!slots.length) ops.push(...photos.map(f => pic(f)));
  // 매물 정보와 사무소 정보는 '항목: 값' 줄을 모아 표로 만든다.
  for (const line of tail) {
    const m = line.match(/^([^:]{1,20}): (.+)$/), last = ops.at(-1), cols = line.split(' | ');
    if (!line) continue;
    if (cols.length > 2) { if (last.t === 'table' && last.grid) last.rows.push(cols); else ops.push({ t: 'table', grid: true, rows: [cols] }); continue; } // 여러 칸 표. 첫 줄이 제목이다
    if (isHead(line)) heading(line.replace(/^#+\s+/, ''));
    else if (m && last.t === 'table' && !last.grid) last.rows.push([m[1], m[2]]);
    else if (m && last.t === 'hr') ops.push({ t: 'table', rows: [[m[1], m[2]]] });
    else ops.push({ t: 'p', text: line });
  }
  if (place && placeEnd) { ops.push({ t: 'blank' }); addMap(); }
  if (fixed) ops.push(pic(fixed, '고정사진'));
  for (const t of tags) ops.push({ t: 'p', text: t });
  return ops;
}

// 서식이 있는 글을 클립보드에 담는다. 확장 화면에서는 clipboardWrite 권한으로 창이 앞에 없어도 된다.
const esc = t => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
function copyHtml(html, plain) {
  let done = false;
  const on = e => { e.preventDefault(); e.stopImmediatePropagation(); e.clipboardData.setData('text/html', html); e.clipboardData.setData('text/plain', plain); done = true; };
  document.addEventListener('copy', on, true);
  try { document.execCommand('copy'); } finally { document.removeEventListener('copy', on, true); }
  return done;
}
// 내 사무소 전화번호가 글에 있는 자리. 번호를 어떻게 나눠 적었어도 찾는다.
export function telSpots(text, tels = []) {
  return tels.flatMap(d => [...text.matchAll(new RegExp(`(?<![\\d-])${[...d].join('[-.)\\s]*')}(?![\\d-])`, 'g'))].map(m => ({ a: m.index, b: m.index + m[0].length, tel: d }))).sort((x, y) => x.a - y.a);
}
// 굵은 글자와 전화 링크를 넣은 HTML
function rich(text, spots) {
  let html = '', at = 0;
  for (const { a, b, tel } of spots) { const t = esc(text.slice(a, b)); html += esc(text.slice(at, a)) + (tel ? `<a href="tel:${tel}">${t}</a>` : `<b>${t}</b>`); at = b; }
  return html + esc(text.slice(at));
}
function copyTable(rows, tels) {
  const css = 'border:1px solid #bbb;padding:8px;', plain = rows.map(r => r.join('\t')).join('\n');
  if (rows[0].length > 2) return copyHtml(`<table style="border-collapse:collapse;width:100%"><tbody>${rows.map((r, i) => `<tr>${r.map(c => `<td style="${css}${i ? '' : 'background-color:#f3f6f4'}">${i ? esc(c) : `<b>${esc(c)}</b>`}</td>`).join('')}</tr>`).join('')}</tbody></table>`, plain);
  return copyHtml(`<table style="border-collapse:collapse;width:100%"><tbody>${rows.map(([k, v]) => `<tr><td style="${css}width:30%;background-color:#f3f6f4"><b>${esc(k)}</b></td><td style="${css}width:70%">${rich(v, telSpots(v, tels))}</td></tr>`).join('')}</tbody></table>`, plain);
}

// 장소 검색 결과에서 업체가 아닌 주소 항목을 고른다. 번지가 같은 주소가 먼저고, 없으면 도로명만 적힌 주소를 쓴다.
const shortCity = c => (/^(경상|전라|충청)[남북]도$/.test(c) ? c[0] + c[2] : c.slice(0, 2));
const areaOf = query => {
  const t = query.split(' '), c = t[0], city = [...new Set([c, c.slice(0, 2), shortCity(c)])].join('|');
  return { lot: t.slice(-2).join(''), dong: t.at(-2), head: `(?:${city})(?:특별시|광역시|특별자치시|특별자치도|도|시)?${t.slice(1, -2).join('')}` };
};
export function pickPlace(found, query, road = '') {
  const { lot, dong, head } = areaOf(query), l = found.map(t => squeeze(t).replace(/^(?:지번|도로명|주소|[:\[\]])+/, '')), at = re => l.findIndex(x => new RegExp(re).test(x));
  const exact = at(`^(?:${head})?${lot}(?:번지)?(?![\\d-])`);
  if (exact >= 0) return exact;
  if (road) return at(`^${head}(?:${dong})?${squeeze(road)}(?![\\d-])(?!.*(?:층|호)$)`);
  return at(`^${head}[가-힣0-9]+(?:로|길)\\d+(?:-\\d+)?(?:\\(.*\\))?$`);
}
// 번지로 찾은 곳이 (거의) 모두 한 건물에 있으면 그 건물의 도로명 주소로 본다. 이웃 건물이 섞여 있으면 고르지 않는다.
export function roadOf(found, query) {
  const gu = query.split(' ').slice(1, -2).join('\\s*'), re = new RegExp(`${gu}\\s+([가-힣0-9]+(?:로|길))\\s+(\\d+(?:-\\d+)?)(?![\\d-])`);
  const n = {};
  for (const t of found) { const m = t.match(re); if (m) n[`${m[1]} ${m[2]}`] = (n[`${m[1]} ${m[2]}`] || 0) + 1; }
  const [road, c] = Object.entries(n).sort((a, b) => b[1] - a[1])[0] || ['', 0];
  return c > 1 && (c === found.length || (c > 3 && c / found.length >= 0.8)) ? road : '';
}
// 그 건물에 있는 항목을 고른다. 건물 이름, 호수 없는 주소, 그 밖의 순서이고 다른 중개사무소는 맨 나중이다.
export function inBuilding(found, road) {
  const re = new RegExp(`${road.replace(' ', '\\s+')}(?![\\d-])`);
  const score = t => {
    const at = t.search(re), head = t.slice(0, at).replace(/\s*[가-힣]+(?:특별자치시|특별자치도|특별시|광역시|도|시)\s.*$/, ''), tail = t.slice(at).replace(re, '');
    return (/부동산|중개/.test(head) ? 8 : 0) + (/(?:타워|빌딩|센터|아파트|오피스텔|플라자|프라자|밸리|캐슬|하우스|빌라|상가|스퀘어)$/.test(head) ? 0 : 2) + (/\d+(?:-\d+)?호|\d층/.test(tail) ? 1 : 0) + (/[^\s,]/.test(tail) ? 0.5 : 0);
  };
  return found.map((t, i) => [t, i]).filter(([t]) => re.test(t)).sort((a, b) => score(a[0]) - score(b[0]))[0]?.[1] ?? -1;
}

// 편집기가 따옴표나 띄어쓰기를 바꿔도 글자와 숫자가 모두 있으면 같은 글로 본다.
const core = s => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '');
const squeeze = s => s.replace(/[\s\u200b\u200d\ufe0f\ufeff]/g, '');
// 이모지가 반쪽으로 나뉘지 않게 글자를 나눈다.
const glyphs = t => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)].map(x => x.segment);
const KEYS = { Enter: [13, '\r'], ArrowDown: [40], End: [35], Backspace: [8] };

export class Editor {
  constructor(ctl, log) { this.ctl = ctl; this.log = log; this.tabId = null; this.attached = false; }

  async open() {
    this.tabId = (await chrome.tabs.create({ url: WRITE_URL, active: true })).id;
    const url = async () => {
      let t;
      try { t = await chrome.tabs.get(this.tabId); } catch { throw new Error('글쓰기 탭이 닫혔습니다.'); }
      return t.status === 'complete' && /^https?:/.test(t.url || '') ? t.url : '';
    };
    const isLogin = u => /nid\.naver\.com/.test(u);
    const first = await this.ctl.waitFor(url, 30000);
    if (!first) throw new Error('글쓰기 화면이 열리지 않습니다.');
    if (isLogin(first)) {
      this.log('네이버 로그인이 필요합니다. 열린 탭에서 직접 로그인해 주세요. (5분 대기)', 'warn');
      if (!await this.ctl.waitFor(async () => { const u = await url(); return u && !isLogin(u); }, 300000, 1000)) throw new Error('로그인 대기 시간이 지났습니다.');
      await chrome.tabs.update(this.tabId, { url: WRITE_URL });
      await this.ctl.sleep(1000);
      const again = await this.ctl.waitFor(url, 30000);
      if (!again || isLogin(again)) throw new Error('로그인이 확인되지 않습니다.');
    }
    await this.attach();
    const ready = await this.ctl.waitFor(async () => { await this.inject(); return this.page('ready'); }, 40000, 500);
    if (!ready) throw new Error('편집기를 찾지 못했습니다. 블로그가 개설되어 있는지, 글쓰기 화면이 열리는지 확인해 주세요.');
    // '작성 중인 글' 팝업은 늦게 뜰 수 있어 잠시 지켜본다.
    for (let i = 0; i < 6; i++) {
      if (await this.page('press', SEL.popups)) this.log('안내 팝업을 닫았습니다.');
      await this.ctl.sleep(400);
    }
    if (await this.page('title') || squeeze(await this.page('text'))) throw new Error('편집기에 이미 작성된 내용이 있어 중단했습니다. 기존 글을 먼저 정리해 주세요.');
  }

  async attach() {
    try { await chrome.debugger.attach({ tabId: this.tabId }, '1.3'); }
    catch (e) { throw new Error(`글쓰기 탭을 제어할 수 없습니다: ${e.message}`); }
    this.attached = true;
    this.onDetach = src => { if (src.tabId === this.tabId) this.attached = false; };
    chrome.debugger.onDetach.addListener(this.onDetach);
    await this.cdp('Emulation.setFocusEmulationEnabled', { enabled: true });
  }
  async detach() {
    if (this.onDetach) chrome.debugger.onDetach.removeListener(this.onDetach);
    if (this.attached) { this.attached = false; await chrome.debugger.detach({ tabId: this.tabId }).catch(() => {}); }
  }
  async close() { await this.detach(); await chrome.tabs.remove(this.tabId).catch(() => {}); }

  cdp(method, params) {
    if (!this.attached) throw new Error("글쓰기 탭과 연결이 끊겼습니다. 작업 중에는 탭을 닫거나 '디버깅' 알림의 취소를 누르지 말아 주세요.");
    return chrome.debugger.sendCommand({ tabId: this.tabId }, method, params);
  }
  async evaluate(expression) {
    const r = await this.cdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(`편집기 내부 오류: ${r.exceptionDetails.exception?.description?.split('\n')[0] || r.exceptionDetails.text}`);
    return r.result.value;
  }
  inject() { return this.evaluate(`window.__nab ? true : (${pageHelper})()`); }
  page(fn, ...args) { this.ctl.check(); return this.evaluate(`window.__nab.${fn}(${args.map(a => JSON.stringify(a)).join(',')})`); }

  async clickAt({ x, y }) {
    const p = { x, y, button: 'left', clickCount: 1 };
    await this.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await this.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', buttons: 1, ...p });
    await this.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p });
    await this.ctl.sleep(150);
  }
  async click(name, text) {
    const p = await this.page('locate', SEL[name], text);
    if (!p) return false;
    if (p.free) { await this.clickAt(p); return true; }
    const ok = await this.page('press', SEL[name], text); // 다른 요소에 가려진 경우
    await this.ctl.sleep(150);
    return ok;
  }
  async key(name, modifiers = 0) { // modifiers: 2 Ctrl, 8 Shift
    const [code, text] = KEYS[name], k = { key: name, code: name, windowsVirtualKeyCode: code, modifiers };
    await this.cdp('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...k, ...(text && { text }) });
    await this.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  }
  async type(text) {
    for (const ch of glyphs(text)) { this.ctl.check(); await this.cdp('Input.insertText', { text: ch }); }
  }

  // 마지막 본문 문단을 눌러 커서를 둔다. way: 0 문단 클릭, 1 아래 빈 곳 클릭, 2 아래 방향키, 3 Enter
  async focusEnd(way = 0) {
    for (let i = 0; i < 4; i++) {
      let p = await this.page('lastText');
      // 사진이 늦게 펼쳐지면 위치가 밀린다. 같은 위치가 두 번 나올 때까지 기다린다.
      for (let k = 0; p && k < 15; k++) { await this.ctl.sleep(120); const q = await this.page('lastText'), same = q && Math.abs(q.y - p.y) < 2; p = q; if (same) break; }
      this.cover = p?.cover || '';
      if (p && way === 0) {
        if (!p.free) return false; // 가려진 곳을 누르면 엉뚱한 버튼이 눌린다
        await this.clickAt(p); await this.key('End'); return true;
      }
      // 마지막이 사진이나 구분선이면 아래 빈 곳을 눌러 새 문단을 만든다.
      if (way > 1 || !await this.click('canvasBottom')) { await this.key('ArrowDown'); if (!p || way === 3) await this.key('Enter'); }
      await this.ctl.sleep(300);
      if (p) return true;
    }
    throw new Error(`본문 끝으로 이동하지 못했습니다. (${await this.page('status')})`);
  }

  // 사진, 표, 구분선 다음에는 글자가 정말 본문 문단에 들어가는지 한 글자로 확인한다.
  async ensureCaret() {
    const MARK = '·', count = t => t.split(MARK).length, went = [];
    for (const way of [null, 0, 1, 0, 2, 3, 0]) {
      if (way !== null && !await this.focusEnd(way)) { went.push(`가려짐(${this.cover})`); continue; }
      const before = count(await this.page('text')), tail = count(await this.page('tail'));
      await this.type(MARK);
      const ok = await this.ctl.waitFor(async () => count(await this.page('tail')) > tail, 1200, 100);
      const landed = count(await this.page('text')) > before;
      if (landed) await this.key('Backspace'); // 본문이든 사진 설명칸이든 시험 글자는 지운다
      if (ok) { await this.ctl.sleep(60); return; }
      went.push(landed ? '다른 칸' : '입력 안 됨');
      if (await this.page('press', SEL.popups)) this.log('안내 팝업을 닫았습니다.');
    }
    throw new Error(`본문 글을 넣을 위치를 찾지 못해 멈췄습니다. 이 줄을 복사해 알려 주세요: ${went.join(', ')} / ${await this.page('status')}`);
  }

  // 표를 붙여 넣는다. 표로 들어가지 않으면 '항목: 값' 줄로 쓴다.
  async table(rows) {
    const n = await this.page('comps', '.se-table'), cells = rows.flat().map(squeeze);
    const tels = this.telOff ? [] : this.tels || [], links = rows[0].length === 2 && rows.some(r => telSpots(r[1], tels).length) && await this.page('telLinks');
    if (copyTable(rows, tels)) {
      await this.paste();
      if (await this.ctl.waitFor(async () => await this.page('comps', '.se-table') > n, 5000, 200)) { this.log(`표 입력 (${rows.length}줄)`, 'ok'); if (links !== false) await this.checkTel(links); return; }
      const now = squeeze(await this.page('text'));
      if (cells.every(c => now.includes(c))) { this.log('정보가 표가 아닌 글로 들어갔습니다.', 'warn'); return; }
    }
    this.log('표를 넣지 못해 글로 적습니다.', 'warn');
    for (const r of rows) { await this.type(r.join(r.length > 2 ? ' / ' : ': ')); await this.key('Enter'); }
  }

  async insertComponent(button, cls) {
    const n = await this.page('comps', cls);
    if (!await this.click(button)) return false;
    return !!await this.ctl.waitFor(async () => await this.page('comps', cls) > n, 3000, 150);
  }

  // 사용자가 다른 탭을 보고 있으면 크롬이 글쓰기 탭의 처리를 늦춘다. 오래 걸릴 때만 탭을 앞으로 가져온다.
  async wake() {
    const t = await chrome.tabs.get(this.tabId).catch(() => null);
    if (!t || t.active) return;
    await chrome.tabs.update(this.tabId, { active: true });
    this.log('사진 처리가 늦어져 글쓰기 탭을 앞으로 가져왔습니다. 끝날 때까지 이 탭을 열어 두세요.', 'warn');
  }

  async image(blob, label, i) {
    const n = await this.page('comps', '.se-image'), before = await this.page('pending');
    const type = blob.type || 'image/jpeg', ext = { 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp' }[type] || 'jpg', data = await blobToBase64(blob);
    const added = async () => await this.page('comps', '.se-image') > n;
    for (let round = 0; round < 2; round++) {
      await this.page('hookFile');
      await this.evaluate('window.__nab.wantFile = true');
      let has = false;
      for (let k = 0; k < 4 && !has; k++) {
        if (k) { await this.wake(); await this.page('press', SEL.popups); }
        if (!await this.page('press', SEL.image)) { await this.page('cancelFile'); throw new Error('사진 버튼을 찾지 못했습니다.'); }
        has = await this.ctl.waitFor(() => this.page('hasInput'), 5000, 150);
      }
      if (!has) { await this.page('cancelFile'); throw new Error(`${label}: 사진 선택 칸을 찾지 못했습니다. (${await this.page('status')})`); }
      await this.page('setFile', data, `image_${i}.${ext}`, type);
      const from = Date.now();
      // 이 사진이 들어갔는지만 본다. 앞 사진이 늦어져도 여기서 같이 멈추지 않는다.
      let ok = false;
      await this.ctl.waitFor(async () => {
        if (Date.now() - from > 8000) await this.wake();
        if (!await added()) return false;
        ok = await this.page('pending', true) <= before;
        return ok || Date.now() - from > 20000; // 들어가기만 했으면 다음으로 넘어가고 끝에서 다시 확인한다
      }, 45000, 400);
      if (ok) { this.log(`${label} 삽입`, 'ok'); return; }
      if (await added()) { this.log(`${label}: 들어갔지만 아직 올라가는 중입니다. 끝에서 다시 확인합니다.`); return; }
      if (!round) { this.log(`${label}: 들어가지 않아 한 번 더 시도합니다.`, 'warn'); await this.focusEnd(); }
    }
    throw new Error(`${label}이(가) 들어가지 않았습니다. (${await this.page('status')})`);
  }

  // 장소(지도)를 넣는다. 실패하면 이유를 돌려주고 창을 닫는다.
  // shop이 null이 아니면 직접 적은 장소다. 업소명과 비슷한 곳을 먼저 찾고, 없으면 검색 결과의 첫 장소를 쓴다.
  async place(query, shop = null) {
    const named = shop !== null;
    const all = await this.page('comps', '*'), maps = await this.page('comps', '[class*="placesMap"],.se-map');
    const hints = [];
    const search = async (q, suggest) => {
      const old = (await this.page('places')).join('|');
      await this.click('placeInput');
      const had = glyphs(await this.page('value', SEL.placeInput) || '').length;
      if (had) { await this.key('End'); for (let i = 0; i < had; i++) await this.key('Backspace'); }
      await this.type(q);
      if (squeeze(await this.page('value', SEL.placeInput) || '') !== squeeze(q)) return null;
      await this.ctl.sleep(suggest ? 1200 : 500);
      if (suggest) { // 검색칸 아래에 뜨는 추천 주소를 고른다
        const tips = await this.page('suggestions');
        hints.push(...tips);
        const n = pickPlace(tips, query), p = n >= 0 && await this.page('pickSuggestion', n);
        if (!p) return [];
        await this.clickAt(p); await this.ctl.sleep(500);
      }
      await this.key('Enter');
      const list = ms => this.ctl.waitFor(async () => { const l = await this.page('places'); return l.length && l.join('|') !== old && l; }, ms, 250);
      let found = await list(old ? 2500 : 5000);
      if (!found && await this.page('press', SEL.placeSearch)) found = await list(old ? 1500 : 5000);
      if (!found) return [];
      // 업체가 먼저 나오고 주소가 늦게 나올 수 있어 잠시 더 지켜본다.
      await this.ctl.sleep(400);
      await this.ctl.waitFor(async () => { found = await this.page('places'); if (named || pickPlace(found, query) >= 0) return true; await this.page('morePlaces'); return false; }, this.placeMiss === 'near' ? 1200 : 2500, 300);
      return found;
    };
    // 아무 결과도 없으면 마지막 검색을 한 번 더 눌러 늦게 오는 결과를 기다린다
    const late = async () => {
      this.log('장소 검색 결과가 늦습니다. 조금 더 기다립니다.');
      const got = ms => this.ctl.waitFor(async () => { const l = await this.page('places'); return l.length && l; }, ms, 300);
      let l = await got(8000);
      if (!l) { await this.page('press', SEL.placeSearch); l = await got(15000); }
      return l || [];
    };
    const run = async () => {
      if (!await this.click('map') && !await this.page('pressHidden', SEL.map)) return '장소 버튼을 찾지 못했습니다';
      // 인터넷이 느린 곳에서는 장소 창과 검색 결과가 10초 넘게 걸리기도 한다
      const opened = ms => this.ctl.waitFor(() => this.page('locate', SEL.placeInput), ms, 200);
      if (!await opened(6000)) {
        this.log('장소 창이 늦게 열립니다. 조금 더 기다립니다.');
        if (!await opened(14000)) {
          if (!await this.click('map')) await this.page('pressHidden', SEL.map);
          if (!await opened(15000)) return '장소 검색 칸이 열리지 않았습니다. 인터넷이 느리면 잠시 뒤 다시 해 주세요';
        }
      }
      await this.ctl.sleep(400);
      // 주소 자체가 결과에 나올 때까지 '서울 성동구 …'처럼 짧은 시 이름, 동과 번지, 전체 주소, 추천 주소, 도로명 순으로 찾는다. 업체는 고르지 않는다.
      const [city, ...rest] = query.split(' '), near = [shortCity(city), ...rest].join(' ');
      const seen = [], tries = [...new Set([near, rest.slice(-2).join(' '), query])].map(q => [q]);
      if (!named) tries.push([near, true]);
      let k = -1, found = [], road = '';
      if (named) {
        const byAddr = isAddress(query) ? tries.slice(0, 3).map(t => t[0]) : [query];
        const first = async () => { for (const q of byAddr) { const l = await search(q); if (l?.length) return l; } return []; };
        found = await first();
        if (!found.length) found = await late();
        if (shop) {
          k = findShop(found, shop);
          for (let i = 0; i < 4 && k < 0 && found.length; i++) { // 아래쪽 결과까지 펼쳐 본다
            await this.page('morePlaces'); await this.ctl.sleep(400);
            const l = await this.page('places');
            if (l.length === found.length) break;
            found = l; k = findShop(found, shop);
          }
          if (k < 0 && query !== shop) { // 업소명으로도 찾아 보고, 같은 주소에 있는 곳만 쓴다
            const t = query.split(' '), end = `${t.at(-2)}\\s*${t.at(-1)}`, gu = t.find(w => /[가-힣](구|군)$/.test(w)) || t.find(w => /[가-힣]시$/.test(w)), l = await search(shop) || [];
            const near = l.map((x, i) => [x, i]).filter(([x]) => (isAddress(query) && /(로|길)$/.test(t.at(-2)) ? new RegExp(`${end}(?![\\d-])`).test(x) : !gu || x.includes(gu))), n = findShop(near.map(x => x[0]), shop);
            if (n >= 0) { found = l; k = near[n][1]; } else found = await first();
          }
          if (k >= 0) this.log(`업소명과 비슷한 곳을 골랐습니다: ${shop}`, 'ok');
          else if (found.length) this.log(`업소명과 비슷한 곳이 없어 검색 결과의 첫 장소를 추가합니다: ${shop}`, 'warn');
        }
        if (!found.length) return `장소 검색 결과가 없습니다 (${query})`;
        if (k < 0) k = 0;
      }
      for (let i = 0; !named && i < tries.length && k < 0; i++) {
        found = await search(...tries[i]);
        if (!found) return '장소 검색어가 입력되지 않았습니다';
        if (!found.length && !seen.length && i === tries.length - 1) found = await late();
        if (found.length) seen.push([tries[i][0], found]);
        k = pickPlace(found, query, road);
        // 네이버는 번지로 찾아도 도로명 주소로 보여 준다. 결과가 나왔으면 다시 찾지 않고 이 목록에서 바로 고른다: 한 건물에 모여 있으면 그 건물, 아니면 첫 장소
        if (k < 0 && found.length && this.placeMiss === 'near') {
          road = roadOf(found, query);
          k = road ? inBuilding(found, road) : Math.max(0, found.findIndex(t => !/부동산|중개/.test(t)));
          if (!road) this.log('번지가 같은 항목이 없어 검색 결과의 첫 장소를 추가합니다.');
        }
        // 같은 검색에 나온 곳이 모두 한 건물이면 그 도로명 주소로 다시 찾는다.
        if (k < 0 && tries[i][1] && (road = seen.filter(([q]) => q !== rest.slice(-2).join(' ')).map(([, l]) => roadOf(l, query)).find(Boolean) || '')) tries.push([[shortCity(city), ...rest.slice(0, -2), road].join(' ')]);
      }
      if (k < 0 && road) { // 주소 항목은 없지만 한 건물의 업체들만 나왔다. 위치가 같으니 그중 하나를 쓴다
        found = await this.page('places');
        if ((k = inBuilding(found, road)) < 0) { await search(near); found = await this.page('places'); k = inBuilding(found, road); }
      }
      if (k < 0) for (const [q, l] of seen.slice(0, 3)) this.log(`장소 검색 '${q}' 결과 ${l.length}개: ${l.slice(0, 4).map(t => `"${t.slice(0, 50)}"`).join(', ')}`);
      if (k < 0 && hints.length) this.log(`장소 추천어: ${hints.slice(0, 5).map(t => `"${t.slice(0, 40)}"`).join(', ')}`);
      if (k < 0 && seen.length && this.placeMiss === 'ask') {
        await search(near);
        await chrome.tabs.update(this.tabId, { active: true }).catch(() => {});
        this.log(`주소(${near})와 번지가 같은 곳을 찾지 못했습니다. 글쓰기 탭에서 맞는 장소의 '추가'를 60초 안에 눌러 주세요. 검색어를 바꿔도 됩니다. 창을 닫으면 지도 없이 진행합니다.`, 'warn');
        const mapIn = async () => await this.page('comps', '[class*="placesMap"],.se-map') > maps;
        await this.page('watchAdd');
        await this.ctl.waitFor(async () => {
          if (await this.page('added')) { // 추가를 누르면 확인은 대신 누른다
            await this.ctl.sleep(900);
            if (!await mapIn() && await this.page('count', SEL.placeInput)) { await this.click('placeConfirm', '확인'); await this.ctl.sleep(900); }
          }
          return await mapIn() || !await this.page('count', SEL.placeInput);
        }, 60000, 400);
        await this.ctl.sleep(600);
        if (await mapIn()) { this.log('장소 추가: 직접 고른 장소', 'ok'); return ''; }
        return '장소를 고르지 않아 지도를 넣지 않았습니다';
      }
      if (k < 0) return seen.length ? `장소 검색 결과에서 주소(${near})를 찾지 못해 지도를 넣지 않았습니다` : `장소 검색 결과가 없습니다 (${near})`;
      const inBody = async () => await this.page('comps', '[class*="placesMap"],.se-map') > maps || (await this.page('comps', '*') > all && !await this.page('count', SEL.placeInput));
      if (!await this.page('addPlace', k)) return '장소 추가 버튼을 찾지 못했습니다';
      await this.ctl.sleep(700);
      if (!await this.click('placeConfirm', '확인')) return '장소 확인 버튼을 찾지 못했습니다';
      let ok = await this.ctl.waitFor(inBody, 12000, 250);
      if (!ok && await this.page('count', SEL.placeInput)) { // 눌리지 않았으면 추가와 확인을 마우스로 다시 누른다
        this.log('장소가 들어가지 않아 추가와 확인을 다시 누릅니다.');
        const p = await this.page('addSpot', k);
        if (p) { await this.clickAt(p); await this.ctl.sleep(900); }
        await this.page('press', SEL.placeConfirm, '확인');
        ok = await this.ctl.waitFor(inBody, 15000, 250);
      }
      if (!ok) return '추가와 확인을 눌렀지만 장소가 본문에 들어가지 않았습니다';
      this.log(`장소 추가: ${found[k].slice(0, 60)}${road ? ' (번지로 찾은 건물입니다)' : ''}`, 'ok');
      return '';
    };
    const why = await run();
    if (why && await this.page('count', SEL.placeInput)) { await this.page('press', SEL.placeClose); await this.ctl.sleep(400); }
    return why && `${why}.`;
  }

  async paste() {
    const k = { key: 'v', code: 'KeyV', windowsVirtualKeyCode: 86, modifiers: 2 };
    await this.cdp('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...k, commands: ['paste'] });
    await this.cdp('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
  }

  // 문단 하나를 쓰고 줄을 바꾼다. 굵은 글자가 있으면 문단을 통째로 붙여 넣는다.
  // 방향키로 커서를 옮겨 굵게 하면 커서가 문장 중간에 남아 줄이 끊길 수 있으므로 쓰지 않는다.
  async paragraph(text, keywords) {
    const calls = this.telOff ? [] : telSpots(text, this.tels);
    const spots = (this.boldOff || !keywords.length ? [] : boldSpots(text, keywords)).filter(x => !calls.some(c => x.a < c.b && c.a < x.b));
    const links = calls.length ? await this.page('telLinks') : 0;
    if (!spots.length && !calls.length || !copyHtml(`<p>${rich(text, [...spots, ...calls].sort((x, y) => x.a - y.a))}</p>`, text)) { await this.type(text); await this.key('Enter'); return; }
    const before = await this.page('tail'), count = t => core(t).split(core(text)).length, had = count(before);
    await this.paste();
    if (!await this.ctl.waitFor(async () => count(await this.page('tail')) > had, 4000, 100)) {
      if (await this.page('tail') === before) { // 붙여넣기를 받지 않으면 일반 글자로 쓴다
        if (calls.length) { this.telOff = true; this.log('전화 링크를 붙여 넣지 못해 전화번호를 일반 글자로 씁니다.', 'warn'); }
        if (spots.length) this.boldOff = true;
        if (spots.length) this.log('굵은 글자를 붙여 넣지 못해 이후에는 일반 글자로 씁니다.', 'warn');
        await this.type(text);
      }
      await this.key('Enter'); return;
    }
    await this.ctl.sleep(100);
    if (calls.length) await this.checkTel(links);
    const p = await this.page('lastPara'), done = spots.filter(({ a, b }) => p.bold.includes(text.slice(a, b))).length;
    this.bolds = (this.bolds || 0) + done;
    if (spots.length && !done && (this.boldMiss = (this.boldMiss || 0) + 1) >= 2) { this.boldOff = true; this.log('편집기가 굵은 글자를 일반 글자로 바꿔 이후에는 일반 글자로 씁니다.', 'warn'); }
    // 여기서 화면을 누르면 사진이 늦게 펼쳐질 때 다른 줄이 눌려 문장이 끊길 수 있다. 붙여 넣은 자리에서 키로만 끝으로 간다.
    await this.key('End', 2);
    if (!p.empty) await this.key('Enter');
  }

  // 전화 링크가 편집기에 정말 남았는지 본다.
  async checkTel(before) {
    if (await this.ctl.waitFor(async () => await this.page('telLinks') > before, 1500, 150)) { this.calls = (this.calls || 0) + 1; return; }
    this.telOff = true;
    this.log('네이버 편집기가 전화 링크를 받지 않아 전화번호를 일반 글자로 넣었습니다.', 'warn');
  }

  // 글을 쓰고 편집기에 실제로 들어간 내용을 원고와 비교한다. 문제가 있으면 목록으로 돌려준다.
  async write(title, ops, keywords) {
    const problems = [];
    if (!await this.click('title')) throw new Error('제목 칸을 찾지 못했습니다.');
    await this.type(title);
    if (squeeze(await this.page('title')) !== squeeze(title)) throw new Error('제목이 편집기에 제대로 입력되지 않았습니다.');
    this.log('제목 입력', 'ok');
    if (!await this.click('body')) throw new Error('본문 칸을 찾지 못했습니다.');
    let i = 0, warned = false, moved = true;
    for (const op of ops) {
      i++;
      if (op.of?.failed) continue;
      if (moved && ['p', 'table', 'place'].includes(op.t)) { await this.ensureCaret(); moved = false; }
      if (!['p', 'blank'].includes(op.t)) moved = true;
      if (op.t === 'p') { await this.paragraph(op.text, op.raw || isTagLine(op.text) || op.g?.done ? [] : keywords); if (op.g && boldSpots(op.text, keywords).length) op.g.done = true; } // 줄을 나눈 문단에서는 한 줄만 굵게 한다
      else if (op.t === 'blank') await this.key('Enter');
      else if (op.t === 'heading') {
        const quoted = await this.insertComponent('quote', '.se-quotation');
        if (!quoted && !warned) { warned = true; this.log('인용구가 들어가지 않아 소제목을 일반 글로 입력합니다.', 'warn'); }
        await this.type(op.text);
        if (quoted) { await this.key('ArrowDown'); await this.key('ArrowDown'); await this.focusEnd(); } else await this.key('Enter');
        this.log(`소제목: ${op.text.slice(0, 24)}`);
      } else if (op.t === 'hr') {
        if (await this.insertComponent('hr', '.se-horizontalLine')) await this.focusEnd();
      } else if (op.t === 'table') { await this.table(op.rows); await this.focusEnd(); }
      else if (op.t === 'place') {
        const why = await this.place(op.query, op.shop);
        if (why) { op.failed = true; problems.push(why); this.log(why, 'warn'); }
        await this.focusEnd();
      } else if (op.t === 'image') {
        try { await this.image(op.file, op.label, i); }
        catch (e) { this.ctl.check(); if (!this.attached) throw e; problems.push(e.message); this.log(e.message, 'warn'); }
        await this.focusEnd();
      }
      await this.ctl.sleep(30);
    }
    // 늦게 올라가는 사진을 마저 기다리고, 실제로 들어간 사진 수를 센다.
    const want = ops.filter(o => o.t === 'image').length;
    if (want) {
      const late = await this.page('pending', true);
      if (late) { this.log('사진 업로드가 끝나기를 기다립니다.'); await this.ctl.waitFor(async () => !await this.page('pending', true), 45000 + late * 5000, 500); }
      const left = await this.page('pending'), got = await this.page('comps', '.se-image');
      if (left) problems.push(`사진 ${left}장의 업로드가 끝나지 않음`);
      if (got !== want) problems.push(`사진 ${want}장 중 ${got}장이 들어감`);
      this.log(`사진 ${got - left}/${want}장 확인`, left || got !== want ? 'warn' : 'ok');
    }
    if (this.calls && !this.telOff) this.log(`전화번호 ${this.calls}곳을 누르면 전화가 걸리게 했습니다.`, 'ok');
    if (this.bolds) this.log(`본문 키워드 ${this.bolds}곳을 굵게 했습니다.`, 'ok');
    else if (keywords.length && !this.boldOff) this.log('본문에서 굵게 한 키워드가 없습니다.', 'warn');
    await this.evaluate('window.__nab.busy = false');
    const actual = core(await this.page('text'));
    const lines = await this.page('prose'), prose = lines.map(core), has = t => (Array.isArray(t.in) ? t.in.some(l => l.includes(core(t.text))) : t.in.includes(core(t.text))); // 문장이 중간에 끊겼으면 다른 글로 본다
    const missing = ops.filter(o => !o.of?.failed).flatMap(o => (o.t === 'table' ? o.rows.flat().map(text => ({ text, in: actual })) : o.t === 'p' ? { text: o.text, in: prose } : o.t === 'heading' ? { text: o.text, in: actual } : [])).filter(o => !has(o));
    if (missing.length) { const why = `본문 ${missing.length}곳이 원고와 다르게 입력됨 (${missing.slice(0, 3).map(o => `"${o.text.slice(0, 30)}"`).join(', ')})`; problems.push(why); this.log(why, 'warn');
      const key = core(missing[0].text).slice(0, 8), seen = lines.findIndex(l => key && core(l).includes(key));
      this.log(seen < 0 ? '그 문장의 첫 부분을 편집기에서 찾지 못했습니다.' : `편집기에는 이렇게 들어갔습니다: "${lines[seen].trim().slice(0, 80)}" / 다음 줄: "${(lines[seen + 1] || '').trim().slice(0, 40)}"`);
    }
    else this.log('본문 입력 (원고와 일치 확인)', 'ok');
    return problems;
  }

  // 완료 메시지를 확인했으면 true
  async saveDraft() {
    if (!await this.click('save', '저장')) throw new Error('저장 버튼을 찾지 못했습니다.');
    const said = await this.ctl.waitFor(() => this.page('said', '저장.*(되었|완료|했습)'), 6000, 200);
    await this.ctl.sleep(1500);
    return !!said;
  }

  async openPublishPanel(mode, time) {
    if (!await this.click('publish', '발행')) throw new Error('발행 버튼을 찾지 못했습니다.');
    if (!await this.ctl.waitFor(() => this.page('count', SEL.panelButtons), 12000)) throw new Error('발행 설정창이 열리지 않았습니다.');
    if (mode !== 'SCHEDULED') { await this.click('timeOptions', '현재'); return; }
    if (!await this.click('timeOptions', '예약')) throw new Error('예약 항목을 찾지 못했습니다.');
    if (!await this.ctl.waitFor(() => this.page('count', SEL.date), 8000)) throw new Error('예약 시간 설정이 나타나지 않았습니다.');
    await this.setTime(time);
  }
  // 확인을 기다리는 동안 네이버 화면을 누르면 발행 설정창이 닫히거나 '현재'로 바뀔 수 있다. 발행 전에 되돌린다.
  async readyPanel(mode, time) {
    const u = await chrome.tabs.get(this.tabId).then(t => t.url || '', () => null);
    if (u === null || !WRITING.test(u)) throw Object.assign(new Error(`글쓰기 ${u === null ? '탭이 닫혔습니다' : '화면이 다른 화면으로 바뀌었습니다'}. 네이버에서 직접 발행했을 수 있으니 블로그에서 확인해 주세요.`), { unsure: true });
    if (!await this.page('count', SEL.panelButtons)) {
      this.log('발행 설정창이 닫혀 있어 다시 엽니다.', 'warn');
      await this.openPublishPanel(mode, time);
    } else if (mode === 'SCHEDULED' && !await this.page('count', SEL.date)) {
      this.log("발행 시간이 '예약'이 아니어서 다시 고릅니다.", 'warn');
      if (!await this.click('timeOptions', '예약') || !await this.ctl.waitFor(() => this.page('count', SEL.date), 8000)) throw new Error('예약 시간 설정이 나타나지 않았습니다.');
      await this.setTime(time);
    }
  }
  async setTime(time) {
    await this.setDate(time);
    if (!await this.page('select', SEL.hour, time.getHours())) throw new Error('예약 시간(시)을 설정하지 못했습니다.');
    await this.ctl.sleep(200);
    if (!await this.page('select', SEL.minute, time.getMinutes())) throw new Error('예약 시간(분)을 설정하지 못했습니다.');
    await this.ctl.sleep(300);
    this.log(`예약 시간 설정: ${await this.checkTime(time)}`, 'ok');
  }
  // 화면의 예약 시간이 목표와 다르면 오류를 내서 발행을 막는다.
  async checkTime(time) {
    const d = await this.page('value', SEL.date), h = await this.page('value', SEL.hour), m = await this.page('value', SEL.minute);
    if (d == null || h == null || m == null) throw new Error('네이버 화면에서 예약 시간 칸을 찾지 못했습니다. 발행하지 않았습니다.');
    const shown = `${d} ${h}:${m}`;
    if (!this.sameDate(d, time) || parseInt(h, 10) !== time.getHours() || parseInt(m, 10) !== time.getMinutes()) throw new Error(`예약 시간이 목표와 다릅니다 (화면: ${shown}). 발행하지 않았습니다.`);
    return shown;
  }
  sameDate(v, t) {
    const n = (v || '').match(/\d+/g)?.map(Number);
    return !!n && n[0] === t.getFullYear() && n[1] === t.getMonth() + 1 && n[2] === t.getDate();
  }
  async setDate(t) {
    if (this.sameDate(await this.page('value', SEL.date), t)) return;
    await this.click('date');
    if (!await this.ctl.waitFor(() => this.page('calendar'), 5000)) throw new Error('예약 달력이 열리지 않았습니다.');
    const target = t.getFullYear() * 12 + t.getMonth() + 1, month = async () => { const c = await this.page('calendar'); return c && c.y * 12 + c.m; };
    for (let i = 0; i < 24; i++) {
      const cur = await month();
      if (cur === target) break;
      const p = await this.page('locate', [cur < target ? '.ui-datepicker-next' : '.ui-datepicker-prev']);
      if (!p) break;
      await this.clickAt(p);
      if (!await this.ctl.waitFor(async () => { const n = await month(); return n && n !== cur; }, 3000, 150)) break;
    }
    const p = await month() === target && await this.page('day', t.getDate());
    if (!p) throw new Error('예약 달력에서 날짜를 고르지 못했습니다.');
    await this.clickAt(p);
    await this.ctl.sleep(400);
  }

  async publish() {
    if (!await this.click('panelButtons', '발행')) throw new Error('최종 발행 버튼을 찾지 못했습니다.');
    // 발행되면 글쓰기 화면을 벗어난다. 중복 발행을 막기 위해 버튼을 다시 누르지 않는다.
    const url = await this.ctl.waitFor(async () => {
      const u = (await chrome.tabs.get(this.tabId)).url;
      return !WRITING.test(u) && u;
    }, 30000, 500).catch(e => { throw Object.assign(e, { unsure: true }); });
    if (!url) throw Object.assign(new Error('발행 버튼을 눌렀지만 완료를 확인하지 못했습니다. 중복 발행을 막기 위해 블로그에서 직접 확인해 주세요.'), { unsure: true });
    return url;
  }
  // 발행한 글의 주소. 탭 주소에 글번호가 없으면 글 화면의 'URL 복사' 버튼에서 읽는다.
  async postAddress(title) {
    const want = core(title);
    return await this.ctl.waitFor(async () => {
      const here = postUrl((await chrome.tabs.get(this.tabId)).url || '');
      if (here) return here;
      const r = await chrome.scripting.executeScript({ target: { tabId: this.tabId, allFrames: true }, func: () => [...document.querySelectorAll('a[id^="copyBtn_"],a._setClipboard')].map(a => {
        let e = a;
        while (e.parentElement && !e.querySelector('.se-title-text,.se-documentTitle')) e = e.parentElement;
        return { url: a.title, text: e.querySelector('.se-title-text,.se-documentTitle')?.textContent || '' };
      }) }).catch(() => []);
      const hit = r.flatMap(x => x.result || []).find(x => postUrl(x.url) && core(x.text) === want);
      return hit && postUrl(hit.url);
    }, 8000, 500) || '';
  }
}
