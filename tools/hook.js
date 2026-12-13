// LaserMaker license-status probe (Frida 17)
// Strategy: hook the save handler entry (LaserMaker.exe+0xcb90), walk its
// instructions with Instruction.parse to locate the real `call [rax+0x30]`,
// then install a detail hook there for the next invocation.
//
// usage: frida -n LaserMaker.exe -l tools\hook.js
// then: Save As -> DXF  (first save installs the hook, second one prints values)

var BASE = null;
var FN = null;
var callAddr = null;
var detailInstalled = false;

function resolveBase() {
  var m = Process.findModuleByName('LaserMaker.exe');
  if (m) return m.base;
  var all = Process.enumerateModules();
  for (var i = 0; i < all.length; i++) {
    if (/^lasermaker\.exe$/i.test(all[i].name)) return all[i].base;
  }
  return null;
}

function findCallSite() {
  var p = FN;
  var limit = FN.add(0x1800);
  var prev = null;
  while (p.compare(limit) < 0) {
    var ins;
    try {
      ins = Instruction.parse(p);
    } catch (e) {
      return null;
    }
    var text = ins.mnemonic + ' ' + ins.opStr;
    if (ins.mnemonic === 'call' && /\[rax \+ 0x30\]/.test(ins.opStr)) {
      return { addr: p, prev: prev, ins: ins };
    }
    prev = p;
    p = ins.next;
  }
  return null;
}

function installDetail(addr) {
  var attachAddr = addr;
  try {
    Interceptor.attach(attachAddr, buildCallbacks());
    detailInstalled = true;
    console.log('[i] detail hook installed at ' + attachAddr);
    return;
  } catch (e) {
    console.log('[!] hook at call site failed: ' + e.message);
  }
  // fallback: hook the instruction right before it
  var prev = Instruction.parse(addr);
  var back = addr;
  for (var i = 0; i < 3; i++) {
    var q = FN;
    var pv = null;
    while (q.compare(back) < 0) { pv = q; q = Instruction.parse(q).next; }
    if (!pv) break;
    try {
      Interceptor.attach(pv, buildCallbacks());
      detailInstalled = true;
      console.log('[i] fallback detail hook at ' + pv);
      return;
    } catch (e2) {
      console.log('[!] fallback failed at ' + pv + ': ' + e2.message);
      back = pv;
    }
  }
}

function buildCallbacks() {
  return {
    onEnter: function () {
      this.rsp = this.context.rsp;
      var rax = this.context.rax, rdx = this.context.rdx;
      console.log('================ SAVE GATE ================');
      console.log('rax(this) = ' + rax);
      console.log('rdx(src)  = ' + rdx);
      console.log('r8(len)   = ' + this.context.r8);
      console.log('r9(out)   = ' + this.context.r9);
      console.log('status_before = ' + ptr(this.rsp).add(0x68).readS32());
      if (!rdx.isNull()) {
        try { console.log(hexdump(rdx, { length: 32, ansi: true })); } catch (e) {}
      }
      if (!rax.isNull()) {
        try {
          var vt = rax.readPointer();
          console.log('vtable  = ' + vt);
          console.log('vt+0x30 = ' + vt.add(0x30).readPointer());
          console.log('vt+0x58 = ' + vt.add(0x58).readPointer());
        } catch (e) {}
      }
    },
    onLeave: function () {
      try { console.log('status_after = ' + ptr(this.rsp).add(0x68).readS32()); } catch (e) {}
      console.log('==========================================');
    }
  };
}

function main() {
  BASE = resolveBase();
  if (BASE === null) { console.log('[!] LaserMaker.exe not found'); return; }
  FN = BASE.add(0xcb90);
  console.log('[i] base=' + BASE + ' fn=' + FN);

  // sanity: print the first few instructions so alignment can be verified
  var p = FN;
  for (var i = 0; i < 8; i++) {
    var ins = Instruction.parse(p);
    console.log('    ' + p.sub(BASE) + '  ' + ins.mnemonic + ' ' + ins.opStr);
    p = ins.next;
  }

  var found = findCallSite();
  if (!found) { console.log('[!] call site not found'); return; }
  console.log('[i] call site = ' + found.addr.sub(BASE) + '  (' + found.ins.mnemonic + ' ' + found.ins.opStr + ')');

  Interceptor.attach(FN, {
    onEnter: function () {
      if (!detailInstalled) {
        installDetail(found.addr);
        console.log('[i] >>> save ONE MORE TIME to capture the values <<<');
      }
    }
  });
  console.log('[i] entry hook ready. Do: Save As -> DXF (twice).');
}

setImmediate(main);
