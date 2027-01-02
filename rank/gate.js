// 이메일 등록과 승인 화면, 설정 저장, 엑셀 저장
globalThis.Gate = (() => {
  const get = async k => (await chrome.storage.local.get(k))[k], set = (k, v) => chrome.storage.local.set({ [k]: v });
  const ask = m => chrome.runtime.sendMessage(m).catch(() => null), esc = RankCore.esc;
  let box = null;
  // 단추를 누를 때까지 기다린다. work가 오류 글자를 돌려주면 창을 그대로 두고 알려준다
  const form = (html, yes, work, no) => new Promise(done => {
    box ||= document.body.appendChild(Object.assign(document.createElement('dialog'), { className: 'gate' }));
    box.innerHTML = `<form>${html}<p class="err" role="alert"></p><div class="acts"><button class="main">${yes}</button>${no ? `<button type="button" class="no">${no}</button>` : ''}</div></form>`;
    let over = false; const $ = s => box.querySelector(s), end = v => { over = true; box.close(); done(v); };
    box.oncancel = e => e.preventDefault(); box.onclose = () => { if (!over && !box.open) box.showModal(); }; // Esc를 여러 번 눌러도 닫히지 않는다
    if (no) $('.no').onclick = () => end('no');
    $('form').onsubmit = async e => {
      e.preventDefault(); const b = $('.main'), old = b.textContent; b.disabled = true; b.textContent = '확인하는 중'; $('.err').textContent = '';
      const error = await work(n => $(`[name=${n}]`).value.trim());
      b.disabled = false; b.textContent = old; if (error) $('.err').textContent = error; else end('yes');
    };
    if (!box.open) box.showModal();
  });
  // 승인될 때까지 안내를 보여주고, 승인되면 사용자 정보를 돌려준다
  async function ensure() {
    let u = await ask({ type: 'CHECK' });
    for (;;) {
      if (u && u.blocked === false) return u;
      if (!u || u.error) { await form('<h2>확인하지 못했습니다</h2><p>다시 확인을 눌러 주세요. 계속 나오면 크롬을 껐다 켜 주세요.</p>', '다시 확인', async () => { u = await ask({ type: 'CHECK' }); }); continue; }
      if (u.none) {
        await form('<h2>처음 한 번 이메일 등록</h2><p>등록한 뒤 관리자가 승인하면 사용할 수 있습니다.</p><label>이메일<input name="e" type="email" required autocomplete="email" placeholder="name@example.com"></label><p class="help">사용자 확인을 위해 이메일, 이 PC의 기기 번호, 처음 사용일, 프로그램 버전을 관리자에게 보냅니다. 읽은 매물과 순위는 보내지 않습니다.</p>', '등록하기', async v => {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v('e'))) return '이메일 주소를 확인해 주세요.';
          u = await ask({ type: 'REGISTER', email: v('e') });
        });
        continue;
      }
      const [h, p] = u.expired ? ['사용 기간이 끝났습니다', `사용 기간이 ${esc(u.endDate)}에 끝났습니다. 계속 쓰려면 관리자에게 문의해 주세요.`]
        : u.offline && !u.checked ? ['승인 서버에 연결하지 못했습니다', '인터넷 연결을 확인한 뒤 다시 확인을 눌러 주세요.']
          : u.pending ? ['승인을 기다리고 있습니다', '관리자가 승인한 뒤 다시 확인을 누르면 사용할 수 있습니다.']
            : u.pcs ? ['사용할 수 있는 PC 수를 넘었습니다', `허용된 PC ${Number(u.pcs)}대를 이미 쓰고 있습니다. PC를 바꾸려면 관리자에게 문의해 주세요.`] : ['사용이 중지되었습니다', '관리자에게 문의해 주세요.'];
      const r = await form(`<h2>${h}</h2><p>${p}</p><p class="help">이메일: ${esc(u.email)}<br>기기 번호: ${esc(u.deviceId)}</p>`, '다시 확인', async () => { u = await ask({ type: 'CHECK' }); if (u?.offline) return '승인 서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.'; }, '이메일 바꾸기');
      if (r === 'no') u = { none: true };
    }
  }
  // { what: 저장 기록에 적을 이름, file, sheet: { name, head, widths, rows } } → 화면에 보일 글
  async function excel({ what, file, sheet }) {
    if (!sheet.rows.length) return '저장할 내용이 없습니다.';
    const at = new Date(), log = { name: '저장 기록', head: ['항목', '내용'], widths: [16, 50], rows: [['저장한 때', at.toLocaleString('ko-KR')], ['내용', `${what} ${sheet.rows.length}건`]] };
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([await Xlsx.build([sheet, log])], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })), download: `${file}_${at.toLocaleDateString('sv')}.xlsx` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    return `엑셀 ${sheet.rows.length}건을 저장했습니다.`;
  }
  return { LIVE: true, get, set, ensure, excel, ok: async () => await ask({ type: 'ALLOWED' }) === true };
})();
