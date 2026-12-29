const $ = (id) => document.getElementById(id);
const FIELDS = ['offeringsGbn', 'offerGbn', 'city', 'gu', 'dongArea', 'cortarNo', 'complexName', 'dong', 'ho',
  'supplySpace', 'exclusiveSpace', 'floor', 'totalFloor', 'rooms', 'baths', 'direction', 'directionBase',
  'dealPrice', 'deposit', 'rent', 'moveIn', 'managementFee', 'totalParking', 'parkingPossible', 'buildDate', 'buildDateType',
  'landSpace', 'totalArea', 'buildArea', 'groundFloors', 'underFloors', 'loanText', 'illegal', 'useArea',
  'lat', 'lng', 'jibun', 'buildingUse', 'feature', 'description'];

function fillSelect(id, obj, empty) {
  const sel = $(id);
  sel.innerHTML = (empty ? `<option value="">${empty}</option>` : '') +
    Object.entries(obj).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
}
fillSelect('offeringsGbn', N2M.OFFERINGS, '선택');
fillSelect('offerGbn', N2M.TRADE, '선택');
fillSelect('direction', N2M.DIRECTION, '선택');

let base = {};
let lg = {}; // 건축물대장·검증·의뢰인 설정

// 매물종류에 맞는 칸만 보이기 (값이 들어 있는 칸은 항상 보임)
function showRows() {
  const g = $('offeringsGbn').value, whole = N2M.WHOLE_TYPES.includes(g), sale = $('offerGbn').value === 'S';
  const on = {
    unit: !whole, land: whole || ['DD', 'JW', 'SJ', 'GJ'].includes(g),
    bld: (whole && g !== 'TJ') || ['DD', 'JW', 'SJ', 'GJ'].includes(g), sale,
  };
  document.querySelectorAll('[data-for]').forEach((r) => {
    const filled = [...r.querySelectorAll('input, select')].some((e) => e.value);
    r.style.display = on[r.dataset.for] || filled ? '' : 'none';
  });
}
$('offeringsGbn').addEventListener('change', showRows);
$('offerGbn').addEventListener('change', showRows);

function show(listing, applyTpl) {
  base = listing || {};
  if (base.naverDescription == null) base.naverDescription = base.description || '';
  FIELDS.forEach((f) => { if ($(f)) $(f).value = listing[f] != null ? listing[f] : ''; });
  $('feature').value = String(listing.feature || '').slice(0, 40);
  $('form').style.display = 'block';
  showClient();
  showRows();
  if (applyTpl) { pickTemplate(listing); applyTemplate(true); }
  updateCount();
}

// ---------- 매물설명 템플릿 (10칸 + 반복문구) ----------
const TPL_KEY = 'n2mTemplates', TPL_MAX = 10;
let tpl = null;

async function loadTpl() {
  const r = await chrome.storage.local.get(TPL_KEY);
  tpl = r[TPL_KEY];
  const kinds = () => N2M.KIND_TEMPLATES.map((t) => Object.assign({}, t));
  if (!tpl || !Array.isArray(tpl.slots)) {
    tpl = { v: 4, slots: kinds(), active: 0, auto: true, footer: N2M.DEFAULT_FOOTER };
    await saveTpl();
  } else if (!tpl.v) {
    // 1.5.3 이하에서 저장한 템플릿은 지우지 않고 종류별 템플릿 뒤(6번부터)로 옮김
    tpl = Object.assign({}, tpl, { v: 2, slots: kinds().concat(tpl.slots.filter((s) => s && s.body)), active: 0, auto: true });
    await saveTpl();
  }
  if (tpl.v === 2) {
    tpl.slots = tpl.slots.map((s) => (s && s.body ? Object.assign({}, s, { body: N2M.dropTag(s.body) }) : s));
    tpl.v = 3;
    await saveTpl();
  }
  if (tpl.v === 3) {
    // 1.8.1: 공장창고용을 토지용 바로 뒤에 끼움. 뒤에 있던 템플릿은 번호만 하나씩 밀림
    if (!tpl.slots.some((s) => s && s.kind === 'factory')) {
      const land = tpl.slots.findIndex((s) => s && s.kind === 'land');
      const at = land < 0 ? Math.min(5, tpl.slots.length) : land + 1;
      tpl.slots.splice(at, 0, kinds().find((t) => t.kind === 'factory'));
      if (tpl.active >= at) tpl.active++;
      while (tpl.slots.length > TPL_MAX && !(tpl.slots[tpl.slots.length - 1] || {}).body) tpl.slots.pop();
    }
    tpl.v = 4;
    await saveTpl();
  }
  while (tpl.slots.length < TPL_MAX) tpl.slots.push(null);
  renderTplUI();
}
const saveTpl = () => chrome.storage.local.set({ [TPL_KEY]: tpl });
const slotLabel = (s, i) => `${i + 1}. ${s && s.body ? (s.name || '이름 없음') : '(비어 있음)'}`;

function renderTplUI() {
  $('tplActive').innerHTML = tpl.slots.map((s, i) => (s && s.body ? `<option value="${i}">${slotLabel(s, i).replace(/</g, '&lt;')}</option>` : '')).join('') +
    '<option value="-1">사용 안 함 (네이버 설명 그대로)</option>';
  $('tplAuto').checked = tpl.auto !== false;
  $('tplActive').value = String(tpl.slots[tpl.active] && tpl.slots[tpl.active].body ? tpl.active : -1);
  const cur = $('tplSlot').value || String(Math.max(0, tpl.active));
  $('tplSlot').innerHTML = tpl.slots.map((s, i) => `<option value="${i}">${slotLabel(s, i).replace(/</g, '&lt;')}</option>`).join('');
  $('tplSlot').value = cur;
  loadSlotEditor();
  $('footerText').value = tpl.footer || '';
  $('tplKeys').textContent = '쓸 수 있는 칸: ' + N2M.TEMPLATE_KEYS.map((k) => `{${k}}`).join(' ') +
    '\n값이 없을 때 대신 쓸 글: {관리비|건물내규에 따름}';
}
function loadSlotEditor() {
  const s = tpl.slots[+$('tplSlot').value];
  $('tplName').value = (s && s.name) || '';
  $('tplBody').value = (s && s.body) || '';
}
function currentListing() {
  const L = Object.assign({}, base);
  FIELDS.forEach((f) => { if ($(f)) L[f] = $(f).value.trim(); });
  L.clientName = clientName();
  L.clientAgreed = $('clientAgree').checked;
  L.naverDescription = base.naverDescription;
  L.moveInNegotiable = base.moveInNegotiable;
  L.footer = (tpl && tpl.footer) || '';
  if (L.description) L.description = N2M.clipDesc(L.description, L.footer);
  return L;
}
// 새로 가져온 매물의 종류에 맞는 템플릿을 고름
function pickTemplate(L) {
  if (!tpl || tpl.auto === false) return;
  const k = N2M.templateKind(L.offeringsGbn, L.offerGbn);
  const i = tpl.slots.findIndex((s) => s && s.body && s.kind && s.kind === k);
  if (i < 0) return;
  tpl.active = i; $('tplActive').value = String(i); saveTpl();
}
function applyTemplate(silent) {
  const i = +$('tplActive').value;
  if (i < 0 || !tpl.slots[i] || !tpl.slots[i].body) {
    if (!silent) { $('description').value = base.naverDescription || ''; updateCount(); }
    return;
  }
  $('description').value = N2M.clipDesc(N2M.renderTemplate(tpl.slots[i].body, currentListing(), tpl.footer), tpl.footer);
  updateCount();
}
// 매물설명 칸을 고치면 바로 저장: 팝업을 다시 열어도 유지, 열려 있는 보고서에도 바로 반영
let descTimer = null;
function saveDesc() {
  clearTimeout(descTimer);
  descTimer = setTimeout(async () => {
    const text = $('description').value.replace(/\s+$/, '');
    const articleNo = String(base.articleNo || '');
    const st = await chrome.storage.local.get('n2mReport');
    const set = { n2mDesc: { articleNo, text } };
    if (st.n2mReport && st.n2mReport.listing && String(st.n2mReport.listing.articleNo || '') === articleNo) {
      st.n2mReport.listing.description = text;
      set.n2mReport = st.n2mReport;
    }
    chrome.storage.local.set(set);
  }, 300);
}
function updateCount() {
  saveDesc();
  const n = $('description').value.length, max = N2M.DESC_MAX;
  $('descCount').textContent = `${n} / ${max}자` + (n > max ? ` – ${max}자를 넘는 부분은 잘립니다` : '');
  $('descCount').className = 'count' + (n > max ? ' over' : '');
}

$('tplSlot').addEventListener('change', loadSlotEditor);
$('tplActive').addEventListener('change', async () => {
  tpl.active = +$('tplActive').value; await saveTpl(); applyTemplate();
});
$('tplAuto').addEventListener('change', async () => { tpl.auto = $('tplAuto').checked; await saveTpl(); });
$('btnApply').addEventListener('click', () => applyTemplate());
$('description').addEventListener('input', updateCount);
$('btnTplSave').addEventListener('click', async () => {
  const i = +$('tplSlot').value;
  const body = $('tplBody').value;
  if (!body.trim()) { setStatus('템플릿 내용이 비어 있습니다.', true); return; }
  tpl.slots[i] = Object.assign({}, tpl.slots[i], { name: $('tplName').value.trim() || `템플릿 ${i + 1}`, body });
  tpl.active = i;
  await saveTpl(); renderTplUI(); applyTemplate();
  setStatus(`${i + 1}번 칸에 저장했고, 이 템플릿을 사용하도록 선택했습니다.`);
});
$('btnTplClear').addEventListener('click', async () => {
  const i = +$('tplSlot').value;
  tpl.slots[i] = null;
  if (tpl.active === i) tpl.active = -1;
  await saveTpl(); renderTplUI();
  setStatus(`${i + 1}번 칸을 비웠습니다.`);
});
$('btnFooterSave').addEventListener('click', async () => {
  tpl.footer = $('footerText').value;
  await saveTpl(); applyTemplate(true);
  setStatus('반복문구를 저장했습니다.');
});

// 네이버 키: 직접 입력한 값이 있으면 그것을, 없으면 프로그램 기본 키(naver_key.txt)를 씀. 기본 키는 값을 화면에 보여주지 않음
async function showKeyState() {
  const k = await N2M.ncpKey();
  $('keyState').textContent = k.from === 'user' ? '지금: 직접 입력한 키 사용 중' : k.from === 'file' ? '지금: 프로그램 기본 키 사용 중 (입력하지 않아도 됩니다)' : '지금: 사용할 키가 없습니다. 아래에 입력하거나 확장 폴더의 naver_key.txt에 기본 키를 넣어주세요.';
  $('keyState').className = 'hint' + (k.from ? '' : ' err');
}
async function saveKeys() {
  const id = $('ncpId').value.trim(), secret = $('ncpSecret').value.trim();
  if (!!id !== !!secret) { setStatus('Client ID와 Secret을 둘 다 넣거나 둘 다 비워주세요.', true); return false; }
  await chrome.storage.local.set({ n2mNcpId: id, n2mNcpSecret: secret, n2mKakaoKey: $('kakaoKey').value.trim() });
  await showKeyState();
  return true;
}
chrome.storage.local.get(['n2mKakaoKey', 'n2mNcpId', 'n2mNcpSecret']).then((o) => {
  $('kakaoKey').value = o.n2mKakaoKey || ''; $('ncpId').value = o.n2mNcpId || ''; $('ncpSecret').value = o.n2mNcpSecret || '';
  showKeyState();
});
$('btnKakaoSave').addEventListener('click', async () => { if (await saveKeys()) setStatus('키 설정을 저장했습니다.'); });
$('btnKeyReset').addEventListener('click', async () => {
  $('ncpId').value = ''; $('ncpSecret').value = '';
  if (await saveKeys()) setStatus('직접 입력한 네이버 키를 지웠습니다. 이제 프로그램 기본 키를 씁니다.');
});
$('btnGeoTest').addEventListener('click', async () => {
  if (!(await saveKeys())) return;
  const x = +$('lng').value || 127.056005, y = +$('lat').value || 37.5440966;
  setStatus(`경도 ${x}, 위도 ${y} 변환 중...`);
  const g = await N2M.apiGeo(x, y);
  if (g.bun) {
    setStatus(`✅ ${g.dong || ''} ${N2M.jibunText(g)} (${g.via})`);
    if ($('jibun') && !$('jibun').value && $('lng').value) $('jibun').value = N2M.jibunText(g);
  } else setStatus('번지를 찾지 못했습니다: ' + g.error, true);
});

function setStatus(t, err) { $('status').textContent = t; $('status').className = err ? 'err' : ''; }

// 정확한 위치를 못 찾았을 때 이유와 할 일
function noPlaceText(L) {
  if (L.lat) return '';
  const area = [L.city, L.gu, L.dongArea].filter(Boolean).join(' ');
  return `\n※ 정확한 위치를 찾지 못해 좌표${L.jibun ? '를' : '와 지번을'} 비워 두었습니다${area ? ` (${area}까지만 확인)` : ''}.` +
    (L.addressHidden ? '\n  이유: 중개사가 상세 주소를 공개하지 않은 매물입니다.' : '\n  이유: 네이버가 보낸 매물 상세정보에 좌표가 없습니다.') +
    '\n  네이버 탭을 새로고침(F5)하고 매물을 다시 클릭한 뒤 ①을 눌러주세요. 그래도 비어 있으면 지번을 직접 입력해주세요.';
}
$('btnFetch').addEventListener('click', async () => {
  setStatus('가져오는 중...');
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/land\.naver\.com/.test(tab.url || '')) {
    setStatus('현재 탭이 네이버 부동산이 아닙니다.\n네이버 부동산 매물 상세 화면에서 눌러주세요.', true);
    return;
  }
  chrome.tabs.sendMessage(tab.id, { type: 'N2M_EXTRACT' }, (res) => {
    if (chrome.runtime.lastError || !res) {
      setStatus('페이지와 연결되지 않았습니다. 네이버 부동산 탭을 새로고침(F5)한 뒤 매물을 다시 클릭하고 시도해주세요.', true);
      return;
    }
    if (!res.ok) { setStatus('추출 오류: ' + res.error, true); return; }
    const L = res.listing;
    show(L, true);
    chrome.storage.local.set({ n2mWork: { listing: L, at: Date.now() } });
    const miss = [];
    if (!L.offeringsGbn) miss.push('매물종류');
    if (!L.offerGbn) miss.push('거래유형');
    if (!L.complexName) miss.push('단지명');
    if (!L.dealPrice && !L.deposit) miss.push('가격');
    if (!L.ho && !N2M.WHOLE_TYPES.includes(L.offeringsGbn)) miss.push('호(네이버에 미공개 → 직접 입력)');
    setStatus(`매물번호 ${L.articleNo || '?'} 가져옴 (수집된 데이터 ${L.capturedCount}건)` +
      (miss.length ? `\n확인 필요: ${miss.join(', ')}` : '') +
      (L.areaApprox ? '\n※ 네이버 화면이 "평"이라 면적을 ㎡로 환산했습니다 (소수점 오차 가능). 정확한 값은 네이버에서 ㎡로 바꾼 뒤 ①을 다시 눌러주세요.' : '') +
      noPlaceText(L) +
      (L.capturedCount === 0 ? '\n※ 데이터가 없으면 탭 새로고침 후 매물을 다시 클릭해주세요.' : ''));
  });
});

// 매경 / 부동산써브에 보내기
async function send(key, type, done) {
  const listing = currentListing();
  listing.description = $('description').value.replace(/\s+$/, '');
  if (!listing.offeringsGbn) { setStatus('매물종류를 선택해주세요.', true); return; }
  if (!listing.offerGbn) { setStatus('거래유형을 선택해주세요.', true); return; }
  setStatus('사용자 확인 중...');
  if (!(await allowed(true))) return;
  await chrome.storage.local.set({ [key]: { listing, createdAt: Date.now(), typeTries: 0 } });
  chrome.runtime.sendMessage({ type });
  setStatus(done);
}
$('btnSend').addEventListener('click', () => send('n2mPending', 'N2M_OPEN_AIPARTNER', '매경 광고등록 화면을 엽니다. 자동 입력이 끝나면 내용을 확인 후 [광고하기]를 눌러주세요.'));
chrome.storage.local.get('n2mServeTemp').then((r) => { $('svTemp').checked = r.n2mServeTemp !== false; });
$('svTemp').addEventListener('change', () => chrome.storage.local.set({ n2mServeTemp: $('svTemp').checked }));
$('btnServe').addEventListener('click', () => send('n2mServePending', 'N2M_OPEN_SERVE', '부동산써브 매물등록 화면을 엽니다. 로그인 화면이 나오면 로그인해주세요. 자동 입력이 끝나면 내용을 확인 후 [매물등록]을 눌러주세요.'));

// ---------- 건축물대장 열람 옵션 (비밀번호는 메모리에만) ----------

// 의뢰인: 이름 3개는 저장, 선택은 매물마다 새로 (다른 매물의 의뢰인이 그대로 들어가지 않도록)
function clientName() {
  const r = document.querySelector('input[name="client"]:checked');
  return r && r.value !== '' ? $('client' + r.value).value.trim() : '';
}
function showClient() {
  const c = lg.client, ok = c && base.articleNo && String(c.articleNo) === String(base.articleNo);
  const r = document.querySelector(`input[name="client"][value="${ok ? c.i : ''}"]`);
  if (r) r.checked = true;
  const g = lg.agree; // 동의 표시도 매물마다 새로
  $('clientAgree').checked = !!(g && g.on && base.articleNo && String(g.articleNo) === String(base.articleNo));
}
$('clientAgree').addEventListener('change', () => { lg.agree = { articleNo: String(base.articleNo || ''), on: $('clientAgree').checked }; saveLg(); });
document.querySelectorAll('input[name="client"]').forEach((r) => r.addEventListener('change', () => {
  lg.client = { articleNo: String(base.articleNo || ''), i: r.value }; saveLg();
}));
[0, 1, 2].forEach((i) => $('client' + i).addEventListener('input', () => { lg.clients = [0, 1, 2].map((k) => $('client' + k).value.trim()); saveLg(); }));
const saveLg = () => chrome.storage.local.set({ n2mLedger: lg });
const showLg = () => { $('lgBox').style.display = $('lgOn').checked ? 'block' : 'none'; };
Promise.all([chrome.storage.local.get('n2mLedger'), chrome.storage.session.get(['n2mLedgerPw', 'n2mOwner'])]).then(([a, b]) => {
  lg = a.n2mLedger || {};
  $('lgVerify').value = lg.verify || '';
  (lg.clients || []).forEach((n, i) => { if ($('client' + i)) $('client' + i).value = n || ''; });
  showClient();
  const w = b.n2mOwner;
  if (w && Date.now() - w.at < 30 * 60 * 1000) {
    $('lgMsg').textContent = '최근 열람한 소유자: ' + (w.owners.length ? w.owners.map((o) => `${o.name} (${o.corp === null ? '구분 불명' : o.corp ? '법인' : '개인'})`).join(', ') : '읽지 못함') + ` – ${w.key.split('|').slice(0, 2).join(' ')}`;
  }
  $('lgOn').checked = !!lg.on; $('lgId').value = lg.id || ''; $('lgPng').checked = !!lg.png; $('lgPw').value = b.n2mLedgerPw || '';
  showLg();
});
$('lgOn').addEventListener('change', () => { lg.on = $('lgOn').checked; saveLg(); showLg(); });
$('lgVerify').addEventListener('change', () => { lg.verify = $('lgVerify').value; saveLg(); });
$('lgId').addEventListener('input', () => { lg.id = $('lgId').value.trim(); saveLg(); });
$('lgPwShow').addEventListener('click', () => {
  const show = $('lgPw').type === 'password', t = show ? '비밀번호 숨기기' : '비밀번호 보기';
  $('lgPw').type = show ? 'text' : 'password';
  $('lgPwShow').textContent = show ? '🙈' : '👁';
  $('lgPwShow').title = t; $('lgPwShow').setAttribute('aria-label', t); $('lgPwShow').setAttribute('aria-pressed', String(show));
});
$('lgPw').addEventListener('input', () => chrome.storage.session.set({ n2mLedgerPw: $('lgPw').value }));
$('lgPng').addEventListener('change', async () => {
  lg.png = $('lgPng').checked; await saveLg();
  // 화면 캡처는 크롬이 별도 권한을 요구함: 켤 때만 물어봄
  if (lg.png && !(await chrome.permissions.request({ origins: ['<all_urls>'] }).catch(() => false))) {
    lg.png = false; $('lgPng').checked = false; saveLg();
    $('lgMsg').textContent = '권한을 허용하지 않아 PNG 저장을 껐습니다.';
  }
});
$('lgNow').addEventListener('click', async () => {
  $('lgMsg').textContent = '세움터를 여는 중...';
  const r = await chrome.runtime.sendMessage({ type: 'N2M_LEDGER_NOW', listing: currentListing() }).catch((e) => ({ error: e.message }));
  $('lgMsg').textContent = r && r.error ? r.error : '새 탭에서 진행합니다.';
});

// ---------- ③ 매물 보고서 ----------
chrome.storage.local.get('n2mReportColor').then(({ n2mReportColor }) => {
  const r = document.querySelector(`input[name="rptColor"][value="${n2mReportColor || 'blue'}"]`);
  if (r) r.checked = true;
});
document.querySelectorAll('input[name="rptColor"]').forEach((r) => r.addEventListener('change', () => {
  chrome.storage.local.set({ n2mReportColor: r.value });
}));
$('btnReport').addEventListener('click', async () => {
  const listing = currentListing();
  listing.description = $('description').value.replace(/\s+$/, '');
  if (!listing.offeringsGbn && !listing.deposit && !listing.dealPrice) { setStatus('먼저 ① 네이버 매물을 가져와 주세요.', true); return; }
  if (!(await allowed())) return;
  const color = (document.querySelector('input[name="rptColor"]:checked') || {}).value || 'blue';
  await chrome.storage.local.set({ n2mReport: { listing, color, createdAt: Date.now() }, n2mReportColor: color });
  chrome.tabs.create({ url: chrome.runtime.getURL('report.html') });
  if (!(listing.photos || []).length) setStatus('보고서를 열었습니다. 사진을 찾지 못했으니 네이버 매물 상세에서 사진이 보이게 한 뒤 ①부터 다시 해보세요.', true);
});

// 업소 정보 (한 번 입력하면 저장, 보고서에 자동 반영)
let office = {};
const OFFICE_IDS = { oName: 'name', oCeo: 'ceo', oReg: 'reg', oTel: 'tel' };
function showOfficePhoto() {
  $('oPhotoPrev').src = office.photo || '';
  $('oPhotoPrev').style.display = office.photo ? '' : 'none';
  $('oPhotoDel').style.display = office.photo ? '' : 'none';
}
chrome.storage.local.get('n2mOffice').then(({ n2mOffice }) => {
  office = n2mOffice || {};
  Object.entries(OFFICE_IDS).forEach(([id, k]) => { $(id).value = office[k] || ''; });
  showOfficePhoto();
});
Object.entries(OFFICE_IDS).forEach(([id, k]) => $(id).addEventListener('input', () => {
  office = Object.assign({}, office, { [k]: $(id).value.trim() });
  chrome.storage.local.set({ n2mOffice: office });
}));
// 업소 사진: 가로 최대 800px JPEG로 줄여서 저장
function shrinkImage(file, max) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('이미지를 읽지 못했습니다'));
    img.src = URL.createObjectURL(file);
  });
}
$('oPhoto').addEventListener('change', async () => {
  const f = $('oPhoto').files[0];
  if (!f) return;
  try {
    office = Object.assign({}, office, { photo: await shrinkImage(f, 800) });
    await chrome.storage.local.set({ n2mOffice: office });
    showOfficePhoto();
    $('officeMsg').textContent = '업소 사진을 저장했습니다.';
  } catch (e) { $('officeMsg').textContent = '업소 사진 오류: ' + e.message; }
  $('oPhoto').value = '';
});
$('oPhotoDel').addEventListener('click', async () => {
  office = Object.assign({}, office); delete office.photo;
  await chrome.storage.local.set({ n2mOffice: office });
  showOfficePhoto();
  $('officeMsg').textContent = '업소 사진을 뺐습니다.';
});

// 직전에 가져온 값 복원(팝업 재오픈 시)
loadTpl().then(() => chrome.storage.local.get(['n2mPending', 'n2mLast', 'n2mWork', 'n2mDesc']).then(({ n2mPending, n2mLast, n2mWork, n2mDesc }) => {
  // 가장 최근 것: 방금 가져온 매물(n2mWork) / 매경에 보낸 매물(n2mPending·n2mLast)
  const cands = [n2mWork && [n2mWork.listing, n2mWork.at], n2mPending && [n2mPending.listing, n2mPending.createdAt], n2mLast && [n2mLast.listing, n2mLast.at]]
    .filter((c) => c && c[0]).sort((a, b) => (b[1] || 0) - (a[1] || 0));
  const last = cands.length ? cands[0][0] : null;
  if (last) {
    show(last);
    if (n2mDesc && String(n2mDesc.articleNo) === String(last.articleNo || '') && n2mDesc.text) { $('description').value = n2mDesc.text; updateCount(); }
    setStatus('직전에 보낸 매물 정보입니다. 새 매물은 ①을 눌러주세요.');
  }
}));

// ---------- 사용자 등록 (처음 1회) + 하루 1회 사용 보고 ----------
const EMAIL_RX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
async function initReg() {
  const { n2mUsage } = await chrome.storage.local.get('n2mUsage');
  const ok = n2mUsage && n2mUsage.email;
  $('reg').style.display = ok ? 'none' : 'block';
  $('app').style.display = ok ? 'block' : 'none';
  if (ok) {
    $('regInfo').textContent = `버전 ${chrome.runtime.getManifest().version} · 사용자: ${n2mUsage.email} · 처음 사용 ${n2mUsage.firstUse} · ${n2mUsage.useDays || 1}일째`;
    if (n2mUsage.blocked) showBlocked(n2mUsage);
    chrome.runtime.sendMessage({ type: 'N2M_REPORT' }, () => void chrome.runtime.lastError);
    const s = await chrome.runtime.sendMessage({ type: 'N2M_CHECK' }).catch(() => null);
    if (s && s.blocked) showBlocked((await chrome.storage.local.get('n2mUsage')).n2mUsage);
    const { n2mUsage: now, n2mUses: wait = [] } = await chrome.storage.local.get(['n2mUsage', 'n2mUses']);
    if (now.quota) $('regInfo').textContent += ` · 이번 달 ${now.quota.used + wait.length} / ${now.quota.n}건 등록`;
    if (s && !s.blocked) { $('blocked').style.display = 'none'; $('app').style.display = 'block'; }
  }
}
function showBlocked(u) {
  $('app').style.display = 'none';
  $('reg').style.display = 'none';
  $('blocked').style.display = 'block';
  const why = N2M.blockReason(u);
  $('blockedTitle').textContent = why.title;
  $('blockedText').textContent = why.text;
  $('blockedInfo').textContent = `이메일: ${u.email} · 기기 ID: ${u.deviceId}`;
}
// 한도를 다 썼을 때의 추가 결제 안내. 문구는 관리자 시트의 '한도안내' 탭에서 고침
function showLimit(text) {
  document.getElementById('limitBox')?.remove();
  const d = document.body.appendChild(Object.assign(document.createElement('dialog'), { id: 'limitBox' })), h = document.createElement('h2'), p = document.createElement('p'), b = document.createElement('button');
  d.style.cssText = "border:0;border-radius:10px;padding:22px;max-width:380px;width:calc(100vw - 40px);box-sizing:border-box;font:15px/1.6 'Malgun Gothic',sans-serif;color:#14181f;background:#fff"; h.style.cssText = 'margin:0 0 10px;font-size:18px'; p.style.cssText = 'margin:0 0 16px;white-space:pre-line'; b.style.cssText = 'padding:9px 18px;font:inherit;cursor:pointer';
  h.textContent = '사용 한도 안내'; p.textContent = text; b.textContent = '확인'; b.onclick = () => d.remove(); d.append(h, p, b); d.showModal();
}
// 보내기 직전에 한 번 더 확인 (차단된 기기는 매경 화면을 열지 않음)
async function allowed(fill) { // fill: 등록 화면에 입력할 때만 대리점의 한 달 한도를 본다
  const s = await chrome.runtime.sendMessage({ type: 'N2M_CHECK' }).catch(() => null);
  if (s && s.blocked) {
    const { n2mUsage } = await chrome.storage.local.get('n2mUsage');
    showBlocked(n2mUsage || {});
    return false;
  }
  if (fill && s && s.full) { setStatus(`${s.reason}.`, true); showLimit(s.notice); return false; }
  return true;
}
$('btnReg').addEventListener('click', async () => {
  const email = $('regEmail').value.trim();
  if (!EMAIL_RX.test(email)) { $('regMsg').textContent = '이메일 주소를 확인해주세요.'; return; }
  const r = await chrome.runtime.sendMessage({ type: 'N2M_REGISTER', email });
  if (r && r.error) { $('regMsg').textContent = r.error; return; }
  await initReg();
});
initReg();
chrome.runtime.connect({ name: 'autoBackup' }); // 팝업이 닫히면 background가 자동 백업
globalThis.appReady = true; // 모든 코드를 읽었음 (update.js)
