// Builds the patched LaserMaker.exe from the pristine backup.
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'LaserMaker.exe');
const OUT = path.join(__dirname, '..', 'LaserMaker.patched.exe');

// [rva, originalBytes(hex), patchBytes(hex), note]
const PATCHES = [
  // Save-as branch for DXF / PLT: `jne 0xdae8` -> `jmp 0xdae8`
  [0xd74b, '0f8597030000', 'e99703000090', 'DXF/PLT export: always allow'],
  // Save-as branch for TL: `jne 0xd71d` -> `jmp 0xd71d`
  [0xd592, '0f8585010000', 'e98501000090', 'TL export: always allow'],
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
