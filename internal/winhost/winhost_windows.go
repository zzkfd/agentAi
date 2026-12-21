//go:build windows

// Package winhost implements the Windows primitives used by the local build.
package winhost

import (
	"golang.org/x/sys/windows"
	"os"
	"syscall"
)

// FileInfo.Sys on Windows never has a POSIX uid. Ownership-dependent
// optimizations therefore take the unsupported path, never a synthetic uid.
type Stat_t struct {
	Uid             uint32
	Nlink, Dev, Ino uint64
}

const (
	LOCK_SH = 1
	LOCK_EX = 2
	LOCK_NB = 4
	LOCK_UN = 8
)

func Flock(fd int, mode int) error {
	h := windows.Handle(fd)
	var ov windows.Overlapped
	if mode&LOCK_UN != 0 {
		return windows.UnlockFileEx(h, 0, 1, 0, &ov)
	}
	var flags uint32
	if mode&LOCK_EX != 0 {
		flags |= windows.LOCKFILE_EXCLUSIVE_LOCK
	}
	if mode&LOCK_NB != 0 {
		flags |= windows.LOCKFILE_FAIL_IMMEDIATELY
	}
	err := windows.LockFileEx(h, flags, 0, 1, 0, &ov)
	if err == windows.ERROR_LOCK_VIOLATION {
		return syscall.EWOULDBLOCK
	}
	return err
}

func ReadRegular(root *os.Root, path string) (*os.File, error) {
	lstat, open := os.Lstat, os.Open
	if root != nil {
		lstat, open = root.Lstat, root.Open
	}
	before, e := lstat(path)
	if e != nil {
		return nil, e
	}
	if !before.Mode().IsRegular() {
		return nil, os.ErrPermission
	}
	f, e := open(path)
	if e != nil {
		return nil, e
	}
	after, e := f.Stat()
	if e != nil || !os.SameFile(before, after) {
		f.Close()
		return nil, os.ErrPermission
	}
	return f, nil
}

func Kill(pid int, sig syscall.Signal) error {
	if pid == 0 {
		return os.ErrInvalid
	}
	if pid < 0 {
		pid = -pid
	}
	if sig == 0 {
		h, e := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(pid))
		if e != nil {
			return e
		}
		defer windows.CloseHandle(h)
		var code uint32
		if windows.GetExitCodeProcess(h, &code) != nil || code != 259 {
			return os.ErrProcessDone
		}
		return nil
	}
	p, e := os.FindProcess(pid)
	if e != nil {
		return e
	}
	defer p.Release()
	return p.Kill()
}
