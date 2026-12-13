// Builds the patched Canvas.dll from the pristine backup.
// Patch offsets are RVAs; file offset is resolved through the section table.
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'Canvas.dll');
const OUT = path.join(__dirname, '..', 'Canvas.patched.dll');

// [rva, originalBytes(hex), patchBytes(hex), note]
const PATCHES = [
  // Dongle probe (runs Tools/DogOnWin64/DogOnWin64.exe) -> pretend dongle is present.
  // 仿真/加工 gate: `call 0x56400; test al,al; jne ok` -> always ok.
  [0x56400, '48894c2408', 'b001c3', 'Dongle check = true'],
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
