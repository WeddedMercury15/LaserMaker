// LaserMaker license-status probe v3
// Target: CanvasMgr.dll slot6 (RVA 0x4f00), the decoder that fills the app's
// license status word. We force the status to 2 for the call whose length
// argument is 0x98 (the one made from LaserMaker.exe+0xcc7f).
//
// usage: frida -n LaserMaker.exe -l tools\hook2.js
// then: Save As -> DXF  (watch console, try saving)

function findMod(name) {
  var m = Process.findModuleByName(name);
  if (m) return m;
  var all = Process.enumerateModules();
  for (var i = 0; i < all.length; i++) {
    if (all[i].name.toLowerCase() === name.toLowerCase()) return all[i];
  }
  return null;
}

function main() {
  var cm = findMod('CanvasMgr.dll');
  if (!cm) { console.log('[!] CanvasMgr.dll not loaded'); return; }
  var slot6 = cm.base.add(0x4f00);
  console.log('[i] CanvasMgr base=' + cm.base + ' slot6=' + slot6);

  Interceptor.attach(slot6, {
    onEnter: function (args) {
      var len = args[2].toInt32();
      var out = args[3];
      this.out = out;
      this.forced = false;
      console.log('--- slot6 called: len=0x' + len.toString(16) + ' out=' + out +
                  ' status_before=' + (out.isNull() ? '?' : out.readS32()));
      if (!args[1].isNull()) {
        try { console.log(hexdump(args[1], { length: 48, ansi: false })); } catch (e) {}
      }
      if (len === 0x98 && !out.isNull()) {
        out.writeS32(2);
        this.forced = true;
        console.log('[+] forced status -> 2');
      }
    },
    onLeave: function (retval) {
      console.log('    slot6 ret=' + retval + (this.forced ? '  (forced)' : '') +
                  ' status_after=' + (this.out ? this.out.readS32() : '-'));
    }
  });

  console.log('[i] ready. Do: Save As -> DXF');
}

setImmediate(main);
