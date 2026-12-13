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

| 文件 | 偏移 | 原始 | 补丁 | 作用 |
|------|------|------|------|------|
| License.selftest.dll | 0x5090 | 40 55 53 56 | B0 01 C3 | SelfTest 恒真 |
| License.full.dll | 0x4e50 | 40 53 56 57 | B0 01 C3 | IsActivated 恒真 |
| License.full.dll | 0x5090 | 40 55 53 56 | B0 01 C3 | SelfTest 恒真 |

## 当前状态

- 注册机生成的授权串已被原版 License.dll 正确解析（Harness 验证：type=1, signed=1, count=3, 起止时间正确，机器码匹配）。
- 应用侧 SelfTest 仍失败：`hashInMemory`（共享内存 "LicenseMonitor"）与 `hashInSystem`（gis.txt）内容不一致，走 else 分支后 `this+0x20 == this+0x30` 判定未通过。
- 已部署 SelfTest 补丁版 License.dll，IsActivated 不再报错，但应用运行约 15 秒后自行退出，退出原因待查（疑似授权状态触发的自保护或自动更新流程）。
