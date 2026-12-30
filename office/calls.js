/* 통화관리 계산. PC 화면(calls-ui.js), 아이콘 숫자(background.js), 휴대폰 화면(server/mobile.html.txt)이 같이 쓴다.
   고객과 통화는 전화번호로 잇는다. 고객이 있으면 다음 연락일은 고객관리에만 두고, 없으면 통화에 둔다.
   담당자는 staff(직원 코드)와 who(이름)에 적는다. 바뀐 일은 log_로 시작하는 칸에 하나씩 남겨, 두 사람이 함께 적어도 서로 지우지 않는다. */
globalThis.Calls = (() => {
  const DIRS = ['받은 전화', '건 전화', '부재중 전화', '안 받음'], REACHED = DIRS.slice(0, 2), IN = [DIRS[0], DIRS[2]], MISSED = DIRS[2];
  const SOURCES = ['블로그', '유튜브', '인스타', '스레드', '네이버부동산', '소개', '간판', '기존 고객', '기타'];
  const REST = ['타사계약', '보류']; // 이 등급의 고객은 다음 연락일이 지나도 알리지 않는다
  const norm = p => { const d = String(p || '').replace(/\D/g, ''); return /^82\d{8,}$/.test(d) ? '0' + d.slice(2).replace(/^0/, '') : d; };
  const pretty = p => {
    const d = norm(p), m = d.match(/^(02)(\d{3,4})(\d{4})$/) || d.match(/^(050\d)(\d{3,4})(\d{4})$/) || d.match(/^(0\d{2})(\d{3,4})(\d{4})$/) || d.match(/^(1\d{3})(\d{4})$/);
    return m ? m.slice(1).join('-') : String(p || '').trim();
  };
  const key = c => c.anon || norm(c.phone) || 'id:' + c.id;
  const stamp = c => `${c.day} ${c.time || '00:00'}`;
  const add = (day, n) => { const d = new Date(day + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toLocaleDateString('sv'); };
  const client = (clients, phone) => (norm(phone) ? clients.find(c => norm(c.phone) === norm(phone)) : undefined);
  const missed = c => c.dir === MISSED && !c.next;
  const isDue = (c, day) => !c.done && (missed(c) || (!!c.next && c.next <= day));

  // ---------- 바뀐 기록과 담당자 ----------
  const LOG = /^log_\w+$/, key1 = at => at.toString(36) + [...crypto.getRandomValues(new Uint8Array(4))].map(b => (b % 36).toString(36)).join('');
  const log = (o, by, text) => { const at = Date.now(); o['log_' + key1(at)] = { at, by, text: String(text).slice(0, 500) }; return o; };
  const logs = o => Object.entries(o).filter(([k, v]) => LOG.test(k) && v?.at).map(([, v]) => v).sort((a, b) => b.at - a.at);
  const mine = (o, me) => !me || !o.staff || o.staff === me; // 담당자를 적기 전의 기록은 모두에게 보인다
  // 고친 칸의 이름을 기록으로 남긴다. fields: [[칸, 이름]]
  const noted = (was, o, fields, by) => { const l = fields.filter(([k]) => String(was[k] ?? '') !== String(o[k] ?? '')).map(([k, t]) => (['state', 'dir', 'next', 'kind'].includes(k) ? `${t} ${was[k] || '없음'} → ${o[k] || '없음'}` : t)); return l.length ? log(o, by, `수정: ${l.join(', ')}`) : o; };
  /* 담당자를 넘긴다. x는 통화나 고객이고, 같은 사람의 고객 정보와 아직 끝나지 않은 통화도 함께 넘어간다.
     next를 주면 받는 사람의 ‘오늘 할 전화’에 그날 나온다. 고객 정보가 바뀌면 true */
  function hand(calls, clients, x, to, by, why = '', next = '') {
    const k = norm(x.phone), who = clients.includes(x) ? x : client(clients, x.phone), call = calls.includes(x) ? x : null, all = new Set([x, ...(who ? [who] : []), ...(k ? calls.filter(c => norm(c.phone) === k && !c.done && (c.next || c.dir === MISSED)) : [])]);
    for (const o of all) if (o.staff !== to.code) { log(o, by, `담당 이관: ${o.who || o.by || '없음'} → ${to.name}${why ? ` (${why})` : ''}`); o.staff = to.code; o.who = to.name; }
    if (next) { if (who) { who.next = next; if (call) call.done = true; } else if (call) { call.next = next; call.done = false; } }
    return !!who;
  }

  // 새 통화를 넣는다. 통화가 됐으면 그 사람에게 걸려 있던 할 일을 끝낸다. 고객 정보가 바뀌면 true
  function record(calls, clients, c) {
    const k = key(c), who = client(clients, c.phone), old = who?.next || '', reached = REACHED.includes(c.dir);
    if (reached || c.next) for (const x of calls) if (key(x) === k && stamp(x) <= stamp(c) && (c.next || !x.next || x.next <= c.day)) x.done = true;
    if (who) { if (c.next) { if (!who.staff || !c.staff || who.staff === c.staff) { who.next = c.next; c.done = true; } } else if (reached && old && old <= c.day) who.next = ''; }
    calls.unshift(c);
    return (who?.next || '') !== old;
  }
  // 고친 통화에 맞춰 할 일을 다시 정한다
  function revise(clients, was, c) {
    const who = client(clients, c.phone), old = who?.next || '';
    if ((c.next || '') !== (was.next || '')) { if (who) { if (c.next) who.next = c.next; else if (old === was.next) who.next = ''; } c.done = !!who && !!c.next; } else if (c.dir !== was.dir && missed(c)) c.done = false;
    return (who?.next || '') !== old;
  }
  // 오늘 할 전화. 한 사람은 한 줄: 부재중, 오늘, 날짜가 지난 순서
  // me를 주면 그 직원이 맡은 것만
  function due(calls, clients, day, me = '') {
    const out = new Map(), put = x => { const o = out.get(x.key); if (!o || x.rank < o.rank || (x.rank === o.rank && x.when > o.when)) out.set(x.key, x); };
    for (const c of calls) if (isDue(c, day) && mine(c, me)) { const who = client(clients, c.phone); put({ key: key(c), rank: missed(c) ? 0 : c.next === day ? 1 : 2, when: missed(c) ? stamp(c) : c.next, name: who?.name || c.name || '', phone: c.phone || '', memo: c.memo || who?.memo || '', who: c.who || '' }); }
    for (const c of clients) if (c.next && c.next <= day && !REST.includes(c.state) && mine(c, me)) put({ key: norm(c.phone) || 'c:' + c.id, rank: c.next === day ? 1 : 2, when: c.next, name: c.name, phone: c.phone || '', memo: calls.find(x => norm(x.phone) && norm(x.phone) === norm(c.phone) && x.memo)?.memo || c.memo || '', who: c.who || '' });
    return [...out.values()].sort((a, b) => a.rank - b.rank || (a.rank ? a.when.localeCompare(b.when) : b.when.localeCompare(a.when)));
  }
  // 할 일을 다른 날로 미룬다. next가 비어 있으면 목록에서 뺀다
  function move(calls, clients, k, next, day, me = '') {
    const whos = clients.filter(c => mine(c, me) && (norm(c.phone) || 'c:' + c.id) === k && (next || (c.next && c.next <= day)));
    for (const c of whos) c.next = next;
    for (const c of calls) if (key(c) === k && isDue(c, day) && mine(c, me)) { if (next && !whos.length) c.next = next; else c.done = true; }
    return !!whos.length;
  }
  // 고객을 지울 때: 누구인지 알 수 있는 내용은 지우고 통계에 쓰는 날짜와 경로만 남긴다
  function scrub(calls, phone, anon) {
    const k = norm(phone); if (!k) return calls;
    return calls.map(c => (norm(c.phone) === k ? { id: c.id, day: c.day, time: c.time, dir: c.dir, src: c.src, by: c.by, ...(c.at ? { at: c.at } : {}), anon, done: true } : c));
  }
  // 걸려 온 전화를 사람 수로 센다. 경로는 그 사람이 처음 말한 것을 쓴다
  function stats(calls, clients, from, to) {
    const src = new Map(), rows = new Map(), seen = new Set(); let lost = 0, back = 0;
    for (const c of [...calls].sort((a, b) => stamp(a).localeCompare(stamp(b)))) if (c.src && !src.has(key(c))) src.set(key(c), c.src);
    for (const c of calls) {
      if (c.day < from || c.day > to || !IN.includes(c.dir)) continue;
      const k = key(c);
      if (c.dir === MISSED) { lost++; if (calls.some(x => key(x) === k && REACHED.includes(x.dir) && stamp(x) >= stamp(c))) back++; }
      if (seen.has(k)) continue; seen.add(k);
      const s = src.get(k) || '확인 안 함', r = rows.get(s) || { src: s, people: 0, visit: 0, deal: 0 }, st = client(clients, c.phone)?.state;
      r.people++; if (st === '답사') r.visit++; if (st === '계약완료') r.deal++; rows.set(s, r);
    }
    return { rows: [...rows.values()].sort((a, b) => b.people - a.people), people: seen.size, lost, back };
  }
  // 이번 주는 월요일부터
  function span(name, day) {
    const mon = add(day, -((new Date(day + 'T12:00:00').getDay() + 6) % 7));
    return name === '지난주' ? [add(mon, -7), add(mon, -1)] : name === '최근 30일' ? [add(day, -29), day] : [mon, day];
  }
  return { log, logs, noted, mine, hand, DIRS, SOURCES, SPANS: ['이번 주', '지난주', '최근 30일'], norm, pretty, key, stamp, add, client, record, revise, due, move, scrub, stats, span };
})();
