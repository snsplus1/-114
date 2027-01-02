/* 가져오기.py가 만든 파일입니다. 직접 고치지 마세요. */
// 네이버 부동산 화면(ISOLATED): 화면이 받은 매물을 분석 화면으로 넘기고, 목록을 끝까지 내린다.
(() => {
  if (window.top !== window || window.__nrankRead) return;
  window.__nrankRead = true;
  let queue = [], notes = [], timer = 0, fresh = 0, auto = false, running = false, note, got = 0, rested = 0, rest = null;
  // 진행 상황은 순위체크 패널 맨 위에 보여준다. 네이버 화면에는 패널이 닫혔을 때만 알린다.
  const say = text => chrome.runtime.sendMessage({ type: 'RANK_SAY', text, running }).catch(() => {});
  function closed(on) {
    if (on && !note) {
      note = document.createElement('div');
      note.attachShadow({ mode: 'closed' }).innerHTML = '<div role="status" style="padding:12px 16px;border-radius:8px;background:#14181f;color:#fff;font:15px/1.5 Malgun Gothic,sans-serif">순위체크 패널이 닫혔습니다. 확장 아이콘을 눌러 다시 열어 주세요.</div>';
      note.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:2147483647;max-width:92vw'; document.documentElement.append(note);
    }
    if (!on && note) { note.remove(); note = null; }
  }
  async function send() {
    timer = 0;
    const batches = queue, log = notes; queue = []; notes = [];
    try {
      const r = await chrome.runtime.sendMessage({ type: 'RANK_DATA', batches, log, page: location.host + location.pathname });
      if (!r) throw 0;
      closed(false);
      rest = r.rest || rest; got += batches.reduce((n, b) => n + b.groups.reduce((k, g) => k + g.members.length, 0), 0);
      if (r.stopped) return;
      if (r.groups) say(`매물 ${r.articles}건, 묶음 ${r.groups}개를 읽었습니다.${r.open ? ` 펼치지 않은 묶음이 ${r.open}개 있습니다.` : ''}`);
      else if (r.complex && !r.list) say('지금은 단지 목록입니다. ‘매물’ 목록으로 바꾸거나 단지를 눌러 매물을 여세요.');
      if (r.groups && r.list && !auto) scroll(); // 매물 목록이 열리면 저절로 시작한다
    } catch { queue = batches.concat(queue); notes = log.concat(notes).slice(-60); closed(true); }
  }
  window.addEventListener('message', e => {
    if (e.source !== window || e.data?.__nrank !== true) return;
    take(e.data.url, e.data.data);
  });
  function take(url, data) {
    const b = RankCore.extract(url, data);
    notes.push(RankCore.note(url, data, b));
    if (b.groups.length) fresh = Date.now();
    if (b.groups.length || Object.keys(b.realtors).length) queue.push(b);
    timer ||= setTimeout(send, 500);
  }
  // 네이버가 첫 화면에 미리 담아 보낸 매물. 따로 요청하지 않으므로 hook.js로는 잡히지 않는다.
  function embedded() {
    let flight = '';
    for (const s of document.querySelectorAll('script:not([src])')) {
      const t = s.textContent || '';
      if (s.id === '__NEXT_DATA__') try { take('embedded/next-data', JSON.parse(t)); } catch { /* 형식이 다름 */ }
      const m = t.match(/__next_f\.push\((\[[\s\S]*\])\)\s*;?\s*$/);
      if (m) try { const a = JSON.parse(m[1]); if (a[0] === 1 && typeof a[1] === 'string') flight += a[1]; } catch { /* 형식이 다름 */ }
    }
    for (const q of RankCore.queries(flight)) take('embedded/' + JSON.stringify(q.queryKey ?? ''), q.state?.data);
    timer ||= setTimeout(send, 0); // 읽은 것이 없어도 연결됐음을 알린다
  }
  window.postMessage({ __nrankReplay: true }, '*');
  const boxes = () => [...document.querySelectorAll('div,ul,section,main')].filter(e => e.clientHeight > 150 && e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY));
  // 정한 개수마다 최소~최대 초 사이에서 아무 만큼 쉰다. ‘멈추기’를 누르면 바로 끝난다
  async function breath(what, on = () => true) {
    const s = rest.min + Math.random() * (rest.max - rest.min); if (s > 0) say(`${what} ${Math.round(s * 10) / 10}초 쉽니다.`);
    for (const end = Date.now() + s * 1000; Date.now() < end && on();) await new Promise(r => setTimeout(r, Math.min(200, end - Date.now())));
  }
  // 새 매물이 더 오지 않을 때까지 내린 뒤 읽기를 마친다. 사용자가 멈추면 마치지 않는다.
  async function scroll() {
    if (running) { running = false; return; }
    running = auto = true; say('목록을 끝까지 내리는 중입니다.');
    let last = '', same = 0, done = false;
    for (let i = 0; i < 200 && running && !done; i++) {
      if (rest && got - rested >= rest.every) { rested = got; await breath(`매물 ${got}건을 받아`, () => running); if (!running) break; }
      const list = boxes();
      list.forEach(e => { e.scrollTop = e.scrollHeight; });
      const now = list.map(e => e.scrollHeight).join();
      same = now === last ? same + 1 : 0; last = now;
      await new Promise(r => setTimeout(r, 1300)); // 사람이 내리는 속도로 천천히
      done = same >= 4 && Date.now() - fresh > 5000;
    }
    const stopped = !running;
    running = false;
    if (stopped) return say('멈췄습니다. 이어서 읽으려면 ‘목록 끝까지 내리기’를, 끝내려면 ‘읽기 마치기’를 누르세요.');
    if (!done) return say('매물이 많아 잠시 멈췄습니다. 이어서 읽으려면 ‘목록 끝까지 내리기’를 누르세요.');
    if (timer) { clearTimeout(timer); await send(); }
    const r = await chrome.runtime.sendMessage({ type: 'RANK_DONE' }).catch(() => null);
    closed(!r);
  }
  // 좌표를 지번으로: geo_main.js(페이지 쪽)에 하나씩 묻고 답을 기다린다
  const asks = {};
  window.addEventListener('message', e => { if (e.source === window && e.data?.__nrankGeoRes) asks[e.data.reqId]?.(e.data.result); });
  let seq = 0;
  const reverse = (x, y) => new Promise(done => {
    const reqId = `r${++seq}`, end = v => { clearTimeout(t); delete asks[reqId]; done(v || { error: '답이 없음' }); }, t = setTimeout(end, 9000);
    asks[reqId] = end; window.postMessage({ __nrankGeo: true, reqId, x, y }, '*');
  });
  async function geocode(coords, pace) {
    rest = pace || rest;
    let geo = {}, bad = 0, error = '';
    for (let i = 0; i < coords.length && bad < 5; i++) {
      const c = coords[i], g = await reverse(c.x, c.y);
      if (g.bun) { bad = 0; geo[c.key] = { si: g.si, gu: g.gu, dong: g.dong, jibun: (g.mountain ? '산 ' : '') + g.bun + (g.ji ? '-' + g.ji : ''), road: g.road || '', building: g.building || '' }; } else { bad++; error = g.error; }
      if (i % 10 === 9 || i === coords.length - 1 || bad === 5) { await chrome.runtime.sendMessage({ type: 'RANK_GEO_RES', geo, done: i + 1, all: coords.length }).catch(() => {}); geo = {}; }
      await new Promise(r => setTimeout(r, 100));
      if (rest && (i + 1) % rest.every === 0 && i < coords.length - 1) await breath(`주소 ${i + 1}곳을 확인해`);
    }
    return { ok: true, error };
  }
  chrome.runtime.onMessage?.addListener((m, sender, reply) => { if (m?.type === 'RANK_SCROLL') { scroll(); reply({ ok: true }); } if (m?.type === 'RANK_GEO') { geocode(m.coords, m.rest).then(reply); return true; } });
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', embedded); else embedded();
})();
