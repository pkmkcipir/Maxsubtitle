import React, { useState } from 'react';
import { Save, X } from 'lucide-react';
import { BroadcastQcPresetId, PipelineConfig } from '../../shared/types';
import { BROADCAST_QC_PRESETS } from '../../shared/broadcastQc';

interface SettingsModalProps {
  config: PipelineConfig;
  onSave: (cfg: PipelineConfig) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ config, onSave, onClose }) => {
  const [draft, setDraft] = useState<PipelineConfig>({ ...config });

  const set = (patch: Partial<PipelineConfig>) => setDraft((prev) => ({ ...prev, ...patch }));

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-studio-panel border border-studio-borderStrong rounded-sm shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="h-11 px-4 border-b border-studio-border flex items-center justify-between bg-studio-surface">
          <span className="font-semibold text-[13px] text-studio-text">
            Pengaturan Engine & Standar Broadcast — MaxSubtitle
          </span>
          <button onClick={onClose} className="text-studio-muted hover:text-studio-text p-1">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-5 text-[12px]">
          {/* QC Preset */}
          <div className="space-y-2">
            <h4 className="text-[10px] font-mono uppercase tracking-widest text-studio-amber">
              Standar Broadcast QC
            </h4>
            <select
              value={draft.qcPresetId}
              onChange={(e) => set({ qcPresetId: e.target.value as BroadcastQcPresetId })}
              className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm"
            >
              {Object.values(BROADCAST_QC_PRESETS).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (Max {p.maxCpl} CPL · {p.maxCps} CPS · {p.minDurationSec}s–{p.maxDurationSec}s)
                </option>
              ))}
            </select>
          </div>

          {/* API Keys */}
          <div className="space-y-2.5 pt-3 border-t border-studio-border">
            <h4 className="text-[10px] font-mono uppercase tracking-widest text-studio-amber">
              Kredensial API Terjemahan & Cloud ASR
            </h4>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">OpenAI API Key (Whisper / GPT-4o)</label>
                <input
                  type="password"
                  value={draft.openaiApiKey}
                  onChange={(e) => set({ openaiApiKey: e.target.value })}
                  placeholder="sk-..."
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">OpenAI Model</label>
                <input
                  type="text"
                  value={draft.openaiModel}
                  onChange={(e) => set({ openaiModel: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Google Gemini API Key</label>
                <input
                  type="password"
                  value={draft.geminiApiKey}
                  onChange={(e) => set({ geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Gemini Model</label>
                <input
                  type="text"
                  value={draft.geminiModel}
                  onChange={(e) => set({ geminiModel: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">DeepL Auth Key</label>
                <input
                  type="password"
                  value={draft.deeplApiKey}
                  onChange={(e) => set({ deeplApiKey: e.target.value })}
                  placeholder="xxxxxxxx-xxxx:fx"
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="flex items-center gap-2 text-[11px] text-studio-muted cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.deeplUseFreeEndpoint}
                    onChange={(e) => set({ deeplUseFreeEndpoint: e.target.checked })}
                    className="accent-studio-amber"
                  />
                  Gunakan Endpoint DeepL Free API
                </label>
              </div>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Groq API Key (Whisper Large-v3)</label>
                <input
                  type="password"
                  value={draft.groqApiKey}
                  onChange={(e) => set({ groqApiKey: e.target.value })}
                  placeholder="gsk_..."
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Ollama Local Endpoint & Model</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={draft.ollamaBaseUrl}
                    onChange={(e) => set({ ollamaBaseUrl: e.target.value })}
                    className="w-1/2 px-2 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                  />
                  <input
                    type="text"
                    value={draft.ollamaModel}
                    onChange={(e) => set({ ollamaModel: e.target.value })}
                    className="w-1/2 px-2 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Local Binaries */}
          <div className="space-y-2.5 pt-3 border-t border-studio-border">
            <h4 className="text-[10px] font-mono uppercase tracking-widest text-studio-amber">
              Path Binary Sistem (Windows 11)
            </h4>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">FFmpeg Path</label>
                <input
                  type="text"
                  value={draft.ffmpegPath}
                  onChange={(e) => set({ ffmpegPath: e.target.value })}
                  className="w-full px-2 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">FFprobe Path</label>
                <input
                  type="text"
                  value={draft.ffprobePath}
                  onChange={(e) => set({ ffprobePath: e.target.value })}
                  className="w-full px-2 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Python Path</label>
                <input
                  type="text"
                  value={draft.pythonPath}
                  onChange={(e) => set({ pythonPath: e.target.value })}
                  className="w-full px-2 py-1.5 bg-studio-frame border border-studio-border rounded-sm font-mono text-[11px]"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="h-12 px-4 border-t border-studio-border bg-studio-surface flex items-center justify-between">
          <span className="text-[11px] font-mono text-studio-subtle">
            MaxSubtitle v1.0.0 — Copyright © iman.mn_
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 bg-studio-elevated hover:bg-studio-border text-studio-muted hover:text-studio-text rounded-sm text-[12px]"
            >
              Batal
            </button>
            <button
              onClick={() => onSave(draft)}
              className="px-4 py-1.5 bg-studio-amber hover:bg-studio-amberHover text-studio-frame font-semibold rounded-sm text-[12px] flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Pengaturan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
