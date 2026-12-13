// Minimal minidump reader: exception record + module list + address -> module!offset
const fs = require('fs');

const file = process.argv[2];
const b = fs.readFileSync(file);
if (b.toString('ascii', 0, 4) !== 'MDMP') throw new Error('not a minidump');

const numStreams = b.readUInt32LE(8);
const dirRva = b.readUInt32LE(12);
const streams = {};
for (let i = 0; i < numStreams; i++) {
  const o = dirRva + i * 12;
  const type = b.readUInt32LE(o);
  const size = b.readUInt32LE(o + 4);
  const rva = b.readUInt32LE(o + 8);
  streams[type] = { size, rva };
}

// ModuleListStream = 4
const mods = [];
if (streams[4]) {
  const rva = streams[4].rva;
  const n = b.readUInt32LE(rva);
  for (let i = 0; i < n; i++) {
    const o = rva + 4 + i * 108;
    const base = b.readBigUInt64LE(o);
    const size = b.readUInt32LE(o + 8);
    const nameRva = b.readUInt32LE(o + 20);
    const len = b.readUInt32LE(nameRva);
    const name = b.toString('utf16le', nameRva + 4, nameRva + 4 + len);
    mods.push({ base: Number(base), size, name });
  }
}
const where = (addr) => {
  for (const m of mods) if (addr >= m.base && addr < m.base + m.size) {
    return `${m.name}+0x${(addr - m.base).toString(16)} (base 0x${m.base.toString(16)})`;
  }
  return `0x${addr.toString(16)} (no module)`;
};

// ExceptionStream = 6
if (streams[6]) {
  const rva = streams[6].rva;
  const threadId = b.readUInt32LE(rva);
  const er = rva + 8;
  const code = b.readUInt32LE(er);
  const flags = b.readUInt32LE(er + 4);
  const addr = Number(b.readBigUInt64LE(er + 16));
  const nParams = b.readUInt32LE(er + 24);
  const params = [];
  for (let i = 0; i < Math.min(nParams, 15); i++) params.push('0x' + Number(b.readBigUInt64LE(er + 32 + i * 8)).toString(16));
  console.log('thread      :', threadId);
  console.log('exception   : 0x' + code.toString(16), 'flags=0x' + flags.toString(16));
  console.log('address     :', where(addr));
  console.log('parameters  :', params.join(', '));
} else {
  console.log('no exception stream');
}

console.log('\nmodules:');
for (const m of mods) {
  const n = m.name.split(/[\\/]/).pop();
  if (/LaserMaker|Canvas|License|UserMgr|DeviceMgr|LayerMgr|Shape|Qt5Core|Qt5Gui/.test(n)) {
    console.log(`  0x${m.base.toString(16)}  ${n}`);
  }
}
