# LaserMaker 2.1.7.2 逆向与授权分析

目标：`D:\Program Files\LaserMaker2`（LaserMaker V2.1.7.2，Qt5 x64）。
本仓库保存全部逆向结论、补丁脚本、注册机、部署脚本，以及被修改文件的原始备份。

> 补丁偏移与版本强绑定，只适用于 **V2.1.7.2**（见 `Resources\Data\vercfg.ini` 的 `VER_INFO`）。

---

## 0. 快速开始

```powershell
# 1. 生成授权文件（本机 wmic 失效 -> 机器码为空，传 NONE）
node tools\keygen.js license-out NONE 1765000000

# 2. 从原版重建全部补丁产物
node tools\patch.js            # -> License.patched.dll
node tools\patch-canvas.js     # -> Canvas.patched.dll
node tools\patch-exe2.js       # -> LaserMaker.patched.exe
node tools\patch-usermgr.js    # -> UserMgr.patched.dll
node tools\patch-autoupgrade.js# -> AutoUpgrade.patched.exe

# 3. 管理员部署
powershell -ExecutionPolicy Bypass -File tools\install.ps1 -InstallDir "D:\Program Files\LaserMaker2"
```

---

## 1. 目录结构

```
LaserMaker/
├── backup/Bin/                 被改动文件的原始版本（只存改过的）
│   ├── License.dll
│   ├── Canvas.dll
│   ├── CanvasMgr.dll
│   ├── UserMgr.dll
│   ├── LaserMaker.exe
│   ├── AutoUpgrade.exe
│   └── Core.exe
├── license-out/                注册机产物
│   ├── license.txt             Core.exe key=3 编码
│   └── signature.txt           Core.exe key=4 编码
├── tools/
│   ├── pe.js                   PE 解析（节表/导入/导出/字符串）
│   ├── disasm.js               字符串交叉引用 -> 函数定位
│   ├── dumpfn.js               函数反汇编（解析 IAT 与字符串）
│   ├── findref.js              查找 RIP 相对引用的读写点
│   ├── dmpinfo.js              解析 minidump（异常地址 + 模块列表）
│   ├── keygen.js               注册机
│   ├── verify.js               离线校验器（复刻 CheckKey / 日期块）
│   ├── patch.js                License.dll 补丁
│   ├── patch-canvas.js         Canvas.dll 补丁（仿真）
│   ├── patch-exe2.js           LaserMaker.exe 补丁（导出 + 更新对话框）
│   ├── patch-usermgr.js        UserMgr.dll 补丁（授权页按钮）
│   ├── patch-autoupgrade.js    AutoUpgrade.exe 补丁（启动弹窗）
│   ├── install.ps1             完整部署脚本
│   ├── deploy*.ps1             单项部署脚本（提权用）
│   ├── hook.js / hook2.js      Frida 动态验证脚本
│   └── probe-license.js        Frida 探针（CheckKey / SetLicenseInfo / IsActivated）
├── License.patched.dll
├── Canvas.patched.dll
├── LaserMaker.patched.exe
├── UserMgr.patched.dll
└── AutoUpgrade.patched.exe
```

`tools\patch-canvasmgr.js` 与 `CanvasMgr.patched.dll` 是**已废弃的有害方案**，见第 11 节，不要使用。

---

## 2. 架构

```
LaserMaker.exe
  ├─ QProcess → SendPost.exe        遥测 / 授权上报
  │     └─ LoadLibrary("./License.dll") → NewInterface() → ILicense
  │           ├─ Init(baseDir, logDir)
  │           ├─ GetLicenseInfo()   vtable slot 10 (0x4520)
  │           ├─ IsActivated()      vtable slot 11 (0x4e50)
  │           └─ SelfTest()         0x5090
  ├─ CilMonitor.exe                 创建 "LicenseMonitor" 共享内存（256B），管导出次数
  ├─ Core.exe                       授权文件编解码器（mode 1）
  ├─ AutoUpgrade.exe                启动时检查更新并弹窗
  └─ UserMgr.dll                    设置页 / 授权码页 UI
```

模块职责：

| 模块 | 作用 |
|------|------|
| `License.dll` | 授权解析、校验、状态查询 |
| `Canvas.dll` | 画布；自行启动 `Tools/DogOnWin64/DogOnWin64.exe` 探测加密狗 |
| `CanvasMgr.dll` | 画布管理；slot 6（`0x4f00`）负责解码授权状态字 |
| `UserMgr.dll` | 用户/设置界面，授权码页在 `0x7a0a0` |
| `LaserMaker.exe` | 主程序；另存为/导出判断在 `0xcb90-0xdf95` |
| `AutoUpgrade.exe` | 更新检查对话框 |

---

## 3. 授权串格式

```
<code>|<hexblob>|<reserved>|<timestamp>
```

- `code`：UI 显示的授权码，参与 XOR 校验
- `hexblob`：十六进制 blob
  - `[0]` 类型（>0）
  - `[1]` 签名标志（>=0）
  - `[2]` 授权种类（1=会过期，其它=永久，且跳过到期检查）
  - `[3..0x32]` 48 字节日期块
  - `[0x33..len-3]` 机器码（wmic UUID 与硬盘 SN 逐字节 XOR 后 toHex；本机 wmic 失效 → 空）
  - `[len-3..]` 3 位 ASCII 校验和 = `XOR(机器码) ^ XOR(code) ^ b0 ^ b1 ^ b2`
- `timestamp`：与日期块内时间戳一致（SelfTest 要求 `this+0x20 == this+0x30`）

### 日期块（48 字节）

| 偏移 | 内容 |
|------|------|
| `0x04..0x07` | 年（4 位 ASCII） |
| `0x08..0x09` | 月 + 17 |
| `0x10..0x11` | 日 + 17 |
| `0x20..0x21` | 校验和（除 0x20/0x21 外全部字节 XOR，2 位 ASCII） |
| `0x26..0x2f` | 起始时间戳（10 位 ASCII，unix 秒） |

### 本仓库使用的授权串

```
LM2-PERM-0000-0000-0000|010103303030303230393932393030303030303438303030303030303030303030303030303030303031373635303030303030303538|0|1765000000
```

type=1 / signed=1 / kind=3（GCODE 版）/ 到期 2099-12-31 / 机器码空。

---

## 4. 文件编码（Core.exe mode 1）

```
明文 = "082fu8268ce9kj8nj8jhkl566gsh" + 授权串
enc(c) = ((c + key - 0x20) mod 0x5e) + 0x20     // 仅可打印字符
license.txt   → key 3
signature.txt → key 4
```

Core.exe 调用方式（参数是**文件内容**，不是路径）：

```
Core.exe <mode> <content> <key>
Core.exe 1 "<license.txt 全文>" 3   → 输出明文授权串
```

`License.dll` 的 `RunCore`（`0x3440`）先用 `0x54c0` 读文件全文，再把内容作为参数传给 Core.exe。

---

## 5. 授权文件位置（关键）

`License.dll` 的 `Init(baseDir, logDir)` 把 `baseDir` 存到 `this+0x38`，`logDir` 存到 `this+0x48`。
日志路径 = `baseDir + "/Log"`，实际日志落在 `Bin\Log\`，**因此 baseDir 就是 `Bin`**。

所以真正被读取的是：

```
<安装目录>\Bin\license.txt          ← 实际读取
<安装目录>\Bin\signature.txt        ← 实际读取
```

以下位置是历史/备用，程序也会写，但不是 `License.dll` 的主读取路径：

```
<安装目录>\Resources\License\license.txt
<安装目录>\Resources\License\signature.txt
<安装目录>\Resources\license.txt
<安装目录>\Resources\signature.txt
C:\LaserMaker\Trial\license.txt
C:\LaserMaker\Trial\signature.txt
%LOCALAPPDATA%\LaserMaker\Gis\gis.txt
%LOCALAPPDATA%\LaserMaker\Gis\license.txt
%LOCALAPPDATA%\LaserMaker\Gis\signature.txt
```

**踩过的坑**：只把授权文件放进 `Resources\License` 时，`Bin\Log` 里会持续出现
`Set license info failed! Check key failed!`。原因是 `Bin\license.txt` 不存在 →
`RunCore` 拿到空内容 → Core.exe 输出空 → `CheckKey` 失败 → `this+0x18`(Valid)=0。
此时 `IsActivated` 会在 `0x4f75` 静默返回 false（不打印任何日志），
而授权页因为 `GetLicenseInfo` 被强制 `Valid=1` 仍显示「已激活」，表面看不出来。

---

## 6. 关键函数

### License.dll（imageBase 0x180000000）

| RVA | 作用 |
|-----|------|
| `0x2650` | CheckKey：XOR 校验 |
| `0x3330` | DeleteLicenseFile（IsActivated 失败时删除 license.txt） |
| `0x3440` | RunCore：QProcess 调 Core.exe 解码 |
| `0x38a0` | GenLicenseFile（在线流程覆写 license.txt） |
| `0x3ec0` | 机器码：wmic csproduct UUID / diskdrive SN |
| `0x4490` | 读 license.txt + RunCore 解码 |
| `0x4520` | GetLicenseInfo（vtable slot 10） |
| `0x4c70` | Init(baseDir, logDir)：设 `this+0x38/0x48/0x50(PACKDATE)` |
| `0x4e50` | IsActivated（vtable slot 11） |
| `0x5090` | SelfTest：hash(signature.txt) / hash(gis.txt) / hash(共享内存) 三方比对 |
| `0x54c0` | 读文件全文 |
| `0x5a50` | SetLicenseInfo：CheckKey → 解析 blob → 填 `this+8/0x10/0x18/0x1c/0x20/0x28` |
| `0x5d40` | LoadLicenseFromFile：读 signature.txt，parts[3] → `this+0x30` |

`IsActivated` 的判定顺序：

```
0x4e6a  LoadLicenseFromFile
0x4e8b  SetLicenseInfo          ; 失败 -> Valid=0
0x4e93  SelfTest                ; 失败 -> 清空状态 + DeleteLicenseFile + return false
0x4f09  机器码比对              ; 不等 -> 0x4f59 (xor al,al)
0x4f75  cmp byte [rsi+0x18], 0  ; Valid <= 0 -> 0x5075 静默 return false
0x4f7f  cmp byte [rsi+0x19], 0  ; Signed < 0 -> 0x5075
0x4f89  到期时间检查
```

### LaserMaker.exe

| RVA | 作用 |
|-----|------|
| `0xcb90` | 另存为/导出处理函数入口 |
| `0xcc7f` | `call [rax+0x30](CanvasMgr, src, 0x98, &status)` 解码授权状态字 |
| `0xcc82` | `cmp qword [rsp+0x60], 0` + `je 0xccef`（空指针保护） |
| `0xd140` | `cmp [rsp+0x68], 2` 决定文件过滤器是否含 TL |
| `0xd58d` | TL 导出：`cmp [rsp+0x68], 0` / `jne 0xd71d` 跳过未授权弹窗 |
| `0xd746` | DXF/PLT 导出：`cmp [rsp+0x68], 0` / `jne 0xdae8` 直接进导出分支 |
| `0xd93a` | 免费导出次数检查（状态字非 0 时不会走到） |
| `0xc1120` | 「检测更新」对话框初始化 |
| `0xc1168` | `movzx eax, byte [rax+0x68]` 决定按钮文本 |

导出判断的完整链路：

```asm
cc56  [rsp+0x68] = 0
cc5e  rax = [[0x228738]]              ; CanvasMgr 包装器
cc7f  call [rax+0x30](obj, src, 0x98, &[rsp+0x68])
cc82  cmp qword [rsp+0x60], 0
cc88  je  0xccef
...
d746  cmp dword [rsp+0x68], 0
d74b  jne 0xdae8                      ; 非 0 -> 导出分支（DXF/PLT/TL 共用）
d751  ... TrialLicenseExists()
d76a  je   未授权
d7af  jle  配额分支
      未授权
```

`CanvasMgr.dll` 的 slot 6（`0x4f00`）要求第 3 个参数等于 `0x48` 才继续，
调用方传的是 `0x98`，所以永远走失败分支，状态字恒为 0。

### UserMgr.dll

| RVA | 作用 |
|-----|------|
| `0x7a0a0` | 授权码页文本初始化（`[rsp+0x440]` 是 UI 对象） |
| `0x7a20f` | 「未激活」分支 |
| `0x7ac86` | 「已激活」分支 |
| `0x7af08` | 刷新天数按钮 `[ui+0x320]` 的 setText |
| `0x7b030` | 购买/续费按钮 `[ui+0x368]` 的 setText |
| `0x7b09b` | 禁用授权码按钮 `[ui+0x370]` 的 setText |
| `0x7b106` | 离线禁用按钮 `[ui+0x378]` 的 setText |
| `0x71cc0` | 「禁用授权码」点击处理（把上述按钮 setEnabled(false)） |

### AutoUpgrade.exe

| RVA | 作用 |
|-----|------|
| `0xeac0` | `AutoUpgradeDlg::exec()` 包装，唯一调用点 `0x4e77` |
| `0x7f30` | 对话框 setupUi |
| `0x4e80` | `cmp [rsp+0x38], 0x400` → 打开官网 |

---

## 7. 补丁表

所有补丁脚本都从 `backup\Bin\` 的原版重建，并对每条补丁做**原始字节断言**，版本不匹配会直接报错而不是产出坏文件。

### License.dll（`tools/patch.js`）

| RVA | 原始 | 补丁 | 作用 |
|------|------|------|------|
| `0x3330` | `40 53` | `31 C0 C3` | DeleteLicenseFile 空实现，不再删除 license.txt |
| `0x38a0` | `40 57` | `31 C0 C3` | GenLicenseFile 空实现，在线流程不再覆写 license.txt |
| `0x4579` | `0F B6 43 18` | `B0 01 90 90` | GetLicenseInfo.Valid 强制为 1（UI「授权码状态」） |
| `0x4588` | `0F B6 43 19` | `B0 01 90 90` | GetLicenseInfo.Signed 强制为 1 |
| `0x5363` | `32 DB` | `B3 01` | SelfTest 保留共享内存写入，仅翻转最终判定 |
| `0x4f59` | `32 C0` | `B0 01` | IsActivated 机器码比对失败也当成功 |

注意：`0F B6 43 xx`（movzx）是 **4 字节**，必须整条替换。按 3 字节写会留下残余字节导致
`License.dll+0x4580` 访问冲突（表现为 SendPost.exe 崩溃 + LaserMaker 弹错误报告）。

### Canvas.dll（`tools/patch-canvas.js`）

| RVA | 原始 | 补丁 | 作用 |
|------|------|------|------|
| `0x56400` | `48 89 4C 24 08` | `B0 01 C3` | 加密狗检测恒真，仿真通过 |

### LaserMaker.exe（`tools/patch-exe2.js`）

| RVA | 原始 | 补丁 | 作用 |
|------|------|------|------|
| `0xcc82` | `48 83 7C 24 60 00 74 65` | `C7 44 24 68 02 00 00 00` | 解码后把状态字强制为 2，DXF/PLT/TL 全部走导出分支 |
| `0xc11b5` | `FF 15 CD D3 0B 00` | `FF 15 45 DB 0B 00` | 更新对话框「已是最新版本」按钮 → `hide()` |
| `0xc12fd` | `FF 15 85 D2 0B 00` | `FF 15 FD D9 0B 00` | 更新对话框「检测版本更新」按钮 → `hide()` |
| `0xc13ef` | `FF 15 33 D0 0B 00` | `FF 15 0B D9 0B 00` | 更新对话框「无法更新的用户…」标签 → `hide()` |

`0xcc82` 这条同时删掉了 `je 0xccef` 的空指针保护；实测该路径 `src` 非空，未出问题。

### UserMgr.dll（`tools/patch-usermgr.js`）

四个按钮的 `setText` 都走同一个 IAT 槽（`0xfa638`），改成 `QWidget::hide`（`0xfa040`）：

| RVA | 原始 | 补丁 | 按钮 |
|------|------|------|------|
| `0x7af08` | `FF 15 2A F7 07 00` | `FF 15 32 F1 07 00` | 刷新天数 |
| `0x7b030` | `FF 15 02 F6 07 00` | `FF 15 0A F0 07 00` | 购买/续费授权码 |
| `0x7b09b` | `FF 15 97 F5 07 00` | `FF 15 9F EF 07 00` | 禁用授权码 |
| `0x7b106` | `FF 15 2C F5 07 00` | `FF 15 34 EF 07 00` | 离线禁用授权码 |

`[ui+0x368]` 是同一个按钮，文本在「购买授权码」和「续费授权码」之间切换，所以两个一起隐藏。

### AutoUpgrade.exe（`tools/patch-autoupgrade.js`）

| RVA | 原始 | 补丁 | 作用 |
|------|------|------|------|
| `0xeac0` | `48 89 4C 24 08 48 83 EC 28 …` | `31 C0 C3 90 …` | `exec()` 直接返回 0，启动时不再弹更新窗口 |

### 配置文件

`Resources\Upgrade\PathConfig.json` 的 `skip_version` 设为 `V2.1.7`（等同点「忽略该版本」）。
注意用 PowerShell 写 JSON 会带 UTF-8 BOM，需要去掉（`tools\fix-bom.ps1`）。

---

## 8. 构建与部署

```powershell
node tools\patch.js
node tools\patch-canvas.js
node tools\patch-exe2.js
node tools\patch-usermgr.js
node tools\patch-autoupgrade.js

# 管理员
powershell -ExecutionPolicy Bypass -File tools\install.ps1 -InstallDir "D:\Program Files\LaserMaker2"
```

`install.ps1` 会依次：校验版本 → 结束进程 → 备份当前 DLL → 清理旧授权残留 →
安装 5 个补丁产物 → 写入授权文件（含 `Bin\`）。

单项部署脚本（都需要提权，因为目标在 Program Files）：

| 脚本 | 目标 |
|------|------|
| `deploy-license.ps1` | `Bin\License.dll` |
| `deploy-usermgr.ps1` | `Bin\UserMgr.dll` |
| `deploy-autoupgrade.ps1` | `Bin\AutoUpgrade.exe` |
| `deploy3.ps1` | `Bin\LaserMaker.exe` |
| `deploy-binlicense.ps1` | `Bin\license.txt` + `Bin\signature.txt` |

部署时如果 `AutoUpgrade.exe` / `CilMonitor.exe` 占用文件，`Copy-Item` 会静默失败，
脚本里已改成循环结束进程并报告错误。

---

## 9. 迁移到其他电脑

### 前提

补丁偏移与**版本强绑定**，只适用于 `V2.1.7.2`。

### 步骤

1. 新电脑安装**官方同版本** LaserMaker（2.1.7.2）。不要直接拷整个安装目录，缺注册表项和驱动。
2. 把仓库整个拷过去（至少 `*.patched.*`、`license-out\`、`tools\`、`backup\`）。
3. **管理员**运行：
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\install.ps1 -InstallDir "C:\Program Files\LaserMaker2"
   ```
4. 启动软件，`设置 → 授权码` 应显示「已激活」。

### 旧破解残留需要清掉的位置

```
<安装目录>\Bin\license.txt
<安装目录>\Bin\signature.txt
<安装目录>\Resources\License\license.txt
<安装目录>\Resources\License\signature.txt
<安装目录>\Resources\license.txt
<安装目录>\Resources\signature.txt
C:\LaserMaker\Trial\license.txt
C:\LaserMaker\Trial\signature.txt
%LOCALAPPDATA%\LaserMaker\Gis\gis.txt
%LOCALAPPDATA%\LaserMaker\Gis\license.txt
%LOCALAPPDATA%\LaserMaker\Gis\signature.txt
%LOCALAPPDATA%\LaserMaker\Data\UserParam.ini   (导出次数计数，加密存储)
```

### 换版本怎么办

```powershell
# 用新版安装目录里的原始文件覆盖备份
Copy-Item "C:\Program Files\LaserMaker2\Bin\License.dll" backup\Bin\License.dll -Force
node tools\patch.js          # 断言失败会直接报错
```

若断言失败，说明该版本函数偏移变了，需要重新用 `dumpfn.js` / `findref.js` 定位。

---

## 10. 调试方法与坑

### 静态分析

```powershell
node tools\pe.js info <file>              # 节表 / imageBase
node tools\pe.js imports <file>           # 导入表（找 IAT 槽）
node tools\dumpfn.js <file> <start> <end> # 反汇编（RVA，十六进制）
node tools\findref.js <file> <VA>         # 找 RIP 相对引用
```

`dumpfn.js` 遇到无效指令会返回空，从函数中间开始反汇编时先往前找 `int3` 边界。

### 动态分析

- **x64dbg 附加会卡死**：Windows 同一时刻只允许一个调试器占用进程 DebugPort，
  残留的 x64dbg 未退出会导致第二次附加必卡。附加前先清理残留进程。
- **调试器被会话回收**：Shell 命令返回会回收整棵进程树，调试器退出即杀死被调试进程（约 30 秒）。
  WMI / 计划任务启动又跨会话，导致 `CreateToolhelp32Snapshot` 失败（错误 5）。
- **Frida 是可行替代**：`tools\hook.js` / `hook2.js` / `probe-license.js`。
  - Frida 17 移除了 `Module.getBaseAddress`，改用 `Process.findModuleByName(name).base`
  - `Interceptor.attach` 对某些指令（如 `call [rax+0x30]`）会报
    "unable to intercept function"，改用相邻可重定位指令或函数入口遍历

### 崩溃定位

```powershell
node tools\dmpinfo.js <minidump>
```

输出异常地址与模块列表。曾用此定位到 `LaserMaker.exe+0xdae7` 的 `0xc0000005`
（强行 `jmp 0xdae8` 跳过中间代码，缺少栈上文件名缓冲）。

---

## 11. 已知问题与废弃方案

### 废弃：CanvasMgr.dll 桩补丁

`tools\patch-canvasmgr.js` 曾把 `0x4f00` 改成跳板到 `0xa8c6` 的桩，
只对 `r8d==0x98` 写 `[r9]=2` 并提前 `ret`。

**有害**：提前 `ret` 跳过了原解码逻辑，导致「授权码」页变「未激活」且导出仍失败。
`Bin\CanvasMgr.dll` 已恢复原版（MD5 `E7C9B463EA7081F5C5A81325AB5A94BA`）。
导出问题最终由 `LaserMaker.exe+0xcc82` 解决，不需要动 CanvasMgr。

### 遗留：cefclient.exe 偶发崩溃

CEF 119 内嵌浏览器在本机偶发 `0xc0000005`，与授权无关。
未打补丁前的日志里就有 `cefclient.exe program startup failed`，不影响主程序功能。

### 未验证

- PLT / TL 导出（代码上与 DXF 共用 `0xd746` 分支，理论上可用，未实测）
- 保存 lcpx 工程（走 `0xd4cb`，不检查状态字）
- 连续导出配额（状态字非 0 时跳过 `0xd93a` 的检查）
- 加工 / 发送到设备（需要真机）
- 左侧设备类设置灰色（当前设备「雷宇(Thunder) / USB」，未连设备时灰色可能是正常行为）

---

## 12. 验证记录

| 项目 | 结果 |
|------|------|
| `verify.js` 离线校验 | 全 PASS（xor=58 checksum=58，日期块 2099-12-31） |
| 授权码页 | 「已激活 / GCODE 版 / 剩余约 26681 天」 |
| 仿真 | 通过（Canvas 狗检测补丁） |
| 另存为 DXF | 通过（`0xcc82` 状态字补丁） |
| 重启后授权保持 | 通过（license.txt 不再被删除/覆写） |
| 授权页四个按钮 | 已隐藏 |
| 启动更新弹窗 | 已屏蔽 |
| 「检测更新」对话框按钮/标签 | 已隐藏 |
