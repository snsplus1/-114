/* 가져오기.py가 만든 파일입니다. 직접 고치지 마세요. */
// 엑셀 파일 만들기와 열기 암호 걸기(Office 표준 AES-256). 외부 라이브러리와 서버를 쓰지 않는다.
globalThis.Xlsx = (() => {
  const enc = new TextEncoder(), S = crypto.subtle;
  const join = (...a) => { const l = a.map(x => (x instanceof Uint8Array ? x : new Uint8Array(x))), o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; };
  const le = (n, size) => { const o = new Uint8Array(size); for (let i = 0; i < size; i++) { o[i] = n % 256; n = Math.floor(n / 256); } return o; };
  const T = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  const crc = b => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  async function zip(files) {
    const body = [], dir = []; let at = 0;
    for (const [name, text] of Object.entries(files)) {
      const raw = enc.encode(text), n = enc.encode(name), z = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
      const head = join(le(20, 2), le(0x800, 2), le(8, 2), le(0, 2), le(0x21, 2), le(crc(raw), 4), le(z.length, 4), le(raw.length, 4), le(n.length, 2), le(0, 2));
      body.push(join(le(0x04034b50, 4), head, n, z));
      dir.push(join(le(0x02014b50, 4), le(20, 2), head, le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(at, 4), n));
      at += body.at(-1).length;
    }
    const d = join(...dir);
    return join(...body, d, le(0x06054b50, 4), le(0, 4), le(dir.length, 2), le(dir.length, 2), le(d.length, 4), le(at, 4), le(0, 2));
  }
  const x = t => String(t ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const col = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  // sheets: [{ name, head: [이름], widths: [칸 너비], rows: [[값]] }]. 글자는 모두 글자로 넣어 수식으로 실행되지 않는다.
  async function build(sheets) {
    const cell = (v, r, c, s) => (typeof v === 'number' && isFinite(v) ? `<c r="${col(c)}${r}" s="${s}"><v>${v}</v></c>` : v === '' || v == null ? '' : `<c r="${col(c)}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`);
    const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006/';
    const f = {
      '[Content_Types].xml': `${H}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
      '_rels/.rels': `${H}<Relationships xmlns="${P}relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
      'xl/workbook.xml': `${H}<workbook xmlns="${M}" xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${x(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
      'xl/_rels/workbook.xml.rels': `${H}<Relationships xmlns="${P}relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
      'xl/styles.xml': `${H}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE7FB"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>`,
    };
    sheets.forEach((s, i) => {
      f[`xl/worksheets/sheet${i + 1}.xml`] = `${H}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"${i ? '' : ' tabSelected="1"'}><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${s.head.map((_, c) => `<col min="${c + 1}" max="${c + 1}" width="${s.widths?.[c] || 14}" customWidth="1"/>`).join('')}</cols><sheetData>${[s.head, ...s.rows].map((r, n) => `<row r="${n + 1}">${r.map((v, c) => cell(v, n + 1, c, n ? 0 : 1)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(s.head.length - 1)}${s.rows.length + 1}"/><pageSetup paperSize="9" orientation="landscape"/></worksheet>`;
    });
    return zip(f);
  }
  // ---------- 암호 (ECMA-376 agile encryption) ----------
  const sha = async (...a) => new Uint8Array(await S.digest('SHA-512', join(...a)));
  const hex = t => Uint8Array.from(t.match(/../g), h => parseInt(h, 16));
  const b64 = b => btoa(String.fromCharCode(...b));
  async function aes(key, iv, data) { // 채움 없이 암호화: WebCrypto가 붙인 마지막 한 칸을 뗀다
    const k = await S.importKey('raw', key, 'AES-CBC', false, ['encrypt']), pad = join(data, new Uint8Array((16 - (data.length % 16)) % 16));
    return new Uint8Array(await S.encrypt({ name: 'AES-CBC', iv: iv.slice(0, 16) }, k, pad)).slice(0, pad.length);
  }
  const rnd = n => crypto.getRandomValues(new Uint8Array(n));
  const SPIN = 100000;
  async function lock(file, password) {
    const salt = rnd(16), key = rnd(32), ps = rnd(16), pieces = [le(file.length, 8)];
    for (let i = 0; i * 4096 < file.length; i++) pieces.push(await aes(key, await sha(salt, le(i, 4)), file.slice(i * 4096, i * 4096 + 4096)));
    let pack = join(...pieces);
    const pw = new Uint8Array(password.length * 2); for (let i = 0; i < password.length; i++) { const c = password.charCodeAt(i); pw[i * 2] = c & 255; pw[i * 2 + 1] = c >> 8; }
    let h = await sha(ps, pw); const buf = new Uint8Array(68);
    for (let i = 0; i < SPIN; i++) { buf[0] = i & 255; buf[1] = (i >> 8) & 255; buf[2] = (i >> 16) & 255; buf.set(h, 4); h = new Uint8Array(await S.digest('SHA-512', buf)); }
    const wrap = async (block, data) => b64(await aes((await sha(h, hex(block))).slice(0, 32), ps, data));
    const test = rnd(16), mk = rnd(64);
    const v1 = await wrap('fea7d2763b4b9e79', test), v2 = await wrap('d7aa0f6d3061344e', await sha(test)), v3 = await wrap('146e0be7abacd0d6', key);
    const mac = new Uint8Array(await S.sign('HMAC', await S.importKey('raw', mk, { name: 'HMAC', hash: 'SHA-512' }, false, ['sign']), pack));
    const i1 = b64(await aes(key, await sha(salt, hex('5fb2ad010cb9e1f6')), mk)), i2 = b64(await aes(key, await sha(salt, hex('a0677f02b22c8433')), mac));
    const P = 'http://schemas.microsoft.com/office/2006/', A = 'blockSize="16" keyBits="256" hashSize="64" cipherAlgorithm="AES" cipherChaining="ChainingModeCBC" hashAlgorithm="SHA512"';
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n<encryption xmlns="${P}encryption" xmlns:p="${P}keyEncryptor/password"><keyData saltSize="16" ${A} saltValue="${b64(salt)}"/><dataIntegrity encryptedHmacKey="${i1}" encryptedHmacValue="${i2}"/><keyEncryptors><keyEncryptor uri="${P}keyEncryptor/password"><p:encryptedKey spinCount="${SPIN}" saltSize="16" ${A} saltValue="${b64(ps)}" encryptedVerifierHashInput="${v1}" encryptedVerifierHashValue="${v2}" encryptedKeyValue="${v3}"/></keyEncryptor></keyEncryptors></encryption>`;
    return cfb([['EncryptionInfo', join([4, 0, 4, 0, 0x40, 0, 0, 0], enc.encode(xml.padEnd(4200, ' ')))], ['EncryptedPackage', pack]]);
  }
  // 두 자료를 담는 Office 복합 파일. 4096바이트 미만 자료는 다른 방식으로 담아야 하므로 호출 쪽에서 넘지 않게 한다.
  function cfb(streams) {
    const sec = n => Math.ceil(n / 512), data = streams.reduce((n, s) => n + sec(s[1].length), 0);
    let fats = 1; while (fats * 128 < fats + 1 + data) fats++;
    if (fats > 109 || streams.some(s => s[1].length < 4096)) throw new Error('엑셀 파일 크기가 맞지 않습니다');
    const fat = new Uint32Array(fats * 128).fill(0xffffffff), starts = [];
    for (let i = 0; i < fats; i++) fat[i] = 0xfffffffd;
    fat[fats] = 0xfffffffe;
    let at = fats + 1;
    for (const [, d] of streams) { starts.push(at); const n = sec(d.length); for (let i = 0; i < n; i++) fat[at + i] = i === n - 1 ? 0xfffffffe : at + i + 1; at += n; }
    const head = new Uint8Array(512), hv = new DataView(head.buffer);
    head.set(hex('d0cf11e0a1b11ae1')); hv.setUint16(24, 0x3e, true); hv.setUint16(26, 3, true); hv.setUint16(28, 0xfffe, true); hv.setUint16(30, 9, true); hv.setUint16(32, 6, true);
    hv.setUint32(44, fats, true); hv.setUint32(48, fats, true); hv.setUint32(56, 4096, true); hv.setUint32(60, 0xfffffffe, true); hv.setUint32(68, 0xfffffffe, true);
    for (let i = 0; i < 109; i++) hv.setUint32(76 + i * 4, i < fats ? i : 0xffffffff, true);
    const dir = new Uint8Array(512), dv = new DataView(dir.buffer), NONE = 0xffffffff;
    const entry = (i, name, type, left, right, child, start, size) => {
      const o = i * 128; for (let k = 0; k < name.length; k++) dv.setUint16(o + k * 2, name.charCodeAt(k), true);
      dv.setUint16(o + 64, name ? name.length * 2 + 2 : 0, true); dir[o + 66] = type; dir[o + 67] = 1;
      dv.setUint32(o + 68, left, true); dv.setUint32(o + 72, right, true); dv.setUint32(o + 76, child, true); dv.setUint32(o + 116, start, true); dv.setUint32(o + 120, size, true);
    };
    entry(0, 'Root Entry', 5, NONE, NONE, 2, 0xfffffffe, 0);
    entry(1, streams[0][0], 2, NONE, NONE, NONE, starts[0], streams[0][1].length);
    entry(2, streams[1][0], 2, 1, NONE, NONE, starts[1], streams[1][1].length);
    entry(3, '', 0, NONE, NONE, NONE, 0, 0);
    return join(head, fat.buffer, dir, ...streams.flatMap(([, d]) => [d, new Uint8Array(sec(d.length) * 512 - d.length)]));
  }
  async function locked(sheets, password) {
    let f = await build(sheets);
    if (f.length < 4200) { // 아주 작은 파일은 zip 설명 칸을 채워 최소 크기를 맞춘다
      const n = 4200 - f.length; f = join(f.slice(0, -2), le(n, 2), new Uint8Array(n).fill(32));
    }
    return lock(f, password);
  }
  return { build, locked };
})();
