/* 화면 색상 10가지, 기본 디자인, 템플릿 5가지, 이전 디자인 5가지. 이 PC에 저장하고 사이드 패널과 업무 화면이 함께 쓴다.
   출력하는 서류의 모양은 바뀌지 않는다. */
globalThis.Look = (() => {
  const COLORS = { 파랑: '#1a4fb8', 남색: '#22356b', 청록: '#0f666b', 초록: '#1f6b3f', 올리브: '#5a6120', 와인: '#7d1f3c', 벽돌: '#a13d1c', 갈색: '#6b4a2b', 보라: '#5a3a9a', 먹색: '#343a44' };
  const bars = (y, n, c = 'currentColor', x = 8, w = 104) => Array.from({ length: n }, (_, i) => `<path d="M${x} ${y + i * 9}h${w}" stroke="${c}" stroke-width="1.2" opacity=".35"/>`).join('');
  const box = (bg, fg, inner) => `<svg viewBox="0 0 120 76" aria-hidden="true" style="background:${bg};color:${fg}">${inner}</svg>`;
  // [이름, 설명, 작은 그림]
  const STYLES = {
    '': ['기본', '차분한 흰 바탕의 업무 화면', box('#f4f5f7', '#14181f', `<path d="M0 0h120v22H0z" fill="#fff"/><path d="M0 22h120" stroke="#dfe3e8"/><rect x="8" y="5" width="7" height="7" rx="2" fill="var(--deep)"/><path d="M19 8.5h26" stroke="#14181f" stroke-width="2.4"/><path d="M8 17.5h14M44 17.5h14M62 17.5h14" stroke="#9aa2ad" stroke-width="1.6"/><path d="M26 17.5h14M26 21.4h14" stroke="var(--deep)" stroke-width="2"/><rect x="8" y="29" width="104" height="40" rx="4" fill="#fff" stroke="#dfe3e8"/>${bars(38, 4, '#14181f', 14, 92)}`)],
    lux: ['고급 럭셔리', '짙은 초록, 금빛 가는 선, 명조', box('#f3f4f1', '#17201c', `<path d="M0 0h120v28H0z" fill="#10261f"/><text x="8" y="16" font-size="11" font-family="'Noto Serif KR',Batang,serif" fill="#f1eee6">중개</text><path d="M0 20.5h120" stroke="#bfa066" stroke-width=".5"/><path d="M8 27h18" stroke="#bfa066" stroke-width="2"/><path d="M8 35h104v34H8z" fill="#fff"/><path d="M8 35h104" stroke="#bfa066" stroke-width="1.5"/>${bars(44, 3, '#17201c', 15, 90)}`)],
    mz: ['MZ', '보라와 라임, 둥근 알약 메뉴', box('#f3f0ff', '#1c1240', `<rect x="8" y="6" width="9" height="9" rx="3" fill="#5b2be0"/><path d="M21 10.5h26" stroke="#1c1240" stroke-width="3"/><rect x="8" y="19" width="26" height="9" rx="4.5" fill="#1c1240"/><path d="M14 23.5h14" stroke="#d2ff3f" stroke-width="2"/><rect x="38" y="19" width="22" height="9" rx="4.5" fill="#fff"/><rect x="8" y="33" width="64" height="37" rx="8" fill="#fff"/><rect x="76" y="33" width="36" height="37" rx="8" fill="#d2ff3f"/>${bars(43, 3, '#1c1240', 15, 50)}`)],
    hiphop: ['힙합', '검정과 노랑, 굵은 글자', box('#171717', '#f5f3ea', `<g transform="rotate(-3 30 12)"><path d="M10 7h42v13H10z" fill="#e5322d"/><path d="M7 4h42v13H7z" fill="#ffd60a"/><path d="M12 10.5h31" stroke="#0d0d0d" stroke-width="4.5"/></g><path d="M0 26h120M0 37h120" stroke="#ffd60a" stroke-width="1.5"/><path d="M8 26h26v11H8z" fill="#ffd60a"/><path d="M8.5 44.5h103v26h-103z" fill="#212121" stroke="#77736a"/>${bars(52, 2, '#f5f3ea', 14, 92)}`)],
    pink: ['핑크', '진분홍과 물결 끝선', box('#fff3f7', '#3b1527', `<path d="M0 0h120v22H0z" fill="#d6246e"/>${Array.from({ length: 10 }, (_, i) => `<circle cx="${6 + i * 12}" cy="22" r="6" fill="#d6246e"/>`).join('')}<circle cx="13" cy="8" r="4" fill="#fff"/><path d="M21 8h24" stroke="#fff" stroke-width="2.5"/><rect x="8" y="14" width="24" height="8" rx="4" fill="#fff"/><rect x="8" y="34" width="104" height="36" rx="7" fill="#fff" stroke="#f6d5e1"/>${bars(43, 3, '#3b1527', 15, 90)}`)],
    teto: ['테토남', '강철 회색과 주황, 두꺼운 선', box('#dfe2e5', '#15181b', `<path d="M0 0h120v20H0z" fill="#191d21"/><path d="M0 0h120v4H0z" fill="#b8430d"/><path d="M8 12h38" stroke="#f0f2f3" stroke-width="5"/><path d="M0 20h120v10H0z" fill="#2b3137"/><path d="M8 20h26v10H8z" fill="#b8430d"/><path d="M8 37h104v33H8z" fill="#fff"/><path d="M8 37h104v7H8z" fill="#2b3137"/>${bars(51, 2, '#15181b', 14, 92)}`)],
    serif: ['명조', '흰 바탕, 명조 제목, 가는 선', box('#fff', '#14181f', `<text x="8" y="15" font-size="12" font-family="Batang,serif" font-weight="700" fill="var(--deep)">중개</text><path d="M0 21h120M0 23.5h120" stroke="var(--deep)" stroke-width=".9"/><path d="M8 34h104" stroke="currentColor" stroke-width="1.6"/>${bars(43, 4)}`)],
    side: ['왼쪽 메뉴', '메뉴를 왼쪽에 세로로', box('#fff', '#14181f', `<path d="M0 0h32v76H0z" fill="var(--deep)"/><path d="M6 12h14M6 32h18M6 41h18" stroke="#fff" stroke-width="2"/><path d="M4 18h28v8H4z" fill="#fff"/>${bars(16, 6, 'currentColor', 40, 72)}`)],
    card: ['카드', '옅은 바탕에 흰 판', box('color-mix(in srgb,var(--deep) 9%,#f2f3f5)', '#14181f', `<path d="M0 0h120v14H0z" fill="var(--deep)"/><rect x="8" y="20" width="104" height="14" rx="4" fill="#fff"/><rect x="8" y="39" width="104" height="31" rx="4" fill="#fff"/>${bars(47, 3, 'currentColor', 14, 92)}`)],
    night: ['야간', '어두운 바탕', box('#15181d', '#e8eaee', `<path d="M0 0h120v20H0z" fill="var(--deep)"/><path d="M8 13h26v7H8z" fill="#15181d"/>${bars(31, 5)}`)],
    dense: ['장부', '칸 선을 긋고 촘촘하게', box('#fff', '#14181f', `<path d="M0 0h120v10H0z" fill="var(--deep)"/><path d="M6 16h108v8H6z" fill="var(--deep)" opacity=".8"/><path d="M6 24h108v46H6zM6 31.7h108M6 39.3h108M6 47h108M6 54.7h108M6 62.3h108M34 24v46M78 24v46" fill="none" stroke="currentColor" stroke-width=".8" opacity=".5"/>`)],
  };
  const THEME = { lux: '#17382d', mz: '#5b2be0', hiphop: '#ffd60a', pink: '#d6246e', teto: '#b8430d' }, isNew = k => !k || own(THEME, k); // 템플릿은 정해진 색을 쓴다
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clean = v => ({ color: own(COLORS, v?.color) ? v.color : '파랑', style: own(STYLES, v?.style) ? v.style : '' });
  const get = () => { try { return clean(JSON.parse(localStorage.getItem('look'))); } catch { return clean(); } };
  const apply = () => { const v = get(), r = document.documentElement; r.style.setProperty('--deep', THEME[v.style] || COLORS[v.color]); r.dataset.look = v.style || 'std'; if (isNew(v.style)) r.dataset.pro = ''; else delete r.dataset.pro; };
  const set = v => { localStorage.setItem('look', JSON.stringify(clean({ ...get(), ...v }))); apply(); };
  function open() {
    const v = get(), d = document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'look' })), pick = (n, x, on, inner) => `<label><input type="radio" name="${n}" value="${x}"${on ? ' checked' : ''}>${inner}</label>`;
    const styles = f => Object.entries(STYLES).filter(([k]) => f(k)).map(([k, [t, s, pic]]) => pick('style', k, k === v.style, `${pic}<b>${t}</b><small>${s}</small>`)).join('');
    d.innerHTML = `<h2>화면 디자인과 글꼴</h2><fieldset><legend>템플릿</legend><div class="styles">${styles(isNew)}</div><details${isNew(v.style) ? '' : ' open'}><summary>이전 디자인</summary><div class="styles">${styles(k => !isNew(k))}</div></details></fieldset><fieldset class="tone"><legend>색상 <span class="sub">기본과 이전 디자인에서 고를 수 있습니다</span></legend><div class="colors">${Object.entries(COLORS).map(([k, c]) => pick('color', k, k === v.color, `<i style="background:${c}"></i>${k}`)).join('')}</div></fieldset>${Fonts.box()}<p class="help">고르면 바로 바뀌고 이 PC에 저장됩니다. 출력하는 서류의 모양은 바뀌지 않습니다.</p><div class="acts"><button type="button" class="main">닫기</button></div>`;
    const tone = () => { d.querySelector('.tone').disabled = own(THEME, get().style); }; tone();
    d.onchange = e => { if (!['style', 'color'].includes(e.target.name)) return; set({ [e.target.name]: e.target.value }); tone(); }; d.onclose = () => { Fonts.shut(); d.remove(); }; Fonts.wire(d); d.querySelector('.main').onclick = () => d.close(); d.showModal();
  }
  apply(); addEventListener('storage', e => { if (e.key === 'look') apply(); });
  // 제목 뒤에 업소마다 정한 상호를 붙인다. 예: 세븐매물관리프로그램(제니)
  const title = brand => { const t = '세븐매물관리프로그램' + (brand ? `(${brand})` : ''), h = document.querySelector('header h1'); document.title = t; if (h) h.textContent = t; };
  if (globalThis.chrome?.storage?.local) {
    const read = async () => title((await chrome.storage.local.get('biz_shop')).biz_shop?.brand);
    addEventListener('DOMContentLoaded', read); chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.biz_shop) title(c.biz_shop.newValue?.brand); });
  }
  return { COLORS, STYLES, THEME, get, set, open, title };
})();
