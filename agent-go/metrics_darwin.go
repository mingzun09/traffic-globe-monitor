//go:build !linux && !windows

package main

import (
	"context"
	"math"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

type MetricsSampler struct {
	mu        sync.Mutex
	prevRx    uint64
	prevTx    uint64
	prevNetMs int64
	totalMB   int
	latest    *ServerMetrics
}

func NewMetricsSampler() *MetricsSampler {
	s := &MetricsSampler{}
	ctx, cancel := context.WithTimeout(context.Background(), 1000*time.Millisecond)
	defer cancel()
	if out, err := exec.CommandContext(ctx, "sysctl", "-n", "hw.memsize").Output(); err == nil {
		if v, err2 := strconv.ParseUint(strings.TrimSpace(string(out)), 10, 64); err2 == nil && v > 0 {
			s.totalMB = int(v / 1_048_576)
		}
	}
	return s
}

func (m *MetricsSampler) Reset() {
	m.mu.Lock()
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

func readDarwinLoad1m() float64 {
	ctx, cancel := context.WithTimeout(context.Background(), 800*time.Millisecond)
	defer cancel()
	out, err := exec.CommandContext(ctx, "sysctl", "-n", "vm.loadavg").Output()
	if err != nil {
		return 0
	}
	s := strings.Trim(string(out), "{ }\n\r\t")
	fields := strings.Fields(s)
	if len(fields) > 0 {
		v, _ := strconv.ParseFloat(fields[0], 64)
		return math.Round(v*100) / 100
	}
	return 0
}

func readDarwinMemUsedMB(totalMB int) (usedMB int, pct float64) {
	if totalMB <= 0 {
		return 0, 0
	}
	ctx, cancel := context.WithTimeout(context.Background(), 900*time.Millisecond)
	defer cancel()
	out, err := exec.CommandContext(ctx, "vm_stat").Output()
	if err != nil {
		return 0, 0
	}
	var pageSize uint64 = 4096
	var active, wired, compressed uint64
	for _, line := range strings.Split(string(out), "\n") {
		if strings.Contains(line, "page size of") {
			fields := strings.Fields(line)
			for i := 0; i < len(fields)-1; i++ {
				if fields[i] == "of" {
					if ps, err2 := strconv.ParseUint(fields[i+1], 10, 64); err2 == nil && ps > 0 {
						pageSize = ps
					}
				}
			}
			continue
		}
		parts := strings.SplitN(line, ":", 2)
		if len(parts) != 2 {
			continue
		}
		valStr := strings.TrimSuffix(strings.TrimSpace(parts[1]), ".")
		val, _ := strconv.ParseUint(valStr, 10, 64)
		switch strings.TrimSpace(parts[0]) {
		case "Pages active":
			active = val
		case "Pages wired down":
			wired = val
		case "Pages occupied by compressor":
			compressed = val
		}
	}
	usedBytes := (active + wired + compressed) * pageSize
	usedMB = int(usedBytes / 1_048_576)
	if usedMB > totalMB {
		usedMB = totalMB
	}
	pct = math.Round((float64(usedMB)/float64(totalMB))*1000) / 10
	return
}

func readDarwinNet() (rx, tx uint64, ok bool) {
	ctx, cancel := context.WithTimeout(context.Background(), 1000*time.Millisecond)
	defer cancel()
	out, err := exec.CommandContext(ctx, "netstat", "-ib").Output()
	if err != nil {
		return 0, 0, false
	}
	seen := make(map[string]bool)
	for i, line := range strings.Split(string(out), "\n") {
		if i == 0 {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) < 10 {
			continue
		}
		iface := fields[0]
		if strings.HasPrefix(iface, "lo") || seen[iface] {
			continue
		}
		ib, err1 := strconv.ParseUint(fields[6], 10, 64)
		ob, err2 := strconv.ParseUint(fields[9], 10, 64)
		if err1 == nil && err2 == nil && (ib > 0 || ob > 0) {
			seen[iface] = true
			rx += ib
			tx += ob
		}
	}
	return rx, tx, len(seen) > 0
}

func (m *MetricsSampler) Sample() *ServerMetrics {
	m.mu.Lock()
	defer m.mu.Unlock()

	nowMs := time.Now().UnixMilli()
	cores := runtime.NumCPU()
	load1m := readDarwinLoad1m()
	cpuPct := math.Min(100, math.Round((load1m/math.Max(1, float64(cores)))*1000)/10)
	usedMB, memPct := readDarwinMemUsedMB(m.totalMB)

	var netRx, netTx float64
	if rx, tx, ok := readDarwinNet(); ok {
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
		CPUCores:   cores,
		Load1m:     load1m,
		MemUsedMB:  usedMB,
		MemTotalMB: m.totalMB,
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
