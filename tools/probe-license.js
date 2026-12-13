// Probe License.dll internals: CheckKey input/output and IsActivated result.
// usage: frida -n LaserMaker.exe -l tools\probe-license.js
function findMod(name) {
  var m = Process.findModuleByName(name);
  if (m) return m;
  var all = Process.enumerateModules();
  for (var i = 0; i < all.length; i++) {
    if (all[i].name.toLowerCase() === name.toLowerCase()) return all[i];
  }
  return null;
}

function readQString(p) {
  try {
    var d = p.readPointer();
    var size = d.add(4).readS32();
    if (size <= 0) return '';
    var data = d.add(16).readPointer();
    return data.readUtf16String(size);
  } catch (e) { return '<err ' + e + '>'; }
}

function main() {
  var lic = findMod('License.dll');
  if (!lic) { console.log('[!] License.dll not loaded'); return; }
  console.log('[i] License.dll base=' + lic.base);

  Interceptor.attach(lic.base.add(0x2650), {
    onEnter: function (args) {
      this.s = readQString(args[1]);
      console.log('--- CheckKey in: len=' + this.s.length + ' ' + JSON.stringify(this.s.slice(0, 60)));
    },
    onLeave: function (retval) {
      console.log('    CheckKey out=' + retval);
    }
  });

  Interceptor.attach(lic.base.add(0x5a50), {
    onEnter: function (args) {
      var s = readQString(args[1]);
      console.log('--- SetLicenseInfo in: len=' + s.length + ' ' + JSON.stringify(s.slice(0, 60)));
    },
    onLeave: function (retval) {
      console.log('    SetLicenseInfo out=' + retval);
    }
  });

  Interceptor.attach(lic.base.add(0x4e50), {
    onEnter: function () { console.log('--- IsActivated called'); },
    onLeave: function (retval) { console.log('    IsActivated out=' + retval); }
  });

  Interceptor.attach(lic.base.add(0x3440), {
    onEnter: function (args) {
      var content = readQString(args[3]);
      console.log('--- RunCore mode=' + args[2].toInt32() + ' key=' + args[4].toInt32() +
                  ' contentLen=' + content.length);
    },
    onLeave: function (retval) {
      var out = readQString(retval);
      console.log('    RunCore out len=' + out.length + ' ' + JSON.stringify(out.slice(0, 60)));
    }
  });

  console.log('[i] ready');
}

setImmediate(main);
