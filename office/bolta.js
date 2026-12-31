/* 볼타로 현금영수증과 세금계산서 발행(관리자). 인증키는 서버에만 있고, 발행한 기록은 거래의 bills에 남긴다.
   bills: [{ ref: 관리번호, kind: 'cash' | 'tax', at, amt, to: 받는 사람(번호는 끝 4자리만), key, s: 상태, no: 승인번호, why, test, c: 취소 관리번호 }]
   보내기 전에 먼저 적어 두어, 답을 받지 못해도 관리번호로 확인할 수 있다. 같은 것을 다시 보내지 않는다 */
globalThis.Bolta = (() => {
  const T = { cash: '현금영수증', tax: '세금계산서' }, ST = { SENT: '확인 필요', PENDING: '접수됨', REQUEST_SUCCESS: '국세청 확인 중', ISSUED: '발행 완료', CANCELING: '취소 확인 중', CANCELED: '취소됨', EXTERNALLY_CANCELED: '볼타 밖에서 취소됨', REQUEST_FAILURE: '발행 실패', ISSUE_FAILED: '발행 실패', CANCEL_FAILED: '취소 실패', NONE: '발행되지 않음' };
  const DEAD = ['CANCELED', 'EXTERNALLY_CANCELED', 'REQUEST_FAILURE', 'ISSUE_FAILED', 'NONE'], label = b => ST[b.s] || '처리 중', won = v => `${Number(v).toLocaleString('ko-KR')}원`, dig = v => String(v || '').replace(/\D/g, ''), num = v => Number(dig(v)) || 0;
  const note = d => (d.bills || []).slice(-2).map(b => `<small class="${DEAD.includes(b.s) ? 'off' : ''}">${T[b.kind]} ${label(b)}${b.test ? ' (시험)' : ''}</small>`).join('');
  // 사업자등록번호가 맞는 번호인지
  const bizNo = v => { const s = dig(v), k = [1, 3, 7, 1, 3, 7, 1, 3, 5]; if (s.length !== 10) return false; const a = k.reduce((q, x, i) => q + x * s[i], 0) + Math.floor(5 * s[8] / 10); return (10 - a % 10) % 10 === +s[9]; };
  const ready = () => Gate.LIVE && Gate.me?.hosted && Gate.me.biz !== undefined, old = () => say(Gate.LIVE ? '관리자 서버가 아직 새 버전이 아니거나 연결되어 있지 않습니다.' : '데모에서는 발행할 수 없습니다.');
  const fail = r => (say(r.error + '.'), false);

  async function setup() {
    if (!ready()) return old(); const r = await Gate.call('boltaGet'); if (r.error) return fail(r); const f = r.from || { name: DB.shop.name, ceo: DB.shop.owner, tel: DB.shop.tel, addr: DB.shop.addr }, i = (n, t, more = '') => `<label>${t}<input name="${n}" value="${esc(f[n] || '')}" autocomplete="off" ${more}></label>`;
    const done = await Gate.form(`<h2>볼타 설정</h2><p>${r.set ? `인증키가 저장되어 있습니다. <b>${r.test ? '시험용 키라 국세청에 올라가지 않습니다.' : '실제 발행용 키입니다.'}</b>` : '볼타에 가입하고 공동인증서를 등록한 뒤, 볼타 개발자센터의 ‘API 인증키’에서 받은 키를 넣어 주세요.'}</p><p><a href="https://developers.bolta.io" target="_blank" rel="noopener noreferrer">볼타 개발자센터 열기</a></p><label>API 인증키${r.set ? ' (바꿀 때만)' : ''}<input name="key" type="password" autocomplete="off" placeholder="test_ 또는 live_로 시작" ${r.set ? '' : 'required'}></label><p class="help">처음에는 시험용 키(test_)로 한 번 발행해 보고 실제 키(live_)로 바꾸세요. 키는 암호화되어 서버에만 저장되고 다시 보이지 않습니다.</p><h3>발행하는 우리 사업자</h3><div class="grid duo">${i('no', '사업자등록번호', 'inputmode="numeric" required')}${i('name', '상호', 'required')}${i('ceo', '대표자', 'required')}${i('tel', '전화번호 (02-123-4567)', 'required')}${i('email', '이메일', 'type="email" required')}${i('addr', '사업장 주소', 'required')}</div>${r.set ? '<label class="inline"><input type="checkbox" name="off"> 저장한 키 지우기</label>' : ''}`, async v => { if (document.querySelector('dialog.gate [name=off]')?.checked) return Gate.call('boltaOff'); if (!bizNo(v('no'))) return { error: '사업자등록번호를 확인해 주세요' }; return Gate.call('boltaSet', Object.fromEntries(['key', 'no', 'name', 'ceo', 'tel', 'email', 'addr'].map(k => [k, v(k).trim()]))); }, true);
    if (done) say('볼타 설정을 저장했습니다.');
  }

  // 한 건의 상태를 볼타에 물어 고쳐 적는다
  async function ask(b) {
    const back = b.c && b.s !== 'CANCELED', r = await Gate.call('boltaState', { kind: b.kind, ref: back ? b.c : b.ref, ikey: b.key || '' }); if (r.error) return fail(r);
    // 방금 보낸 것은 볼타에 늦게 나타날 수 있다. 없다고 적으면 두 번 발행하게 된다
    if (r.state === 'NONE' && (back || b.key || Date.now() - b.at < 6e5)) { say('볼타에서 아직 확인되지 않습니다. 다시 발행하지 말고 10분쯤 뒤에 상태를 다시 확인해 주세요.'); return true; }
    if (back) { if (r.state === 'CANCELED') b.s = 'CANCELED'; else if (['CANCEL_FAILED', 'REQUEST_FAILURE'].includes(r.state)) { b.s = 'ISSUED'; delete b.c; b.why = r.why || '취소하지 못했습니다'; } }
    else { b.s = r.state; b.key ||= r.key; if (r.no) b.no = r.no; b.why = r.why || ''; }
    say(`${T[b.kind]}: ${label(b)}${b.no ? `, 승인번호 ${b.no}` : ''}${b.why ? `. ${b.why}` : ''}`); return true;
  }
  async function cancel(b) {
    if (!b.key) return fail({ error: '먼저 상태를 확인해 주세요' });
    if (!await Gate.form(`<h2>현금영수증을 취소할까요?</h2><p>${won(b.amt)} · ${esc(b.to)}</p><p>국세청에 취소로 올라가고 되돌릴 수 없습니다.</p>`, async () => ({ ok: true }), true)) return false;
    b.c = `sv-${Gate.id()}`; const was = b.s; b.s = 'CANCELING'; await persist('books'); const r = await Gate.call('boltaCancel', { ref: b.c, kind: 'cash', ikey: b.key });
    if (r.error && !/^관리자 서버에 연결/.test(r.error)) { b.s = was; delete b.c; fail(r); return true; } say('취소를 요청했습니다. 잠시 뒤 상태를 확인해 주세요.'); return true;
  }

  async function open(d) {
    if (!ready()) { old(); return false; }
    const l = d.bills || []; if (l.length) {
      const pick = await Gate.form(`<h2>발행 내역</h2><p>${esc(d.addr || '')}</p>${l.map(b => `<p><b>${T[b.kind]} ${label(b)}</b>${b.test ? ' (시험)' : ''}<br>${new Date(b.at).toLocaleString('ko-KR')} · ${won(b.amt)} · ${esc(b.to)}${b.no ? `<br>승인번호 ${esc(b.no)}` : ''}${b.why ? `<br>${esc(b.why)}` : ''}</p>`).join('')}<label>할 일<select name="w">${l.map((b, i) => `<option value="s${i}">${T[b.kind]} ${won(b.amt)} 상태 확인</option>${b.kind === 'cash' && ['ISSUED', 'REQUEST_SUCCESS'].includes(b.s) ? `<option value="c${i}">${T[b.kind]} ${won(b.amt)} 취소</option>` : ''}`).join('')}<option value="n">새로 발행</option></select></label><p class="help">세금계산서를 고치거나 취소하려면 볼타에서 수정세금계산서를 발행하세요.</p>`, async v => ({ w: v('w') }), true);
      if (!pick) return false; if (pick.w !== 'n') { const b = l[+pick.w.slice(1)]; return pick.w[0] === 's' ? ask(b) : cancel(b); }
    }
    const g = await Gate.call('boltaGet'); if (g.error) return fail(g); if (!g.set) { await setup(); return false; }
    const all = num(d.sales), sup = Math.round(all / 1.1), wait = Gate.form(`<h2>현금영수증·세금계산서 발행</h2>${g.test ? '<p><b>시험용 키입니다. 국세청에 올라가지 않습니다.</b></p>' : ''}<p>${esc([d.date, d.addr].filter(Boolean).join(' · '))}</p><label>무엇을 발행할까요?<select name="w"><option value="INCOME_DEDUCTION">현금영수증: 개인 소득공제 (휴대폰번호)</option><option value="EXPENSE_PROOF">현금영수증: 사업자 지출증빙 (휴대폰번호)</option><option value="BIZ">현금영수증: 사업자 지출증빙 (사업자번호)</option><option value="SELF">현금영수증: 자진발급 (받는 사람을 모를 때)</option><option value="RECEIPT">세금계산서: 영수 (돈을 받음)</option><option value="CLAIM">세금계산서: 청구 (아직 안 받음)</option></select></label><div class="grid duo"><label data-for="no"><span>휴대폰번호</span><input name="no" inputmode="numeric" autocomplete="off"></label><label data-for="tax">상호<input name="name" autocomplete="off"></label><label data-for="tax">대표자<input name="ceo" autocomplete="off"></label><label data-for="tax">받을 이메일<input name="email" type="email" autocomplete="off"></label><label data-for="tax">작성일자<input name="date" type="date" value="${esc(today())}"></label><label>품목<input name="item" value="부동산 중개보수" maxlength="50"></label><label>공급가액(원)<input name="supply" inputmode="numeric" value="${sup.toLocaleString('ko-KR')}"></label><label>부가세(원)<input name="tax" inputmode="numeric" value="${(all - sup).toLocaleString('ko-KR')}"></label></div><p class="help">금액은 매출에 부가세 10%가 들어 있는 것으로 나눴습니다. 주민등록번호로는 발행할 수 없으니 개인은 현금영수증으로 발행하세요.</p>`, async v => {
      const w = v('w'), tax = w === 'RECEIPT' || w === 'CLAIM', q = { kind: tax ? 'tax' : 'cash', to: w, no: dig(v('no')), name: v('name').trim(), ceo: v('ceo').trim(), email: v('email').trim(), date: v('date'), item: v('item').trim(), supply: num(v('supply')), tax: num(v('tax')) };
      if (q.supply < 1 || q.tax > q.supply) return { error: '금액을 확인해 주세요' }; if ((tax || w === 'BIZ') && !bizNo(q.no)) return { error: '사업자등록번호를 확인해 주세요' }; if (['INCOME_DEDUCTION', 'EXPENSE_PROOF'].includes(w) && !/^010\d{8}$/.test(q.no)) return { error: '010으로 시작하는 휴대폰번호를 넣어 주세요' };
      if (tax && !(q.name && q.ceo && q.email && q.date)) return { error: '상호, 대표자, 이메일, 작성일자를 넣어 주세요' }; return { q };
    }, true);
    const box = document.querySelector('dialog.gate'), sel = box.querySelector('[name=w]'), show = () => { const w = sel.value, tax = w === 'RECEIPT' || w === 'CLAIM', n = box.querySelector('[data-for=no]'); box.querySelectorAll('[data-for=tax]').forEach(e => { e.hidden = !tax; }); n.hidden = w === 'SELF'; n.querySelector('span').textContent = tax || w === 'BIZ' ? '받는 곳 사업자등록번호' : '휴대폰번호'; }; sel.onchange = show; show();
    const got = await wait; if (!got) return false; const q = got.q, who = q.to === 'SELF' ? '자진발급' : `${q.name ? q.name + ' ' : ''}…${q.no.slice(-4)}`, again = l.some(b => !DEAD.includes(b.s) && !b.test);
    if (!await Gate.form(`<h2>${T[q.kind]} 발행을 할까요?</h2>${again ? '<p class="err">이 거래에는 이미 발행한 내역이 있습니다. 두 번 발행하는 것인지 확인해 주세요.</p>' : ''}<p>받는 사람: <b>${esc(q.to === 'SELF' ? '자진발급' : `${q.name} ${q.no}`)}</b><br>공급가액 ${won(q.supply)} + 부가세 ${won(q.tax)} = <b>${won(q.supply + q.tax)}</b></p><p>${g.test ? '시험 발행입니다.' : '누르면 국세청에 올라가는 실제 발행입니다.'}${q.kind === 'tax' ? ' 받는 곳에 이메일이 갑니다.' : ''}</p>`, async () => ({ ok: true }), true)) return false;
    const b = { ref: `sv-${Gate.id()}`, kind: q.kind, at: Date.now(), amt: q.supply + q.tax, to: who, key: '', s: 'SENT', test: g.test }; (d.bills ||= []).push(b); await persist('books');
    const r = await Gate.call('boltaIssue', { ...q, ref: b.ref }); if (r.error && !/^관리자 서버에 연결/.test(r.error)) { d.bills = d.bills.filter(x => x !== b); if (!d.bills.length) delete d.bills; fail(r); return true; }
    if (r.error || r.unsure) { say('답을 받지 못했습니다. 다시 발행하지 말고 ‘발행’을 눌러 상태를 먼저 확인해 주세요.'); return true; }
    b.key = r.key; b.s = 'PENDING'; d.bill = T[q.kind]; await persist('books'); await ask(b); return true;
  }
  return { setup, open, note, bizNo };
})();
