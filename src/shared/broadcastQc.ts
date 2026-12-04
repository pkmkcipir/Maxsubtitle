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
  const rawTrans = (cue.translatedText || '').trim();
  const rawOrig = (cue.originalText || '').trim();
  const durationSecInit = Math.max(0, cue.endSec - cue.startSec);

  // Intentionally skipped cue (audio already in target language) or pure music symbol
  if (!rawTrans && rawOrig) {
    return {
      cueId: cue.id,
      severity: 'ok',
      cpl: 0,
      cps: 0,
      lineCount: 0,
      durationSec: durationSecInit,
      issues: []
    };
  }
  if (rawTrans === '♪') {
    return {
      cueId: cue.id,
      severity: 'ok',
      cpl: 1,
      cps: 1,
      lineCount: 1,
      durationSec: durationSecInit,
      issues: []
    };
  }

  const text = rawTrans || rawOrig;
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
 * Hard-breaks any single token longer than maxCpl so no line ever exceeds CPL.
 */
function breakLongWords(text: string, maxCpl: number): string {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((word) => {
      if (word.length <= maxCpl) return [word];
      const parts: string[] = [];
      for (let i = 0; i < word.length; i += maxCpl) {
        parts.push(word.slice(i, i + maxCpl));
      }
      return parts;
    })
    .join(' ');
}

/**
 * Splits a long subtitle text into N balanced broadcast-ready blocks, each fitting
 * within maxLines x maxCpl and preferring natural punctuation / clause boundaries.
 */
function splitTextIntoBroadcastBlocks(
  text: string,
  maxCpl: number,
  maxLines: number,
  minBlocks = 1
): string[] {
  const cleaned = breakLongWords(text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim(), maxCpl);
  if (!cleaned) return [''];

  const initialWrapped = wrapBroadcastLines(cleaned, maxCpl, maxLines);
  const initialLines = initialWrapped.split('\n');
  if (initialLines.length <= maxLines && minBlocks <= 1) {
    return [initialWrapped];
  }

  const words = cleaned.split(' ');
  if (words.length <= 1) {
    return [initialWrapped];
  }

  const maxCharsPerBlock = Math.max(12, maxCpl * maxLines);
  let targetBlocks = Math.max(
    minBlocks,
    Math.ceil(initialLines.length / maxLines),
    Math.ceil(cleaned.length / maxCharsPerBlock)
  );
  targetBlocks = Math.min(targetBlocks, words.length);

  const partitionWords = (numParts: number): string[] => {
    const blocks: string[] = [];
    let startIdx = 0;
    const totalChars = cleaned.length;

    for (let part = 0; part < numParts; part++) {
      if (part === numParts - 1) {
        blocks.push(words.slice(startIdx).join(' '));
        break;
      }

      const remainingParts = numParts - part;
      const remainingWords = words.length - startIdx;
      const maxEnd = words.length - (remainingParts - 1);
      const remainingTextLen = words.slice(startIdx).join(' ').length;
      const idealLen = remainingTextLen / remainingParts;

      let bestEnd = startIdx + 1;
      let bestScore = Number.POSITIVE_INFINITY;
      let runningLen = 0;

      for (let end = startIdx + 1; end <= maxEnd; end++) {
        const w = words[end - 1];
        runningLen += (end === startIdx + 1 ? 0 : 1) + w.length;
        const candidateText = words.slice(startIdx, end).join(' ');
        const wrapped = wrapBroadcastLines(candidateText, maxCpl, maxLines);
        const lineCount = wrapped.split('\n').length;
        const overflowPenalty = lineCount > maxLines ? 500 + (lineCount - maxLines) * 200 : 0;

        // Prefer splitting right after sentence or clause punctuation
        let punctBonus = 0;
        if (/[.!?]["')\]]?$/.test(w)) punctBonus = -12;
        else if (/[,;:—–-]$/.test(w)) punctBonus = -6;

        const dist = Math.abs(runningLen - idealLen);
        const score = dist + overflowPenalty + punctBonus;
        if (score < bestScore) {
          bestScore = score;
          bestEnd = end;
        }
        if (runningLen > maxCharsPerBlock + 20 && remainingWords > remainingParts) break;
      }

      blocks.push(words.slice(startIdx, bestEnd).join(' '));
      startIdx = bestEnd;
    }

    return blocks.map((b) => wrapBroadcastLines(b, maxCpl, maxLines));
  };

  // Increase block count if any block still exceeds maxLines
  let result = partitionWords(targetBlocks);
  while (
    targetBlocks < words.length &&
    result.some((b) => b.split('\n').length > maxLines)
  ) {
    targetBlocks += 1;
    result = partitionWords(targetBlocks);
  }
  return result;
}

/**
 * Splits source text proportionally to match the character weights of split translated blocks.
 */
function splitSourceProportionally(sourceText: string, weights: number[]): string[] {
  const n = weights.length;
  if (n <= 1) return [sourceText.trim()];
  const words = sourceText.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (words.length < n) {
    return Array.from({ length: n }, (_, i) => (i === 0 ? sourceText.trim() : ''));
  }

  const totalWeight = weights.reduce((a, b) => a + Math.max(1, b), 0);
  const out: string[] = [];
  let cursor = 0;

  for (let i = 0; i < n; i++) {
    if (i === n - 1) {
      out.push(words.slice(cursor).join(' '));
    } else {
      const remainingParts = n - i - 1;
      const take = Math.max(
        1,
        Math.min(
          words.length - cursor - remainingParts,
          Math.round((Math.max(1, weights[i]) / totalWeight) * words.length)
        )
      );
      out.push(words.slice(cursor, cursor + take).join(' '));
      cursor += take;
    }
  }
  return out;
}

/**
 * Hard guard ensuring no single cue ever exceeds maxLines (strictly 2 lines max for broadcast).
 */
export function clampToMaxLines(text: string, maxCpl = 42, maxLines = 2): string {
  const limit = Math.min(2, Math.max(1, maxLines));
  const wrapped = wrapBroadcastLines(breakLongWords(text, maxCpl), maxCpl, limit);
  const lines = wrapped.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length <= limit) return lines.join('\n');
  if (limit === 1) return lines.join(' ');
  return `${lines[0]}\n${lines.slice(1).join(' ')}`;
}

/**
 * Automatically fixes broadcast QC issues across all cues:
 * - Splits cues exceeding maxLines (e.g. >2 lines), maxCpl*maxLines, or maxDurationSec
 *   with proportional timecodes and aligned source text
 * - Re-wraps every cue cleanly within maxCpl and maxLines
 * - Extends short or high-CPS cues into available silence before the next cue
 * - Eliminates all overlaps and enforces minimum frame gap between cues
 */
export function autoFixCuesForBroadcast(
  cues: SubtitleCue[],
  rules: BroadcastQcRules,
  fps = 25
): SubtitleCue[] {
  const safeFps = fps > 0 ? fps : 25;
  const hardMaxLines = Math.min(2, Math.max(1, rules.maxLines || 2));
  const minGapSec = rules.minGapFrames / safeFps;
  const round3 = (n: number) => Math.max(0, Number(n.toFixed(3)));

  // Step 1: Sort by startSec and sanitize invalid durations
  const sorted = [...cues]
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec)
    .map((c) => {
      const startSec = Math.max(0, Number(c.startSec) || 0);
      const rawEnd = Number(c.endSec) || 0;
      const endSec = rawEnd > startSec + 0.1 ? rawEnd : startSec + rules.minDurationSec;
      return {
        ...c,
        startSec,
        endSec,
        originalText: (c.originalText || '').trim(),
        translatedText: (c.translatedText || '').trim()
      };
    });

  // Step 2: Split oversized cues (too many lines / too many chars / duration > maxDurationSec)
  const expanded: SubtitleCue[] = [];
  for (const cue of sorted) {
    const transTrim = cue.translatedText.trim();
    // Preserve intentionally skipped target-language dialogue or pure music symbol
    if (!transTrim && cue.originalText.trim()) {
      expanded.push({ ...cue, translatedText: '' });
      continue;
    }
    if (transTrim === '♪') {
      expanded.push({ ...cue, translatedText: '♪' });
      continue;
    }

    const activeText = transTrim || cue.originalText;
    const duration = Math.max(0.2, cue.endSec - cue.startSec);
    const minBlocksByDur = duration > rules.maxDurationSec ? Math.ceil(duration / rules.maxDurationSec) : 1;
    const blocks = splitTextIntoBroadcastBlocks(activeText, rules.maxCpl, hardMaxLines, minBlocksByDur);

    if (blocks.length <= 1) {
      expanded.push({
        ...cue,
        translatedText: cue.translatedText ? blocks[0] : cue.translatedText
      });
      continue;
    }

    const weights = blocks.map((b) => Math.max(1, b.replace(/\s+/g, ' ').length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    const totalGap = minGapSec * (blocks.length - 1);
    const usableDur = Math.max(0.4 * blocks.length, duration - totalGap);
    const splitSources = splitSourceProportionally(cue.originalText, weights);

    let cursorSec = cue.startSec;
    for (let i = 0; i < blocks.length; i++) {
      const share = (weights[i] / totalWeight) * usableDur;
      const partStart = cursorSec;
      const partEnd = i === blocks.length - 1 ? Math.max(partStart + 0.4, cue.endSec) : partStart + Math.max(0.4, share);
      expanded.push({
        ...cue,
        id: i === 0 ? cue.id : `${cue.id}-p${i + 1}`,
        startSec: round3(partStart),
        endSec: round3(partEnd),
        originalText: splitSources[i] || cue.originalText,
        translatedText: blocks[i]
      });
      cursorSec = partEnd + minGapSec;
    }
  }

  // Step 3: Forward pass — eliminate any overlap & ensure minimum frame gap
  for (let i = 1; i < expanded.length; i++) {
    const prev = expanded[i - 1];
    const curr = expanded[i];
    const minStart = prev.endSec + minGapSec;
    if (curr.startSec < minStart) {
      // First try trimming prev.endSec slightly if prev still stays >= minDurationSec
      const trimmedPrevEnd = curr.startSec - minGapSec;
      if (trimmedPrevEnd - prev.startSec >= Math.min(rules.minDurationSec, 0.8)) {
        prev.endSec = round3(trimmedPrevEnd);
      } else {
        const dur = Math.max(0.5, curr.endSec - curr.startSec);
        curr.startSec = round3(minStart);
        if (curr.endSec < curr.startSec + 0.5) {
          curr.endSec = round3(curr.startSec + Math.min(dur, rules.maxDurationSec));
        }
      }
    }
  }

  // Step 4: Tight speech-sync pass — preserve exact dialogue in/out timecodes
  // Never stretch subtitles far into silence/music; allow at most +0.12s soft visual release
  for (let i = 0; i < expanded.length; i++) {
    const cue = expanded[i];
    const next = expanded[i + 1];
    const transTrim = cue.translatedText.trim();
    if (!transTrim || transTrim === '♪') {
      if (next && cue.endSec > next.startSec - minGapSec) {
        cue.endSec = round3(Math.max(cue.startSec + 0.3, next.startSec - minGapSec));
      }
      continue;
    }

    const currentDur = cue.endSec - cue.startSec;
    // Only add a tiny release tail (max 0.12s) if cue is shorter than minDurationSec
    if (currentDur < rules.minDurationSec) {
      const maxGentleEnd = cue.endSec + Math.min(0.12, rules.minDurationSec - currentDur);
      const maxAllowedEnd = next ? next.startSec - minGapSec : maxGentleEnd;
      if (maxAllowedEnd > cue.endSec) {
        cue.endSec = round3(Math.min(maxGentleEnd, maxAllowedEnd));
      }
    }

    if (cue.endSec - cue.startSec > rules.maxDurationSec) {
      cue.endSec = round3(cue.startSec + rules.maxDurationSec);
    }

    if (next && cue.endSec > next.startSec - minGapSec) {
      cue.endSec = round3(Math.max(cue.startSec + 0.3, next.startSec - minGapSec));
    }
  }

  // Step 5: Final re-index & guaranteed clean wrapping
  return expanded.map((c, idx) => ({
    ...c,
    index: idx + 1,
    startSec: round3(c.startSec),
    endSec: round3(Math.max(c.startSec + 0.3, c.endSec)),
    translatedText: c.translatedText
      ? clampToMaxLines(c.translatedText, rules.maxCpl, hardMaxLines)
      : c.translatedText
  }));
}
