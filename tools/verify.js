// Offline verifier: replays License.dll's checks against generated files
const fs = require('fs');
const path = require('path');

const PREFIX = '082fu8268ce9kj8nj8jhkl566gsh';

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

// CLicense::CheckKey (0x2650): blob comes from parts[1], XOR covers parts[0]
function checkKey(license) {
  const parts = license.split('|');
  if (parts.length < 2) return { ok: false, why: 'parts < 2' };
  const blob = Buffer.from(parts[1].toLowerCase(), 'hex');
  if (blob.length < 0x36) return { ok: false, why: 'blob too short' };
  const b0 = blob[0], b1 = blob[1], b2 = blob[2];
  const machineId = blob.subarray(0x33, blob.length - 3);
  const checksum = parseInt(blob.subarray(blob.length - 3).toString('latin1'), 10);
  const x = xorBytes(machineId) ^ xorBytes(Buffer.from(parts[0], 'latin1')) ^ b0 ^ b1 ^ b2;
  return { ok: x === (checksum & 0xff), why: `xor=${x} checksum=${checksum}`, blob, parts };
}

// CLicense::ParseDateBlock (0x5850)
function parseDateBlock(slice) {
  if (slice.length < 0x30) return { ok: false, why: 'slice < 0x30' };
  const year = parseInt(slice.subarray(4, 8).toString('latin1'), 10);
  const month = parseInt(slice.subarray(8, 10).toString('latin1'), 10);
  const day = parseInt(slice.subarray(0x10, 0x12).toString('latin1'), 10);
  const checksum = parseInt(slice.subarray(0x20, 0x22).toString('latin1'), 10);
  let x = 0;
  for (let i = 0; i < slice.length; i++) { if (i === 0x20 || i === 0x21) continue; x ^= slice[i]; }
  if (x !== checksum) return { ok: false, why: `date xor=${x} checksum=${checksum}` };
  const startTs = parseInt(slice.subarray(0x26, 0x30).toString('latin1'), 10);
  return { ok: true, year, month: month - 17, day: day - 17, startTs };
}

function main() {
  const dir = process.argv[2] || path.join(__dirname, '..', 'license-out');
  const machineId = process.argv[3] === undefined || process.argv[3] === 'NONE' ? '' : process.argv[3];
  const licenseTxt = fs.readFileSync(path.join(dir, 'license.txt'), 'latin1');
  const signatureTxt = fs.readFileSync(path.join(dir, 'signature.txt'), 'latin1');

  const plain = decode(licenseTxt, 3);
  if (!plain.startsWith(PREFIX)) throw new Error('prefix mismatch');
  const license = plain.slice(PREFIX.length);
  console.log('decoded license :', license);

  const sigPlain = decode(signatureTxt, 4);
  console.log('signature match :', sigPlain === plain);

  const k = checkKey(license);
  console.log('checkKey        :', k.ok ? 'PASS' : 'FAIL', k.why);
  if (!k.ok) process.exit(1);

  const blob = k.blob;
  const parts = k.parts;
  const date = parseDateBlock(blob.subarray(3, 0x33));
  console.log('date block      :', date.ok ? 'PASS' : 'FAIL', JSON.stringify(date));
  if (!date.ok) process.exit(1);

  const type = blob[0], signed = blob[1], kind = blob[2];
  const licMachineId = blob.subarray(0x33, blob.length - 3).toString('latin1');
  const startTs = parseInt(parts[3], 10);
  const now = Math.floor(Date.now() / 1000);

  console.log('type/signed/kind:', type, signed, kind);
  console.log('machine id      :', JSON.stringify(licMachineId), 'expected', JSON.stringify(machineId));
  console.log('start ts        :', startTs, 'now', now);

  const checks = [
    ['machineId match', licMachineId === machineId],
    ['type > 0', type > 0],
    ['signed >= 0', signed >= 0],
    ['now >= start', now >= startTs],
    ['startTs == part3', date.startTs === startTs],
    ['kind != 1 (skip expiry)', kind !== 1],
  ];
  let all = true;
  for (const [name, ok] of checks) { console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}`); if (!ok) all = false; }
  console.log(all ? 'RESULT: license would be accepted' : 'RESULT: license would be rejected');
  process.exit(all ? 0 : 1);
}

main();
