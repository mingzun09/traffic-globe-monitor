//go:build windows

package main

import (
	"context"
	"math"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"
)

var (
	kernel32                 = syscall.NewLazyDLL("kernel32.dll")
	procGlobalMemoryStatusEx = kernel32.NewProc("GlobalMemoryStatusEx")
	procGetSystemTimes       = kernel32.NewProc("GetSystemTimes")
)

type winMemStatusEx struct {
	Length               uint32
	MemoryLoad           uint32
	TotalPhys            uint64
	AvailPhys            uint64
	TotalPageFile        uint64
	AvailPageFile        uint64
	TotalVirtual         uint64
	AvailVirtual         uint64
	AvailExtendedVirtual uint64
}

type winFiletime struct {
	LowDateTime  uint32
	HighDateTime uint32
}

func (f winFiletime) u64() uint64 {
	return (uint64(f.HighDateTime) << 32) | uint64(f.LowDateTime)
}

type MetricsSampler struct {
	mu        sync.Mutex
	prevIdle  uint64
	prevTotal uint64
	hasCPU    bool
	prevRx    uint64
	prevTx    uint64
	prevNetMs int64
	latest    *ServerMetrics
}

func NewMetricsSampler() *MetricsSampler {
	return &MetricsSampler{}
}

func (m *MetricsSampler) Reset() {
	m.mu.Lock()
	m.hasCPU = false
	m.prevNetMs = 0
	m.mu.Unlock()
}

func (m *MetricsSampler) LatestOrSample() *ServerMetrics {
	m.mu.Lock()
	lat := m.latest
	m.mu.Unlock()
	if lat != nil {
		return lat
	}
	return m.Sample()
}

func readWinNetBytes() (rx, tx uint64, ok bool) {
	ctx, cancel := context.WithTimeout(context.Background(), 1200*time.Millisecond)
	defer cancel()
	out, err := exec.CommandContext(ctx, "netstat", "-e").Output()
	if err != nil {
		return 0, 0, false
	}
	for _, line := range strings.Split(string(out), "\n") {
		fields := strings.Fields(line)
		if len(fields) >= 3 {
			r, err1 := strconv.ParseUint(fields[len(fields)-2], 10, 64)
			t, err2 := strconv.ParseUint(fields[len(fields)-1], 10, 64)
			if err1 == nil && err2 == nil && (r > 0 || t > 0) {
				return r, t, true
			}
		}
	}
	return 0, 0, false
}

func (m *MetricsSampler) Sample() *ServerMetrics {
	m.mu.Lock()
	defer m.mu.Unlock()

	nowMs := time.Now().UnixMilli()
	cpuPct := 0.0
	if m.latest != nil {
		cpuPct = m.latest.CPUPct
	}

	var idleFT, kernelFT, userFT winFiletime
	r1, _, _ := procGetSystemTimes.Call(
		uintptr(unsafe.Pointer(&idleFT)),
		uintptr(unsafe.Pointer(&kernelFT)),
		uintptr(unsafe.Pointer(&userFT)),
	)
	if r1 != 0 {
		idle := idleFT.u64()
		total := kernelFT.u64() + userFT.u64()
		if m.hasCPU && total > m.prevTotal {
			dTotal := float64(total - m.prevTotal)
			dIdle := float64(idle - m.prevIdle)
			raw := ((dTotal - dIdle) / dTotal) * 100.0
			if raw < 0 {
				raw = 0
			} else if raw > 100 {
				raw = 100
			}
			cpuPct = math.Round(raw*10) / 10
		}
		m.prevIdle = idle
		m.prevTotal = total
		m.hasCPU = true
	}

	var memUsedMB, memTotalMB int
	var memPct float64
	var ms winMemStatusEx
	ms.Length = uint32(unsafe.Sizeof(ms))
	r2, _, _ := procGlobalMemoryStatusEx.Call(uintptr(unsafe.Pointer(&ms)))
	if r2 != 0 && ms.TotalPhys > 0 {
		used := ms.TotalPhys - ms.AvailPhys
		memTotalMB = int(ms.TotalPhys / 1_048_576)
		memUsedMB = int(used / 1_048_576)
		memPct = math.Round((float64(used)/float64(ms.TotalPhys))*1000) / 10
	}

	var netRx, netTx float64
	if rx, tx, ok := readWinNetBytes(); ok {
		if m.prevNetMs > 0 && nowMs > m.prevNetMs {
			dt := math.Max(0.2, float64(nowMs-m.prevNetMs)/1000.0)
			if rx >= m.prevRx {
				netRx = math.Round((float64(rx-m.prevRx)*8.0/dt/1_000_000.0)*100) / 100
			}
			if tx >= m.prevTx {
				netTx = math.Round((float64(tx-m.prevTx)*8.0/dt/1_000_000.0)*100) / 100
			}
		}
		m.prevRx = rx
		m.prevTx = tx
		m.prevNetMs = nowMs
	}

	res := &ServerMetrics{
		Ts:         nowMs,
		CPUPct:     cpuPct,
		CPUCores:   runtime.NumCPU(),
		Load1m:     math.Round((cpuPct/100.0*float64(runtime.NumCPU()))*100) / 100,
		MemUsedMB:  memUsedMB,
		MemTotalMB: memTotalMB,
		MemPct:     memPct,
		NetRxMbps:  netRx,
		NetTxMbps:  netTx,
	}
	m.latest = res
	return res
}

func processRSSMB() float64 {
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	return math.Round((float64(ms.Sys)/1_048_576.0)*10) / 10
}
