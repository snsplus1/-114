// 매물 보고서 페이지: 팝업에서 넘긴 매물(n2mReport)로 보고서를 그리고 PNG/PDF로 저장
const $ = (id) => document.getElementById(id);
const THEMES = {
  red: { c: '#d92b2b', tint: '#fdeeee', line: '#f3c4c4', phone: '#d92b2b' },
  blue: { c: '#2f63e6', tint: '#eef3ff', line: '#c9d7fb', phone: '#e03131' },
  black: { c: '#222222', tint: '#f1f2f4', line: '#d5d7db', phone: '#e03131' },
  green: { c: '#1f9d55', tint: '#eaf7ef', line: '#bfe6cf', phone: '#1f9d55' },
  pink: { c: '#d6246e', tint: '#fdeef5', line: '#f6c3d9', phone: '#d6246e' },
};
const MAX_PHOTOS = 6;
let L = {}, office = {}, color = 'blue', selected = [], photoData = {};
let descOn = true, descHide = []; // 설명 넣기 여부, 뺀 항목 이름(예: '관리비') – 다음 보고서에도 기억

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const send = (msg) => new Promise((res) => chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; res(r || {}); }));
const msg = (t) => { $('msg').textContent = t || ''; };

// 만원 → "3,000만" / "1억 5,000만" / "1억"
function man(v) {
  const n = Math.round(+String(v == null ? '' : v).replace(/,/g, ''));
  if (!n) return '';
  const eok = Math.floor(n / 10000), rest = n % 10000;
  return (eok ? eok + '억' : '') + (eok && rest ? ' ' : '') + (rest ? rest.toLocaleString() + '만' : '');
}
function priceText() {
  const g = L.offerGbn;
  if (g === 'S') return man(L.dealPrice) ? `매매 ${man(L.dealPrice)}` : '';
  if (g === 'L') return man(L.deposit) ? `전세 ${man(L.deposit)}` : '';
  const d = man(L.deposit) || '0', r = man(L.rent);
  return `보증금 ${d}` + (r ? ` / ${g === 'T' ? '단기 ' : ''}월세 ${r}` : '');
}
const area = (v) => (+v ? `${+v}m² (${(+v / 3.3058).toFixed(1)}평)` : '');
const floorName = (f) => {
  f = String(f || '').trim();
  const b = f.match(/^(?:B|지하|-)\s*(\d+)$/i);
  return b ? `지하${b[1]}층` : f ? (/층$/.test(f) ? f : `${f}층`) : '';
};
const cityShort = (c) => String(c || '').replace(/특별자치시|특별자치도|특별시|광역시/, '').replace(/^서울시$/, '서울');
const today = () => { const d = new Date(); return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`; };

// 보고서용 설명: "주요 매물 정보" 줄부터 이어지는 ✅ 목록까지만 (앞 인사말·뒤 반복문구 제외). 못 찾으면 전체.
function reportDesc(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const isItem = (l) => /^\s*(✅|☑️?|✔️?|-|•|·)/.test(l) && /[:：]/.test(l);
  let start = lines.findIndex((l) => /주요\s*매물\s*정보/.test(l));
  let from = start >= 0 ? start + 1 : lines.findIndex(isItem);
  if (from < 0) return String(text || '').trim();
  while (from < lines.length && !lines[from].trim()) from++;
  let end = from;
  while (end < lines.length && isItem(lines[end])) end++;
  if (end === from) return String(text || '').trim();
  // 값이 없거나 "=====" 같은 기호뿐인 항목은 뺌
  return lines.slice(start >= 0 ? start : from, end).filter((l) => !isItem(l) || /[:：].*[가-힣A-Za-z0-9]/.test(l))
    .map((l) => l.trim()).join('\n');
}

// 설명 넣기/빼기 + 항목별 선택
const itemLabel = (l) => l.replace(/^\s*(✅|☑️?|✔️?|-|•|·)\s*/, '').split(/[:：]/)[0].trim();
function renderDesc() {
  const lines = reportDesc(L.description).split('\n').filter((l) => l.trim());
  const items = lines.filter((l) => /[:：]/.test(l));
  const shown = lines.filter((l) => !/[:：]/.test(l) || !descHide.includes(itemLabel(l)));
  const anyItem = shown.some((l) => /[:：]/.test(l));
  const text = (items.length && !anyItem ? [] : shown).join('\n');
  $('desc').textContent = text;
  $('desc').classList.toggle('hide', !descOn || !text);
  $('descOn').checked = descOn;
  $('descPick').classList.toggle('alloff', !descOn);
  $('descItems').innerHTML = items.map((l) => {
    const k = itemLabel(l);
    return `<span class="di${descHide.includes(k) ? ' off' : ''}" data-k="${esc(k)}" title="${esc(l)}">${esc(k)}</span>`;
  }).join('');
  // 설명도 업소 사진도 없으면 점선 줄도 숨김
  document.querySelector('.descRow').classList.toggle('hide', $('desc').classList.contains('hide') && !office.photo);
}
function saveDescPrefs() { chrome.storage.local.set({ n2mDescPrefs: { on: descOn, hide: descHide } }); }

function render() {
  const t = THEMES[color] || THEMES.blue;
  const sh = $('sheet');
  sh.style.setProperty('--c', t.c); sh.style.setProperty('--tint', t.tint);
  sh.style.setProperty('--line', t.line); sh.style.setProperty('--phone', t.phone);
  document.querySelectorAll('.sw').forEach((s) => s.classList.toggle('on', s.dataset.c === color));

  const name = office.name || '업소명';
  $('hName').textContent = name;
  $('hMeta').textContent = `매물번호 ${L.articleNo || '-'} · ${today()}`;
  $('fName').textContent = name;
  $('fSub').textContent = [office.ceo && `담당 대표 공인중개사 ${office.ceo}`, office.reg && `등록번호 ${office.reg}`].filter(Boolean).join(' · ');
  $('fTel').textContent = office.tel ? `☎ ${office.tel}` : '';
  $('ophoto').innerHTML = office.photo ? `<img src="${office.photo}">` : '';
  $('ophoto').classList.toggle('hide', !office.photo);
  if ($('descItems')) renderDesc();
  document.querySelectorAll('.wm').forEach((w) => { w.textContent = name; });
}

function renderStatic() {
  $('badge').textContent = [N2M.OFFERINGS[L.offeringsGbn], N2M.TRADE[L.offerGbn]].filter(Boolean).join(' · ') || '매물';
  $('title').textContent = L.feature || L.complexName || '';
  $('addr').textContent = '주소: ' + [cityShort(L.city), L.gu, L.dongArea, L.jibun].filter(Boolean).join(' ');
  $('price').textContent = priceText();
  const unit = N2M.unitPrice(L);
  if (unit) $('price').insertAdjacentHTML('beforeend', `<div class="unit">평단가 ${esc(man(unit))}원 / 3.3㎡</div>`);
  // 매매는 종류(건물·토지·아파트·빌라)마다 다른 네이버 기본 정보 항목을 그대로 표로
  const sale = L.offerGbn === 'S' && Array.isArray(L.info) && L.info.length;
  $('sheet').classList.toggle('sale', !!sale);
  const rows = sale ? N2M.infoItems(L).filter((r) => !/^(매매가|평단가|매물번호|매물종류)$/.test(r[0])) : [
    ['전용면적', area(L.exclusiveSpace)],
    ['공급면적', area(L.supplySpace)],
    ['해당층', [floorName(L.floor), floorName(L.totalFloor)].filter(Boolean).join(' / ')],
    ['관리비', L.managementFee ? (/[만원]/.test(L.managementFee) ? L.managementFee : `${L.managementFee}원`) : ''],
    ['입주가능일', L.moveIn || ''],
  ].filter((r) => r[1]);
  $('rows').innerHTML = rows.map((r) => `<tr><td>${esc(r[0])}</td><td contenteditable="true">${esc(r[1])}</td></tr>`).join('');
  const tags = (L.facilities || []).slice(0, 10);
  $('tags').innerHTML = tags.map((x) => `<span class="tag" contenteditable="true">${esc(x)}</span>`).join('');
  $('tags').classList.toggle('hide', !tags.length);
  renderDesc();
}

function renderPhotos() {
  const name = office.name || '업소명';
  $('photos').innerHTML = selected.map((u) =>
    `<div class="ph">${photoData[u] ? `<img src="${photoData[u]}">` : ''}<div class="wm">${esc(name)}</div></div>`).join('');
  $('photos').classList.toggle('hide', !selected.length);
  $('photos').className = 'photos' + (selected.length ? ' n' + selected.length : ' hide');
  $('pickCount').value = String(Math.max(1, selected.length));
  document.querySelectorAll('#picker img').forEach((img) => img.classList.toggle('on', selected.includes(img.dataset.u)));
  $('pickInfo').textContent = (L.photos || []).length
    ? `아래 사진을 눌러 넣고 빼세요 (1~${MAX_PHOTOS}장, 지금 ${selected.length}장)`
    : '네이버 매물에서 사진을 찾지 못했습니다. 매물 상세에서 사진이 보이는 상태로 다시 가져와 주세요.';
}

async function loadPhoto(u) {
  if (photoData[u]) return;
  let r = await send({ type: 'N2M_IMAGE', url: u }); // 원본. 받지 못하면 작은 사진을 쓴다
  if (!r || !r.dataUrl) r = await send({ type: 'N2M_IMAGE', url: u + '?type=m562' });
  photoData[u] = r.dataUrl || '';
  if (!r.dataUrl) msg('사진 일부를 불러오지 못했습니다: ' + (r.error || ''));
}

async function loadMap() {
  if (!+L.lat || !+L.lng) { $('sheet').classList.add('nomap'); return; }
  const r = await send({ type: 'N2M_STATIC_MAP', lng: L.lng, lat: L.lat, w: 640, h: 480 });
  if (r.dataUrl) { $('map').innerHTML = `<img src="${r.dataUrl}">`; $('sheet').classList.remove('nomap'); }
  else { $('sheet').classList.add('nomap'); msg('지도 없이 만들었습니다: ' + (r.error || '')); }
}

function buildPicker() {
  const box = $('picker');
  (L.photos || []).forEach((u) => {
    const img = document.createElement('img');
    img.src = u + '?type=m562'; img.dataset.u = u; img.referrerPolicy = 'no-referrer';
    img.addEventListener('click', async () => {
      if (selected.includes(u)) {
        if (selected.length <= 1) { msg('사진은 최소 1장입니다.'); return; }
        selected = selected.filter((x) => x !== u);
      } else {
        if (selected.length >= MAX_PHOTOS) { msg(`사진은 최대 ${MAX_PHOTOS}장입니다. 먼저 다른 사진을 빼주세요.`); return; }
        selected.push(u); await loadPhoto(u);
      }
      msg(''); renderPhotos();
    });
    box.appendChild(img);
  });
}

// ---------- 저장 ----------
async function exportPng() {
  msg('이미지 만드는 중...');
  const node = $('sheet');
  const w = node.offsetWidth, h = node.offsetHeight;
  const clone = node.cloneNode(true);
  clone.querySelectorAll('[contenteditable]').forEach((e) => e.removeAttribute('contenteditable'));
  clone.style.cssText = node.style.cssText;
  const xhtml = new XMLSerializer().serializeToString(clone);
  const css = $('sheetCss').textContent;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><foreignObject x="0" y="0" width="${w}" height="${h}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml"><style>${css}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  try { await img.decode(); } catch (e) { msg('이미지 만들기 실패: ' + e.message); return; }
  const scale = Math.min(3, Math.sqrt(4e7 / (w * h)), 16000 / h);
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.scale(scale, scale); ctx.drawImage(img, 0, 0);
  cv.toBlob((blob) => {
    if (!blob) { msg('이미지 만들기 실패'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `매물보고서_${L.articleNo || 'listing'}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    msg('PNG로 저장했습니다 (다운로드 폴더).');
  }, 'image/png');
}

// ---------- 시작 ----------
(async () => {
  const st = await chrome.storage.local.get(['n2mReport', 'n2mOffice']);
  if (!st.n2mReport || !st.n2mReport.listing) { msg('보고서로 만들 매물이 없습니다. 팝업에서 매물을 가져온 뒤 다시 눌러주세요.'); return; }
  L = st.n2mReport.listing;
  color = THEMES[st.n2mReport.color] ? st.n2mReport.color : 'blue';
  office = st.n2mOffice || {};
  document.title = `매물 보고서 ${L.articleNo || ''}`;

  renderStatic();
  const { n2mPhotoCount, n2mDescPrefs } = await chrome.storage.local.get(['n2mPhotoCount', 'n2mDescPrefs']);
  if (n2mDescPrefs) { descOn = n2mDescPrefs.on !== false; descHide = Array.isArray(n2mDescPrefs.hide) ? n2mDescPrefs.hide : []; renderDesc(); }
  selected = (L.photos || []).slice(0, Math.min(MAX_PHOTOS, Math.max(1, +n2mPhotoCount || MAX_PHOTOS)));
  buildPicker();
  render(); renderPhotos();
  msg('사진·지도 불러오는 중...');
  await Promise.all([loadMap(), ...selected.map(loadPhoto)]);
  renderPhotos(); render();
  if (/불러오는 중/.test($('msg').textContent)) msg('');
})();

document.querySelectorAll('.sw').forEach((s) => s.addEventListener('click', async () => {
  color = s.dataset.c; render();
  const st = await chrome.storage.local.get('n2mReport');
  if (st.n2mReport) { st.n2mReport.color = color; chrome.storage.local.set({ n2mReport: st.n2mReport }); }
}));
// 팝업에서 업소 정보를 바꾸면 바로 반영
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.n2mOffice) { office = ch.n2mOffice.newValue || {}; render(); renderPhotos(); }
  // 팝업의 매물설명 칸을 고치면 보고서 설명도 바로 바뀜
  const nv = ch.n2mReport && ch.n2mReport.newValue;
  if (nv && nv.listing && String(nv.listing.articleNo || '') === String(L.articleNo || '') && nv.listing.description != null) {
    L.description = nv.listing.description;
    renderDesc();
  }
});
// 사진 장수 1~6: 줄이면 뒤에서 빼고, 늘리면 아직 안 넣은 사진을 앞에서부터 추가
$('pickCount').addEventListener('change', async () => {
  const n = Math.min(MAX_PHOTOS, Math.max(1, +$('pickCount').value || MAX_PHOTOS));
  if (n < selected.length) selected = selected.slice(0, n);
  else (L.photos || []).forEach((u) => { if (selected.length < n && !selected.includes(u)) selected.push(u); });
  if (selected.length < n) msg(`가져온 사진이 ${selected.length}장뿐입니다.`); else msg('');
  await Promise.all(selected.map(loadPhoto));
  renderPhotos();
  chrome.storage.local.set({ n2mPhotoCount: n });
});
$('descOn').addEventListener('change', () => { descOn = $('descOn').checked; renderDesc(); saveDescPrefs(); });
$('descItems').addEventListener('click', (e) => {
  const el = e.target.closest('.di');
  if (!el) return;
  const k = el.dataset.k;
  descHide = descHide.includes(k) ? descHide.filter((x) => x !== k) : descHide.concat(k);
  renderDesc(); saveDescPrefs();
});
$('btnPrint').addEventListener('click', () => window.print());
$('btnPng').addEventListener('click', exportPng);
