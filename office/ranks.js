/* 순위체크 결과 보기 (PC와 휴대폰이 함께 쓴다). 결과는 직원마다 마지막 것 하나를 서버에 둔다.
   관리자는 모두 보고, 직원은 자기 결과와 관리자가 공유를 켰을 때 다른 직원의 결과를 본다. */
globalThis.Ranks = (() => {
  const won = n => Number(n || 0).toLocaleString('ko-KR'), HOW = [['mine', '내 매물 순위'], ['gap', '등록하면 좋은 매물'], ['all', '읽은 매물 전체']];
  const mine = r => r.rank !== '없음', no = r => (r.rank === '단독' ? 0 : /^(\d+)등$/.test(r.rank) ? parseInt(r.rank, 10) : 999);
  const pick = (rows, how, q = '') => { const t = q.trim().toLowerCase(), l = rows.filter(r => (how === 'mine' ? mine(r) : how === 'gap' ? r.gap && !mine(r) : true) && (!t || [r.address, r.road, r.building, r.name, r.dong, r.type, r.trade, r.names, r.no].join(' ').toLowerCase().includes(t))); return how === 'mine' ? l.sort((a, b) => no(b) % 999 - no(a) % 999) : how === 'gap' ? l.sort((a, b) => b.brokers - a.brokers) : l; };
  const sum = rows => { const l = rows.filter(mine), n = f => l.filter(r => f(no(r))).length; return { all: rows.length, mine: l.length, top: n(x => x <= 1), mid: n(x => x > 1 && x <= 3), low: n(x => x > 3 && x < 999), gap: rows.filter(r => r.gap && !mine(r)).length }; };
  /* o: me { code, admin, rankSee, rankShare }, call(할 일, 자료), local() 서버를 쓰지 않을 때 이 PC의 결과, esc, head 위쪽에 둘 단추, say(글) */
  async function open(el, o) {
    const { esc, me } = o, time = t => new Date(t).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' });
    el.innerHTML = `<div class="rkhead"><h2>순위체크</h2>${o.head || ''}</div><div class="rkbox"></div>`; const box = el.querySelector('.rkbox'), put = h => { if (box.isConnected) box.innerHTML = h; };
    if (me.rankSee === false) return put('<p class="empty">관리자가 순위체크 결과 보기를 꺼 둔 직원 코드입니다.</p>');
    put('<p>불러오는 중입니다.</p>'); const r = o.local ? { list: [], ...await o.local() } : await o.call('rankList'); if (!box.isConnected) return; if (r.error) return put(`<p class="empty">${esc(r.error)}.</p>`);
    const l = r.list, share = me.admin && !o.local ? `<label class="rkshare"><input type="checkbox" data-share${r.share ? ' checked' : ''}><span>순위체크 결과를 직원과 공유</span></label><p class="help">켜면 ‘결과 보기’ 권한이 있는 직원이 서로의 마지막 결과를 봅니다. 끄면 직원은 자기 결과만, 관리자는 모두 봅니다.</p>` : '';
    if (!l.length) put(`${share}<p class="empty">${esc(o.none || '아직 순위체크 결과가 없습니다. PC에서 순위체크를 하면 여기에 나옵니다.')}</p>`);
    else put(`${share}<div class="rkbar"><label>누구 결과<select data-who>${l.map(x => `<option value="${esc(x.code)}"${x.code === me.code ? ' selected' : ''}>${esc(x.name)} · ${time(x.at)}</option>`).join('')}</select></label><label>볼 매물<select data-how>${HOW.map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></label><label>찾기<input type="search" data-q placeholder="주소, 건물 이름, 업체"></label></div><div class="rkbody" role="region" aria-label="순위체크 결과"></div>`);
    const s = box.querySelector('[data-share]'); if (s) s.onchange = async () => { s.disabled = true; const a = await o.call('rankShare', { on: s.checked }); s.disabled = false; if (a.error) { s.checked = !s.checked; return o.say(a.error + '.'); } o.say(s.checked ? '순위체크 결과를 직원과 공유합니다.' : '공유를 껐습니다. 직원은 자기 결과만 봅니다.'); };
    if (!l.length) return; const $ = q => box.querySelector(q), body = $('.rkbody'); let cur = null, many = 100, turn = 0;
    const draw = () => {
      const how = $('[data-how]').value, rows = pick(cur.rows, how, $('[data-q]').value), c = sum(cur.rows);
      body.innerHTML = `<p class="rkwhere">${esc(cur.where)}에서 매물 ${won(c.all)}건을 읽었습니다.</p><dl class="rksum">${[['내 매물', c.mine], ['1등·단독', c.top], ['2~3등', c.mid], ['4등 아래', c.low], ['등록 추천', c.gap]].map(([t, n]) => `<div><dt>${t}</dt><dd>${won(n)}</dd></div>`).join('')}</dl>${rows.length ? `<ul class="rklist">${rows.slice(0, many).map(x => `<li><b class="rkno"${mine(x) ? (no(x) <= 1 ? ' data-top' : '') : ' data-none'}>${mine(x) ? esc(x.rank) : '없음'}</b><div><b>${esc([x.name, x.dong].filter(Boolean).join(' ') || x.building || x.address)}</b><span>${esc([x.trade, x.price].filter(Boolean).join(' '))}</span><small>${esc([x.type, x.floor, x.py && `${x.py}평`, x.address].filter(Boolean).join(' · '))}</small><small>올린 업체 ${won(x.brokers)}곳${x.names ? ` · 다른 업체: ${esc(x.names)}` : ''}</small></div></li>`).join('')}</ul>${rows.length > many ? '<p><button type="button" data-more>더 보기</button></p>' : ''}` : `<p class="empty">${how === 'gap' && cur.old ? '예전 버전에서 읽은 결과에는 추천 표시가 없습니다. 순위체크를 다시 하면 나옵니다.' : '조건에 맞는 매물이 없습니다.'}</p>`}`;
      const m = $('[data-more]'); if (m) m.onclick = () => { many += 100; draw(); };
    };
    const load = async () => { const my = ++turn, code = $('[data-who]').value; body.innerHTML = '<p>불러오는 중입니다.</p>'; const a = o.local ? { row: l[0] } : await o.call('rankGet', { code }); if (my !== turn || !body.isConnected) return; if (a.error) { body.innerHTML = `<p class="empty">${esc(a.error)}.</p>`; return; } cur = { ...a.row, rows: a.row.rows || [] }; many = 100; draw(); };
    $('[data-who]').onchange = load; $('[data-how]').onchange = () => { many = 100; draw(); }; $('[data-q]').oninput = () => { if (cur) { many = 100; draw(); } }; await load();
  }
  return { open, pick, sum };
})();
