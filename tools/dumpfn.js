// Dump disassembly of a function range with string refs and call targets resolved
const fs = require('fs');
const { parsePE, strings } = require('./pe.js');
const { Capstone, Const, loadCapstone } = require('capstone-wasm');

async function main() {
  await loadCapstone();
  const file = process.argv[2];
  const start = parseInt(process.argv[3], 16);
  const end = parseInt(process.argv[4], 16);
  const pe = parsePE(file);
  const buf = pe.buf;
  const strList = strings(buf, 4);
  const strAt = new Map();
  for (const s of strList) strAt.set(s.off, s.s);

  const text = pe.sections.find(s => s.name === '.text');
  const off = pe.rva2off(start);
  const code = buf.subarray(off, pe.rva2off(end));

  const iatMap = new Map();
  for (const im of pe.imports) for (const f of im.funcs) iatMap.set(f.iatRva, `${im.dll}!${f.name}`);

  const cs = new Capstone(Const.CS_ARCH_X86, Const.CS_MODE_64);
  let insns;
  try {
    insns = cs.disasm(new Uint8Array(code), { address: BigInt(pe.imageBase + start) });
  } catch (e) { insns = []; }
  cs.close();

  for (const ins of insns) {
    const rva = Number(ins.address) - pe.imageBase;
    let comment = '';
    const m = /\[rip ([+-]) 0x([0-9a-f]+)\]/.exec(ins.opStr);
    if (m) {
      const disp = parseInt(m[2], 16) * (m[1] === '-' ? -1 : 1);
      const targetRva = rva + ins.size + disp;
      const toff = pe.rva2off(targetRva);
      if (toff >= 0) {
        const s = strAt.get(toff);
        if (s) comment = `; "${s}"`;
        else if (iatMap.has(targetRva)) comment = `; ${iatMap.get(targetRva)}`;
        else {
          // maybe a pointer table entry
          const v = buf.readBigUInt64LE(toff);
          comment = `; data@${targetRva.toString(16)} = 0x${v.toString(16)}`;
        }
      }
    }
    if (ins.mnemonic === 'call' || ins.mnemonic === 'jmp') {
      const cm = /0x([0-9a-f]+)/.exec(ins.opStr);
      if (cm) {
        const t = parseInt(cm[1], 16) - pe.imageBase;
        comment += ` ; -> ${t.toString(16)}`;
      }
    }
    console.log(`${rva.toString(16).padStart(6, '0')}  ${ins.mnemonic.padEnd(7)} ${ins.opStr.padEnd(40)} ${comment}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
