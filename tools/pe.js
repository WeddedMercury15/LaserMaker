// Minimal PE parser: headers, sections, exports, imports, strings
const fs = require('fs');

function parsePE(file) {
  const buf = fs.readFileSync(file);
  const peOff = buf.readUInt32LE(0x3c);
  if (buf.toString('ascii', peOff, peOff + 4) !== 'PE\0\0') throw new Error('not PE');
  const coff = peOff + 4;
  const machine = buf.readUInt16LE(coff);
  const numSections = buf.readUInt16LE(coff + 2);
  const optSize = buf.readUInt16LE(coff + 16);
  const opt = coff + 20;
  const magic = buf.readUInt16LE(opt);
  const pe32plus = magic === 0x20b;
  const imageBase = pe32plus ? Number(buf.readBigUInt64LE(opt + 24)) : buf.readUInt32LE(opt + 28);
  const sizeOfImage = buf.readUInt32LE(opt + 56);
  const dirOff = opt + (pe32plus ? 112 : 96);
  const dirs = [];
  for (let i = 0; i < 16; i++) {
    dirs.push({ va: buf.readUInt32LE(dirOff + i * 8), size: buf.readUInt32LE(dirOff + i * 8 + 4) });
  }
  const secOff = opt + optSize;
  const sections = [];
  for (let i = 0; i < numSections; i++) {
    const o = secOff + i * 40;
    sections.push({
      name: buf.toString('ascii', o, o + 8).replace(/\0+$/, ''),
      vsize: buf.readUInt32LE(o + 8),
      va: buf.readUInt32LE(o + 12),
      rawSize: buf.readUInt32LE(o + 16),
      rawPtr: buf.readUInt32LE(o + 20),
      chars: buf.readUInt32LE(o + 36),
    });
  }
  const rva2off = (rva) => {
    for (const s of sections) {
      if (rva >= s.va && rva < s.va + Math.max(s.vsize, s.rawSize)) return s.rawPtr + (rva - s.va);
    }
    return -1;
  };
  const cstr = (off) => {
    let e = off;
    while (e < buf.length && buf[e] !== 0) e++;
    return buf.toString('latin1', off, e);
  };

  // exports
  const exports = [];
  const expDir = dirs[0];
  if (expDir.va) {
    const eo = rva2off(expDir.va);
    const numNames = buf.readUInt32LE(eo + 24);
    const namesRva = buf.readUInt32LE(eo + 32);
    const ordRva = buf.readUInt32LE(eo + 36);
    const funcRva = buf.readUInt32LE(eo + 28);
    const no = rva2off(namesRva);
    const oo = rva2off(ordRva);
    const fo = rva2off(funcRva);
    for (let i = 0; i < numNames; i++) {
      const nameRva = buf.readUInt32LE(no + i * 4);
      const ord = buf.readUInt16LE(oo + i * 2);
      const frva = buf.readUInt32LE(fo + ord * 4);
      exports.push({ name: cstr(rva2off(nameRva)), rva: frva, ord: ord + (buf.readUInt32LE(eo + 16) || 0) });
    }
  }

  // imports
  const imports = [];
  const impDir = dirs[1];
  if (impDir.va) {
    let io = rva2off(impDir.va);
    while (true) {
      const ilt = buf.readUInt32LE(io);
      const nameRva = buf.readUInt32LE(io + 12);
      const iat = buf.readUInt32LE(io + 16);
      if (!ilt && !nameRva) break;
      const dll = cstr(rva2off(nameRva));
      const funcs = [];
      let t = rva2off(ilt || iat);
      const thunkSize = pe32plus ? 8 : 4;
      let slot = 0;
      while (true) {
        let v, isOrd, val;
        if (pe32plus) {
          v = buf.readBigUInt64LE(t);
          if (v === 0n) break;
          isOrd = (v & (1n << 63n)) !== 0n;
          val = Number(v & 0x7fffffffn);
          if (isOrd) funcs.push({ name: '#' + Number(v & 0xffffn), iatRva: iat + slot * thunkSize });
          else funcs.push({ name: cstr(rva2off(val) + 2), iatRva: iat + slot * thunkSize });
        } else {
          v = buf.readUInt32LE(t);
          if (!v) break;
          isOrd = (v & 0x80000000) !== 0;
          val = v & 0x7fffffff;
          if (isOrd) funcs.push({ name: '#' + (v & 0xffff), iatRva: iat + slot * thunkSize });
          else funcs.push({ name: cstr(rva2off(val) + 2), iatRva: iat + slot * thunkSize });
        }
        t += thunkSize;
        slot++;
      }
      imports.push({ dll, funcs });
      io += 20;
    }
  }

  return { buf, machine, pe32plus, imageBase, sizeOfImage, sections, dirs, exports, imports, rva2off };
}

function strings(buf, min = 4) {
  const out = [];
  let cur = '';
  let start = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c >= 0x20 && c < 0x7f) {
      if (!cur) start = i;
      cur += String.fromCharCode(c);
    } else {
      if (cur.length >= min) out.push({ off: start, s: cur });
      cur = '';
    }
  }
  if (cur.length >= min) out.push({ off: start, s: cur });
  return out;
}

function utf16strings(buf, min = 4) {
  const out = [];
  let cur = '';
  let start = 0;
  for (let i = 0; i + 1 < buf.length; i += 2) {
    const c = buf.readUInt16LE(i);
    if (c >= 0x20 && c < 0x7f) {
      if (!cur) start = i;
      cur += String.fromCharCode(c);
    } else {
      if (cur.length >= min) out.push({ off: start, s: cur });
      cur = '';
    }
  }
  if (cur.length >= min) out.push({ off: start, s: cur });
  return out;
}

module.exports = { parsePE, strings, utf16strings };

if (require.main === module) {
  const [cmd, file, ...rest] = process.argv.slice(2);
  const pe = parsePE(file);
  if (cmd === 'info') {
    console.log(JSON.stringify({
      machine: pe.machine.toString(16), pe32plus: pe.pe32plus, imageBase: pe.imageBase.toString(16),
      sizeOfImage: pe.sizeOfImage, sections: pe.sections,
    }, null, 2));
  } else if (cmd === 'exports') {
    for (const e of pe.exports) console.log(`${e.ord}\t${e.rva.toString(16)}\t${e.name}`);
  } else if (cmd === 'imports') {
    for (const im of pe.imports) console.log(`${im.dll}: ${im.funcs.map(f => f.name).join(', ')}`);
  } else if (cmd === 'iat') {
    for (const im of pe.imports) for (const f of im.funcs) console.log(`${f.iatRva.toString(16)}\t${im.dll}!${f.name}`);
  } else if (cmd === 'strings') {
    const min = rest[0] ? parseInt(rest[0]) : 4;
    const filter = rest[1] ? new RegExp(rest[1], 'i') : null;
    for (const s of strings(pe.buf, min)) if (!filter || filter.test(s.s)) console.log(`${s.off.toString(16)}\t${s.s}`);
  } else if (cmd === 'wstrings') {
    const min = rest[0] ? parseInt(rest[0]) : 4;
    const filter = rest[1] ? new RegExp(rest[1], 'i') : null;
    for (const s of utf16strings(pe.buf, min)) if (!filter || filter.test(s.s)) console.log(`${s.off.toString(16)}\t${s.s}`);
  }
}
