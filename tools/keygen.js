// LaserMaker2 license keygen
// Reconstructed from License.dll / Core.exe static analysis.
//
// License string:  <code>|<hexblob>|<reserved>|<timestamp>
//   code           license code shown in UI, XORed into the checksum
//   hexblob        decoded from hex:
//     [0]          license type   (>0)
//     [1]          signed flag    (>=0)
//     [2]          license kind   (1 = expiring/trial, other = permanent)
//     [3..0x32]    48-byte date block
//     [0x33..]     machine id (hex of XOR(uuid, disk sn); empty when wmic fails)
//     [-3..]       3 ASCII digits: XOR(machineId) ^ XOR(code) ^ b0 ^ b1 ^ b2
//
// Date block (48 bytes):
//   [4..7]     year            (4 ASCII digits)
//   [8..9]     month + 17      (2 ASCII digits)
//   [0x10..11] day + 17        (2 ASCII digits)
//   [0x20..21] checksum        (2 ASCII digits, XOR of all other bytes)
//   [0x26..2f] start timestamp (10 ASCII digits, unix seconds)
//
// File encoding (Core.exe mode 1):
//   plaintext = "082fu8268ce9kj8nj8jhkl566gsh" + licenseString
//   enc(c)    = ((c + key - 0x20) mod 0x5e) + 0x20   (printable chars only)
//   license.txt   -> key 3
//   signature.txt -> key 4

const fs = require('fs');
const path = require('path');

const PREFIX = '082fu8268ce9kj8nj8jhkl566gsh';

function encode(text, key) {
  let out = '';
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c >= 0x20 && c < 0x7f) out += String.fromCharCode(((c + key - 0x20) % 0x5e) + 0x20);
    else out += ch;
  }
  return out;
}

function decode(text, key) {
  let out = '';
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c >= 0x20 && c < 0x7f) out += String.fromCharCode((((c - key + 0x3e) % 0x5e) + 0x5e) % 0x5e + 0x20);
    else out += ch;
  }
  return out;
}

function xorBytes(buf) { let x = 0; for (const b of buf) x ^= b; return x; }

function buildDateBlock({ year, month, day, startTs }) {
  const block = Buffer.alloc(0x30, 0x30);
  const put = (off, str) => { for (let i = 0; i < str.length; i++) block[off + i] = str.charCodeAt(i); };
  put(4, String(year).padStart(4, '0'));
  put(8, String(month + 17).padStart(2, '0'));
  put(0x10, String(day + 17).padStart(2, '0'));
  put(0x26, String(startTs).padStart(10, '0'));

  let x = 0;
  for (let i = 0; i < block.length; i++) { if (i === 0x20 || i === 0x21) continue; x ^= block[i]; }
  block[0] = (block[0] ^ x) & 0xff;
  if (block[0] < 0x20 || block[0] > 0x7e) block[0] = 0x30;
  x = 0;
  for (let i = 0; i < block.length; i++) { if (i === 0x20 || i === 0x21) continue; x ^= block[i]; }
  put(0x20, String(x).padStart(2, '0'));
  return block;
}

function buildLicense({ code, machineId = '', type = 1, signed = 1, kind = 3, year = 2099, month = 12, day = 31, startTs }) {
  const dateBlock = buildDateBlock({ year, month, day, startTs });
  const head = Buffer.from([type, signed, kind]);
  const mid = Buffer.concat([head, dateBlock, Buffer.from(machineId, 'latin1')]);

  const checksum = xorBytes(Buffer.from(machineId, 'latin1')) ^
                   xorBytes(Buffer.from(code, 'latin1')) ^
                   type ^ signed ^ kind;
  const digits = String(checksum & 0xff).padStart(3, '0');

  const blob = Buffer.concat([mid, Buffer.from(digits, 'latin1')]);
  return `${code}|${blob.toString('hex')}|0|${startTs}`;
}

function main() {
  const outDir = process.argv[2] || path.join(__dirname, '..', 'license-out');
  const machineId = process.argv[3] === undefined || process.argv[3] === 'NONE' ? '' : process.argv[3];
  const startTs = parseInt(process.argv[4] || '1765000000', 10);
  const code = process.argv[5] || 'LM2-PERM-0000-0000-0000';

  const license = buildLicense({ code, machineId, startTs });
  const plain = PREFIX + license;
  const licenseTxt = encode(plain, 3);
  const signatureTxt = encode(plain, 4);

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'license.txt'), licenseTxt, 'latin1');
  fs.writeFileSync(path.join(outDir, 'signature.txt'), signatureTxt, 'latin1');

  const back = decode(licenseTxt, 3).slice(PREFIX.length);
  if (back !== license) throw new Error('roundtrip failed');

  console.log('license string :', license);
  console.log('license.txt    :', licenseTxt);
  console.log('signature.txt  :', signatureTxt);
  console.log('written to     :', outDir);
}

main();
