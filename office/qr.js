/* 휴대폰 연결용 QR 코드. 크기 6, 오류 보정 L 하나만 쓴다(주소 134글자까지). 그림은 SVG */
globalThis.Qr = (() => {
  const N = 41, DATA = 68, EC = 18, exp = [], log = []; for (let i = 0, x = 1; i < 255; i++) { exp[i] = x; log[x] = i; x <<= 1; if (x > 255) x ^= 285; } for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
  let gen = [1]; for (let i = 0; i < EC; i++) { const g = Array(gen.length + 1).fill(0); gen.forEach((c, j) => { g[j] ^= c; g[j + 1] ^= c && exp[log[c] + i]; }); gen = g; }
  const ecc = d => { const r = [...d, ...Array(EC).fill(0)]; for (let i = 0; i < d.length; i++) { const f = r[i]; if (f) gen.forEach((c, j) => { r[i + j] ^= exp[log[c] + log[f]]; }); } return r.slice(d.length); };
  function grid(text) {
    const b = [...new TextEncoder().encode(text)]; if (b.length > 134) return null;
    let bits = '0100' + b.length.toString(2).padStart(8, 0) + b.map(x => x.toString(2).padStart(8, 0)).join(''); bits += '0'.repeat(Math.min(4, DATA * 16 - bits.length)); bits += '0'.repeat((8 - bits.length % 8) % 8);
    const d = bits.match(/.{8}/g).map(x => parseInt(x, 2)); for (let i = 0; d.length < DATA * 2; i++) d.push(i % 2 ? 17 : 236);
    const A = [d.slice(0, DATA), d.slice(DATA)], E = A.map(ecc), out = []; for (let i = 0; i < DATA; i++) out.push(A[0][i], A[1][i]); for (let i = 0; i < EC; i++) out.push(E[0][i], E[1][i]);
    const s = out.map(x => x.toString(2).padStart(8, 0)).join('') + '0000000', m = Array.from({ length: N }, () => Array(N).fill(null)), set = (r, c, v) => { if (r >= 0 && c >= 0 && r < N && c < N) m[r][c] = v ? 1 : 0; };
    for (const [y, x] of [[0, 0], [0, N - 7], [N - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) set(y + r, x + c, r >= 0 && r < 7 && c >= 0 && c < 7 && (r % 6 === 0 || c % 6 === 0 || (r > 1 && r < 5 && c > 1 && c < 5)));
    for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) set(34 + r, 34 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
    for (let i = 8; i < N - 8; i++) { m[6][i] = m[i][6] = i % 2 ? 0 : 1; }
    const f = '111011111000100'; // 오류 보정 L, 무늬 0
    for (let i = 0; i < 15; i++) { const v = +f[14 - i]; set(i < 6 ? i : i < 8 ? i + 1 : N - 15 + i, 8, v); set(8, i < 8 ? N - 1 - i : i < 9 ? 7 : 14 - i, v); } m[N - 8][8] = 1;
    let k = 0; for (let c = N - 1, up = true; c > 0; c -= 2, up = !up) { if (c === 6) c--; for (let i = 0; i < N; i++) { const r = up ? N - 1 - i : i; for (const x of [c, c - 1]) if (m[r][x] === null) m[r][x] = +s[k++] ^ ((r + x) % 2 ? 0 : 1); } }
    return m;
  }
  const svg = text => { const m = grid(text); return m && `<svg class="qr" viewBox="0 0 ${N + 8} ${N + 8}" role="img" aria-label="휴대폰 연결 QR 코드" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${N + 8}v${N + 8}H0z"/><path fill="#000" d="${m.flatMap((r, y) => r.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('')}"/></svg>`; };
  return { grid, svg };
})();
