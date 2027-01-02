export class StopError extends Error { constructor() { super('사용자가 중지했습니다.'); this.name = 'StopError'; } }

// 실행 제어: 중지 버튼을 누르면 진행 중인 대기와 네트워크 요청이 모두 끊긴다.
export class Control {
  constructor() { this.ac = new AbortController(); }
  get signal() { return this.ac.signal; }
  stop() { this.ac.abort(); }
  check() { if (this.signal.aborted) throw new StopError(); }
  sleep(ms) {
    this.check();
    return new Promise((res, rej) => {
      const onAbort = () => { clearTimeout(t); rej(new StopError()); };
      const t = setTimeout(() => { this.signal.removeEventListener('abort', onAbort); res(); }, ms);
      this.signal.addEventListener('abort', onAbort, { once: true });
    });
  }
  async waitFor(fn, timeout = 10000, step = 250) {
    const end = Date.now() + timeout;
    for (;;) {
      this.check();
      const v = await fn();
      if (v) return v;
      if (Date.now() > end) return null;
      await this.sleep(step);
    }
  }
}

export function blobToBase64(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}
export function base64ToBlob(b64, type) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type });
}

// 027195885 → 02-719-5885. 이미 나눠 적은 번호도 같은 모양으로 맞춘다.
export const fmtTel = text => (text || '').replace(/(?<![\d-])(?:0\d{1,3}|1[568]\d{2})[\d\-.() ]{2,12}\d(?![\d-])/g, m => {
  const d = m.replace(/\D/g, ''), p = d.match(/^(02|0[3-9]\d|01\d|050\d)(\d{3,4})(\d{4})$/) || d.match(/^(1\d{3})(\d{4})$/);
  return p ? p.slice(1).join('-') : m;
});

// 화면 읽기용으로 링크에 숨겨 둔 '새창 열림' 같은 글자를 뺀다.
export const dropNewWin = t => (t || '').replace(/[ \t]*(?:[\[(（]\s*)?새\s?창(?:으로)?\s?(?:열림|열기|열립니다|이동)(?:\s*[\])）])?|[ \t]*[\[(（]\s*새\s?창\s*[\])）]/g, '');
