// 데모: 네이버, 카카오, 서버에 연결하지 않고 지어낸 자료로 진짜 화면과 계산을 움직인다. 새로고침하면 처음으로 돌아간다
globalThis.ENV = (() => {
  const B = PLACE_DEMO, subs = [], copy = v => structuredClone(v), wait = ms => new Promise(r => setTimeout(r, ms)), z = n => String(n).padStart(2, '0');
  const mem = () => { const m = {}; return { m, get: async k => copy(k == null ? m : Object.fromEntries([].concat(k).filter(n => n in m).map(n => [n, m[n]]))), set: async o => { Object.assign(m, copy(o)); subs.forEach(f => f()); }, remove: async k => { for (const n of [].concat(k)) delete m[n]; subs.forEach(f => f()); } }; };
  const box = mem(), ses = mem(), ago = n => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
  const code = s => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7), OTHER = ['가람', '나루', '다온', '라온', '마루', '바다', '산들', '아라', '자람', '채움', '큰솔', '하늘', '한빛', '은결', '새봄', '늘푸른', '도담', '미르', '보람', '예솔', '푸름', '해솔', '다솜', '온새'];
  const now = w => B.now[w] ?? 4 + code(w) % 19, vol = w => B.vol[w] || [10 + code(w) % 90, 60 + code(w) % 700];
  const list = w => { const at = now(w), names = OTHER.map((n, i) => ({ id: String(9000000 + i), name: `${n}공인(예시)`, category: '중개업', visitor: 12 + code(n + w) % 260, blog: 8 + code(w + n) % 190 })), k = code(w) % names.length, l = [...names.slice(k), ...names.slice(0, k)]; l.splice(at - 1, 0, { id: B.detail.id, name: B.detail.name, category: '중개업', visitor: B.detail.visitor, blog: B.detail.blog }); return l.map((x, i) => ({ ...x, rank: i + 1 })); };
  // 지난 20일: 조금씩 오르내리다가 오늘 순위에 이른다
  const h = {}; for (let i = 19; i >= 0; i--) if (i !== 6) h[ago(i)] = { at: '09:02', v: B.detail.visitor - Math.round(i * 1.4), b: B.detail.blog - Math.round(i * .8), s: B.detail.score, r: Object.fromEntries(B.words.map((w, k) => { const r = i ? now(w) + Math.round(i * (.3 + k * .18)) + (i * (k + 2)) % 3 : now(w); return [w, [r > 25 ? null : r, 25]]; })), q: Object.fromEntries(B.words.map(w => [w, vol(w)])) };
  Object.assign(box.m, { places: [{ id: 'demo', placeId: B.detail.id, name: B.detail.name, category: B.detail.category, address: B.detail.address, photo: '', words: B.words }], 'h:demo': h, 'd:demo': B.detail, 't:demo': Object.fromEntries(B.words.map(w => [w, { at: `${ago(0)} 09:02`, items: list(w) }])), 'm:demo': { blog: 'https://blog.naver.com/example', clips: [{ url: 'https://clip.naver.com/', title: '예시숲아파트 둘러보기', day: ago(3) }, { url: 'https://clip.naver.com/', title: '예시역에서 사무소 오는 길', day: ago(11) }] }, talk: { token: 'demo', nick: '예시대표' }, set: { on: false }, server: 'https://demo.invalid' });
  const NO = '데모에서는 카카오톡을 보내지 않습니다. 실제 프로그램에서는 나의 카톡으로 갑니다.';
  const api = async (name, d) => {
    await wait(250);
    if (name === 'volume') return { q: Object.fromEntries(d.words.map(w => [w, vol(w)])) };
    if (name === 'related') { const has = new Set(d.words.map(w => w.replace(/\s/g, ''))); return { ads: true, tags: d.detail.tags?.length || 0, start: d.detail.tags?.length ? d.detail.tags : B.words, list: B.more.filter(x => !has.has(x.word.replace(/\s/g, ''))) }; }
    if (name === 'study') { const k = B.keys.map(c => (d.checks[c]?.ok ? 1 : 0)).join(''), s = JSON.stringify({ ...B.study, ...B.by[k] }); const r = JSON.parse(s.replaceAll(B.detail.name, JSON.stringify(d.detail?.name || B.detail.name).slice(1, -1))); if (!d.blog) r.blog = null; return r; }
    return { error: NO };
  };
  const look = async (url, kind, word) => {
    await wait(700); if (kind === 'list') return { kind, query: word, items: list(word) };
    const id = /(\d{5,15})/.exec(url)?.[1], o = id && id !== B.detail.id && OTHER[id - 9000000]; return { kind, detail: o ? { ...B.detail, id, name: `${o}공인(예시)`, visitor: 12 + code(o) % 260, blog: 8 + code(o) % 190 } : B.detail };
  };
  return { demo: true, app: '데모', title: '지도 상위노출', tag: 'pd_', box, ses, api, look, gap: [350, 650], changed: f => subs.push(f), version: '데모', ask: async m => { if (m.type === 'talk') return { error: '데모에서는 카카오톡을 연결하지 않습니다.' }; return ENV.run(m); },
    usage: async () => ({ email: '예시 사용자', blocked: false }), backup: '<section><h3>데모</h3><p>지어낸 자료입니다. 바꾼 내용은 저장하지 않으며 새로고침하면 처음으로 돌아갑니다.</p></section>' };
})();
globalThis.Backup = { auto() {} };
document.addEventListener('click', e => { const a = e.target.closest?.('a[target=_blank]'); if (a) { e.preventDefault(); toast('데모에서는 다른 화면을 열지 않습니다.'); } }, true);
if (!globalThis.chrome?.runtime?.id) document.querySelector('#live').remove(); // 홈페이지 데모에는 돌아갈 진짜 화면이 없다
