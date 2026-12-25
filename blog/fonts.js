// 이 PC에 설치된 글꼴을 보여 주고, 고른 글꼴을 썸네일과 카드뉴스에 쓰게 저장한다.
// 확장은 정해진 폴더를 열 수 없어서 폴더 대신 크롬의 글꼴 목록을 쓴다. 사용자 폴더에 설치한 글꼴도 여기에 들어 있다.
import { putFiles, getFiles } from './lib/store.js';

const $ = id => document.getElementById(id);
const DIR = '%LocalAppData%\\Microsoft\\Windows\\Fonts';
const WINDOWS = /^(Malgun Gothic|(New )?Gulim(Che)?|Dotum(Che)?|Batang(Che)?|Gungsuh(Che)?|맑은 고딕|굴림체?|돋움체?|바탕체?|궁서체?)$/i; // 윈도우에 들어 있는 한글 글꼴
const say = (t, bad) => { $('msg').textContent = t; $('msg').className = bad ? 'err' : ''; };
let fonts = [], now = '';

// 한글이 들어 있는 글꼴인지: 없는 글자는 기본 글꼴로 그려지므로, 그림이 기본 글꼴과 같으면 한글이 없는 것이다.
const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
pen.canvas.width = 120; pen.canvas.height = 40;
const draw = f => { pen.clearRect(0, 0, 120, 40); pen.font = `28px ${f}`; pen.fillText('한글뷁', 2, 30); return pen.getImageData(0, 0, 120, 40).data.join(); };

async function load() {
  let got;
  try { got = await queryLocalFonts(); } catch (e) { say(`글꼴 목록을 읽지 못했습니다. 주소창 왼쪽의 설정 단추에서 글꼴을 허용해 주세요. (${e.message})`, true); return; }
  if (!got.length) { say('글꼴 사용을 허용해야 목록이 나옵니다. 주소창 왼쪽의 설정 단추에서 글꼴을 허용한 뒤 다시 눌러 주세요.', true); return; }
  $('askBox').hidden = true; say('글꼴을 읽는 중입니다. 글꼴이 많으면 10초 넘게 걸립니다.');
  const base = draw('"Malgun Gothic"');
  fonts = await Promise.all(got.map(async (data, i) => {
    const css = `L${i}`, face = new FontFace(css, `local("${data.postscriptName}"), local("${data.fullName}")`);
    const ok = await face.load().then(() => { document.fonts.add(face); return true; }, () => false);
    return { data, css, ok };
  }));
  for (const x of fonts) x.mine = x.ok && !WINDOWS.test(x.data.family) && draw(`${x.css},"Malgun Gothic"`) !== base;
  now = (await getFiles('font'))[0]?.name || '';
  $('bar').hidden = false; say(''); show();
}
function show() {
  const q = $('find').value.trim().toLowerCase(), list = fonts.filter(x => (x.mine || $('all').checked) && (!q || `${x.data.fullName} ${x.data.family}`.toLowerCase().includes(q)));
  $('count').textContent = `${list.length}개`;
  $('list').replaceChildren(...list.map(x => {
    const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('b'), n = document.createElement('span');
    b.type = 'button'; b.setAttribute('aria-pressed', now === fileName(x)); t.textContent = '전세 계약 확인'; t.style.fontFamily = `${x.css},"Malgun Gothic"`; n.textContent = x.data.fullName;
    b.append(t, n); b.onclick = () => use(x); li.append(b);
    return li;
  }));
}
const fileName = x => `${x.data.fullName}.ttf`;
async function use(x) {
  try {
    const bytes = await (await x.data.blob()).arrayBuffer();
    await new FontFace('Try', bytes).load();
    await putFiles('font', [new File([bytes], fileName(x))]);
  } catch (e) { say(`${x.data.fullName} 글꼴을 쓸 수 없습니다. 다른 글꼴을 골라 주세요. (${e.message})`, true); scrollTo(0, 0); return; }
  new BroadcastChannel('font').postMessage('changed');
  now = fileName(x); show(); say(`${x.data.fullName} 글꼴을 적용했습니다. 이 탭은 닫아도 됩니다.`); scrollTo(0, 0);
}
$('ask').onclick = load; $('find').oninput = show; $('all').onchange = show;
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(DIR); $('copy').textContent = '복사했습니다'; } catch { $('copy').textContent = DIR; } };
if ((await navigator.permissions.query({ name: 'local-fonts' }).catch(() => null))?.state === 'granted') load();
