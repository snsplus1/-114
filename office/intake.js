/* 물건 파일에서 물건 더하기. 엑셀이나 구글 시트에서 옮긴 물건 파일(JSON)을 읽어 물건관리에 더한다.
   있던 물건은 지우거나 바꾸지 않는다. 같은 파일을 다시 넣어도 두 번 들어가지 않고,
   주소·거래·금액·면적이 같은 물건이 이미 있으면 새로 만들지 않고 그 물건의 빈칸과 의뢰 기록만 채운다. */
globalThis.Intake = (() => {
  const APP = '세븐매물 물건 파일', MAX = 2000, KEYS = ['state', 'type', 'trade', 'price', 'rent', 'fee', 'addr', 'road', 'name', 'dong', 'ho', 'floor', 'area', 'land', 'right', 'jimok', 'struct', 'use', 'owner', 'phone', 'keeper', 'keeperTel', 'naver', 'memo', 'title', 'supply'], FILL = ['owner', 'phone', 'keeper', 'keeperTel', 'memo'];
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v), text = (v, n) => String(v ?? '').trim().slice(0, n), ASK = /^ask_\w{4,36}$/;
  function read(d) {
    if (!isObj(d) || d.app !== APP || !Array.isArray(d.props)) throw Error('물건 파일이 아닙니다');
    return d.props.slice(0, MAX).filter(p => isObj(p) && /^[\w-]{1,80}$/.test(p.id) && text(p.addr, 200) && ['매매', '전세', '월세'].includes(p.trade)).map(p => {
      const o = { id: p.id, src: '직접 등록' }; for (const k of KEYS) o[k] = ['price', 'rent', 'fee'].includes(k) ? Number(p[k]) || '' : text(p[k], k === 'memo' ? 4000 : 200);
      if (!RankCore.TYPES.includes(o.type)) o.type = '기타'; if (!['광고중', '계약중', '거래완료', '보류', '광고종료'].includes(o.state)) o.state = '광고중';
      for (const [k, a] of Object.entries(p)) if (ASK.test(k) && isObj(a) && Number(a.at) > 0) o[k] = { at: Number(a.at), by: text(a.by, 30), side: Paper.side(o.trade), name: text(a.name, 60), phone: text(a.phone, 40), text: text(a.text, 2000) };
      return o;
    });
  }
  // 새로 넣을 물건, 이미 있어 내용만 더할 물건, 그대로 둘 물건으로 나눈다
  function plan(list, props) {
    const have = new Set(props.map(p => p.id)), used = new Set(), out = { add: [], join: [], same: [] };
    for (const n of list) {
      if (have.has(n.id)) { out.same.push(n); continue; } have.add(n.id);
      const hit = props.find(p => !used.has(p.id) && MapSync.alike(p, n)); if (!hit) { out.add.push(n); continue; }
      const more = {}; for (const k of FILL) if (n[k] && !String(hit[k] || '').trim()) more[k] = n[k]; for (const k of Object.keys(n)) if (ASK.test(k) && !hit[k]) more[k] = n[k];
      used.add(hit.id); if (Object.keys(more).length) out.join.push([hit.id, more]); else out.same.push(n);
    }
    return out;
  }
  async function act() {
    const f = Object.assign(document.createElement('input'), { type: 'file', accept: '.json' });
    f.onchange = async () => {
      let l; try { l = read(JSON.parse(await f.files[0].text())); } catch (e) { return say(e instanceof SyntaxError ? '물건 파일이 아닙니다.' : e.message + '.'); }
      const p = plan(l, DB.props), n = p.add.length + p.join.length; if (!n) return say(`더할 물건이 없습니다. ${p.same.length}건은 이미 들어 있습니다.`);
      const line = x => `<li>${esc(F.full(x))} ${esc(x.trade)} ${esc(price(x))}</li>`;
      const ok = await Gate.form(`<h2>물건을 더할까요?</h2><p>새 물건 <b>${p.add.length}건</b>을 더합니다.${p.join.length ? ` 이미 있는 같은 물건 <b>${p.join.length}건</b>에는 빈칸과 의뢰 기록만 채웁니다.` : ''}${p.same.length ? ` ${p.same.length}건은 이미 들어 있어 건너뜁니다.` : ''} 있던 물건은 지우거나 바꾸지 않습니다.</p>${p.add.length ? `<details><summary>새 물건 보기</summary><ul>${p.add.map(line).join('')}</ul></details>` : ''}${p.join.length ? `<details><summary>내용만 채울 물건 보기</summary><ul>${p.join.map(([id]) => line(byId('props', id))).join('')}</ul></details>` : ''}`, async () => ({ ok: true }), true);
      if (!ok) return; await Backup.run('물건 파일 넣기 전');
      const q = plan(l, DB.props), day = today(); for (const [id, more] of q.join) Object.assign(byId('props', id), more, { edited: day }); // 창을 보는 사이 바뀌었을 수 있어 다시 나눈다
      DB.props.unshift(...q.add.map(x => ({ ...x, by: Gate.me.name, edited: day }))); await persist('props'); await admin();
      say(`새 물건 ${q.add.length}건을 더하고 ${q.join.length}건에 내용을 채웠습니다.`);
    };
    f.click();
  }
  return { APP, KEYS, FILL, read, plan, act };
})();
