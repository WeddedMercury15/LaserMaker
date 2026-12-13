# LaserMaker 2.1.7.2 逆向与授权分析

## 目录结构

```
LaserMaker/
├── backup/              被改动文件的原始版本
│   └── Bin/
│       ├── License.dll  原版（未打补丁）
│       └── Core.exe     原版（调试期曾被替换为日志包装器）
├── license-out/         注册机生成的授权文件
│   ├── license.txt      Core.exe key=3 编码
│   └── signature.txt    Core.exe key=4 编码
├── tools/
│   ├── pe.js            PE 解析（节表/导入/导出/字符串）
│   ├── disasm.js        字符串交叉引用 → 函数定位
│   ├── dumpfn.js        函数反汇编（解析 IAT 与字符串）
│   ├── keygen.js        注册机
│   └── verify.js        离线校验器（复刻 DLL 校验逻辑）
├── License.selftest.dll SelfTest 补丁版
└── License.full.dll     SelfTest + IsActivated 补丁版
```

安装目录中新增/改动的文件：

| 路径 | 说明 |
|------|------|
| `Bin/License.dll` | 补丁版（原版在 `backup/Bin/`） |
| `Resources/License/license.txt` | 新增，注册机产物 |
| `Resources/License/signature.txt` | 新增，注册机产物 |
| `C:\LaserMaker\Trial\license.txt` | 新增，试用位授权 |
| `C:\LaserMaker\Trial\signature.txt` | 新增，试用位授权 |
| `%LOCALAPPDATA%\LaserMaker\Gis\gis.txt` | 新增，signature.txt 副本 |

## 架构

```
LaserMaker.exe
  └─ QProcess → SendPost.exe（遥测/授权上报）
        └─ LoadLibrary("./License.dll") → NewInterface() → ILicense
              ├─ Init(baseDir, logDir)
              ├─ IsActivated()
              └─ SelfTestOnline / SelfTestOffline
  └─ CilMonitor.exe   创建 "LicenseMonitor" 共享内存（256B），管导出次数
  └─ Core.exe         授权文件编解码器（mode 1）
```

授权目录：`<install>/Resources/License`（license.txt + signature.txt）
试用目录：`C:\LaserMaker\Trial`（QStandardPaths.section('/',0,0) 的怪路径）
Gis 副本：`%LOCALAPPDATA%\LaserMaker\Gis\gis.txt`

## 授权串格式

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
  - `[len-3..]` 3 位 ASCII 校验和 = XOR(机器码) ^ XOR(code) ^ b0 ^ b1 ^ b2
- `timestamp`：与日期块内时间戳一致（SelfTest 要求 this+0x20 == this+0x30）

### 日期块（48 字节）

| 偏移 | 内容 |
|------|------|
| 0x04..0x07 | 年（4 位 ASCII） |
| 0x08..0x09 | 月 + 17 |
| 0x10..0x11 | 日 + 17 |
| 0x20..0x21 | 校验和（除 0x20/0x21 外全部字节 XOR，2 位 ASCII） |
| 0x26..0x2f | 起始时间戳（10 位 ASCII，unix 秒） |

## 文件编码（Core.exe mode 1）

```
明文 = "082fu8268ce9kj8nj8jhkl566gsh" + 授权串
enc(c) = ((c + key - 0x20) mod 0x5e) + 0x20     // 仅可打印字符
license.txt   → key 3
signature.txt → key 4
```

## 关键函数（License.dll，imageBase 0x180000000）

| RVA | 作用 |
|-----|------|
| 0x4c70 | Init(baseDir, logDir)：设 this+0x38/0x48/0x50(PACKDATE)，SetLicenseInfo("")，LoadLicenseFromFile |
| 0x4e50 | IsActivated |
| 0x5090 | SelfTest：hash(signature.txt) / hash(gis.txt) / hash(共享内存) 三方比对 |
| 0x5a50 | SetLicenseInfo：CheckKey → 解析 blob → 填 this+8/0x10/0x18/0x1c/0x20/0x28 |
| 0x5d40 | LoadLicenseFromFile：读 signature.txt，parts[3] → this+0x30 |
| 0x2650 | CheckKey：XOR 校验 |
| 0x5850 | ParseDateBlock |
| 0x3330 | DeleteLicenseFile（IsActivated 失败时删除 license.txt） |
| 0x3440 | RunCore：QProcess 调 Core.exe 解码 |
| 0x3ec0 | 机器码：wmic csproduct UUID / diskdrive SN |

## 注册机用法

```bash
node tools/keygen.js <输出目录> <机器码|NONE> <起始时间戳> [授权码]
node tools/verify.js <输出目录> <机器码|NONE>
```

本机 wmic 失效 → 机器码为空，传 `NONE`。

## 补丁

`tools/patch.js` 从 `backup/Bin/License.dll` 生成 `License.patched.dll`，全部改动如下：

| RVA | 原始 | 补丁 | 作用 |
|------|------|------|------|
| 0x3330 | 40 53 | 31 C0 C3 | DeleteLicenseFile 空实现，不再删除 license.txt |
| 0x38a0 | 40 57 | 31 C0 C3 | GenLicenseFile 空实现，在线流程不再覆写 license.txt |
| 0x4559 | E8 F2 14 00 00 | 90×5 | GetLicenseInfo 跳过内部 SetLicenseInfo 重解析 |
| 0x4579 | 0F B6 43 18 | B0 01 90 90 | LicenseInfo.Valid 强制为 1（UI「授权码状态」） |
| 0x4588 | 0F B6 43 19 | B0 01 90 90 | LicenseInfo.Signed 强制为 1 |
| 0x4e50 | 40 53 | B0 01 C3 | IsActivated 恒真 |
| 0x5090 | 40 55 | B0 01 C3 | SelfTest 恒真 |

注意：`0F B6 43 xx`（movzx）是 **4 字节**，必须整条替换。按 3 字节写会留下残余字节导致
`License.dll+0x4580` 访问冲突（表现为 SendPost.exe 崩溃 + LaserMaker 弹错误报告）。

## 关键发现

- UI「授权码状态」读的是 GetLicenseInfo（vtable slot 10 / 0x4520）返回结构体的 `+0x10` 字节，
  它来自 DLL 对象的 `this+0x18`（即 blob[0] 授权类型），与 IsActivated 是两条独立路径。
- 只补 IsActivated/SelfTest 不会改变状态显示，必须同时处理 0x4520。
- 应用启动时会因为 SelfTest 失败走 `DeleteLicenseFile`（0x3330）把 license.txt 删掉，
  同时在线流程会用 `GenLicenseFile`（0x38a0）把服务器返回的 hex(JSON) 写进 license.txt，
  两个写操作都会让合法授权失效，必须一并屏蔽。
- 进程外验证：`Init` 传入 `Resources\License` 时能正确解析出 type=1 / signed=1 / kind=3。


## 导出通用格式（DXF/PLT/TL）未解决

现象：另存为 DXF 弹出「软件未授权！请激活授权码或插入加密狗！」。

判断点在 `LaserMaker.exe` 的保存处理函数（`0xcb90-0xdf95`）：

```asm
d746  cmp  dword [rsp+0x68], 0     ; 状态字
d74b  jne  0xdae8                  ; 非 0 -> DXF 导出分支（0xdae8 处构造 "dxf"）
d751  ... TrialLicenseExists()
d76a  je   未授权                  ; 无试用 -> 报错
d7af  jle  配额分支                ; 试用已过期 -> 走免费配额
      未授权                      ; 试用仍在有效期 -> 反而报错
```

状态字 `[rsp+0x68]` 的来源：

```asm
cc56  [rsp+0x68] = 0
cc5e  rax = [[0x228738]]              ; 全局对象，实为模块包装器
cc7f  call [rax+0x30](obj, src, 0x98, &[rsp+0x68])   ; 解码/取值
```

- `0x228738` 由 `0x26e0("CanvasMgr")` 创建：先 `QLibrary(name)` + `load()`，再取 `NewInterface`
- `CanvasMgr.dll` 的接口 vtable 在 `0xbc80`，slot 6 = `0x4f00`，该函数要求第 3 个参数等于 `0x48` 才继续，否则直接失败
- 调用方传的是 `0x98`，因此永远走失败分支，状态字恒为 0

### 强行跳过判断会崩溃

`0xd74b` 改成 `jmp 0xdae8` 后崩溃，转储解析结果：

```
exception: 0xc0000005
address  : LaserMaker.exe+0xdae7
params   : 0x1     ; 解引用空指针
```

说明 `0xdae8` 需要前面分支准备好的栈上数据（如文件名缓冲 `[rsp+0x70]`，只在 lcpx 分支赋值）。
主程序已还原为原版，不再崩溃。

### 下一步（需要动态调试）

1. 装 x64dbg，附加到 `LaserMaker.exe`
2. 在 `LaserMaker.exe+0xcc7f` 下断点，执行「另存为 → DXF」
3. 断下后记录：`rax`（vtable）、`rdx`（src 指针及内容）、`r8d`、`r9`，以及步过后 `[rsp+0x68]` 的值
4. 据此确定是哪个模块的哪个 slot、以及状态字该是什么值，再决定补丁位置

## 当前状态（授权 / 仿真）

已通过，界面显示：

- 授权码状态：**已激活**
- 授权码版本：GCODE 版（来自 blob[2] = 3）
- 还剩余：26681 天的更新（对应 2099-12-31 到期）
- 剩余激活次数：1

验证依据：

- `Init` 传入 `Resources\License` 时解析出 `type=1 / signed=1 / kind=3`（授权串本身合法）
- 应用启动日志中 `Check key failed` 出现次数为 0
- `SendPost.exe` 单独运行不再崩溃
- 授权文件不再被删除或覆写

遗留：`cefclient.exe`（CEF 119 内嵌浏览器）在本机偶发 `0xc00000 05` 崩溃，与授权无关，
未打补丁前的日志里就有 `cefclient.exe program startup failed`，不影响主程序功能。

## 迁移到另一台电脑

### 前提

补丁偏移与**版本强绑定**，只适用于 `V2.1.7.2`（见 `Resources\Data\vercfg.ini` 的 `VER_INFO`）。

### 步骤

1. 新电脑安装**官方同版本** LaserMaker（2.1.7.2）。不要直接拷整个安装目录，缺注册表项和驱动。
2. 把仓库整个拷过去（至少 `License.patched.dll`、`license-out\`、`tools\`、`backup\`）。
3. **管理员**运行：
   ```powershell
   powershell -ExecutionPolicy Bypass -File tools\install.ps1 -InstallDir "C:\Program Files\LaserMaker2"
   ```
   脚本会依次：校验版本 → 结束进程 → 备份当前 `License.dll` → 清理旧授权残留 → 安装补丁 DLL → 写入授权文件。
4. 启动软件，`设置 → 授权码` 应显示「已激活」。

### 旧破解残留需要清掉的位置

```
<安装目录>\Resources\License\license.txt
<安装目录>\Resources\License\signature.txt
<安装目录>\Resources\license.txt          (另一个读取位置)
<安装目录>\Resources\signature.txt
C:\LaserMaker\Trial\license.txt            (试用位)
C:\LaserMaker\Trial\signature.txt
%LOCALAPPDATA%\LaserMaker\Gis\gis.txt
%LOCALAPPDATA%\LaserMaker\Gis\license.txt
%LOCALAPPDATA%\LaserMaker\Gis\signature.txt
%LOCALAPPDATA%\LaserMaker\Data\UserParam.ini   (导出次数计数，加密存储)
```

`install.ps1` 已包含这些清理（`-KeepResidue` 可跳过）。

### 换版本怎么办

```powershell
# 用新版安装目录里的原始 DLL 覆盖备份
Copy-Item "C:\Program Files\LaserMaker2\Bin\License.dll" backup\Bin\License.dll -Force
node tools\patch.js          # 会校验每处原始字节，对不上会直接报错
```

`patch.js` 对每条补丁都做原始字节断言，版本不匹配时会立刻失败而不是产出坏 DLL。
若断言失败，说明该版本函数偏移变了，需要重新用 `dumpfn.js` 定位。
