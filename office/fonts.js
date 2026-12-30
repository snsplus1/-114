/* 글꼴 고르기 (PC와 휴대폰이 함께 쓴다). 직원 코드마다 따로 이 기기에 저장한다. 출력하는 서류의 글꼴은 바뀌지 않는다.
   PC는 네이버 자동포스팅처럼 이 PC에 설치한 글꼴도 고르고, 휴대폰은 글꼴 파일을 넣어 쓴다. */
globalThis.Fonts = (() => {
  const LIST = [['', '기본 글꼴'], ['Noto Sans KR', '본고딕', 1], ['Nanum Gothic', '나눔고딕', 1], ['Gothic A1', '고딕 A1', 1], ['IBM Plex Sans KR', '플렉스 산스', 1], ['Gowun Dodum', '고운돋움'], ['Nanum Myeongjo', '나눔명조', 1], ['Gowun Batang', '고운바탕', 1], ['Jua', '주아'], ['Do Hyeon', '도현'], ['Gamja Flower', '감자꽃']];
  const WINDOWS = /^(Malgun Gothic|(New )?Gulim(Che)?|Dotum(Che)?|Batang(Che)?|Gungsuh(Che)?|맑은 고딕|굴림체?|돋움체?|바탕체?|궁서체?)$/i, SAMPLE = '전세 계약 확인 123', MAX = 20 * 1048576;
  const read = () => { try { const v = JSON.parse(localStorage.getItem('fonts')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
  const code = () => localStorage.getItem('fontWho') || '', get = () => { const v = Object.hasOwn(read(), code()) ? read()[code()] : null; return v && typeof v.f === 'string' && ['web', 'pc', 'own'].includes(v.k) ? v : { f: '', k: 'web' }; };
  const quote = f => `"${String(f).replace(/["\\]/g, '')}"`, name = v => (v.k === 'web' ? LIST.find(x => x[0] === v.f)?.[1] || '기본 글꼴' : v.f);
  const link = (id, q) => { let l = document.getElementById(id); if (!q) return l?.remove(); const href = `https://fonts.googleapis.com/css2?${q}&display=swap`; if (l?.href === href) return; l ||= document.head.appendChild(Object.assign(document.createElement('link'), { id, rel: 'stylesheet' })); l.href = href; };
  const query = x => `family=${x[0].replace(/ /g, '+')}${x[2] ? ':wght@400;700' : ''}`;

  // 내 글꼴 파일은 이 기기 안에만 둔다
  const db = () => new Promise((ok, no) => { const r = indexedDB.open('seven-font', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const store = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const r = f(d.transaction('f', mode).objectStore('f')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { d.close(); } };
  let own = null; const drop = () => { if (own) document.fonts.delete(own); own = null; };
  async function face(buf) { const x = await new FontFace('SevenOwn', buf).load(); drop(); own = x; document.fonts.add(x); }

  async function apply() {
    const v = get(), r = document.documentElement, x = v.k === 'web' && LIST.find(l => l[0] === v.f && l[0]); if (v.k !== 'own') drop();
    link('fontLink', x ? query(x) : ''); const f = v.k === 'own' ? 'SevenOwn' : v.k === 'pc' ? v.f : x ? x[0] : '';
    if (f) { r.style.setProperty('--font', `${quote(f)},"Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif`); r.dataset.font = ''; } else { r.style.removeProperty('--font'); delete r.dataset.font; }
    if (v.k === 'own' && !own) try { const b = await store('readonly', s => s.get(code())); if (b) await face(b); } catch { /* 읽지 못하면 기본 글꼴로 보인다 */ }
  }
  function set(v) { localStorage.setItem('fonts', JSON.stringify({ ...read(), [code()]: v })); return apply(); }
  function who(c) { if (c !== code()) { localStorage.setItem('fontWho', c); drop(); } apply(); }

  // 한글이 들어 있는 글꼴인지: 없는 글자는 기본 글꼴로 그려지므로, 그림이 기본 글꼴과 같으면 한글이 없는 것이다
  async function installed() {
    let l; try { l = await queryLocalFonts(); } catch { l = []; } if (!l.length) throw Error('글꼴 사용을 허용해야 목록이 나옵니다. 주소창 왼쪽의 설정 단추에서 글꼴을 허용한 뒤 다시 눌러 주세요');
    const pen = Object.assign(document.createElement('canvas'), { width: 120, height: 40 }).getContext('2d', { willReadFrequently: true }), draw = f => { pen.clearRect(0, 0, 120, 40); pen.font = `28px ${f}`; pen.fillText('한글뷁', 2, 30); return pen.getImageData(0, 0, 120, 40).data.join(); }, base = draw('"Malgun Gothic"');
    return [...new Set(l.map(x => x.family))].filter(f => WINDOWS.test(f) || draw(`${quote(f)},"Malgun Gothic"`) !== base).sort((a, b) => a.localeCompare(b, 'ko'));
  }

  // 고르는 칸. 창을 닫을 때 shut()을 부른다
  const box = () => `<fieldset class="fonts"><legend>글꼴</legend><p>지금 글꼴: <b data-now></b></p><div class="flist">${LIST.map(([f, t]) => `<label><input type="radio" name="font" value="${f}"><b>${SAMPLE}</b><span>${t}</span></label>`).join('')}</div><p class="fbtns">${location.protocol === 'chrome-extension:' && 'queryLocalFonts' in globalThis ? '<button type="button" data-pc>이 PC에 설치한 글꼴에서 고르기</button> ' : ''}<button type="button" data-file>내 글꼴 파일 넣기</button></p><input type="file" data-up accept=".ttf,.otf,.woff,.woff2" hidden><div data-mine hidden><label>글꼴 이름 찾기<input type="search" data-find></label><div class="flist" data-list></div></div><p role="status" data-say></p><p class="help">고르면 바로 바뀝니다. 직원 코드마다 따로 저장되어 다른 직원의 글꼴은 그대로입니다. 출력하는 서류의 글꼴은 바뀌지 않습니다.</p></fieldset>`;
  function wire(d) {
    const $ = s => d.querySelector(s), say = t => { $('[data-say]').textContent = t; }, show = () => { const v = get(); $('[data-now]').textContent = name(v); d.querySelectorAll('[name=font]').forEach(i => { i.checked = i.dataset.pc !== undefined ? v.k === 'pc' && v.f === i.value : v.k === 'web' && v.f === i.value; }); };
    link('fontTry', `${LIST.slice(1).map(x => `family=${x[0].replace(/ /g, '+')}`).join('&')}&text=${encodeURIComponent(SAMPLE)}`);
    const face1 = i => { i.nextElementSibling.style.fontFamily = i.value ? `${quote(i.value)},sans-serif` : 'sans-serif'; }, hook = i => { face1(i); i.onchange = async e => { e.stopPropagation(); await set({ f: i.value, k: i.dataset.pc !== undefined ? 'pc' : 'web' }); show(); say(`글꼴을 바꿨습니다: ${name(get())}`); }; };
    d.querySelectorAll('[name=font]').forEach(hook); show();
    const pc = $('[data-pc]'), file = $('[data-file]');
    if (pc) pc.onclick = async () => {
      pc.disabled = true; say('글꼴을 읽는 중입니다.'); let l; try { l = await installed(); say(`한글 글꼴 ${l.length}개를 찾았습니다.`); } catch (e) { pc.disabled = false; return say(e.message + '.'); }
      pc.hidden = true; $('[data-mine]').hidden = false; const put = () => { const q = $('[data-find]').value.trim().toLowerCase(); $('[data-list]').replaceChildren(...l.filter(f => f.toLowerCase().includes(q)).map(f => { const b = document.createElement('label'), i = Object.assign(document.createElement('input'), { type: 'radio', name: 'font', value: f }), t = document.createElement('b'), n = document.createElement('span'); i.dataset.pc = ''; t.textContent = SAMPLE; n.textContent = f; b.append(i, t, n); hook(i); return b; })); show(); };
      $('[data-find]').oninput = e => { e.stopPropagation(); put(); }; put();
    };
    if (file) { const up = $('[data-up]'); file.onclick = () => up.click(); up.onchange = async e => {
      e.stopPropagation(); const f = up.files[0]; up.value = ''; if (!f) return; if (f.size > MAX) return say('20MB보다 작은 글꼴 파일을 넣어 주세요.');
      try { const b = await f.arrayBuffer(); await face(b); await store('readwrite', s => s.put(b, code())); await set({ f: f.name.replace(/\.\w+$/, '').slice(0, 60), k: 'own' }); show(); say(`글꼴을 바꿨습니다: ${name(get())}`); } catch { say('글꼴로 쓸 수 없는 파일입니다. ttf, otf, woff 파일을 넣어 주세요.'); apply(); }
    }; }
  }
  const shut = () => link('fontTry', '');
  apply(); addEventListener('storage', e => { if (e.key === 'fonts' || e.key === 'fontWho') apply(); });
  return { LIST, get, set, who, box, wire, shut };
})();
