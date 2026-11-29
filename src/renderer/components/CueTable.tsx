import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  Trash2,
  XCircle
} from 'lucide-react';
import { BroadcastQcRules, CueQcReport, SubtitleCue } from '../../shared/types';
import { secondsToSmpte, smpteToSeconds } from '../../shared/broadcastQc';

interface CueTableProps {
  cues: SubtitleCue[];
  qcReports: Record<string, CueQcReport>;
  qcRules: BroadcastQcRules;
  fps: number;
  currentTime: number;
  selectedCueId: string | null;
  onSelectCue: (cue: SubtitleCue) => void;
  onUpdateCue: (id: string, patch: Partial<SubtitleCue>) => void;
  onAddCue: () => void;
  onDeleteCue: (id: string) => void;
  onShiftAllCues: (deltaSec: number) => void;
}

export const CueTable: React.FC<CueTableProps> = ({
  cues,
  qcReports,
  qcRules,
  fps,
  currentTime,
  selectedCueId,
  onSelectCue,
  onUpdateCue,
  onAddCue,
  onDeleteCue,
  onShiftAllCues
}) => {
  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'warning' | 'error'>('all');
  const [shiftInput, setShiftInput] = useState('0.0');

  const filteredCues = useMemo(() => {
    return cues.filter((c) => {
      const report = qcReports[c.id];
      if (filterMode === 'error' && report?.severity !== 'error') return false;
      if (filterMode === 'warning' && report?.severity === 'ok') return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.originalText.toLowerCase().includes(q) ||
          c.translatedText.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [cues, qcReports, filterMode, search]);

  const counts = useMemo(() => {
    let err = 0;
    let warn = 0;
    for (const c of cues) {
      const sev = qcReports[c.id]?.severity;
      if (sev === 'error') err++;
      else if (sev === 'warning') warn++;
    }
    return { err, warn };
  }, [cues, qcReports]);

  return (
    <section className="flex-1 flex flex-col min-h-0 bg-studio-panel">
      {/* Toolbar */}
      <div className="h-9 px-3 bg-studio-surface border-b border-studio-border flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-studio-subtle absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari teks subtitle..."
              className="pl-7 pr-2.5 py-1 w-48 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none text-[12px] rounded-sm text-studio-text placeholder:text-studio-subtle"
            />
          </div>

          <div className="flex items-center border border-studio-border rounded-sm overflow-hidden text-[11px]">
            <button
              onClick={() => setFilterMode('all')}
              className={`px-2 py-0.5 ${
                filterMode === 'all' ? 'bg-studio-elevated text-studio-text font-medium' : 'text-studio-muted hover:text-studio-text'
              }`}
            >
              Semua ({cues.length})
            </button>
            <button
              onClick={() => setFilterMode('warning')}
              className={`px-2 py-0.5 border-l border-studio-border ${
                filterMode === 'warning' ? 'bg-studio-amberDim text-studio-amber font-medium' : 'text-studio-muted hover:text-studio-text'
              }`}
            >
              QC ({counts.warn + counts.err})
            </button>
            <button
              onClick={() => setFilterMode('error')}
              className={`px-2 py-0.5 border-l border-studio-border ${
                filterMode === 'error' ? 'bg-studio-red/20 text-studio-red font-medium' : 'text-studio-muted hover:text-studio-text'
              }`}
            >
              Error ({counts.err})
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Global Timecode Shift */}
          <div className="flex items-center gap-1 text-[11px]">
            <Clock className="w-3 h-3 text-studio-subtle" />
            <input
              type="number"
              step="0.1"
              value={shiftInput}
              onChange={(e) => setShiftInput(e.target.value)}
              className="w-14 px-1.5 py-0.5 bg-studio-frame border border-studio-border text-studio-text font-mono text-[11px] rounded-sm"
              title="Geser seluruh timecode (detik)"
            />
            <button
              onClick={() => {
                const v = parseFloat(shiftInput);
                if (!Number.isNaN(v) && v !== 0) onShiftAllCues(v);
              }}
              className="px-2 py-0.5 bg-studio-elevated hover:bg-studio-border text-studio-muted hover:text-studio-text rounded-sm"
            >
              Shift (s)
            </button>
          </div>

          <button
            onClick={onAddCue}
            className="flex items-center gap-1 px-2.5 py-1 bg-studio-elevated hover:bg-studio-border text-studio-text text-[11px] font-medium rounded-sm border border-studio-border"
          >
            <Plus className="w-3.5 h-3.5 text-studio-amber" />
            Cue Baru
          </button>
        </div>
      </div>

      {/* Table Header & Rows */}
      <div className="flex-1 overflow-auto">
        {filteredCues.length === 0 ? (
          <div className="h-full flex items-center justify-center text-studio-subtle text-[12px]">
            {cues.length === 0
              ? 'Belum ada cue subtitle. Jalankan Auto-Translate di panel kanan atau tambah cue manual.'
              : 'Tidak ada cue yang sesuai dengan filter pencarian.'}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-studio-surface border-b border-studio-border text-[10px] font-mono uppercase tracking-wider text-studio-muted">
              <tr>
                <th className="py-1.5 px-2 w-10 text-center">#</th>
                <th className="py-1.5 px-2 w-24">In (SMPTE)</th>
                <th className="py-1.5 px-2 w-24">Out (SMPTE)</th>
                <th className="py-1.5 px-2 w-14 text-right">Dur</th>
                <th className="py-1.5 px-2 w-[32%]">Teks Asli (Source)</th>
                <th className="py-1.5 px-2">Terjemahan Broadcast (Target)</th>
                <th className="py-1.5 px-2 w-12 text-right">CPL</th>
                <th className="py-1.5 px-2 w-12 text-right">CPS</th>
                <th className="py-1.5 px-2 w-14 text-center">QC</th>
                <th className="py-1.5 px-1 w-8"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-studio-border/60 text-[12px]">
              {filteredCues.map((cue) => {
                const qc = qcReports[cue.id];
                const isSelected = cue.id === selectedCueId;
                const isPlayheadOn = currentTime >= cue.startSec && currentTime <= cue.endSec;

                return (
                  <tr
                    key={cue.id}
                    onClick={() => onSelectCue(cue)}
                    className={`align-top transition-colors ${
                      isSelected
                        ? 'bg-studio-amberDim/50'
                        : isPlayheadOn
                        ? 'bg-studio-blue/10'
                        : 'hover:bg-studio-surface/60'
                    }`}
                  >
                    <td className="py-2 px-2 text-center font-mono text-[11px] text-studio-subtle tabular-nums">
                      {cue.index}
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        defaultValue={secondsToSmpte(cue.startSec, fps)}
                        key={`in-${cue.id}-${cue.startSec}`}
                        onBlur={(e) => {
                          const sec = smpteToSeconds(e.target.value, fps);
                          if (sec >= 0 && sec !== cue.startSec) {
                            onUpdateCue(cue.id, { startSec: sec });
                          }
                        }}
                        className="w-24 bg-transparent focus:bg-studio-frame border border-transparent focus:border-studio-amber px-1 py-0.5 font-mono text-[11px] text-studio-text tabular-nums outline-none rounded-[2px]"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        defaultValue={secondsToSmpte(cue.endSec, fps)}
                        key={`out-${cue.id}-${cue.endSec}`}
                        onBlur={(e) => {
                          const sec = smpteToSeconds(e.target.value, fps);
                          if (sec > cue.startSec && sec !== cue.endSec) {
                            onUpdateCue(cue.id, { endSec: sec });
                          }
                        }}
                        className="w-24 bg-transparent focus:bg-studio-frame border border-transparent focus:border-studio-amber px-1 py-0.5 font-mono text-[11px] text-studio-text tabular-nums outline-none rounded-[2px]"
                      />
                    </td>

                    <td className="py-2 px-2 text-right font-mono text-[11px] text-studio-muted tabular-nums">
                      {(cue.endSec - cue.startSec).toFixed(2)}s
                    </td>

                    <td className="py-1.5 px-2">
                      <textarea
                        rows={2}
                        value={cue.originalText}
                        onChange={(e) => onUpdateCue(cue.id, { originalText: e.target.value })}
                        className="w-full bg-transparent focus:bg-studio-frame border border-transparent focus:border-studio-borderStrong px-1.5 py-1 text-[12px] text-studio-muted focus:text-studio-text resize-none outline-none rounded-[2px] leading-snug"
                      />
                    </td>

                    <td className="py-1.5 px-2">
                      <textarea
                        rows={2}
                        value={cue.translatedText}
                        onChange={(e) => onUpdateCue(cue.id, { translatedText: e.target.value })}
                        className="w-full bg-studio-frame/40 focus:bg-studio-frame border border-studio-border/60 focus:border-studio-amber px-1.5 py-1 text-[12px] text-studio-text font-medium resize-none outline-none rounded-[2px] leading-snug"
                      />
                    </td>

                    <td
                      className={`py-2 px-2 text-right font-mono text-[11px] tabular-nums ${
                        (qc?.cpl ?? 0) > qcRules.maxCpl ? 'text-studio-red font-semibold' : 'text-studio-muted'
                      }`}
                    >
                      {qc?.cpl ?? 0}
                    </td>

                    <td
                      className={`py-2 px-2 text-right font-mono text-[11px] tabular-nums ${
                        (qc?.cps ?? 0) > qcRules.maxCps + 4
                          ? 'text-studio-red font-semibold'
                          : (qc?.cps ?? 0) > qcRules.maxCps
                          ? 'text-studio-amber font-semibold'
                          : 'text-studio-muted'
                      }`}
                    >
                      {qc?.cps ?? 0}
                    </td>

                    <td className="py-2 px-2 text-center" title={qc?.issues.join('\n') || 'Lolos Broadcast QC'}>
                      {qc?.severity === 'error' ? (
                        <XCircle className="w-4 h-4 text-studio-red inline" />
                      ) : qc?.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-studio-amber inline" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-studio-green inline" />
                      )}
                    </td>

                    <td className="py-2 px-1 text-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCue(cue.id);
                        }}
                        className="text-studio-subtle hover:text-studio-red p-0.5"
                        title="Hapus cue"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
};
