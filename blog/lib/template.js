// 매물설명 템플릿. 매경 자동등록 확장과 같은 칸과 기본 문구를 쓴다. (값 계산은 land/common.js의 N2M)
const N = () => N2M; // sidepanel.html에서 먼저 읽은 전역 값
const OFFICE_KEYS = { 중개사무소: 'name', 대표: 'owner', 등록번호: 'reg', 전화번호: 'tel' };
// 통건물 매물의 값 (네이버 화면에서 읽는다)
const BUILDING = L => ({ 층수: L.groundFloor ? `${L.underFloor ? `지하${L.underFloor}층~` : ''}지상${L.groundFloor}층` : '', 대지면적: L.landArea || '', 연면적: L.totalArea || '', 건축면적: L.buildArea || '', 융자금: L.loanText || '' });
export const tplKeys = () => [...N().TEMPLATE_KEYS, ...Object.keys(BUILDING({})), ...Object.keys(OFFICE_KEYS)];
// 통건물에는 전용면적과 해당층이 없으므로 그 줄을 대지면적, 연면적, 층수로 바꾼다. 템플릿에 이미 있으면 그대로 둔다.
function forBuilding(body, L) {
  if (L.exclusiveSpace || !(L.landArea || L.totalArea)) return body;
  let done = /\{(대지면적|연면적)/.test(body);
  return body.split('\n').flatMap(line => {
    const head = line.match(/^[^\p{L}\p{N}{]*/u)[0];
    if (/\{전용(평|면적)/.test(line) && /[:：]/.test(line)) { if (done) return []; done = true; return [`${head}대지면적: {대지면적}`, `${head}연면적: {연면적}`]; }
    if (/\{해당층/.test(line) && /[:：]/.test(line) && !body.includes('{층수')) return [`${head}층수: {층수}`];
    return [line];
  }).join('\n');
}
// '태그: …' 줄을 지운다. 태그 줄은 글에 넣지 않는다.
export const noTag = text => (text || '').split('\n').filter(l => !/^[^\p{L}\p{N}{]*태그\s*[:：]/u.test(l)).join('\n');
export const defaultTpl = () => ({
  // 매매 매물에는 보증금과 월세 대신 매매가 줄이 나온다
  slots: [{ name: '기본 (예시)', body: N().DEFAULT_TEMPLATE.replace('✅ 보증금:', '✅ 매매가: {매매가}\n✅ 보증금:').replace(/✅ 태그:.*\n/, '') }, null, null, null, null],
  active: 0, footer: N().DEFAULT_FOOTER,
});
// 네이버 설명이 이미 '항목: 값'으로 정리된 글이면 같은 내용이 겹치지 않게 '태그:' 줄의 값만, 없으면 항목이 아닌 특징 줄만 쓴다.
export function tagOf(text) {
  const t = (text || '').trim(), tag = t.match(/^[^\p{L}\p{N}\n]*태그\s*[:：][ \t]*(.+)$/mu)?.[1].trim();
  if (tag && /[가-힣]/.test(tag)) return tag; // 한글이 없으면 광고 설정값이 잘못 들어간 것이다
  const lines = t.split('\n').map(l => l.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu, '').trim()).filter(Boolean), item = l => /^[가-힣 /]{2,10}\s*[:：]/.test(l);
  if (lines.filter(item).length < 3) return /[가-힣]/.test(t) ? t : '';
  return lines.filter(l => /[가-힣]/.test(l) && !item(l) && l.length <= 40 && !/매물\s*정보|매물\s*소개|PICK|서두르|계약하실|전화|상담|문의|연락|전자계약|이자율|바우처|혜택|서명|계약서|중개사|사무소|전문$|전문가|도와드|기업이전|^매물\s*(?:설명|특징)$|조건$|\d{3,4}-\d{4}/.test(l)).slice(0, 4).join('. ');
}

// '✅ 보증금: 원'처럼 {칸} 없이 항목 이름만 적은 템플릿이면 이름에 맞는 {칸}을 채워 준다.
export function autoKeys(body) {
  const keys = [...N().TEMPLATE_KEYS.filter(k => k !== '반복문구'), ...Object.keys(BUILDING({}))];
  if (keys.some(k => new RegExp(`\\{\\s*${k}\\s*(?:\\||\\})`).test(body))) return body;
  return body.split('\n').map(line => {
    if (/PICK[^\p{L}\p{N}]*$/u.test(line)) return line.replace(/PICK\s*/, 'PICK {매물특징}');
    const m = line.match(/^([^\p{L}\p{N}]*)([가-힣]+(?: [가-힣]+)?)(\s*[:：])[ \t]*(.*)$/u), k = m && m[2].replace(/\s/g, '');
    if (!m || !keys.includes(k)) return line;
    const typed = m[4].trim();
    // 태그에 직접 적은 글은 그대로 두고, 관리비는 값이 없을 때 쓸 글로 둔다. 나머지는 매물 값만 쓴다.
    if (k === '태그' && /[\p{L}\p{N}]/u.test(typed)) return line;
    return `${m[1]}${m[2]}${m[3]} ${k === '전용평' && /^전용/.test(typed) ? '전용 ' : ''}{${k}${k === '관리비' && /[가-힣]{3}/.test(typed) && !/\d/.test(typed) ? `|${typed.replace(/[{}|]/g, '')}` : ''}}`;
  }).join('\n');
}
// 기본 템플릿의 예시 사무소 이름이 남아 있는데 내 사무소가 다르면 내 사무소 정보로 바꾼다.
const ownOffice = (text, office) => (!office.name || /제니/.test(office.name) ? text
  : text.replace(/(제니\s*공인중개사사무소\D{0,15})01\d-\d{3,4}-\d{4}/g, '$1{전화번호}').replace(/제니\s*공인중개사사무소/g, '{중개사무소}').replace(/제니'?s PICK/g, 'PICK'));

// {칸} 또는 {칸|값이 없을 때 쓸 글}. 값이 없는 '항목: {칸}' 줄은 뺀다. {반복문구}가 없으면 맨 끝에 붙인다.
export function renderTpl(tpl, listing, office = {}) {
  const slot = tpl.slots[tpl.active];
  if (!slot?.body) return (listing.description || '').trim();
  const vals = N().templateValues({ ...listing, description: '', naverDescription: tagOf(listing.description) }, '');
  Object.assign(vals, BUILDING(listing));
  for (const [k, f] of Object.entries(OFFICE_KEYS)) vals[k] = office[f] || '';
  // 거래 종류에 없는 금액(매매의 보증금 0원 등)과 '-' 같은 빈 값은 줄을 뺀다
  const og = listing.offerGbn;
  if (og === 'S') vals.보증금 = vals.월세 = ''; else vals.매매가 = '';
  if (og === 'L') vals.월세 = '';
  for (const k of Object.keys(vals)) if (/^[-–\s]*층?$|^0(?:\.0+)?(?:㎡|평)?$|^약0평$/.test(vals[k])) vals[k] = '';
  const fill = text => text.replace(/\r/g, '').split('\n').flatMap(line => {
    let used = 0, got = 0;
    const out = line.replace(/\{([^{}|]+)(?:\|([^{}]*))?\}/g, (all, k, def) => {
      k = k.trim();
      if (!(k in vals)) return all;
      const v = String(vals[k] || '').trim() || def || '';
      used++; if (v) got++;
      return v;
    });
    return used && !got && (/[:：]\s*(?:전용|총|월|원)?\s*$/.test(out) || !/[\p{L}\p{N}]/u.test(out)) ? [] : [out];
  }).join('\n');
  const src = forBuilding(autoKeys(ownOffice(slot.body, office)), listing), foot = ownOffice(tpl.footer || '', office);
  vals.반복문구 = fill(foot);
  const body = fill(src), end = vals.반복문구.trim(), key = l => l.replace(/[^\p{L}\p{N}]/gu, '');
  // 템플릿 안에 반복문구를 이미 적어 두었으면 한 번 더 붙이지 않는다
  const has = new Set(body.split('\n').map(key)), twice = end.split('\n').map(key).filter(l => l.length > 8 && has.has(l)).length >= 2;
  return (slot.body.includes('{반복문구') || !end || twice ? body : `${body.trimEnd()}\n\n${end}`).trim();
}
