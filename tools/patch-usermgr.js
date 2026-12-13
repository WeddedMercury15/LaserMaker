// Builds patched UserMgr.dll: hide the four license-page action buttons.
//
// The license page setup routine (RVA 0x7a0a0) labels each button with
// QAbstractButton::setText. Every one of those calls goes through the same IAT
// slot (0xfa638). Repointing the call at QWidget::hide (IAT 0xfa040) keeps the
// widget pointer already loaded in rcx and simply hides the button instead of
// setting its caption. The trailing QString destructor is unaffected.
//
//   0x7af08  Refresh Days            [ui+0x320]
//   0x7b030  Buy / Renew license     [ui+0x368]
//   0x7b09b  Disable license         [ui+0x370]
//   0x7b106  Deactivate license offline [ui+0x378]
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'UserMgr.dll');
const OUT = path.join(__dirname, '..', 'UserMgr.patched.dll');

const PATCHES = [
  [0x7af08, 'ff152af70700', 'ff1532f10700', 'Refresh Days -> hide()'],
  [0x7b030, 'ff1502f60700', 'ff150af00700', 'Buy/Renew license -> hide()'],
  [0x7b09b, 'ff1597f50700', 'ff159fef0700', 'Disable license -> hide()'],
  [0x7b106, 'ff152cf50700', 'ff1534ef0700', 'Deactivate license offline -> hide()'],
];

const pe = parsePE(SRC);
const buf = Buffer.from(pe.buf);
for (const [rva, orig, patch, note] of PATCHES) {
  const off = pe.rva2off(rva);
  if (off < 0) throw new Error(`0x${rva.toString(16)} not mapped`);
  const cur = buf.subarray(off, off + orig.length / 2).toString('hex');
  if (cur !== orig) throw new Error(`0x${rva.toString(16)} expected ${orig} got ${cur}`);
  buf.write(patch, off, 'hex');
  console.log(`0x${rva.toString(16).padStart(6, '0')}  ${orig} -> ${patch}  ${note}`);
}

fs.writeFileSync(OUT, buf);
console.log('written:', OUT);
