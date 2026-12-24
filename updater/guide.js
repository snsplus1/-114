// 크롬 확장 관리 화면을 흉내 낸 그림 위에서 마우스가 움직이며 누를 곳을 보여 준다. 설치방법.html에서도 쓴다.
globalThis.sevenGuide = (box, { folder, first, root = '세븐프로그램' }) => {
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const steps = [
    ...(first ? [{ at: 'dev', text: '오른쪽 위 [개발자 모드]를 켭니다.' }] : []),
    { at: 'load', text: '[압축해제된 확장 프로그램을 로드합니다]를 누릅니다.' },
    { at: 'dir', text: `[${root}] 폴더 안의 [${folder}] 폴더를 한 번 누릅니다.` },
    { at: 'pick', text: '[폴더 선택]을 누르면 끝입니다.' },
  ];
  const pic = el('div', 'g-pic'), bar = el('div', 'g-bar'), dev = el('span', 'g-dev', '개발자 모드'), sw = el('i', 'g-sw'), load = el('span', 'g-load', '압축해제된 확장 프로그램을 로드합니다');
  pic.setAttribute('aria-hidden', 'true');
  dev.append(sw); bar.append(el('b', '', '확장 프로그램'), dev);
  const win = el('div', 'g-win'), dir = el('span', 'g-dir', '📁 ' + folder), pick = el('span', 'g-pick', '폴더 선택'), foot = el('div', 'g-foot');
  foot.append(pick, el('span', '', '취소'));
  win.append(el('div', 'g-path', `문서 › ${root}`), dir, foot);
  const mouse = el('div', 'g-mouse');
  mouse.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24"><path d="M4 2l15 11-7 1 4 7-3 1.5-4-7-5 5z" fill="#111" stroke="#fff" stroke-width="1.5"/></svg>';
  pic.append(bar, load, win, mouse);
  const list = el('ol', 'g-steps'), items = steps.map(s => { const li = el('li', '', s.text); list.append(li); return li; });
  box.replaceChildren(pic, list);

  const spot = { dev: sw, load, dir, pick }, wait = ms => new Promise(r => setTimeout(r, ms)), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const show = i => {
    items.forEach((x, n) => x.classList.toggle('on', n === i));
    const at = steps[i].at, t = spot[at];
    pic.classList.toggle('devon', !first || at !== 'dev');
    win.classList.toggle('open', at === 'dir' || at === 'pick');
    dir.classList.toggle('sel', at === 'pick');
    const a = pic.getBoundingClientRect(), b = t.getBoundingClientRect();
    mouse.style.transform = `translate(${b.left - a.left + b.width / 2}px, ${b.top - a.top + b.height / 2}px)`;
    return t;
  };
  (async () => {
    for (let i = 0; box.contains(pic); i = (i + 1) % steps.length) {
      const t = show(i);
      if (still) { await wait(3500); continue; }
      await wait(1100);
      t.classList.add('hit'); mouse.classList.add('hit');
      if (steps[i].at === 'dev') pic.classList.add('devon');
      if (steps[i].at === 'dir') dir.classList.add('sel');
      await wait(500);
      t.classList.remove('hit'); mouse.classList.remove('hit');
      await wait(1100);
    }
  })();
};
