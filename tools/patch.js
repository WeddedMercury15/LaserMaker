// Builds the patched License.dll from the pristine backup.
// All offsets are RVAs in License.dll; file offset is resolved via the section table.
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'License.dll');
const OUT = path.join(__dirname, '..', 'License.patched.dll');

// [rva, originalBytes(hex), patchBytes(hex), note]
const PATCHES = [
  // DeleteLicenseFile -> return false, never touch license.txt
  [0x3330, '4053', '31c0c3', 'DeleteLicenseFile = no-op'],
  // GenLicenseFile (online flow writer) -> return false, never overwrite license.txt
  [0x38a0, '4057', '31c0c3', 'GenLicenseFile = no-op'],
  // GetLicenseInfo: force Valid byte = 1  (0F B6 43 18 = movzx eax,[rbx+0x18], 4 bytes)
  [0x4579, '0fb64318', 'b0019090', 'LicenseInfo.Valid = 1'],
  // GetLicenseInfo: force Signed byte = 1 (0F B6 43 19, 4 bytes)
  [0x4588, '0fb64319', 'b0019090', 'LicenseInfo.Signed = 1'],
  // SelfTest: keep all the shared-memory writes, only flip the final verdict.
  // 0x5363 is the failure assignment `xor bl,bl` -> `mov bl,1`.
  [0x5363, '32db', 'b301', 'SelfTest: success without skipping the writes'],
  // IsActivated: machine code check. Both mismatch exits jump to 0x4f59
  // (`xor al,al`), so turning that into `mov al,1` keeps SelfTest and its
  // shared-memory writes intact while making the compare always succeed.
  [0x4f59, '32c0', 'b001', 'IsActivated: machine-code mismatch counts as match'],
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
