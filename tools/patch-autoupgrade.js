// Builds patched AutoUpgrade.exe: the update dialog never opens.
//
// AutoUpgradeDlg::exec() wrapper at RVA 0xeac0 is called from exactly one
// place (0x4e77). Replacing its body with `xor eax,eax; ret` makes the caller
// see "cancelled" and skip both the dialog and the follow-up browser launch.
//
//   0xeac0  48 89 4c 24 08 48 83 ec 28 48 8b 4c 24 30
//           ff 15 64 c7 00 00 48 8b 44 24 30 8b 40 48
//           48 83 c4 28 c3
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'AutoUpgrade.exe');
const OUT = path.join(__dirname, '..', 'AutoUpgrade.patched.exe');

const RVA = 0xeac0;
const ORIG = '48894c24084883ec28488b4c2430ff1564c70000488b4424308b40484883c428c3';
const PATCH = '31c0c3' + '90'.repeat(ORIG.length / 2 - 3);

const pe = parsePE(SRC);
const buf = Buffer.from(pe.buf);
const off = pe.rva2off(RVA);
if (off < 0) throw new Error('0xeac0 not mapped');
const cur = buf.subarray(off, off + ORIG.length / 2).toString('hex');
if (cur !== ORIG) throw new Error(`0xeac0 expected ${ORIG} got ${cur}`);
buf.write(PATCH, off, 'hex');
console.log(`0x${RVA.toString(16)}  exec() -> xor eax,eax; ret`);

fs.writeFileSync(OUT, buf);
console.log('written:', OUT);
