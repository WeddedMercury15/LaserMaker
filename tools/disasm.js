// Disassemble PE .text, map RIP-relative refs to strings, resolve containing functions via .pdata
const fs = require('fs');
const { parsePE, strings } = require('./pe.js');
const { Capstone, Const, loadCapstone } = require('capstone-wasm');

async function main() {
  await loadCapstone();
  const file = process.argv[2];
  const filter = process.argv[3] ? new RegExp(process.argv[3], 'i') : null;
  const pe = parsePE(file);
  const buf = pe.buf;

  // .pdata -> function ranges
  const pdata = pe.sections.find(s => s.name === '.pdata');
  const funcs = [];
  if (pdata) {
    const n = Math.floor(pdata.vsize / 12);
    for (let i = 0; i < n; i++) {
      const o = pdata.rawPtr + i * 12;
      const begin = buf.readUInt32LE(o);
      const end = buf.readUInt32LE(o + 4);
      if (begin && end > begin) funcs.push({ begin, end });
    }
  }
  funcs.sort((a, b) => a.begin - b.begin);
  const funcOf = (rva) => {
    let lo = 0, hi = funcs.length - 1, best = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (funcs[mid].begin <= rva) { best = funcs[mid]; lo = mid + 1; } else hi = mid - 1;
    }
    return best && rva < best.end ? best : null;
  };

  // string table
  const strList = strings(buf, 4);
  const strAt = new Map();
  for (const s of strList) strAt.set(s.off, s.s);

  const text = pe.sections.find(s => s.name === '.text');
  const code = buf.subarray(text.rawPtr, text.rawPtr + text.rawSize);

  const cs = new Capstone(Const.CS_ARCH_X86, Const.CS_MODE_64);
  const insns = [];
  let pos = 0;
  const CHUNK = 0x1000;
  while (pos < code.length) {
    const chunk = code.subarray(pos, Math.min(pos + CHUNK, code.length));
    let part;
    try {
      part = cs.disasm(new Uint8Array(chunk), { address: BigInt(pe.imageBase + text.va + pos) });
    } catch (e) {
      pos += 1;
      continue;
    }
    if (!part.length) { pos += 1; continue; }
    let consumed = 0;
    for (const ins of part) { insns.push(ins); consumed += ins.size; }
    pos += consumed;
  }
  cs.close();

  const refs = [];
  for (const ins of insns) {
    const m = /\[rip ([+-]) 0x([0-9a-f]+)\]/.exec(ins.opStr);
    if (!m) continue;
    const disp = parseInt(m[2], 16) * (m[1] === '-' ? -1 : 1);
    const targetVa = Number(ins.address) + ins.size + disp;
    const targetRva = targetVa - pe.imageBase;
    const off = pe.rva2off(targetRva);
    if (off < 0) continue;
    const s = strAt.get(off);
    if (!s) continue;
    if (filter && !filter.test(s)) continue;
    const fn = funcOf(targetRva - (targetRva - (Number(ins.address) - pe.imageBase)));
    const insRva = Number(ins.address) - pe.imageBase;
    const f = funcOf(insRva);
    refs.push({ insRva, fn: f, str: s, strRva: targetRva, mnemonic: ins.mnemonic, opStr: ins.opStr });
  }

  for (const r of refs) {
    console.log(`${r.insRva.toString(16)}\tfn=${r.fn ? r.fn.begin.toString(16) + '-' + r.fn.end.toString(16) : '?'}\t${r.mnemonic} ${r.opStr}\t; "${r.str}"`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
