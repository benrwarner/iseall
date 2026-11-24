//go:build darwin

package main

import (
	"os"
	"os/exec"
	"syscall"
	"unsafe"
)

// startPTY opens a pseudo-terminal the BSD way (grantpt/unlockpt/ptsname via ioctl), no cgo.
func startPTY(cmd *exec.Cmd) (*os.File, error) {
	fd, err := syscall.Open("/dev/ptmx", syscall.O_RDWR|syscall.O_NOCTTY|syscall.O_CLOEXEC, 0)
	if err != nil {
		return nil, err
	}
	fail := func(err error) (*os.File, error) { syscall.Close(fd); return nil, err }
	if err := ioctl(uintptr(fd), syscall.TIOCPTYGRANT, 0); err != nil {
		return fail(err)
	}
	if err := ioctl(uintptr(fd), syscall.TIOCPTYUNLK, 0); err != nil {
		return fail(err)
	}
	var name [128]byte
	if err := ioctl(uintptr(fd), syscall.TIOCPTYGNAME, uintptr(unsafe.Pointer(&name[0]))); err != nil {
		return fail(err)
	}
	slave, err := os.OpenFile(cstr(name[:]), os.O_RDWR|syscall.O_NOCTTY, 0)
	if err != nil {
		return fail(err)
	}
	defer slave.Close()
	cmd.Stdin, cmd.Stdout, cmd.Stderr = slave, slave, slave
	cmd.SysProcAttr = &syscall.SysProcAttr{Setsid: true, Setctty: true, Ctty: 0}
	if err := cmd.Start(); err != nil {
		return fail(err)
	}
	syscall.SetNonblock(fd, true)
	return os.NewFile(uintptr(fd), "/dev/ptmx"), nil
}
