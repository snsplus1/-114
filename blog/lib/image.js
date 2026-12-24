export const toJpeg = (c, q = 0.92) => new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('이미지 변환 실패'))), 'image/jpeg', q));
const FALLBACK = '"Malgun Gothic","NanumGothic","Apple SD Gothic Neo",sans-serif';
let loadedFont = null;

export async function useFont(file) {
  if (loadedFont) { document.fonts.delete(loadedFont); loadedFont = null; }
  if (!file) return;
  const f = new FontFace('ThumbFont', await file.arrayBuffer());
  await f.load();
  document.fonts.add(f);
  loadedFont = f;
}
export const family = () => (loadedFont ? `ThumbFont,${FALLBACK}` : FALLBACK);

// 1·2행 빨강, 3행 흰색. 글자가 폭을 넘으면 자동으로 줄인다.
export async function makeThumbnail([t1, t2, t3], { bg, size = 150 } = {}) {
  const W = 1280, H = 720, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  if (bg) {
    const b = await createImageBitmap(bg), k = Math.max(W / b.width, H / b.height);
    x.drawImage(b, (W - b.width * k) / 2, (H - b.height * k) / 2, b.width * k, b.height * k);
  } else {
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, 'rgb(255,215,0)'); g.addColorStop(1, 'rgb(225,175,60)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  const font = px => `bold ${px}px ${family()}`;
  let rows = [[t1, '#dc1e1e', '#fff', 14], [t2, '#dc1e1e', '#fff', 14], [t3, '#fff', '#000', 10]].filter(r => r[0]).map(([t, fill, line, lw]) => {
    let px = size;
    for (; px > 40; px -= 5) { x.font = font(px); if (x.measureText(t).width <= W * 0.9) break; }
    return { t, fill, line, lw, px };
  });
  const height = () => rows.reduce((a, r) => a + r.px * 1.25, 0);
  const total = height();
  if (total > H * 0.94) rows = rows.map(r => ({ ...r, px: r.px * H * 0.94 / total }));
  let y = (H - height()) / 2;
  for (const r of rows) {
    x.font = font(r.px); x.lineWidth = r.lw; x.strokeStyle = r.line; x.fillStyle = r.fill;
    y += r.px * 0.625;
    x.strokeText(r.t, W / 2, y); x.fillText(r.t, W / 2, y);
    y += r.px * 0.625;
  }
  return toJpeg(c);
}

// 업로드용으로 크기를 맞추고, 원하면 파란 테두리와 문구(caption), 반투명 흰 배경의 워터마크(mark)를 넣는다.
export async function preparePhoto(blob, { caption = '', mark = '', markSize = 'L', markOpacity = 65, markY = 0 } = {}) {
  if (blob.type === 'image/gif' && !mark) return blob;
  const b = await createImageBitmap(blob), k = Math.min(1, 1600 / b.width), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  x.drawImage(b, 0, 0, c.width, c.height);
  if (caption) {
    x.strokeStyle = '#0000ff'; x.lineWidth = 6; x.strokeRect(0, 0, c.width, c.height);
    const px = Math.max(18, Math.round(c.width / 28));
    x.font = `bold ${px}px ${family()}`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const w = Math.min(x.measureText(caption).width + px, c.width - 12);
    x.fillStyle = 'rgba(255,255,255,.6)'; const y = !mark ? c.height / 2 : markY < 0 ? px * 1.6 : c.height - px * 1.6; // 워터마크와 겹치지 않는 쪽으로
    x.fillRect((c.width - w) / 2, y - px, w, px * 2);
    x.fillStyle = '#000'; x.fillText(caption, c.width / 2, y, c.width - 24);
  }
  if (mark) {
    let px = Math.round(Math.min(c.width / 10, c.height / 5));
    for (; px > 14; px -= 2) { x.font = `bold ${px}px ${family()}`; if (x.measureText(mark).width <= c.width * 0.85) break; }
    // 사진에 맞춘 크기를 '대'로 보고 중·소는 그 비율로 줄인다.
    px = Math.max(14, Math.round(px * ({ M: 0.7, S: 0.45 }[markSize] || 1))); x.font = `bold ${px}px ${family()}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // 배경은 글자보다 약간만 크게. 실제 글자 높이를 재서 위아래 여백을 같게 한다.
    const m = x.measureText(mark), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent, h = up + down + px * 0.4, w = Math.min(m.width + px * 0.6, c.width);
    // 가운데가 0, 위로 +50, 아래로 -50. 배경이 사진 밖으로 나가지 않게 한다.
    const mid = c.height / 2 - (c.height - h) * markY / 100, a = markOpacity / 100;
    x.fillStyle = `rgba(255,255,255,${a})`; x.fillRect((c.width - w) / 2, mid - h / 2, w, h);
    x.fillStyle = `rgba(34,34,34,${Math.min(1, a * 1.3)})`; x.fillText(mark, c.width / 2, mid + (up - down) / 2, c.width * 0.95);
  }
  return toJpeg(c);
}
