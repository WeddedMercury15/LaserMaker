// LaserMaker V2.1.7.2 patch installer.
// Replaces install.bat / install.ps1: a single console exe that never
// closes its window before the user has seen the result.
package main

import (
	"bufio"
	"bytes"
	"crypto/md5"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

const defaultDir = `D:\Program Files\LaserMaker2`

var (
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")

	procSetConsoleOutputCP = kernel32.NewProc("SetConsoleOutputCP")
	procIsUserAnAdmin      = shell32.NewProc("IsUserAnAdmin")
	procShellExecuteW      = shell32.NewProc("ShellExecuteW")

	reader = bufio.NewReader(os.Stdin)
	out    io.Writer = os.Stdout
)

func main() {
	procSetConsoleOutputCP.Call(65001)

	if !isAdmin() {
		fmt.Println("[i] 需要管理员权限，正在请求提权...")
		fmt.Println("    请在 UAC 弹窗点【是】，安装会在新窗口继续。")
		if !elevate() {
			fmt.Println("[x] 提权被取消或失败。")
			fmt.Println("    请右键 install.exe -> 以管理员身份运行。")
			pause()
			return
		}
		time.Sleep(1500 * time.Millisecond)
		return
	}

	run()
}

func isAdmin() bool {
	r, _, _ := procIsUserAnAdmin.Call()
	return r != 0
}

func elevate() bool {
	exe, err := os.Executable()
	if err != nil {
		return false
	}
	verb, _ := syscall.UTF16PtrFromString("runas")
	file, _ := syscall.UTF16PtrFromString(exe)
	r, _, _ := procShellExecuteW.Call(0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(file)),
		0, 0, 1)
	return r > 32
}

func run() {
	exe, err := os.Executable()
	if err != nil {
		fatal("无法定位程序路径: " + err.Error())
	}
	repo := filepath.Dir(exe)

	if lf, err := os.Create(filepath.Join(repo, "install.log")); err == nil {
		defer lf.Close()
		out = io.MultiWriter(os.Stdout, lf)
	}

	info("LaserMaker V2.1.7.2 补丁安装器")
	info("包目录: " + repo)

	installDir := askDir()
	bin := filepath.Join(installDir, "Bin")
	res := filepath.Join(installDir, "Resources")
	info("目标目录: " + installDir)

	artifacts := []struct{ Src, Dst string }{
		{"License.patched.dll", filepath.Join(bin, "License.dll")},
		{"Canvas.patched.dll", filepath.Join(bin, "Canvas.dll")},
		{"LaserMaker.patched.exe", filepath.Join(bin, "LaserMaker.exe")},
		{"UserMgr.patched.dll", filepath.Join(bin, "UserMgr.dll")},
		{"AutoUpgrade.patched.exe", filepath.Join(bin, "AutoUpgrade.exe")},
	}
	for _, a := range artifacts {
		if _, err := os.Stat(filepath.Join(repo, a.Src)); err != nil {
			fatal("缺少补丁文件: " + a.Src + "\n    请把 install.exe 放在解压后的包根目录运行")
		}
	}
	licTxt := filepath.Join(repo, "license-out", "license.txt")
	sigTxt := filepath.Join(repo, "license-out", "signature.txt")
	for _, f := range []string{licTxt, sigTxt} {
		if _, err := os.Stat(f); err != nil {
			fatal("缺少授权文件: " + f)
		}
	}
	if _, err := os.Stat(filepath.Join(bin, "License.dll")); err != nil {
		fatal("不是 LaserMaker 安装目录: " + bin + "\n    Bin\\License.dll 不存在，请确认路径")
	}

	ver := readVersion(filepath.Join(res, "Data", "vercfg.ini"))
	info("检测到版本: " + ver)
	if ver != "V2.1.7.2" {
		warn("补丁偏移基于 V2.1.7.2，当前版本不匹配。")
		fmt.Fprint(out, "继续? (y/N): ")
		ans, _ := reader.ReadString('\n')
		if strings.ToLower(strings.TrimSpace(ans)) != "y" {
			fatal("已取消")
		}
	}

	info("结束相关进程...")
	for _, name := range []string{"LaserMaker.exe", "CilMonitor.exe", "LaserMakerMonitor.exe", "AutoUpgrade.exe", "SendPost.exe"} {
		cmd := exec.Command("taskkill", "/F", "/IM", name)
		cmd.Stdout = io.Discard
		cmd.Stderr = io.Discard
		cmd.Run()
	}
	time.Sleep(2 * time.Second)

	backupDir := filepath.Join(repo, "backup", "Bin")
	os.MkdirAll(backupDir, 0755)
	for _, a := range artifacts {
		name := filepath.Base(a.Dst)
		bak := filepath.Join(backupDir, name)
		if _, err := os.Stat(bak); err == nil {
			info("backup\\" + name + " 已存在，跳过")
			continue
		}
		if _, err := os.Stat(a.Dst); err != nil {
			continue
		}
		if sameFile(a.Dst, filepath.Join(repo, a.Src)) {
			info(name + " 已是补丁版本")
			continue
		}
		if err := copyFile(a.Dst, bak); err != nil {
			warn("备份失败 " + name + ": " + err.Error())
		} else {
			ok("已备份 " + name + " -> backup\\Bin\\" + name)
		}
	}

	residue := []string{
		filepath.Join(bin, "license.txt"),
		filepath.Join(bin, "signature.txt"),
		filepath.Join(res, "License", "license.txt"),
		filepath.Join(res, "License", "signature.txt"),
		filepath.Join(res, "license.txt"),
		filepath.Join(res, "signature.txt"),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "LaserMaker", "Gis", "gis.txt"),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "LaserMaker", "Gis", "license.txt"),
		filepath.Join(os.Getenv("LOCALAPPDATA"), "LaserMaker", "Gis", "signature.txt"),
		`C:\LaserMaker\Trial\license.txt`,
		`C:\LaserMaker\Trial\signature.txt`,
		filepath.Join(os.Getenv("LOCALAPPDATA"), "LaserMaker", "Data", "UserParam.ini"),
	}
	for _, f := range residue {
		if _, err := os.Stat(f); err == nil {
			if os.Remove(f) == nil {
				ok("已清理残留: " + f)
			}
		}
	}

	for _, a := range artifacts {
		if err := copyFile(filepath.Join(repo, a.Src), a.Dst); err != nil {
			fatal("安装失败 " + a.Src + ": " + err.Error())
		}
		ok(fmt.Sprintf("已安装 %s  md5 %s", filepath.Base(a.Dst), md5File(a.Dst)))
	}

	targets := []string{
		bin,
		filepath.Join(res, "License"),
		`C:\LaserMaker\Trial`,
		filepath.Join(os.Getenv("LOCALAPPDATA"), "LaserMaker", "Gis"),
	}
	for _, d := range targets {
		os.MkdirAll(d, 0755)
		if err := copyFile(licTxt, filepath.Join(d, "license.txt")); err != nil {
			warn("写入授权失败 " + d + ": " + err.Error())
			continue
		}
		copyFile(sigTxt, filepath.Join(d, "signature.txt"))
		ok("授权文件 -> " + d)
	}

	pathCfg := filepath.Join(res, "Upgrade", "PathConfig.json")
	if data, err := os.ReadFile(pathCfg); err == nil {
		data = bytes.TrimPrefix(data, []byte{0xEF, 0xBB, 0xBF})
		var cfg map[string]interface{}
		if json.Unmarshal(data, &cfg) == nil {
			cfg["skip_version"] = "V2.1.7"
			if outData, err := json.MarshalIndent(cfg, "", "  "); err == nil {
				if os.WriteFile(pathCfg, outData, 0644) == nil {
					ok("PathConfig.json skip_version = V2.1.7")
				}
			}
		}
	}

	ok("完成。启动 LaserMaker，设置 -> 授权码 应显示已激活。")
	pause()
}

func askDir() string {
	fmt.Fprint(out, "安装目录 [回车 = "+defaultDir+"]: ")
	line, _ := reader.ReadString('\n')
	line = strings.TrimSpace(line)
	line = strings.Trim(line, `"`)
	if line == "" {
		return defaultDir
	}
	return line
}

func readVersion(p string) string {
	data, err := os.ReadFile(p)
	if err != nil {
		return "unknown"
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "VER_INFO=") {
			return strings.TrimSpace(strings.TrimPrefix(line, "VER_INFO="))
		}
	}
	return "unknown"
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(dst), 0755); err != nil {
		return err
	}
	f, err := os.Create(dst)
	if err != nil {
		return err
	}
	defer f.Close()
	_, err = io.Copy(f, in)
	return err
}

func sameFile(a, b string) bool {
	ha, err1 := md5FileE(a)
	hb, err2 := md5FileE(b)
	return err1 == nil && err2 == nil && ha == hb
}

func md5File(p string) string {
	h, err := md5FileE(p)
	if err != nil {
		return "?"
	}
	return h
}

func md5FileE(p string) (string, error) {
	f, err := os.Open(p)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := md5.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return strings.ToUpper(hex.EncodeToString(h.Sum(nil))), nil
}

func info(msg string) { fmt.Fprintln(out, "[i] "+msg) }
func ok(msg string)   { fmt.Fprintln(out, "[+] "+msg) }
func warn(msg string) { fmt.Fprintln(out, "[!] "+msg) }

func fatal(msg string) {
	fmt.Fprintln(out, "[x] "+msg)
	pause()
	os.Exit(1)
}

func pause() {
	fmt.Fprint(out, "\n按回车键退出...")
	reader.ReadString('\n')
}
