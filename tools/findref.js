// Find all instructions referencing a target VA (RIP-relative) and classify read/write.
// usage: node findref.js <pe> <targetVA-hex>
const { parsePE } = require('./pe.js');
const { Capstone, Const, loadCapstone } = require('capstone-wasm');

async function main() {
  await loadCapstone();
  const file = process.argv[2];
  const target = parseInt(process.argv[3], 16);
  const pe = parsePE(file);
  const text = pe.sections.find(s => s.name === '.text');
  const code = pe.buf.subarray(text.rawPtr, text.rawPtr + text.rawSize);
  const cs = new Capstone(Const.CS_ARCH_X86, Const.CS_MODE_64);
  const out = [];
  let pos = 0;
  while (pos < code.length) {
    let part;
    try {
      part = cs.disasm(new Uint8Array(code.subarray(pos, Math.min(pos + 0x1000, code.length))), { address: BigInt(pe.imageBase + text.va + pos) });
    } catch (e) { pos++; continue; }
    if (!part.length) { pos++; continue; }
    let consumed = 0;
    for (const ins of part) {
      consumed += ins.size;
      const m = /\[rip ([+-]) 0x([0-9a-f]+)\]/.exec(ins.opStr);
      if (!m) continue;
      const disp = parseInt(m[2], 16) * (m[1] === '-' ? -1 : 1);
      const va = Number(ins.address) + ins.size + disp;
      if (va !== target) continue;
      const rva = Number(ins.address) - pe.imageBase;
      const isDst = /^(qword|dword|word|byte) ptr \[rip/.test(ins.opStr);
      out.push(`${isDst ? 'WRITE' : 'read '}  0x${rva.toString(16).padStart(6, '0')}  ${ins.mnemonic} ${ins.opStr}`);
    }
    pos += consumed;
  }
  cs.close();
  console.log(out.join('\n'));
}

main().catch(e => { console.error(e); process.exit(1); });
