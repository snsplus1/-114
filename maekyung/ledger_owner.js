// 건축물대장 화면의 글자 조각에서 현재 소유자 찾기 (표 구조를 모르므로 위치로 판단)
// items: [{ t: 글자, x: 왼쪽, y: 세로 가운데, w: 너비, h: 글자 높이 }]
const N2MOwner = {
  // 한 글자씩 나뉘어 그려진 경우 같은 줄의 가까운 조각을 합침
  merge(items) {
    const list = items.filter((i) => i.t && i.t.trim()).sort((a, b) => a.y - b.y || a.x - b.x);
    const rows = [];
    list.forEach((i) => {
      const r = rows.find((q) => Math.abs(q.y - i.y) <= Math.max(2, i.h * 0.25));
      if (r) r.items.push(i); else rows.push({ y: i.y, items: [i] });
    });
    const out = [];
    rows.forEach((r) => {
      let cur = null;
      r.items.sort((a, b) => a.x - b.x).forEach((i) => {
        const gap = cur ? i.x - (cur.x + cur.w) : 0;
        if (cur && gap < i.h * 0.6) {
          if (gap < -i.w * 0.5) return; // 같은 자리에 두 번 그려진 글자
          cur.t += i.t; cur.w = Math.max(cur.w, i.x + i.w - cur.x);
        } else { cur = { t: i.t, x: i.x, y: i.y, w: i.w, h: i.h }; out.push(cur); }
      });
    });
    return out.map((o) => Object.assign(o, { t: o.t.replace(/\s+/g, ' ').trim() }));
  },

  // 법인 true / 개인 false / 알 수 없음 null
  isCorp(name, reg) {
    if (/주식회사|유한회사|유한책임|합자회사|합명회사|\(주\)|㈜|\(유\)|법인|재단|사단|조합|은행|신탁|공사|공단|협회|교회|학교|학원|종중|대한민국|특별시|광역시|시청|구청/.test(name)) return true;
    const m = String(reg || '').replace(/\s/g, '').match(/^(\d{2})(\d{2})(\d{2})-?(\d)/);
    // 뒷자리 1·2는 1900년대 출생. 그런데 앞자리가 25 이하면 100세가 넘으므로 법인등록번호로 봄 (예: 110111-2)
    if (m && (+m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31 || (/[12]/.test(m[4]) && +m[1] <= 25))) return true;
    return /^[가-힣]{2,4}$/.test(name) && m ? false : null;
  },

  find(raw) {
    const items = N2MOwner.merge(raw);
    const isReg = (t) => /^\d{6}-?[\d*＊]{7}$/.test(t.replace(/\s/g, ''));
    const mid = (i) => i.x + i.w / 2;
    const owners = [];
    items.filter((i) => isReg(i.t)).forEach((reg) => {
      const above = items.filter((i) => i.y < reg.y - 3 && reg.y - i.y < reg.h * 5 && Math.abs(mid(i) - mid(reg)) < Math.max(reg.w, 60) &&
        !isReg(i.t) && !/성명|명칭|등록번호|현황/.test(i.t)).sort((a, b) => b.y - a.y);
      if (!above.length) return;
      let name = above[0].t;
      // 긴 이름이 두 줄로 나뉜 경우
      if (above[1] && above[0].y - above[1].y < above[0].h * 1.5) name = above[1].t + name;
      if (!/[가-힣A-Za-z]/.test(name) || /이하\s*여백/.test(name)) return;
      if (!owners.some((o) => o.name === name)) owners.push({ name, corp: N2MOwner.isCorp(name, reg.t) });
    });
    return owners;
  },
};
