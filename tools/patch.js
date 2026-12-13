// Builds the patched License.dll from the pristine backup.
// All offsets are RVAs in License.dll; file offset = 0x400 + (rva - 0x1000) for .text.
const fs = require('fs');
const path = require('path');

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
  // GetLicenseInfo: force remaining/trial flag = 1  (0F B6 43 19, 4 bytes)
  [0x4588, '0fb64319', 'b0019090', 'LicenseInfo.Signed = 1'],
  // GetLicenseInfo: skip the re-parse call (SetLicenseInfo), use fields parsed at Init
  [0x4559, 'e8f2140000', '9090909090', 'GetLicenseInfo: skip SetLicenseInfo'],
  // IsActivated -> return true
  [0x4e50, '4053', 'b001c3', 'IsActivated = true'],
  // SelfTest -> return true
  [0x5090, '4055', 'b001c3', 'SelfTest = true'],
];

const buf = Buffer.from(fs.readFileSync(SRC));
for (const [rva, orig, patch, note] of PATCHES) {
  const off = 0x400 + (rva - 0x1000);
  const cur = buf.subarray(off, off + orig.length / 2).toString('hex');
  if (cur !== orig) throw new Error(`0x${rva.toString(16)} expected ${orig} got ${cur}`);
  buf.write(patch, off, 'hex');
  console.log(`0x${rva.toString(16).padStart(6, '0')}  ${orig} -> ${patch}  ${note}`);
}

fs.writeFileSync(OUT, buf);
console.log('written:', OUT);
