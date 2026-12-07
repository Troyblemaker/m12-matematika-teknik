'use client';

import React, { useMemo } from 'react';
import {
  generateNiceAmplitudeTicks,
  generateNiceTimeTicks,
  solveSinusoidal,
  solveSubProblems,
} from '@/lib/math-engine';
import {
  AngleLogEntry,
  ArithmeticLogEntry,
  NavigationTab,
  SinusoidalInputParams,
  StudentIdentity,
  WaveformLogEntry,
} from '@/lib/types';

interface PrintReportSheetProps {
  activeTab: NavigationTab;
  student: StudentIdentity;
  sinusoidalParams: SinusoidalInputParams;
  angleLogs: AngleLogEntry[];
  waveformLogs: WaveformLogEntry[];
  arithmeticLogs: ArithmeticLogEntry[];
}

/**
 * Formats a number using Indonesian comma decimal notation (e.g. 314.16 -> "314,16")
 */
function fmtComma(val: number, decimals: number): string {
  if (!Number.isFinite(val)) return '-';
  return val.toFixed(decimals).replace('.', ',');
}

function fmtCommaStr(raw: string): string {
  return raw.replace(/\./g, ',');
}

export default function PrintReportSheet({
  activeTab,
  student,
  sinusoidalParams,
  angleLogs,
  waveformLogs,
  arithmeticLogs,
}: PrintReportSheetProps) {
  const analysis = useMemo(
    () => solveSinusoidal(sinusoidalParams),
    [sinusoidalParams]
  );

  const solvedSubProblems = useMemo(
    () => solveSubProblems(analysis, sinusoidalParams.subProblems),
    [analysis, sinusoidalParams.subProblems]
  );

  // Dynamically size the time horizon so all user-defined sub-problem points fit cleanly on the hero graph
  const maxTimeMs = useMemo(() => {
    if (!analysis.isValid || analysis.periodMs <= 0) return 21;
    const baseMax = 1.05 * analysis.periodMs;
    const maxPtT = solvedSubProblems.reduce((acc, sp) => {
      if (sp.plotPoint && sp.plotPoint.tMs > acc) {
        return sp.plotPoint.tMs;
      }
      return acc;
    }, 0);
    if (maxPtT > baseMax && maxPtT <= analysis.periodMs * 3.5) {
      return maxPtT * 1.08;
    }
    return baseMax;
  }, [analysis, solvedSubProblems]);

  // Generate high-resolution waveform points across [0, maxTimeMs]
  const oneCyclePoints = useMemo(() => {
    if (!analysis.isValid || analysis.periodS <= 0) return [];
    const maxSec = maxTimeMs / 1000;
    const steps = 320;
    const pts: { tMs: number; vRef: number; vMeasured: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const tSec = (i / steps) * maxSec;
      const tMs = tSec * 1000;
      const argRef = analysis.omegaRad * tSec;
      const argMeas = analysis.omegaRad * tSec + analysis.phiRadSigned;
      const vRef =
        analysis.waveType === 'cos'
          ? analysis.amplitude * Math.cos(argRef)
          : analysis.amplitude * Math.sin(argRef);
      const vMeasured =
        analysis.waveType === 'cos'
          ? analysis.amplitude * Math.cos(argMeas)
          : analysis.amplitude * Math.sin(argMeas);
      pts.push({ tMs, vRef, vMeasured });
    }
    return pts;
  }, [analysis, maxTimeMs]);

  const modeCounts = useMemo(() => {
    const a = angleLogs.filter((l) => l.mode === 'Mode A').length;
    const b = angleLogs.filter((l) => l.mode === 'Mode B').length;
    const c = angleLogs.filter((l) => l.mode === 'Mode C').length;
    return { a, b, c, total: angleLogs.length };
  }, [angleLogs]);

  // ==========================================================================
  // FULL-PAGE HERO OSCILLOSCOPE SVG DIMENSIONS (A4 Landscape Page 1 Main Focus)
  // ==========================================================================
  const svgW = 1100;
  const svgH = 490;
  const padL = 98;
  const padR = 206;
  const padT = 46;
  const padB = 46;
  const innerW = svgW - padL - padR;
  const innerH = svgH - padT - padB;

  const yLimit = analysis.isValid ? 1.28 * analysis.amplitude : 6;

  const mapX = (tMs: number) =>
    padL + (maxTimeMs > 0 ? (tMs / maxTimeMs) * innerW : 0);
  const mapY = (v: number) =>
    padT + innerH / 2 - (yLimit > 0 ? (v / yLimit) * (innerH / 2) : 0);

  const zeroY = mapY(0);

  const refPath = useMemo(() => {
    if (oneCyclePoints.length === 0) return '';
    return oneCyclePoints
      .map(
        (pt, i) =>
          `${i === 0 ? 'M' : 'L'} ${mapX(pt.tMs).toFixed(2)} ${mapY(pt.vRef).toFixed(2)}`
      )
      .join(' ');
  }, [oneCyclePoints, maxTimeMs, yLimit]);

  const measuredPath = useMemo(() => {
    if (oneCyclePoints.length === 0) return '';
    return oneCyclePoints
      .map(
        (pt, i) =>
          `${i === 0 ? 'M' : 'L'} ${mapX(pt.tMs).toFixed(2)} ${mapY(pt.vMeasured).toFixed(2)}`
      )
      .join(' ');
  }, [oneCyclePoints, maxTimeMs, yLimit]);

  const measuredAreaPath = useMemo(() => {
    if (oneCyclePoints.length === 0) return '';
    const firstX = mapX(oneCyclePoints[0].tMs).toFixed(2);
    const lastX = mapX(
      oneCyclePoints[oneCyclePoints.length - 1].tMs
    ).toFixed(2);
    return `${measuredPath} L ${lastX} ${zeroY.toFixed(2)} L ${firstX} ${zeroY.toFixed(2)} Z`;
  }, [measuredPath, oneCyclePoints, zeroY]);

  const varName = analysis.quantityType === 'i' ? 'i' : 'v';
  const unitSymbol = analysis.unitSymbol;
  const quantityName = analysis.quantityName;

  const shortPhaseName =
    analysis.phaseSign === '+' && analysis.phiRadUnsigned > 1e-12
      ? 'Leading'
      : analysis.phaseSign === '-' && analysis.phiRadUnsigned > 1e-12
      ? 'Lagging'
      : 'In Phase';

  const statusNarrative =
    analysis.phaseSign === '-' && analysis.phiRadUnsigned > 1e-12
      ? `Gelombang tertinggal sebesar ${fmtComma(analysis.phiDegUnsigned, 2)}° (${fmtCommaStr(analysis.phiDmsFormatted)} | ${fmtComma(analysis.phiRadSigned, 3)} rad).`
      : analysis.phaseSign === '+' && analysis.phiRadUnsigned > 1e-12
      ? `Gelombang mendahului sebesar +${fmtComma(analysis.phiDegUnsigned, 2)}° (+${fmtCommaStr(analysis.phiDmsFormatted)} | +${fmtComma(analysis.phiRadSigned, 3)} rad).`
      : 'Gelombang sefase dengan acuan standar (0,00° | 0 rad).';

  const displayEquationComma = fmtCommaStr(analysis.equation);

  // Plottable sub-problems with collision-free 2-decimal Y/X numbers, dots, and curve badges
  const plottablePoints = useMemo(() => {
    if (!analysis.isValid) return [];

    const rawList = solvedSubProblems
      .filter((sp) => sp.plotPoint !== null && sp.plotPoint.tMs >= 0 && sp.plotPoint.tMs <= maxTimeMs)
      .map((sp) => {
        const pt = sp.plotPoint!;
        const x = mapX(pt.tMs);
        const y = mapY(pt.yVal);
        return {
          ...sp,
          x,
          y,
          showYLabel: true,
          adjYLabel: y,
          badgeCx: x,
          badgeCy: y - 21,
          pillY: zeroY + 21,
          pillSide: pt.yVal >= 0 ? ('below' as const) : ('above' as const),
          xTier: 0,
        };
      });

    // 1. Deduplicate identical Y-values and de-collide close 2-decimal Y-axis labels
    const byY = [...rawList].sort((a, b) => a.y - b.y);
    const placedYs: { rawY: number; adjY: number }[] = [];
    for (const item of byY) {
      if (placedYs.some((p) => Math.abs(p.rawY - item.y) < 0.8)) {
        item.showYLabel = false;
        continue;
      }
      let y = item.y;
      for (let pass = 0; pass < 6; pass++) {
        let moved = false;
        for (const p of placedYs) {
          if (Math.abs(y - p.adjY) < 16.5) {
            y = y >= p.adjY ? p.adjY + 17 : p.adjY - 17;
            moved = true;
          }
        }
        if (!moved) break;
      }
      y = Math.max(padT + 8, Math.min(svgH - padB - 8, y));
      item.adjYLabel = y;
      placedYs.push({ rawY: item.y, adjY: y });
    }

    // 2. Place letter circle badges ((b), (c), (d), (e)) clear of Y-axis, dots, and each other
    const placedBadges: { cx: number; cy: number }[] = [];
    const allDots = rawList.map((r) => ({ x: r.x, y: r.y }));
    const byXAll = [...rawList].sort((a, b) => a.x - b.x);
    for (const item of byXAll) {
      const isPositive = item.plotPoint!.yVal >= 0;
      const nearYAxis = item.x < padL + 22;
      const candidates = nearYAxis
        ? [
            { cx: padL + 20, cy: isPositive ? item.y + 14 : item.y - 14 },
            { cx: padL + 20, cy: isPositive ? item.y - 16 : item.y + 16 },
            { cx: padL + 30, cy: item.y },
          ]
        : [
            { cx: item.x, cy: isPositive ? item.y - 22 : item.y + 22 },
            { cx: item.x, cy: isPositive ? item.y + 22 : item.y - 22 },
            { cx: item.x + 22, cy: isPositive ? item.y - 16 : item.y + 16 },
            { cx: item.x - 22, cy: isPositive ? item.y - 16 : item.y + 16 },
            { cx: item.x + 24, cy: item.y },
          ];

      let chosen = candidates[0];
      for (const cand of candidates) {
        const clampedCx = Math.max(padL + 16, Math.min(svgW - padR - 14, cand.cx));
        const clampedCy = Math.max(padT + 12, Math.min(svgH - padB - 12, cand.cy));
        const hitsBadge = placedBadges.some(
          (b) => Math.hypot(clampedCx - b.cx, clampedCy - b.cy) < 26
        );
        const hitsOtherDot = allDots.some(
          (d) =>
            (Math.abs(d.x - item.x) > 0.5 || Math.abs(d.y - item.y) > 0.5) &&
            Math.hypot(clampedCx - d.x, clampedCy - d.y) < 19
        );
        if (!hitsBadge && !hitsOtherDot) {
          chosen = { cx: clampedCx, cy: clampedCy };
          break;
        }
      }
      item.badgeCx = Math.max(padL + 16, Math.min(svgW - padR - 14, chosen.cx));
      item.badgeCy = Math.max(padT + 12, Math.min(svgH - padB - 12, chosen.cy));
      placedBadges.push({ cx: item.badgeCx, cy: item.badgeCy });
    }

    // 3. Stagger plain 2-decimal X-axis numbers (e.g. "3.42ms") ONLY when close (< 64px)
    const placedBelow: { x: number; tier: number }[] = [];
    const placedAbove: { x: number; tier: number }[] = [];
    for (const item of byXAll) {
      if (item.plotPoint!.tMs <= 0) continue;
      const pool = item.pillSide === 'below' ? placedBelow : placedAbove;
      let tier = 0;
      while (
        pool.some((p) => p.tier === tier && Math.abs(item.x - p.x) < 64)
      ) {
        tier++;
        if (tier > 3) break;
      }
      item.xTier = tier;
      item.pillY =
        item.pillSide === 'below'
          ? zeroY + 21 + tier * 16
          : zeroY - 11 - tier * 16;
      pool.push({ x: item.x, tier });
    }

    return rawList;
  }, [analysis, solvedSubProblems, maxTimeMs, yLimit]);

  // Flexible, responsive X-axis and Y-axis number scales adapting automatically to inputs
  const niceTimeScale = useMemo(
    () => generateNiceTimeTicks(maxTimeMs, 10),
    [maxTimeMs]
  );

  const niceYScale = useMemo(
    () => generateNiceAmplitudeTicks(yLimit, 5.5),
    [yLimit]
  );

  const effectiveWaveformLogs = useMemo(() => {
    if (waveformLogs.length > 0) return waveformLogs;
    if (!analysis.isValid) return [];
    const signPrefix =
      analysis.phaseSign === '+'
        ? '+'
        : analysis.phaseSign === '-'
        ? '-'
        : '';
    return [
      {
        id: 'current-sim',
        timestamp: '-',
        questionLabel: analysis.questionLabel,
        quantityType: analysis.quantityType,
        amplitude: analysis.amplitude,
        omegaInput: analysis.omegaInput,
        omegaRad: analysis.omegaRad,
        waveType: analysis.waveType,
        phaseSign: analysis.phaseSign,
        phiInput: analysis.phiInput,
        phiRad: analysis.phiRadSigned,
        phiDeg: analysis.phiDegSigned,
        phiFormatted: `${signPrefix}${fmtComma(analysis.phiRadUnsigned, 3)} (${signPrefix}${fmtComma(analysis.phiDegUnsigned, 2)}°)`,
        tUjiMs: analysis.tUjiMs,
        vAtTuji: analysis.vAtTuji,
        vTarget: analysis.vTarget,
        periodS: analysis.periodS,
        periodMs: analysis.periodMs,
        frequencyHz: analysis.frequencyHz,
        vAtZero: analysis.vAtZero,
        vAt10ms: analysis.vAt10ms,
        tAtTargetFormatted: analysis.tAtTargetFormatted,
        tAtMaxMs: analysis.tAtMaxMs,
        equation: analysis.equation,
        phaseStatus: analysis.phaseStatusBanner,
      },
    ];
  }, [waveformLogs, analysis]);

  const displayStudent = {
    nama: student.nama.trim() || 'M.Roihan',
    nim: student.nim.trim() || '3.32.26.2.20',
    kelas: student.kelas.trim() || 'EK-1C',
    prodi: (student.prodi ?? '').trim() || 'D3 Teknik Elektronika',
    jurusan: (student.jurusan ?? '').trim() || 'Teknik Elektro',
  };

  return (
    <div className="hidden print-only-a4 text-slate-900 bg-[#f8fafc] font-sans">
      {/* ====================================================================
          PAGE 1 WRAPPER (Contains Header + Main Content for Page 1)
         ==================================================================== */}
      <div className="print-page">
        {/* TOP COMPACT HEADER & 5-COLUMN STUDENT IDENTITY BAR */}
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-2 mb-2 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1.5 mb-1.5">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-base font-extrabold text-slate-900 tracking-tight leading-none">
                  Matematika Teknik (M12)
                </h1>
                <p className="text-[8px] text-slate-500 mt-0.5">
                  Angle Conversion (Deg/Rad/DMS) &amp; Sinusoidal Waveform Simulator
                </p>
              </div>
              <span className="text-slate-300">|</span>
              <div>
                <div className="text-[7.5px] font-extrabold uppercase tracking-wider text-cyan-600 leading-none">
                  D3 TEKNIK ELEKTRONIKA • MODUL PRAKTIKUM M12
                </div>
                <div className="text-[11.5px] font-extrabold text-slate-900 leading-tight mt-0.5">
                  {activeTab === 'sinusoidal' &&
                    `Grafik Gelombang Sinusoidal AC — ${analysis.questionLabel}`}
                  {activeTab === 'konversi' &&
                    'Kalkulator Konversi Satuan Sudut (Derajat Desimal, Radian & DMS)'}
                  {activeTab === 'tujuan' &&
                    'Tujuan Pembelajaran, Referensi Rumus & Scientific Calculator'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="border border-slate-300 rounded-full px-3 py-0.5 text-[8.5px] font-bold text-slate-800 bg-slate-50">
                D3 Teknik Elektronika • POLINES
              </div>
              {activeTab === 'sinusoidal' && (
                <div className="border border-cyan-600 rounded-full px-2.5 py-0.5 text-[8px] font-mono font-bold text-cyan-800 bg-cyan-50">
                  Halaman 1 / 2
                </div>
              )}
            </div>
          </div>

          {/* 5-Column Student Identity Row */}
          <div className="grid grid-cols-5 gap-2 text-[8.5px]">
            <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2 py-0.5 bg-slate-50/70">
              <span className="text-[7.5px] font-semibold text-slate-500 shrink-0">
                Nama:
              </span>
              <strong className="text-slate-900 truncate">
                {displayStudent.nama}
              </strong>
            </div>
            <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2 py-0.5 bg-slate-50/70">
              <span className="text-[7.5px] font-semibold text-slate-500 shrink-0">
                NIM:
              </span>
              <strong className="font-mono text-slate-900 truncate">
                {displayStudent.nim}
              </strong>
            </div>
            <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2 py-0.5 bg-slate-50/70">
              <span className="text-[7.5px] font-semibold text-slate-500 shrink-0">
                Kelas:
              </span>
              <strong className="font-mono text-slate-900 truncate">
                {displayStudent.kelas}
              </strong>
            </div>
            <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2 py-0.5 bg-slate-50/70">
              <span className="text-[7.5px] font-semibold text-slate-500 shrink-0">
                Prodi:
              </span>
              <strong className="text-slate-900 truncate">
                {displayStudent.prodi}
              </strong>
            </div>
            <div className="flex items-center gap-1.5 border border-slate-200 rounded px-2 py-0.5 bg-slate-50/70">
              <span className="text-[7.5px] font-semibold text-slate-500 shrink-0">
                Jurusan:
              </span>
              <strong className="text-slate-900 truncate">
                {displayStudent.jurusan}
              </strong>
            </div>
          </div>
        </div>

        {/* ====================================================================
            TAB 3 — PAGE 1 OF 2 (A4 LANDSCAPE):
            FULL-WIDTH HERO OSCILLOSCOPE GRAPH AS THE MAIN FOCUS
           ==================================================================== */}
        {activeTab === 'sinusoidal' && (
          <div className="bg-white border-2 border-cyan-600/80 rounded-xl p-3 shadow-md flex flex-col gap-2">
            {/* Hero Graph Header: Title, Equation Pill, Legend & Phase Status */}
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 pb-1.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="px-2.5 py-0.5 rounded-md bg-cyan-600 text-white font-mono text-[9.5px] font-extrabold shrink-0">
                  {analysis.questionLabel}
                </span>
                <h2 className="text-[12.5px] font-extrabold text-slate-900 tracking-tight truncate">
                  Sketsa Gelombang Sinusoidal &amp; Plot Titik Sub-Soal
                </h2>
                <div className="flex items-center gap-3 text-[9px] text-slate-600 shrink-0">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                    <span className="w-5 h-[2.5px] bg-cyan-400 inline-block rounded" />
                    <span>Terukur {varName}(t)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-5 h-0.5 border-b-2 border-dashed border-slate-400 inline-block" />
                    <span>Acuan (φ = 0)</span>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="border border-cyan-600/40 rounded-md px-3 py-0.5 font-mono text-[11px] font-extrabold text-slate-950 bg-cyan-50/70">
                  {displayEquationComma}
                </span>
                <span className="border border-slate-300 rounded-md px-2.5 py-0.5 font-mono text-[9px] font-bold text-slate-800 bg-slate-100">
                  {shortPhaseName} ({analysis.phaseSign === '0' ? '0°' : `${analysis.phaseSign}${fmtComma(analysis.phiDegUnsigned, 2)}°`})
                </span>
              </div>
            </div>

            {/* FULL-WIDTH DARK OSCILLOSCOPE CANVAS (~274mm wide on A4 Landscape!) */}
            <div className="rounded-xl bg-[#0b111e] p-2 border border-slate-800">
              <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto block">
                <defs>
                  <linearGradient
                    id="printHeroWaveGrad"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.20" />
                    <stop offset="50%" stopColor="#22d3ee" stopOpacity="0.02" />
                    <stop offset="100%" stopColor="#22d3ee" stopOpacity="0.20" />
                  </linearGradient>
                </defs>

                {/* Flexible Horizontal Graticule Gridlines matching Y-Axis Number Scale */}
                {niceYScale.ticks.map((val) => {
                  const isZero = val === 0;
                  const isNearPeak =
                    Math.abs(Math.abs(val) - analysis.amplitude) <
                    niceYScale.step * 0.08;
                  return (
                    <line
                      key={`h-${val}`}
                      x1={padL}
                      y1={mapY(val)}
                      x2={svgW - padR}
                      y2={mapY(val)}
                      stroke={
                        isZero
                          ? 'rgba(148, 163, 184, 0.22)'
                          : isNearPeak
                          ? 'rgba(148, 163, 184, 0.18)'
                          : 'rgba(148, 163, 184, 0.10)'
                      }
                      strokeWidth={isZero || isNearPeak ? 1.1 : 0.85}
                    />
                  );
                })}

                {/* Flexible Vertical Graticule Gridlines */}
                {niceTimeScale.ticks
                  .filter((tVal) => tVal > 0)
                  .map((tVal) => (
                    <line
                      key={`v-${tVal}`}
                      x1={mapX(tVal)}
                      y1={padT}
                      x2={mapX(tVal)}
                      y2={svgH - padB}
                      stroke="rgba(148, 163, 184, 0.14)"
                      strokeWidth={1}
                    />
                  ))}

                {/* Main Y Axis with Top Arrow */}
                <line
                  x1={padL}
                  y1={svgH - padB + 8}
                  x2={padL}
                  y2={padT - 12}
                  stroke="#cbd5e1"
                  strokeWidth={1.8}
                />
                <polygon
                  points={`${padL},${padT - 18} ${padL - 4.5},${padT - 9} ${padL + 4.5},${padT - 9}`}
                  fill="#cbd5e1"
                />
                <text
                  x={padL + 8}
                  y={padT - 16}
                  textAnchor="start"
                  className="fill-white font-mono text-[14px] font-bold"
                >
                  {quantityName} {varName} ({unitSymbol})
                </text>

                {/* Main X Axis with Right Arrow */}
                <line
                  x1={padL - 6}
                  y1={zeroY}
                  x2={svgW - padR + 12}
                  y2={zeroY}
                  stroke="#cbd5e1"
                  strokeWidth={1.8}
                />
                <polygon
                  points={`${svgW - padR + 19},${zeroY} ${svgW - padR + 10},${zeroY - 4.5} ${svgW - padR + 10},${zeroY + 4.5}`}
                  fill="#cbd5e1"
                />
                <text
                  x={svgW - padR}
                  y={svgH - 10}
                  textAnchor="end"
                  className="fill-white font-mono text-[13.5px] font-bold"
                >
                  t (ms)
                </text>

                {/* Flexible Responsive Y-Axis Number Scale, Auto-Yielding to Colored 2-Decimal Answer Labels */}
                {niceYScale.ticks.map((val) => {
                  const y = mapY(val);
                  const isZero = val === 0;
                  const isNearPeak =
                    Math.abs(Math.abs(val) - analysis.amplitude) <
                    niceYScale.step * 0.08;
                  const collidesWithAnswerY = plottablePoints.some(
                    (sp) => sp.showYLabel && Math.abs(sp.adjYLabel - y) < 13.5
                  );
                  const formattedYTick = isZero
                    ? '0'
                    : niceYScale.decimals > 0
                    ? val.toFixed(niceYScale.decimals)
                    : String(Math.round(val));

                  return (
                    <g key={`yscale-${val}`}>
                      {!isZero && (
                        <line
                          x1={padL - 4.5}
                          y1={y}
                          x2={padL + 4.5}
                          y2={y}
                          stroke="#94a3b8"
                          strokeWidth={1.3}
                        />
                      )}
                      {!collidesWithAnswerY && (
                        <text
                          x={padL - 11}
                          y={y + 4.2}
                          textAnchor="end"
                          paintOrder="stroke"
                          stroke="#0b111e"
                          strokeWidth={3.5}
                          strokeLinejoin="round"
                          className={`font-mono ${
                            isNearPeak || isZero
                              ? 'fill-slate-200 text-[12px] font-bold'
                              : 'fill-slate-300 text-[11.5px] font-semibold'
                          }`}
                        >
                          {formattedYTick}
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Flexible Responsive X-Axis Scale Tick Marks & Plain Numbers (No Box Outline) */}
                {niceTimeScale.ticks
                  .filter((tVal) => tVal > 0)
                  .map((tVal) => {
                    const x = mapX(tVal);
                    const collidesWithAnswerLabel = plottablePoints.some(
                      (sp) =>
                        sp.plotPoint!.tMs > 0 &&
                        sp.pillSide === 'below' &&
                        sp.xTier === 0 &&
                        Math.abs(sp.x - x) < 32
                    );
                    const formattedScaleTick =
                      niceTimeScale.decimals > 0
                        ? tVal.toFixed(niceTimeScale.decimals)
                        : String(Math.round(tVal));

                    return (
                      <g key={`xtick-${tVal}`}>
                        <line
                          x1={x}
                          y1={zeroY - 4.5}
                          x2={x}
                          y2={zeroY + 4.5}
                          stroke="#cbd5e1"
                          strokeWidth={1.4}
                        />
                        {!collidesWithAnswerLabel && (
                          <text
                            x={x}
                            y={zeroY + 19}
                            textAnchor="middle"
                            paintOrder="stroke"
                            stroke="#0b111e"
                            strokeWidth={4}
                            strokeLinejoin="round"
                            className="fill-slate-300 font-mono text-[12px] font-semibold"
                          >
                            {formattedScaleTick}
                          </text>
                        )}
                      </g>
                    );
                  })}

                {/* Area Fill + Reference Wave + Measured Cyan Wave */}
                <path d={measuredAreaPath} fill="url(#printHeroWaveGrad)" />
                <path
                  d={refPath}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={2.3}
                  strokeDasharray="8 6"
                />
                <path
                  d={measuredPath}
                  fill="none"
                  stroke="#22d3ee"
                  strokeWidth={3.8}
                />

                {/* Plain-Text Curve End Labels (No Box) at Right Tip of Reference & Blue Curves */}
                {oneCyclePoints.length > 0 &&
                  (() => {
                    const lastPt = oneCyclePoints[oneCyclePoints.length - 1];
                    const endX = mapX(lastPt.tMs);
                    const cleanOmega = analysis.omegaInput.trim().replace(/\s+/g, '');
                    const cleanPhi = analysis.phiInput.trim().replace(/^[+-]/, '').trim();
                    const isPhaseShifted =
                      analysis.phaseSign !== '0' && analysis.phiRadUnsigned > 1e-12;
                    const refLabel = `${varName} = ${analysis.amplitude} ${analysis.waveType}(${cleanOmega}t)`;
                    const blueLabel = isPhaseShifted
                      ? `${varName} = ${analysis.amplitude} ${analysis.waveType}(${cleanOmega}t ${analysis.phaseSign} ${cleanPhi})`
                      : refLabel;

                    let blueY = mapY(lastPt.vMeasured);
                    let refY = mapY(lastPt.vRef);

                    if (isPhaseShifted && Math.abs(blueY - refY) < 20) {
                      const mid = (blueY + refY) / 2;
                      if (blueY <= refY) {
                        blueY = mid - 10.5;
                        refY = mid + 10.5;
                      } else {
                        refY = mid - 10.5;
                        blueY = mid + 10.5;
                      }
                    }

                    // Keep labels slightly clear of the X-axis arrow tip at zeroY
                    if (Math.abs(blueY - zeroY) < 14) {
                      blueY = blueY >= zeroY ? zeroY + 15 : zeroY - 15;
                    }
                    if (isPhaseShifted && Math.abs(refY - zeroY) < 14) {
                      refY = refY >= zeroY ? zeroY + 15 : zeroY - 15;
                    }
                    if (isPhaseShifted && Math.abs(blueY - refY) < 19) {
                      if (blueY <= refY) refY = blueY + 20;
                      else blueY = refY + 20;
                    }

                    blueY = Math.max(padT + 12, Math.min(svgH - padB - 8, blueY));
                    refY = Math.max(padT + 12, Math.min(svgH - padB - 8, refY));

                    return (
                      <g>
                        {isPhaseShifted && (
                          <text
                            x={endX + 12}
                            y={refY + 4.5}
                            textAnchor="start"
                            fill="#94a3b8"
                            className="font-mono text-[12px] font-semibold"
                          >
                            {refLabel}
                          </text>
                        )}
                        <text
                          x={endX + 12}
                          y={blueY + 4.5}
                          textAnchor="start"
                          fill="#22d3ee"
                          className="font-mono text-[12.5px] font-bold"
                        >
                          {blueLabel}
                        </text>
                      </g>
                    );
                  })()}

                {/* ALL DYNAMIC SUB-PROBLEM POINTS PLOTTED ON HERO GRAPH */}
                {plottablePoints.map((sp) => {
                  const pt = sp.plotPoint!;
                  const yValFormatted = `${pt.yVal.toFixed(2)}${unitSymbol}`;
                  const xValFormatted = `${pt.tMs.toFixed(2)}ms`;

                  return (
                    <g key={sp.item.id}>
                      {/* Horizontal & Vertical Dotted Projection Lines */}
                      <line
                        x1={padL}
                        y1={sp.y}
                        x2={sp.x}
                        y2={sp.y}
                        stroke={sp.color}
                        strokeWidth={1.8}
                        strokeDasharray="5 4"
                      />
                      <line
                        x1={sp.x}
                        y1={sp.y}
                        x2={sp.x}
                        y2={zeroY}
                        stroke={sp.color}
                        strokeWidth={1.8}
                        strokeDasharray="5 4"
                      />

                      {/* Dot Directly on Y-Axis + Plain Colored 2-Decimal Number with Unit (e.g. 2.45A) */}
                      <circle
                        cx={padL}
                        cy={sp.y}
                        r={4.5}
                        fill={sp.color}
                        stroke="#0b111e"
                        strokeWidth={1.6}
                      />
                      {sp.showYLabel && (
                        <>
                          {Math.abs(sp.adjYLabel - sp.y) > 3.5 && (
                            <line
                              x1={padL - 9}
                              y1={sp.adjYLabel}
                              x2={padL - 3}
                              y2={sp.y}
                              stroke={sp.color}
                              strokeWidth={1}
                              opacity={0.75}
                            />
                          )}
                          <text
                            x={padL - 11}
                            y={sp.adjYLabel + 4.2}
                            textAnchor="end"
                            fill={sp.color}
                            paintOrder="stroke"
                            stroke="#0b111e"
                            strokeWidth={4}
                            strokeLinejoin="round"
                            className="font-mono text-[12px] font-extrabold"
                          >
                            {yValFormatted}
                          </text>
                        </>
                      )}

                      {/* Glowing Halo + Dot Marker on Curve */}
                      <circle
                        cx={sp.x}
                        cy={sp.y}
                        r={10}
                        fill={sp.color}
                        opacity={0.22}
                      />
                      <circle
                        cx={sp.x}
                        cy={sp.y}
                        r={6}
                        fill={sp.color}
                        stroke="#0b111e"
                        strokeWidth={2}
                      />

                      {/* Collision-Free Letter Circle Badge near Dot */}
                      <circle
                        cx={sp.badgeCx}
                        cy={sp.badgeCy}
                        r={11}
                        fill="#0b111e"
                        stroke={sp.color}
                        strokeWidth={1.8}
                      />
                      <text
                        x={sp.badgeCx}
                        y={sp.badgeCy + 4.2}
                        textAnchor="middle"
                        fill={sp.color}
                        className="font-mono text-[12px] font-bold"
                      >
                        {sp.item.label}
                      </text>

                      {/* Dot Directly on X-Axis + Plain Colored 2-Decimal Number with Unit (e.g. 3.42ms, NO Box Outline) */}
                      {pt.tMs > 0 && (
                        <g>
                          <circle
                            cx={sp.x}
                            cy={zeroY}
                            r={4.8}
                            fill={sp.color}
                            stroke="#0b111e"
                            strokeWidth={1.6}
                          />
                          <text
                            x={Math.max(padL + 26, Math.min(svgW - padR - 26, sp.x))}
                            y={sp.pillY}
                            textAnchor="middle"
                            fill={sp.color}
                            paintOrder="stroke"
                            stroke="#0b111e"
                            strokeWidth={4.5}
                            strokeLinejoin="round"
                            className="font-mono text-[12px] font-extrabold"
                          >
                            {xValFormatted}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>
            </div>

            {/* Bottom Summary Strip on Page 1: Short Key-Point Badges + Core Wave Metrics */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <div className="flex flex-wrap items-center gap-1.5 text-[8.5px] font-mono">
                {plottablePoints.map((sp) => (
                  <div
                    key={sp.item.id}
                    style={{ borderColor: sp.color }}
                    className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-slate-50 border text-slate-900"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: sp.color }}
                    />
                    <span>
                      ({sp.item.label}) <strong>{fmtCommaStr(sp.shortAnswerText)}</strong>{' '}
                      <span className="text-slate-500">
                        @ {fmtComma(sp.plotPoint!.tMs, 2)}ms
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2 text-[8.5px] font-mono text-slate-700 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-0.5">
                <span>
                  A = <strong>{analysis.amplitude} {unitSymbol}</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  ω = <strong>{analysis.omegaInput}</strong> ({fmtComma(analysis.omegaRad, 2)} rad/s)
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  T = <strong>{fmtComma(analysis.periodMs, 2)} ms</strong>
                </span>
                <span className="text-slate-300">|</span>
                <span>
                  f = <strong>{fmtComma(analysis.frequencyHz, 2)} Hz</strong>
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
          TAB 3 — PAGE 2 OF 2 (A4 LANDSCAPE):
          EXTENSIVE 11-DECIMAL ANALYSIS, FULL DERIVATIONS & EXPERIMENT LOG
         ==================================================================== */}
      {activeTab === 'sinusoidal' && (
        <div className="print-page print-page-break space-y-2.5">
          {/* Page 2 Compact Header Bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-1.5 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="font-extrabold text-[11px] text-slate-900">
                Matematika Teknik (M12)
              </span>
              <span className="text-slate-300">|</span>
              <span className="text-[10px] font-bold text-cyan-700">
                Hasil Analisis Presisi 11 Desimal &amp; Uraian Langkah Perhitungan — {analysis.questionLabel}
              </span>
            </div>
            <div className="flex items-center gap-2 font-mono text-[8.5px]">
              <span className="text-slate-600">
                {displayStudent.nama} ({displayStudent.nim} • {displayStudent.kelas})
              </span>
              <span className="border border-cyan-600 rounded-full px-2.5 py-0.5 font-bold text-cyan-800 bg-cyan-50">
                Halaman 2 / 2
              </span>
            </div>
          </div>

          {/* TIER 1: Detail & Parameter Soal (4 cols) + Hasil Analisis Jawaban Presisi 11 Desimal (8 cols) */}
          <div className="grid grid-cols-12 gap-2.5 items-stretch">
            {/* LEFT (4 cols): Problem Details & Full Wave Parameters */}
            <div className="col-span-4 bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-sm">
              <div className="space-y-1.5">
                <div className="border-b-2 border-cyan-600 pb-1">
                  <h3 className="text-[10.5px] font-extrabold text-slate-900">
                    Detail &amp; Parameter Soal
                  </h3>
                </div>

                <div className="space-y-1.5 text-[8.5px]">
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        Nomor Soal
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-0.5 bg-slate-50 font-bold text-slate-900">
                        {analysis.questionLabel}
                      </div>
                    </div>
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        Besaran AC
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-0.5 bg-white font-semibold text-slate-900">
                        {quantityName} — {varName}(t) [{unitSymbol}]
                      </div>
                    </div>
                  </div>

                  {sinusoidalParams.problemDetails && (
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        Keterangan / Detail Soal
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-1 bg-slate-50/50 text-[8px] text-slate-700 leading-snug">
                        {sinusoidalParams.problemDetails}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="text-[7px] text-slate-500 font-semibold">
                      Persamaan Gelombang Sinusoidal
                    </div>
                    <div className="border border-cyan-200 rounded px-2 py-1 bg-cyan-50/70 font-mono text-[9.5px] font-extrabold text-cyan-950 text-center">
                      {displayEquationComma}
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        Amplitudo A
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-0.5 bg-white font-mono font-bold text-slate-900">
                        {analysis.amplitude} {unitSymbol}
                      </div>
                    </div>
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        ω [notasi π]
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-0.5 bg-white font-mono font-bold text-slate-900">
                        {analysis.omegaInput}
                      </div>
                    </div>
                    <div>
                      <div className="text-[7px] text-slate-500 font-semibold">
                        |φ| (rad)
                      </div>
                      <div className="border border-slate-200 rounded px-2 py-0.5 bg-white font-mono font-bold text-slate-900">
                        {analysis.phiRadUnsigned}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Status Fase Box */}
              <div className="mt-2 border border-slate-300 rounded-lg p-2 bg-slate-50">
                <div className="text-[8.5px] font-extrabold text-slate-900 uppercase leading-tight">
                  STATUS FASE: {analysis.phaseStatusLabel}
                </div>
                <div className="text-[7.8px] text-slate-600 leading-snug mt-0.5">
                  {statusNarrative}
                </div>
              </div>
            </div>

            {/* RIGHT (8 cols): Extensive 11-Decimal Sub-Problem Answer Cards */}
            <div className="col-span-8 bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between shadow-sm">
              <div>
                <div className="border-b-2 border-cyan-600 pb-1 mb-2 flex items-center justify-between">
                  <h3 className="text-[10.5px] font-extrabold text-slate-900">
                    Hasil Analisis Jawaban Soal — Presisi 11 Desimal ({solvedSubProblems.length} Sub-Soal)
                  </h3>
                  <span className="text-[7.5px] font-mono text-slate-500">
                    Engine: Decimal.js 50-Digit
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {solvedSubProblems.map((sp) => (
                    <div
                      key={sp.item.id}
                      style={{ borderLeftColor: sp.color }}
                      className={`p-2 rounded-lg bg-slate-50/70 border border-slate-200 border-l-4 ${
                        sp.item.type === 'params' ? 'col-span-2' : ''
                      }`}
                    >
                      <div className="text-[8px] text-slate-600 font-semibold leading-tight">
                        ({sp.item.label}) {sp.item.prompt}
                      </div>
                      <div className="font-mono font-extrabold text-slate-950 text-[9.5px] mt-0.5 leading-snug break-words">
                        = {fmtCommaStr(sp.answerText)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-2 pt-1.5 border-t border-slate-100 text-[8px] text-slate-500 font-mono flex items-center justify-between">
                <span>Periode T = {fmtComma(analysis.periodS, 4)} s ({fmtComma(analysis.periodMs, 2)} ms)</span>
                <span>Frekuensi f = {fmtComma(analysis.frequencyHz, 2)} Hz</span>
                <span>ω = {fmtComma(analysis.omegaRad, 6)} rad/s</span>
              </div>
            </div>
          </div>

          {/* TIER 2: Full-Width Penyelesaian Rumus Soal (Pure Vertical Math Steps, No Prose Text) */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
            <div className="border-b-2 border-cyan-600 pb-1 mb-2 flex items-center justify-between">
              <h3 className="text-[10.5px] font-extrabold text-slate-900">
                Penyelesaian Rumus Soal ({solvedSubProblems.map((s) => s.item.label).join(', ')})
              </h3>
              <span className="text-[7.5px] font-mono text-slate-500">
                Presisi 11 Desimal
              </span>
            </div>

            <div
              className={`grid gap-2 ${
                solvedSubProblems.length <= 3
                  ? 'grid-cols-3'
                  : solvedSubProblems.length === 4
                  ? 'grid-cols-4'
                  : 'grid-cols-5'
              }`}
            >
              {solvedSubProblems.slice(0, 10).map((sp) => (
                <div
                  key={sp.item.id}
                  style={{ borderTopColor: sp.color }}
                  className="border border-slate-200 border-t-[3px] rounded-lg p-2 bg-slate-50/50 space-y-1 min-w-0"
                >
                  <div
                    className="font-mono text-[8.5px] font-extrabold border-b border-slate-200 pb-0.5 leading-tight"
                    style={{ color: sp.item.type === 'params' ? '#0e7490' : '#0f172a' }}
                  >
                    ({sp.item.label})
                  </div>
                  <div className="grid grid-cols-[max-content_auto_minmax(0,1fr)] gap-x-1 gap-y-0.5 font-mono text-[6.8px] text-slate-800 leading-tight tabular-nums items-baseline">
                    {sp.detailSteps.map((line, i) => {
                      const formatted = fmtCommaStr(line).trim();
                      const isFinal =
                        sp.item.type === 'params'
                          ? i === sp.detailSteps.length - 1 ||
                            !sp.detailSteps[i + 1].trimStart().startsWith('=')
                          : i === sp.detailSteps.length - 1;
                      const cls = isFinal ? 'font-bold text-slate-950' : '';
                      const eqIdx = formatted.indexOf('=');

                      if (eqIdx === -1) {
                        return (
                          <div key={i} className={`col-span-3 break-words ${cls}`}>
                            {formatted}
                          </div>
                        );
                      }

                      const lhs = formatted.slice(0, eqIdx).trim();
                      const rhs = formatted.slice(eqIdx + 1).trim();

                      return (
                        <React.Fragment key={i}>
                          <span className={`text-right whitespace-nowrap ${cls}`}>
                            {lhs}
                          </span>
                          <span className={`text-center ${cls}`}>=</span>
                          <span className={`text-left break-words ${cls}`}>
                            {rhs}
                          </span>
                        </React.Fragment>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* TIER 3: Full-Width Log Percobaan Gelombang Sinusoidal */}
          <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
            <div className="border-b-2 border-cyan-600 pb-1 mb-1.5 flex items-center justify-between">
              <h3 className="text-[10px] font-extrabold text-slate-900">
                Log Percobaan Gelombang Sinusoidal AC
              </h3>
              <span className="text-[8px] font-mono text-slate-500">
                Total: {effectiveWaveformLogs.length} Percobaan
              </span>
            </div>

            <table className="w-full border-collapse text-[8.2px]">
              <thead>
                <tr className="bg-slate-50 text-slate-800 border-b border-slate-200 font-bold">
                  <th className="py-1 px-2 text-left w-7">No</th>
                  <th className="py-1 px-2 text-left">No. Soal</th>
                  <th className="py-1 px-2 text-left">Besaran</th>
                  <th className="py-1 px-2 text-left">Amplitudo (A)</th>
                  <th className="py-1 px-2 text-left">ω (rad/s)</th>
                  <th className="py-1 px-2 text-left">φ (rad / °)</th>
                  <th className="py-1 px-2 text-left">Persamaan Gelombang</th>
                  <th className="py-1 px-2 text-left">Status Fase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {effectiveWaveformLogs.slice(0, 6).map((log, idx) => {
                  const isLag = log.phaseSign === '-';
                  const isLead = log.phaseSign === '+';
                  const unit = log.quantityType === 'i' ? 'A' : 'V';
                  const besaranLabel =
                    log.quantityType === 'i' ? 'Arus (i)' : 'Tegangan (v)';
                  const signStr = isLag ? '-' : isLead ? '+' : '';
                  const phiDisplay =
                    log.phaseSign === '0'
                      ? '0 (0,00°)'
                      : `${signStr}${fmtComma(Math.abs(log.phiRad), 3)} (${signStr}${fmtComma(Math.abs(log.phiDeg), 2)}°)`;

                  return (
                    <tr key={log.id}>
                      <td className="py-1 px-2 text-slate-700">{idx + 1}</td>
                      <td className="py-1 px-2 font-medium text-slate-900">
                        {log.questionLabel || 'PE 118 NO 7'}
                      </td>
                      <td className="py-1 px-2 text-slate-700">
                        {besaranLabel}
                      </td>
                      <td className="py-1 px-2 text-slate-900 font-semibold font-mono">
                        {log.amplitude} {unit}
                      </td>
                      <td className="py-1 px-2 font-mono text-slate-900">
                        {log.omegaInput}
                      </td>
                      <td className="py-1 px-2 font-mono text-slate-800">
                        {phiDisplay}
                      </td>
                      <td className="py-1 px-2 font-mono font-semibold text-slate-900">
                        {fmtCommaStr(log.equation)}
                      </td>
                      <td className="py-1 px-2">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[7.5px] font-bold whitespace-nowrap ${
                            isLag
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : isLead
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-slate-100 text-slate-700 border-slate-300'
                          }`}
                        >
                          {isLag
                            ? 'Lagging (-)'
                            : isLead
                            ? 'Leading (+)'
                            : 'In Phase (0)'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 2 A4 LANDSCAPE SHEET: KONVERSI SATUAN SUDUT
         ==================================================================== */}
      {activeTab === 'konversi' && (
        <div className="space-y-2 break-inside-avoid">
          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-7 bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm">
              <div className="text-[7.5px] font-extrabold uppercase tracking-wider text-cyan-600 mb-1">
                RUMUS KONVERSI SATUAN SUDUT (HUB-AND-SPOKE)
              </div>
              <div className="grid grid-cols-2 gap-1.5 font-mono text-[8.5px] text-slate-800">
                <div>• rad_dec = deg × (π / 180°)</div>
                <div>• rad_π = (deg / 180°)π rad</div>
                <div>• deg = D + M/60 + S/3600</div>
                <div>• DMS: D = ⌊|deg|⌋, M = ⌊(|deg| - D) × 60⌋</div>
              </div>
            </div>

            <div className="col-span-5 bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm flex flex-col justify-between">
              <div className="text-[7.5px] font-extrabold uppercase tracking-wider text-cyan-600 mb-1">
                CAPAIAN TARGET PRAKTIKUM KONVERSI SUDUT
              </div>
              <div className="grid grid-cols-4 gap-1.5 font-mono text-[9px]">
                <div className="border border-slate-200 bg-slate-50 rounded px-2 py-1 text-center">
                  <span className="text-slate-500 block text-[7.5px]">Mode A</span>
                  <strong>{modeCounts.a}/4</strong>
                </div>
                <div className="border border-slate-200 bg-slate-50 rounded px-2 py-1 text-center">
                  <span className="text-slate-500 block text-[7.5px]">Mode B</span>
                  <strong>{modeCounts.b}/4</strong>
                </div>
                <div className="border border-slate-200 bg-slate-50 rounded px-2 py-1 text-center">
                  <span className="text-slate-500 block text-[7.5px]">Mode C</span>
                  <strong>{modeCounts.c}/4</strong>
                </div>
                <div className="border border-cyan-600 bg-cyan-600 text-white rounded px-2 py-1 text-center">
                  <span className="text-cyan-100 block text-[7.5px]">Total</span>
                  <strong>{modeCounts.total}/12</strong>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm">
            <div className="border-b-2 border-cyan-600 pb-1 mb-1.5 flex items-center justify-between">
              <h3 className="text-[10px] font-extrabold text-slate-900">
                Log Percobaan Konversi Satuan Sudut (Mode A: Derajat, Mode B: Radian, Mode C: DMS)
              </h3>
              <span className="font-mono text-[8px] text-slate-500">
                Total Data: {angleLogs.length} Baris
              </span>
            </div>

            <table className="w-full border-collapse text-[8.5px] font-mono">
              <thead>
                <tr className="bg-slate-50 text-slate-800 border-b border-slate-200">
                  <th className="py-1 px-2 text-center w-8">No</th>
                  <th className="py-1 px-2 text-left">Waktu</th>
                  <th className="py-1 px-2 text-left">Mode</th>
                  <th className="py-1 px-2 text-left">Input Awal</th>
                  <th className="py-1 px-2 text-left">Derajat Desimal (°)</th>
                  <th className="py-1 px-2 text-left">Radian Desimal (rad)</th>
                  <th className="py-1 px-2 text-left">Radian Simbolik (π)</th>
                  <th className="py-1 px-2 text-left">Komponen DMS (° &apos; &quot;)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {angleLogs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-400">
                      Belum ada data konversi sudut yang disimpan pada Tab 2.
                    </td>
                  </tr>
                ) : (
                  angleLogs.slice(0, 16).map((log, idx) => (
                    <tr key={log.id}>
                      <td className="py-1 px-2 text-center text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-1 px-2 text-slate-600">{log.timestamp}</td>
                      <td className="py-1 px-2 font-semibold text-slate-900">
                        {log.mode}
                      </td>
                      <td className="py-1 px-2 font-bold text-slate-950">
                        {log.rawInput}
                      </td>
                      <td className="py-1 px-2 text-slate-900">
                        {log.degFormatted}
                      </td>
                      <td className="py-1 px-2 text-slate-700">
                        {log.radDecFormatted}
                      </td>
                      <td className="py-1 px-2 font-bold text-cyan-700">
                        {log.radPiFormatted}
                      </td>
                      <td className="py-1 px-2 text-slate-900">
                        {log.dmsFormatted}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          TAB 1 A4 LANDSCAPE SHEET: TUJUAN PEMBELAJARAN & SCIENTIFIC CALCULATOR
         ==================================================================== */}
      {activeTab === 'tujuan' && (
        <div className="space-y-2 break-inside-avoid">
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm space-y-1">
              <div className="text-[7.5px] font-extrabold uppercase text-cyan-600">
                MODUL 01 • KONVERSI SATUAN SUDUT
              </div>
              <div className="text-[9.5px] font-bold text-slate-900">
                Hubungan Derajat, Radian &amp; DMS
              </div>
              <div className="font-mono text-[8px] space-y-0.5 text-slate-700">
                <div>• 1 rad = 180° / π ≈ 57,2958°</div>
                <div>• 1° = π / 180 rad ≈ 0,017453 rad</div>
                <div>• 1° = 60&apos; (menit) = 3600&quot; (detik)</div>
                <div>• Desimal = D + M/60 + S/3600</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm space-y-1">
              <div className="text-[7.5px] font-extrabold uppercase text-cyan-600">
                MODUL 02 • BEDA FASE GELOMBANG
              </div>
              <div className="text-[9.5px] font-bold text-slate-900">
                Phase Angle (Leading vs Lagging)
              </div>
              <div className="font-mono text-[8px] space-y-0.5 text-slate-700">
                <div>• In Phase (0°): y = A sin(ωt)</div>
                <div>• Leading (+φ): y = A sin(ωt + φ)</div>
                <div>• Lagging (-φ): y = A sin(ωt - φ)</div>
                <div>• φ(°) = φ(rad) × (180° / π)</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm space-y-1">
              <div className="text-[7.5px] font-extrabold uppercase text-cyan-600">
                MODUL 03 • PARAMETER SINUSOIDAL AC
              </div>
              <div className="text-[9.5px] font-bold text-slate-900">
                Periode, Frekuensi &amp; Kecepatan Sudut
              </div>
              <div className="font-mono text-[8px] space-y-0.5 text-slate-700">
                <div>• Periode: T = 2π / ω (sekon)</div>
                <div>• Frekuensi: f = 1 / T (Hz)</div>
                <div>• Kec. Sudut: ω = 2πf (rad/s)</div>
                <div>• Soal PE 118 No 7: i(t) = 5 sin(100πt - 0,432) A</div>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-2.5 shadow-sm">
            <div className="border-b-2 border-cyan-600 pb-1 mb-1.5 flex items-center justify-between">
              <h3 className="text-[10px] font-extrabold text-slate-900">
                Log Perhitungan Scientific Calculator (Presisi 50-Digit Decimal.js)
              </h3>
              <span className="font-mono text-[8px] text-slate-500">
                Total: {arithmeticLogs.length} Perhitungan
              </span>
            </div>

            <table className="w-full border-collapse text-[8.5px] font-mono">
              <thead>
                <tr className="bg-slate-50 text-slate-800 border-b border-slate-200">
                  <th className="py-1 px-2 text-center w-8">No</th>
                  <th className="py-1 px-2 text-left w-24">Waktu</th>
                  <th className="py-1 px-2 text-left">Ekspresi Ilmiah</th>
                  <th className="py-1 px-2 text-left">Hasil Presisi (Decimal.js)</th>
                  <th className="py-1 px-2 text-left">Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {arithmeticLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      Belum ada riwayat perhitungan Scientific Calculator yang disimpan.
                    </td>
                  </tr>
                ) : (
                  arithmeticLogs.slice(0, 14).map((item, idx) => (
                    <tr key={item.id}>
                      <td className="py-1 px-2 text-center text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-1 px-2 text-slate-600">{item.timestamp}</td>
                      <td className="py-1 px-2 font-semibold text-slate-900">
                        {item.expression}
                      </td>
                      <td className="py-1 px-2 font-bold text-cyan-700">
                        {item.result}
                      </td>
                      <td className="py-1 px-2 text-slate-700 font-sans">
                        {item.notes}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
