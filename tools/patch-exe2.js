// Patch LaserMaker.exe:
//   1) force the license-status word to 2 right after the decode call
//   2) hide the two widgets inside Help -> Check for updates
//
// 1) 0xcc82  cmp qword ptr [rsp+0x60], 0   (6 bytes)
//    0xcc88  je  0xccef                    (2 bytes)
//    replaced with:
//    0xcc82  mov dword ptr [rsp+0x68], 2   (8 bytes)
//    The null-guard is dropped; src is non-null on this path in practice.
//
// 2) The update dialog setup routine (RVA 0xc1120) labels its button and its
//    "cannot update" label with setText. Repointing those calls at
//    QWidget::hide (IAT 0x17ed00) hides the widgets; the widget pointer is
//    already in rcx and the trailing QString destructors are unaffected.
//      0xc11b5  button  "Updated to the latest version"
//      0xc12fd  button  "Detect version update(V2.1.7)"
//      0xc13ef  label   "Users who cannot update ..."
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'LaserMaker.exe');
const OUT = path.join(__dirname, '..', 'LaserMaker.patched.exe');

const PATCHES = [
  [0xcc82, '48837c2460007465', 'c744246802000000', 'status word -> 2 after decode'],
  [0xc11b5, 'ff15cdd30b00', 'ff1545db0b00', 'update dialog: "latest version" button -> hide()'],
  [0xc12fd, 'ff1585d20b00', 'ff15fdd90b00', 'update dialog: "detect update" button -> hide()'],
  [0xc13ef, 'ff1533d00b00', 'ff150bd90b00', 'update dialog: "cannot update" label -> hide()'],
];

const pe = parsePE(SRC);
const buf = Buffer.from(pe.buf);
for (const [rva, orig, patch, note] of PATCHES) {
  const off = pe.rva2off(rva);
  if (off < 0) throw new Error(`0x${rva.toString(16)} not mapped`);
  const cur = buf.subarray(off, off + orig.length / 2).toString('hex');
  if (cur !== orig) throw new Error(`0x${rva.toString(16)} expected ${orig} got ${cur}`);
  buf.set(Buffer.from(patch, 'hex'), off);
  console.log(`0x${rva.toString(16).padStart(6, '0')}  ${orig} -> ${patch}  ${note}`);
}
fs.writeFileSync(OUT, buf);
console.log('written:', OUT);
