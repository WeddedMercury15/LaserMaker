// Patch LaserMaker.exe: right after the license-status decode call, force the
// status word to 2, then let the original flow continue untouched.
//   0xcc82  cmp qword ptr [rsp+0x60], 0   (6 bytes)
//   0xcc88  je  0xccef                    (2 bytes)
// replaced with:
//   0xcc82  mov dword ptr [rsp+0x68], 2   (8 bytes)
// The null-guard is dropped; src is non-null on this path in practice.
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'LaserMaker.exe');
const OUT = path.join(__dirname, '..', 'LaserMaker.patched.exe');

const PATCHES = [
  [0xcc82, '48837c24600074 65'.replace(/ /g, ''), 'c744246802000000', 'status word -> 2 after decode'],
];

const pe = parsePE(SRC);
const buf = Buffer.from(pe.buf);
for (const [rva, orig, patch, note] of PATCHES) {
  const off = pe.rva2off(rva);
  const cur = buf.subarray(off, off + orig.length / 2).toString('hex');
  if (cur !== orig) throw new Error(`0x${rva.toString(16)} expected ${orig} got ${cur}`);
  buf.set(Buffer.from(patch, 'hex'), off);
  console.log(`0x${rva.toString(16)}  ${orig} -> ${patch}  ${note}`);
}
fs.writeFileSync(OUT, buf);
console.log('written:', OUT);
