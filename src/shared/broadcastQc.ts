import { BroadcastQcPresetId, BroadcastQcRules, CueQcReport, SubtitleCue } from './types';

export const BROADCAST_QC_PRESETS: Record<BroadcastQcPresetId, BroadcastQcRules> = {
  'ebu-r37': {
    id: 'ebu-r37',
    name: 'EBU R37 / DVB Broadcast',
    maxCpl: 42,
    maxCps: 17,
    maxLines: 2,
    minDurationSec: 1.0,
    maxDurationSec: 7.0,
    minGapFrames: 2
  },
  'kpi-id': {
    id: 'kpi-id',
    name: 'TV Nasional / KPI Indonesia',
    maxCpl: 42,
    maxCps: 18,
    maxLines: 2,
    minDurationSec: 0.9,
    maxDurationSec: 7.0,
    minGapFrames: 2
  },
  netflix: {
    id: 'netflix',
    name: 'Netflix / OTT Timed Text',
    maxCpl: 42,
    maxCps: 20,
    maxLines: 2,
    minDurationSec: 0.833,
    maxDurationSec: 7.0,
    minGapFrames: 2
  },
  bbc: {
    id: 'bbc',
    name: 'BBC Subtitle Guidelines',
    maxCpl: 37,
    maxCps: 17,
    maxLines: 2,
    minDurationSec: 1.0,
    maxDurationSec: 6.0,
    minGapFrames: 2
  }
};

/**
 * Formats seconds into SMPTE timecode HH:MM:SS:FF (non-drop-frame or drop-frame for 29.97/59.94).
 */
export function secondsToSmpte(seconds: number, fps = 25): string {
  const safeSec = Math.max(0, seconds);
  const nominalFps = Math.round(fps) || 25;
  const totalFrames = Math.round(safeSec * fps);

  const frames = totalFrames % nominalFps;
  const totalSeconds = Math.floor(totalFrames / nominalFps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);

  const pad = (n: number) => String(n).padStart(2, '0');
  const sep = Math.abs(fps - 29.97) < 0.05 || Math.abs(fps - 59.94) < 0.05 ? ';' : ':';
  return `${pad(hours)}:${pad(mins)}:${pad(secs)}${sep}${pad(frames)}`;
}

/**
 * Parses SMPTE timecode HH:MM:SS:FF or HH:MM:SS;FF back to seconds.
 */
export function smpteToSeconds(tc: string, fps = 25): number {
  const cleaned = tc.trim().replace(';', ':');
  const parts = cleaned.split(':').map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) {
    return 0;
  }
  const [h, m, s, f] = parts;
  const nominalFps = Math.round(fps) || 25;
  return h * 3600 + m * 60 + s + f / nominalFps;
}

/**
 * Wraps subtitle text cleanly into balanced broadcast lines (max 2 lines by default)
 * without breaking words mid-character.
 */
export function wrapBroadcastLines(text: string, maxCpl = 42, maxLines = 2): string {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
  if (!normalized) return '';
  if (normalized.length <= maxCpl) return normalized;

  const words = normalized.split(' ');
  if (maxLines === 2) {
    // Find split point that creates a balanced bottom-heavy or symmetric 2-line layout
    let bestSplit = -1;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let i = 1; i < words.length; i++) {
      const line1 = words.slice(0, i).join(' ');
      const line2 = words.slice(i).join(' ');
      if (line1.length <= maxCpl && line2.length <= maxCpl) {
        // Slight preference for bottom-heavy pyramid (standard broadcast style)
        const diff = Math.abs(line1.length - line2.length);
        const pyramidBonus = line2.length >= line1.length ? -2 : 0;
        const score = diff + pyramidBonus;
        if (score < bestScore) {
          bestScore = score;
          bestSplit = i;
        }
      }
    }

    if (bestSplit !== -1) {
      return `${words.slice(0, bestSplit).join(' ')}\n${words.slice(bestSplit).join(' ')}`;
    }
  }

  // Greedy multi-line fallback
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxCpl) {
      current += ' ' + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.join('\n');
}

/**
 * Evaluates a single cue against broadcast QC standards.
 */
export function evaluateCueQc(
  cue: SubtitleCue,
  nextCue: SubtitleCue | undefined,
  rules: BroadcastQcRules,
  fps = 25
): CueQcReport {
  const text = (cue.translatedText || cue.originalText || '').trim();
  const lines = text ? text.split(/\r?\n/) : [];
  const lineCount = lines.length;
  const cpl = lines.reduce((max, l) => Math.max(max, l.trim().length), 0);
  const charCount = text.replace(/\s+/g, ' ').length;
  const durationSec = Math.max(0, cue.endSec - cue.startSec);
  const cps = durationSec > 0 ? Number((charCount / durationSec).toFixed(1)) : 99.9;

  const issues: string[] = [];
  let severity: 'ok' | 'warning' | 'error' = 'ok';

  const flag = (level: 'warning' | 'error', msg: string) => {
    issues.push(msg);
    if (level === 'error' || severity !== 'error') {
      severity = level;
    }
  };

  if (durationSec <= 0) {
    flag('error', 'Durasi tidak valid (Out <= In)');
  } else {
    if (durationSec < rules.minDurationSec) {
      flag('warning', `Durasi terlalu singkat (${durationSec.toFixed(2)}s < ${rules.minDurationSec}s)`);
    }
    if (durationSec > rules.maxDurationSec) {
      flag('warning', `Durasi terlalu panjang (${durationSec.toFixed(2)}s > ${rules.maxDurationSec}s)`);
    }
  }

  if (lineCount > rules.maxLines) {
    flag('error', `Melebihi ${rules.maxLines} baris (${lineCount} baris)`);
  }
  if (cpl > rules.maxCpl) {
    flag('error', `CPL ${cpl} > batas ${rules.maxCpl}`);
  }
  if (cps > rules.maxCps + 4) {
    flag('error', `CPS terlalu cepat (${cps} > ${rules.maxCps})`);
  } else if (cps > rules.maxCps) {
    flag('warning', `CPS tinggi (${cps} > ${rules.maxCps})`);
  }

  if (nextCue) {
    const gapSec = nextCue.startSec - cue.endSec;
    const minGapSec = rules.minGapFrames / (fps || 25);
    if (gapSec < -0.001) {
      flag('error', `Overlap dengan cue #${nextCue.index}`);
    } else if (gapSec < minGapSec - 0.001) {
      flag('warning', `Jeda antar cue < ${rules.minGapFrames} frame`);
    }
  }

  return {
    cueId: cue.id,
    severity,
    cpl,
    cps,
    lineCount,
    durationSec,
    issues
  };
}

/**
 * Evaluates all cues and returns a map by cue ID plus aggregate summary.
 */
export function evaluateAllCuesQc(
  cues: SubtitleCue[],
  rules: BroadcastQcRules,
  fps = 25
): {
  reports: Record<string, CueQcReport>;
  errorCount: number;
  warningCount: number;
  okCount: number;
} {
  const reports: Record<string, CueQcReport> = {};
  let errorCount = 0;
  let warningCount = 0;
  let okCount = 0;

  for (let i = 0; i < cues.length; i++) {
    const r = evaluateCueQc(cues[i], cues[i + 1], rules, fps);
    reports[cues[i].id] = r;
    if (r.severity === 'error') errorCount++;
    else if (r.severity === 'warning') warningCount++;
    else okCount++;
  }

  return { reports, errorCount, warningCount, okCount };
}

/**
 * Automatically fixes common broadcast QC issues:
 * - Re-wraps lines exceeding CPL
 * - Eliminates overlaps and enforces minimum frame gap
 * - Clamps minimum cue duration when space permits
 */
export function autoFixCuesForBroadcast(
  cues: SubtitleCue[],
  rules: BroadcastQcRules,
  fps = 25
): SubtitleCue[] {
  const minGapSec = rules.minGapFrames / (fps || 25);
  const sorted = [...cues]
    .sort((a, b) => a.startSec - b.startSec)
    .map((c, idx) => ({
      ...c,
      index: idx + 1,
      translatedText: c.translatedText
        ? wrapBroadcastLines(c.translatedText, rules.maxCpl, rules.maxLines)
        : c.translatedText
    }));

  for (let i = 0; i < sorted.length; i++) {
    const cue = sorted[i];
    const next = sorted[i + 1];

    if (cue.endSec - cue.startSec < rules.minDurationSec) {
      const targetEnd = cue.startSec + rules.minDurationSec;
      const maxAllowedEnd = next ? Math.max(cue.startSec + 0.5, next.startSec - minGapSec) : targetEnd;
      cue.endSec = Math.min(targetEnd, maxAllowedEnd);
    }

    if (next && cue.endSec > next.startSec - minGapSec) {
      cue.endSec = Math.max(cue.startSec + 0.4, next.startSec - minGapSec);
    }
  }

  return sorted;
}
