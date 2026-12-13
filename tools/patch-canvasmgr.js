// Builds patched CanvasMgr.dll: make the license-status decoder report "2"
// for the call made with length 0x98 (LaserMaker.exe+0xcc7f).
//   entry 0x4f00 -> jmp cave
//   cave: cmp r8d,0x98 / jne normal / mov [r9],2 / mov eax,1 / ret
//         normal: mov [rsp+0x20],r9 / jmp 0x4f05
const fs = require('fs');
const path = require('path');
const { parsePE } = require('./pe.js');

const SRC = path.join(__dirname, '..', 'backup', 'Bin', 'CanvasMgr.dll');
const OUT = path.join(__dirname, '..', 'CanvasMgr.patched.dll');

const ENTRY = 0x4f00;
const CAVE = 0xa8c6;

function rel32(fromAfter, to) { return (to - fromAfter) >>> 0; }

const pe = parsePE(SRC);
const buf = Buffer.from(pe.buf);

// --- assertions -----------------------------------------------------------
const entryOff = pe.rva2off(ENTRY);
const entryBytes = buf.subarray(entryOff, entryOff + 5).toString('hex');
if (entryBytes !== '4c894c2420') throw new Error('entry bytes changed: ' + entryBytes);

const caveOff = pe.rva2off(CAVE);
const caveArea = buf.subarray(caveOff, caveOff + 0x30);
for (const b of caveArea) if (b !== 0xCC && b !== 0x00) throw new Error('cave not empty at 0x' + CAVE.toString(16));

// --- build stub -----------------------------------------------------------
const stub = [];
stub.push(0x41, 0x83, 0xF8, 0x98);                 // cmp r8d, 0x98
stub.push(0x75, 0x0D);                             // jne +0x0D  (-> normal)
stub.push(0x41, 0xC7, 0x01, 0x02, 0x00, 0x00, 0x00);// mov dword ptr [r9], 2
stub.push(0xB8, 0x01, 0x00, 0x00, 0x00);           // mov eax, 1
stub.push(0xC3);                                   // ret
// normal:
stub.push(0x4C, 0x89, 0x4C, 0x24, 0x20);           // mov [rsp+0x20], r9
const jmpBackAt = CAVE + stub.length;              // address of the jmp instruction
stub.push(0xE9);
const back = rel32(jmpBackAt + 5, ENTRY + 5);
stub.push(back & 0xff, (back >> 8) & 0xff, (back >> 16) & 0xff, (back >> 24) & 0xff);

// --- write stub -----------------------------------------------------------
buf.set(Buffer.from(stub), caveOff);

// --- patch entry ----------------------------------------------------------
const entryJmp = [0xE9];
const r = rel32(ENTRY + 5, CAVE);
entryJmp.push(r & 0xff, (r >> 8) & 0xff, (r >> 16) & 0xff, (r >> 24) & 0xff);
buf.set(Buffer.from(entryJmp), entryOff);

fs.writeFileSync(OUT, buf);
console.log('entry 0x' + ENTRY.toString(16) + ' -> jmp 0x' + CAVE.toString(16));
console.log('stub bytes:', Buffer.from(stub).toString('hex'));
console.log('written:', OUT);

