// 매물설명에서 내 사무소가 아닌 중개사무소의 이름, 대표, 전화번호, 등록번호, 주소, 링크를 뺀다.
const flat = t => (t || '').replace(/\s/g, ''), digits = t => (t || '').replace(/\D/g, '');
const reg = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = t => [...flat(t)].map(reg).join('\\s*'); // 띄어쓰기가 달라도 찾는다
const KIND = '(?:공인\\s*중개사?\\s*(?:사무소|사무실|법인)?|부동산\\s*중개\\s*(?:사무소|사무실|법인)?|중개\\s*(?:법인|사무소)|부동산)';
const TITLE = '(?:\\s*(?:대표|소장|실장|이사|팀장|과장|부장|공인중개사))?(?:님)?', PARTICLE = '(?:입니다|이에요|에서|으로|에게|은|는|이|가|을|를|의|와|과)?(?![가-힣])';
const coreName = t => flat(t).replace(/주식회사|\(주\)|㈜|공인중개사사무소|공인중개사무소|공인중개사|공인중개|부동산중개|중개사무소|중개법인|부동산|사무소|법인/g, '');

export function cleanOffice(text, office = {}, mine = {}) {
  const names = (mine.names || []).map(coreName).filter(x => x.length > 1), isMine = t => names.some(n => flat(t).includes(n));
  const myTels = [mine.tel, mine.reg].flatMap(t => (t || '').split(/[,/]/)).map(digits).filter(x => x.length > 7);
  const drop = [], core = coreName(office?.name);
  const add = (re, keep = () => false) => drop.push([re, keep]);
  add(/https?:\/\/\S+|www\.\S+|[\w.+-]+@[\w-]+\.[\w.]+/gi);
  add(/(?:중개\s*)?(?:사무소\s*)?등록\s*번호\s*[:：]?\s*(?:제\s*)?[가-힣]?\d[\d-]*(?:\s*호)?/g, m => myTels.includes(digits(m)));
  add(/(?<![\d-])(?:\+82[-.\s]?|\(?0)\d{1,2}\)?[-.\s]*\d{3,4}[-.\s]*\d{4}(?![\d-])/g, m => myTels.includes(digits(m)));
  add(/(?<![\d-])\(?0\d{1,2}\)?[-.\s]*\d{3,4}\s*\([^)\d]{2,12}\)[-.\s]*\d{3,4}(?!\d)/g); // 02-1234(일이삼사)-5678
  add(/(?<![\d-])1[568]\d{2}[-.\s]\d{4}(?![\d-])/g, m => myTels.includes(digits(m)));
  add(/(?:카카오톡|카톡|톡)\s*(?:아이디|ID)?\s*[:：]\s*\S+/gi);
  if (office?.reg && digits(office.reg).length > 7) add(new RegExp(loose(office.reg), 'g'), m => myTels.includes(digits(m)));
  if (flat(office?.addr).length > 8) add(new RegExp(loose(office.addr), 'g'));
  if (flat(office?.name).length > 2) add(new RegExp(loose(office.name) + PARTICLE, 'g'), isMine);
  if (core.length > 1) add(new RegExp(`${loose(core)}\\s*${KIND}${PARTICLE}`, 'g'), isMine);
  // 이름을 몰라도 'OO공인중개사사무소'처럼 적힌 상호는 뺀다
  add(new RegExp(`(?:[가-힣A-Za-z0-9&]+\\s?)?(?:공인\\s*중개사?\\s*(?:사무소|사무실)|부동산\\s*중개\\s*(?:법인|사무소|주식회사)|중개\\s*법인)${PARTICLE}`, 'g'), isMine);
  add(new RegExp(`[가-힣A-Za-z0-9&]{2,}(?<!담당|소속|개업|전문|대표)(?:공인중개사|공인중개|부동산중개)${PARTICLE}`, 'g'), isMine);
  if (flat(office?.owner).length > 1 && !isMine(office.owner)) add(new RegExp(`(?:(?:대표|소장|실장|공인중개사)\\s*[:：]?\\s*)?(?<![가-힣])${loose(office.owner)}${TITLE}${PARTICLE}`, 'g'));
  let removed = 0;
  const lines = (text || '').replace(/\r/g, '').split('\n').flatMap(line => {
    let hit = 0;
    let out = line;
    for (const [re, keep] of drop) out = out.replace(re, m => { if (keep(m)) return m; hit++; return ' '; });
    if (/\d+\s*년\s*경력|최다\s*매물|매물\s*담당자|겸임\s*교수|부동산학\s*(?:박사|석사)|전속\s*(?:중개\s*)?(?:매물)?\s*입니다/.test(out)) { removed++; return []; } // 그 사무소의 자기소개
    if (!hit) return [line];
    removed += hit;
    out = out.replace(/[\[(（【<]\s*(?:문의|전화|연락처?|상담|대표|TEL|HP)?[\s:：,/·]*[\])）】>]/gi, ' ').replace(/[ \t]{2,}/g, ' ').replace(/^[\s,/|·:：-]+|[\s,/|·:：-]+$/g, '');
    // 이름과 번호를 빼고 나면 '문의', '대표 ☎'처럼 뜻 없는 말만 남는 줄은 없앤다. 매물 내용이 있으면 남긴다.
    const rest = out.replace(/(?:중개|담당|대표|소속|문의|연락처?|전화|번호|상담|휴대폰|핸드폰|사무실|사무소|상호|소재지|주소|부동산|환영|언제든지|편하게|주세요|바랍니다|부탁드립니다|드립니다|드리겠습니다|입니다|감사합니다|TEL|HP|H\.P|Fax|팩스|톡|으로|및|[TMH])/gi, '').replace(/[^\p{L}\p{N}]/gu, '');
    const facts = /\d\s*(?:억|만|평|㎡|층|분|m)|보증금|월세|관리비|매매|전세|역세권|주차|입주|권리/.test(out);
    return rest.length >= (facts ? 2 : 12) && (facts || !/문의|연락|전화|상담/.test(out)) ? [out] : [];
  });
  return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), removed };
}
