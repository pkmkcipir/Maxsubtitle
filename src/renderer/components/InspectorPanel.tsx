import React, { useState } from 'react';
import {
  Download,
  Film,
  Languages,
  Palette,
  PlayCircle,
  Plus,
  Trash2
} from 'lucide-react';
import {
  BroadcastCodecPresetId,
  BurnInStyle,
  MediaFileInfo,
  PipelineConfig,
  SubtitleFormat
} from '../../shared/types';
import { BROADCAST_CODEC_PRESETS, SUPPORTED_LANGUAGES } from '../../shared/languages';
import { getFormatMeta } from '../../shared/subtitleFormats';

interface InspectorPanelProps {
  media: MediaFileInfo | null;
  config: PipelineConfig;
  style: BurnInStyle;
  isBusy: boolean;
  onUpdateConfig: (patch: Partial<PipelineConfig>) => void;
  onUpdateStyle: (patch: Partial<BurnInStyle>) => void;
  onSelectAudioTrack: (streamIndex: number) => void;
  onRunAutoTranslate: () => void;
  onExportSubtitles: (formats: SubtitleFormat[]) => void;
  onRenderBurnIn: (codecPresetId: BroadcastCodecPresetId) => void;
}

const ALL_FORMATS: SubtitleFormat[] = ['srt', 'vtt', 'ass', 'ttml', 'stl', 'scc', 'txt'];

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  media,
  config,
  style,
  isBusy,
  onUpdateConfig,
  onUpdateStyle,
  onSelectAudioTrack,
  onRunAutoTranslate,
  onExportSubtitles,
  onRenderBurnIn
}) => {
  const [tab, setTab] = useState<'translate' | 'style' | 'export'>('translate');
  const [selectedFormats, setSelectedFormats] = useState<SubtitleFormat[]>(['srt', 'ass']);
  const [codecPreset, setCodecPreset] = useState<BroadcastCodecPresetId>('mp4-h264-master');
  const [newSourceTerm, setNewSourceTerm] = useState('');
  const [newTargetTerm, setNewTargetTerm] = useState('');

  const toggleFormat = (fmt: SubtitleFormat) => {
    setSelectedFormats((prev) =>
      prev.includes(fmt) ? prev.filter((f) => f !== fmt) : [...prev, fmt]
    );
  };

  const addGlossaryTerm = () => {
    if (!newSourceTerm.trim() || !newTargetTerm.trim()) return;
    const next = [
      ...config.glossary,
      {
        id: `gl-${Date.now()}`,
        sourceTerm: newSourceTerm.trim(),
        targetTerm: newTargetTerm.trim()
      }
    ];
    onUpdateConfig({ glossary: next });
    setNewSourceTerm('');
    setNewTargetTerm('');
  };

  return (
    <aside className="w-80 bg-studio-panel border-l border-studio-border flex flex-col shrink-0">
      {/* Tab Strip */}
      <div className="h-9 grid grid-cols-3 border-b border-studio-border bg-studio-surface text-[11px] font-medium">
        <button
          onClick={() => setTab('translate')}
          className={`flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'translate'
              ? 'border-studio-amber text-studio-text bg-studio-panel'
              : 'border-transparent text-studio-muted hover:text-studio-text'
          }`}
        >
          <Languages className="w-3.5 h-3.5" />
          Translate
        </button>
        <button
          onClick={() => setTab('style')}
          className={`flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'style'
              ? 'border-studio-amber text-studio-text bg-studio-panel'
              : 'border-transparent text-studio-muted hover:text-studio-text'
          }`}
        >
          <Palette className="w-3.5 h-3.5" />
          Style
        </button>
        <button
          onClick={() => setTab('export')}
          className={`flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'export'
              ? 'border-studio-amber text-studio-text bg-studio-panel'
              : 'border-transparent text-studio-muted hover:text-studio-text'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          Export
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {tab === 'translate' && (
          <>
            {/* Language Pair */}
            <div className="space-y-2.5">
              <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
                Bahasa & Track Audio
              </h3>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Bahasa Sumber (Video)</label>
                <select
                  value={config.sourceLanguage}
                  onChange={(e) => onUpdateConfig({ sourceLanguage: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  <option value="auto">Deteksi Otomatis (Auto-Detect)</option>
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} — {l.nativeName}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Bahasa Target (Subtitle)</label>
                <select
                  value={config.targetLanguage}
                  onChange={(e) => onUpdateConfig({ targetLanguage: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.name} — {l.nativeName}
                    </option>
                  ))}
                </select>
              </div>

              {media && media.audioTracks.length > 0 && (
                <div>
                  <label className="block text-[11px] text-studio-muted mb-1">
                    Track Audio Dialog ({media.audioTracks.length} track)
                  </label>
                  <select
                    value={media.selectedAudioStreamIndex}
                    onChange={(e) => onSelectAudioTrack(parseInt(e.target.value, 10))}
                    className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px] font-mono"
                  >
                    {media.audioTracks.map((t) => (
                      <option key={t.streamIndex} value={t.streamIndex}>
                        #{t.index + 1} · {t.codec} {t.channelLayout} ({t.sampleRate / 1000}kHz)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* ASR & MT Engines */}
            <div className="space-y-2.5 pt-3 border-t border-studio-border">
              <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
                Pipeline Akurasi Tinggi
              </h3>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Engine Transkripsi (ASR)</label>
                <select
                  value={config.asrEngine}
                  onChange={(e) => onUpdateConfig({ asrEngine: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  <option value="faster-whisper-local">Faster-Whisper Lokal (Offline, Akurasi Tinggi)</option>
                  <option value="openai-whisper">OpenAI Whisper API (Cloud)</option>
                  <option value="groq-whisper">Groq Whisper Large-v3 (Cloud Cepat)</option>
                </select>
              </div>

              {config.asrEngine === 'faster-whisper-local' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10px] text-studio-subtle mb-1">Model Whisper</label>
                    <select
                      value={config.whisperModel}
                      onChange={(e) => onUpdateConfig({ whisperModel: e.target.value as any })}
                      className="w-full px-2 py-1 bg-studio-frame border border-studio-border rounded-sm text-[11px] font-mono"
                    >
                      <option value="large-v3">large-v3</option>
                      <option value="large-v3-turbo">large-v3-turbo</option>
                      <option value="medium">medium</option>
                      <option value="small">small</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] text-studio-subtle mb-1">Device</label>
                    <select
                      value={config.whisperDevice}
                      onChange={(e) => onUpdateConfig({ whisperDevice: e.target.value as any })}
                      className="w-full px-2 py-1 bg-studio-frame border border-studio-border rounded-sm text-[11px] font-mono"
                    >
                      <option value="auto">Auto (GPU/CPU)</option>
                      <option value="cuda">NVIDIA CUDA</option>
                      <option value="cpu">CPU Only</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Engine Terjemahan</label>
                <select
                  value={config.translationEngine}
                  onChange={(e) => onUpdateConfig({ translationEngine: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  <option value="openai-gpt4o">OpenAI GPT-4o (Kontekstual + Glosarium)</option>
                  <option value="gemini-pro">Google Gemini 2.5 Pro (Kontekstual)</option>
                  <option value="deepl">DeepL Pro / Free API (Neural MT)</option>
                  <option value="ollama-local">Ollama Lokal (Offline LLM)</option>
                  <option value="passthrough">Transkripsi Saja (Tanpa Terjemahan)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Gaya Bahasa Broadcast</label>
                <select
                  value={config.translationFormality}
                  onChange={(e) => onUpdateConfig({ translationFormality: e.target.value as any })}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  <option value="formal-broadcast">Formal Siaran / Berita / Dokumenter</option>
                  <option value="natural">Natural / Dialog Hiburan</option>
                  <option value="concise">Ringkas (Optimasi CPS Ketat)</option>
                </select>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-studio-muted cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={config.normalizeDialogueAudio}
                  onChange={(e) => onUpdateConfig({ normalizeDialogueAudio: e.target.checked })}
                  className="accent-studio-amber"
                />
                Normalisasi loudness dialog (-16 LUFS) sebelum ASR
              </label>
            </div>

            {/* Broadcast Glossary */}
            <div className="space-y-2 pt-3 border-t border-studio-border">
              <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
                Glosarium Istilah Siaran ({config.glossary.length})
              </h3>
              <div className="flex gap-1">
                <input
                  type="text"
                  placeholder="Istilah asli"
                  value={newSourceTerm}
                  onChange={(e) => setNewSourceTerm(e.target.value)}
                  className="w-1/2 px-2 py-1 bg-studio-frame border border-studio-border rounded-sm text-[11px] outline-none focus:border-studio-amber"
                />
                <input
                  type="text"
                  placeholder="Terjemahan baku"
                  value={newTargetTerm}
                  onChange={(e) => setNewTargetTerm(e.target.value)}
                  className="w-1/2 px-2 py-1 bg-studio-frame border border-studio-border rounded-sm text-[11px] outline-none focus:border-studio-amber"
                />
                <button
                  onClick={addGlossaryTerm}
                  className="px-2 bg-studio-elevated hover:bg-studio-border border border-studio-border rounded-sm text-studio-amber"
                  title="Tambah ke glosarium"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              {config.glossary.length > 0 && (
                <div className="max-h-24 overflow-y-auto space-y-1">
                  {config.glossary.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between px-2 py-1 bg-studio-frame border border-studio-border/60 rounded-sm text-[11px]"
                    >
                      <span className="truncate">
                        <span className="text-studio-muted">{g.sourceTerm}</span>
                        <span className="mx-1.5 text-studio-subtle">→</span>
                        <span className="text-studio-text font-medium">{g.targetTerm}</span>
                      </span>
                      <button
                        onClick={() =>
                          onUpdateConfig({
                            glossary: config.glossary.filter((x) => x.id !== g.id)
                          })
                        }
                        className="text-studio-subtle hover:text-studio-red ml-1"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Primary Trigger */}
            <div className="pt-2">
              <button
                onClick={onRunAutoTranslate}
                disabled={!media || isBusy}
                className="w-full py-2.5 px-3 bg-studio-amber hover:bg-studio-amberHover disabled:opacity-40 disabled:pointer-events-none text-studio-frame font-semibold text-[12px] rounded-sm flex items-center justify-center gap-2 transition-colors"
              >
                <PlayCircle className="w-4 h-4" />
                {isBusy ? 'Memproses Pipeline...' : 'Mulai Auto-Translate'}
              </button>
              {media?.statusMessage && (
                <p className="mt-2 text-[11px] font-mono text-studio-muted leading-snug">
                  {media.statusMessage}
                </p>
              )}
            </div>
          </>
        )}

        {tab === 'style' && (
          <div className="space-y-3.5">
            <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
              Tipografi & Burn-In Broadcast
            </h3>

            <div>
              <label className="block text-[11px] text-studio-muted mb-1">Font Broadcast</label>
              <select
                value={style.fontFamily}
                onChange={(e) => onUpdateStyle({ fontFamily: e.target.value })}
                className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm text-[12px]"
              >
                <option value="Arial">Arial (Standar TV Universal)</option>
                <option value="Segoe UI">Segoe UI (Windows 11 Clean)</option>
                <option value="Helvetica Neue">Helvetica Neue</option>
                <option value="Roboto">Roboto</option>
                <option value="Noto Sans">Noto Sans (Multibahasa / CJK / Arab)</option>
                <option value="Liberation Sans">Liberation Sans</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">
                  Ukuran ({style.fontSize}px @1080p)
                </label>
                <input
                  type="range"
                  min={28}
                  max={72}
                  value={style.fontSize}
                  onChange={(e) => onUpdateStyle({ fontSize: parseInt(e.target.value, 10) })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">Posisi Vertikal</label>
                <select
                  value={style.alignment}
                  onChange={(e) => onUpdateStyle({ alignment: e.target.value as any })}
                  className="w-full px-2 py-1 bg-studio-frame border border-studio-border rounded-sm text-[11px]"
                >
                  <option value="bottom">Bawah (Title Safe)</option>
                  <option value="top">Atas (Lower-Third Clear)</option>
                </select>
              </div>
            </div>

            <div className="flex items-center gap-4 text-[11px]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={style.bold}
                  onChange={(e) => onUpdateStyle({ bold: e.target.checked })}
                  className="accent-studio-amber"
                />
                Bold
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={style.italic}
                  onChange={(e) => onUpdateStyle({ italic: e.target.checked })}
                  className="accent-studio-amber"
                />
                Italic
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={style.backgroundBox}
                  onChange={(e) => onUpdateStyle({ backgroundBox: e.target.checked })}
                  className="accent-studio-amber"
                />
                Box Latar
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-studio-border">
              <div>
                <label className="block text-[10px] text-studio-subtle mb-1">Warna Teks</label>
                <input
                  type="color"
                  value={style.primaryColor}
                  onChange={(e) => onUpdateStyle({ primaryColor: e.target.value })}
                  className="w-full h-7 bg-studio-frame border border-studio-border rounded-sm cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[10px] text-studio-subtle mb-1">Outline</label>
                <input
                  type="color"
                  value={style.outlineColor}
                  onChange={(e) => onUpdateStyle({ outlineColor: e.target.value })}
                  className="w-full h-7 bg-studio-frame border border-studio-border rounded-sm cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[10px] text-studio-subtle mb-1">Warna Box</label>
                <input
                  type="color"
                  value={style.boxColor}
                  onChange={(e) => onUpdateStyle({ boxColor: e.target.value })}
                  className="w-full h-7 bg-studio-frame border border-studio-border rounded-sm cursor-pointer"
                />
              </div>
            </div>

            {style.backgroundBox ? (
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">
                  Opasitas Box Latar ({style.boxOpacity}%)
                </label>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={style.boxOpacity}
                  onChange={(e) => onUpdateStyle({ boxOpacity: parseInt(e.target.value, 10) })}
                  className="w-full"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-studio-muted mb-1">
                    Outline ({style.outlineWidth}px)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={6}
                    step={0.5}
                    value={style.outlineWidth}
                    onChange={(e) => onUpdateStyle({ outlineWidth: parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-studio-muted mb-1">
                    Shadow ({style.shadowDepth}px)
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={5}
                    step={0.5}
                    value={style.shadowDepth}
                    onChange={(e) => onUpdateStyle({ shadowDepth: parseFloat(e.target.value) })}
                    className="w-full"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-studio-border">
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">
                  Margin Safe V ({style.marginBottomPct}%)
                </label>
                <input
                  type="range"
                  min={3}
                  max={22}
                  value={style.marginBottomPct}
                  onChange={(e) => onUpdateStyle({ marginBottomPct: parseInt(e.target.value, 10) })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">
                  Margin Safe H ({style.marginSidePct}%)
                </label>
                <input
                  type="range"
                  min={3}
                  max={18}
                  value={style.marginSidePct}
                  onChange={(e) => onUpdateStyle({ marginSidePct: parseInt(e.target.value, 10) })}
                  className="w-full"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-studio-border">
              <label className="block text-[11px] text-studio-muted mb-1">Mode Bahasa Output</label>
              <select
                value={style.bilingualMode}
                onChange={(e) => onUpdateStyle({ bilingualMode: e.target.value as any })}
                className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border rounded-sm text-[12px]"
              >
                <option value="translated-only">Terjemahan Saja (Standar Broadcast)</option>
                <option value="bilingual-stack">Bilingual (Terjemahan + Teks Asli)</option>
                <option value="original-only">Teks Asli Saja</option>
              </select>
            </div>
          </div>
        )}

        {tab === 'export' && (
          <div className="space-y-4">
            {/* Multi-format Subtitle Export */}
            <div className="space-y-2">
              <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
                1. Ekspor File Subtitle Sidecar
              </h3>
              <div className="space-y-1.5">
                {ALL_FORMATS.map((fmt) => {
                  const meta = getFormatMeta(fmt);
                  const checked = selectedFormats.includes(fmt);
                  return (
                    <label
                      key={fmt}
                      className={`flex items-start gap-2 p-2 rounded-sm border cursor-pointer transition-colors ${
                        checked
                          ? 'bg-studio-surface border-studio-amber/60'
                          : 'bg-studio-frame/40 border-studio-border hover:border-studio-borderStrong'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFormat(fmt)}
                        className="mt-0.5 accent-studio-amber"
                      />
                      <div className="min-w-0">
                        <div className="text-[12px] font-medium text-studio-text">{meta.label}</div>
                        <div className="text-[10px] text-studio-subtle">{meta.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              <button
                onClick={() => onExportSubtitles(selectedFormats)}
                disabled={!media || media.cues.length === 0 || selectedFormats.length === 0 || isBusy}
                className="w-full py-2 px-3 bg-studio-elevated hover:bg-studio-border border border-studio-borderStrong disabled:opacity-40 disabled:pointer-events-none text-studio-text font-semibold text-[12px] rounded-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-studio-amber" />
                Ekspor {selectedFormats.length} Format Subtitle
              </button>
            </div>

            {/* Burn-In Broadcast Video Render */}
            <div className="space-y-2.5 pt-3 border-t border-studio-border">
              <h3 className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
                2. Render Video Burn-In (Hardsub)
              </h3>
              <div>
                <label className="block text-[11px] text-studio-muted mb-1">
                  Preset Codec Broadcast Output
                </label>
                <select
                  value={codecPreset}
                  onChange={(e) => setCodecPreset(e.target.value as BroadcastCodecPresetId)}
                  className="w-full px-2.5 py-1.5 bg-studio-frame border border-studio-border focus:border-studio-amber outline-none rounded-sm text-[12px]"
                >
                  {BROADCAST_CODEC_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {(() => {
                  const found = BROADCAST_CODEC_PRESETS.find((p) => p.id === codecPreset);
                  return found ? (
                    <div className="mt-1.5 p-2 bg-studio-frame border border-studio-border/60 rounded-sm text-[10px] text-studio-muted space-y-0.5">
                      <div className="font-mono text-studio-text">
                        {found.videoCodecLabel} · {found.audioCodecLabel}
                      </div>
                      <div>{found.description}</div>
                    </div>
                  ) : null;
                })()}
              </div>

              <button
                onClick={() => onRenderBurnIn(codecPreset)}
                disabled={!media || media.cues.length === 0 || !media.filePath || isBusy}
                className="w-full py-2.5 px-3 bg-studio-amber hover:bg-studio-amberHover disabled:opacity-40 disabled:pointer-events-none text-studio-frame font-semibold text-[12px] rounded-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Film className="w-4 h-4" />
                Render Video Burn-In Master
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
