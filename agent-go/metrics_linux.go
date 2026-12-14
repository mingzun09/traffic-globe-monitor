//go:build linux

package main

import (
	"math"
	"os"
	"regexp"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	wholeDiskRe = regexp.MustCompile(`^(?:vd|sd|xvd)[a-z]$|^nvme\d+n\d+$`)
	skipIfaceRe = regexp.MustCompile(`^(?:lo|docker|br-|veth|virbr|wg|tailscale|tun|tap)`)
)

type cpuSample struct {
	idle  uint64
	total uint64
}

type diskSample struct {
	readSec  uint64
	writeSec uint64
	tsMs     int64
}

type netSample struct {
	rxBytes uint64
	txBytes uint64
	tsMs    int64
}

type MetricsSampler struct {
	mu       sync.Mutex
	prevCPU  *cpuSample
	prevDisk *diskSample
	prevNet  *netSample
	latest   *ServerMetrics
}

func NewMetricsSampler() *MetricsSampler {
	return &MetricsSampler{}
}

func (m *MetricsSampler) Reset() {
	m.mu.Lock()
	m.prevCPU = nil
	m.prevDisk = nil
	m.prevNet = nil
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

func readProcCPU() (cpuSample, bool) {
	b, err := os.ReadFile("/proc/stat")
	if err != nil {
		return cpuSample{}, false
	}
	nl := strings.IndexByte(string(b), '\n')
	line := string(b)
	if nl > 0 {
		line = line[:nl]
	}
	fields := strings.Fields(line)
	if len(fields) < 5 {
		return cpuSample{}, false
	}
	var total, idle uint64
	for i := 1; i < len(fields); i++ {
		v, _ := strconv.ParseUint(fields[i], 10, 64)
		total += v
		if i == 4 || i == 5 { // idle + iowait
			idle += v
		}
	}
	return cpuSample{idle: idle, total: total}, true
}

func readProcLoad1m() float64 {
	b, err := os.ReadFile("/proc/loadavg")
	if err != nil {
		return 0
	}
	fields := strings.Fields(string(b))
	if len(fields) == 0 {
		return 0
	}
	v, _ := strconv.ParseFloat(fields[0], 64)
	return math.Round(v*100) / 100
}

func readProcMem() (usedMB, totalMB, swapMB int, pct float64) {
	b, err := os.ReadFile("/proc/meminfo")
	if err != nil {
		return 0, 1, 0, 0
	}
	var memTotal, memAvail, memFree, buffers, cached, swapTotal, swapFree uint64
	var hasAvail bool
	for _, line := range strings.Split(string(b), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 2 {
			continue
		}
		key := strings.TrimSuffix(fields[0], ":")
		val, _ := strconv.ParseUint(fields[1], 10, 64)
		switch key {
		case "MemTotal":
			memTotal = val
		case "MemAvailable":
			memAvail = val
			hasAvail = true
		case "MemFree":
			memFree = val
		case "Buffers":
			buffers = val
		case "Cached":
			cached = val
		case "SwapTotal":
			swapTotal = val
		case "SwapFree":
			swapFree = val
		}
	}
	if memTotal == 0 {
		memTotal = 1
	}
	if !hasAvail {
		memAvail = memFree + buffers + cached
	}
	var usedKB uint64
	if memTotal > memAvail {
		usedKB = memTotal - memAvail
	}
	var swapUsedKB uint64
	if swapTotal > swapFree {
		swapUsedKB = swapTotal - swapFree
	}
	usedMB = int(math.Round(float64(usedKB) / 1024.0))
	totalMB = int(math.Round(float64(memTotal) / 1024.0))
	swapMB = int(math.Round(float64(swapUsedKB) / 1024.0))
	pct = math.Round((float64(usedKB)/float64(memTotal))*1000) / 10
	return
}

func readProcDisk(nowMs int64) (diskSample, bool) {
	b, err := os.ReadFile("/proc/diskstats")
	if err != nil {
		return diskSample{}, false
	}
	var rSec, wSec uint64
	for _, line := range strings.Split(string(b), "\n") {
		fields := strings.Fields(line)
		if len(fields) < 10 {
			continue
		}
		if !wholeDiskRe.MatchString(fields[2]) {
			continue
		}
		r, _ := strconv.ParseUint(fields[5], 10, 64)
		w, _ := strconv.ParseUint(fields[9], 10, 64)
		rSec += r
		wSec += w
	}
	return diskSample{readSec: rSec, writeSec: wSec, tsMs: nowMs}, true
}

func readProcNet(nowMs int64) (netSample, bool) {
	b, err := os.ReadFile("/proc/net/dev")
	if err != nil {
		return netSample{}, false
	}
	lines := strings.Split(string(b), "\n")
	var rx, tx uint64
	for i := 2; i < len(lines); i++ {
		line := lines[i]
		colon := strings.IndexByte(line, ':')
		if colon < 0 {
			continue
		}
		iface := strings.TrimSpace(line[:colon])
		if iface == "" || skipIfaceRe.MatchString(iface) {
			continue
		}
		fields := strings.Fields(line[colon+1:])
		if len(fields) < 10 {
			continue
		}
		r, _ := strconv.ParseUint(fields[0], 10, 64)
		t, _ := strconv.ParseUint(fields[8], 10, 64)
		rx += r
		tx += t
	}
	return netSample{rxBytes: rx, txBytes: tx, tsMs: nowMs}, true
}

func (m *MetricsSampler) Sample() *ServerMetrics {
	m.mu.Lock()
	defer m.mu.Unlock()

	nowMs := time.Now().UnixMilli()
	cpuPct := 0.0
	if m.latest != nil {
		cpuPct = m.latest.CPUPct
	}
	if curCPU, ok := readProcCPU(); ok {
		if m.prevCPU != nil && curCPU.total > m.prevCPU.total {
			dTotal := float64(curCPU.total - m.prevCPU.total)
			dIdle := float64(curCPU.idle - m.prevCPU.idle)
			raw := ((dTotal - dIdle) / dTotal) * 100.0
			if raw < 0 {
				raw = 0
			} else if raw > 100 {
				raw = 100
			}
			cpuPct = math.Round(raw*10) / 10
		}
		m.prevCPU = &curCPU
	}

	usedMB, totalMB, swapMB, memPct := readProcMem()

	var diskR, diskW int64
	if curDisk, ok := readProcDisk(nowMs); ok {
		if m.prevDisk != nil && curDisk.tsMs > m.prevDisk.tsMs {
			dt := math.Max(0.2, float64(curDisk.tsMs-m.prevDisk.tsMs)/1000.0)
			if curDisk.readSec >= m.prevDisk.readSec {
				diskR = int64(math.Round(float64((curDisk.readSec-m.prevDisk.readSec)*512) / dt))
			}
			if curDisk.writeSec >= m.prevDisk.writeSec {
				diskW = int64(math.Round(float64((curDisk.writeSec-m.prevDisk.writeSec)*512) / dt))
			}
		}
		m.prevDisk = &curDisk
	}

	var netRx, netTx float64
	if curNet, ok := readProcNet(nowMs); ok {
		if m.prevNet != nil && curNet.tsMs > m.prevNet.tsMs {
			dt := math.Max(0.2, float64(curNet.tsMs-m.prevNet.tsMs)/1000.0)
			if curNet.rxBytes >= m.prevNet.rxBytes {
				netRx = math.Round((float64(curNet.rxBytes-m.prevNet.rxBytes)*8.0/dt/1_000_000.0)*100) / 100
			}
			if curNet.txBytes >= m.prevNet.txBytes {
				netTx = math.Round((float64(curNet.txBytes-m.prevNet.txBytes)*8.0/dt/1_000_000.0)*100) / 100
			}
		}
		m.prevNet = &curNet
	}

	res := &ServerMetrics{
		Ts:           nowMs,
		CPUPct:       cpuPct,
		CPUCores:     runtime.NumCPU(),
		Load1m:       readProcLoad1m(),
		MemUsedMB:    usedMB,
		MemTotalMB:   totalMB,
		MemPct:       memPct,
		SwapUsedMB:   swapMB,
		DiskReadBps:  diskR,
		DiskWriteBps: diskW,
		NetRxMbps:    netRx,
		NetTxMbps:    netTx,
	}
	m.latest = res
	return res
}

func processRSSMB() float64 {
	b, err := os.ReadFile("/proc/self/statm")
	if err == nil {
		fields := strings.Fields(string(b))
		if len(fields) >= 2 {
			pages, err2 := strconv.ParseUint(fields[1], 10, 64)
			if err2 == nil {
				bytes := float64(pages) * float64(os.Getpagesize())
				return math.Round((bytes/1_048_576.0)*10) / 10
			}
		}
	}
	var ms runtime.MemStats
	runtime.ReadMemStats(&ms)
	return math.Round((float64(ms.Sys)/1_048_576.0)*10) / 10
}
