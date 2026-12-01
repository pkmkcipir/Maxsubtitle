import React, { useEffect, useMemo, useState } from 'react';
import {
  BroadcastCodecPresetId,
  BurnInStyle,
  MediaFileInfo,
  PipelineConfig,
  SubtitleCue,
  SubtitleFormat,
  SystemCapabilities
} from '../shared/types';
import {
  BROADCAST_QC_PRESETS,
  autoFixCuesForBroadcast,
  evaluateAllCuesQc
} from '../shared/broadcastQc';
import { BROADCAST_CODEC_PRESETS } from '../shared/languages';
import { TitleBar } from './components/TitleBar';
import { MediaBin } from './components/MediaBin';
import { BroadcastMonitor } from './components/BroadcastMonitor';
import { CueTable } from './components/CueTable';
import { InspectorPanel } from './components/InspectorPanel';
import { SettingsModal } from './components/SettingsModal';

const INITIAL_STYLE: BurnInStyle = {
  fontFamily: 'Arial',
  fontSize: 46,
  bold: true,
  italic: false,
  primaryColor: '#FFFFFF',
  outlineColor: '#000000',
  outlineWidth: 2.5,
  shadowDepth: 1.5,
  backgroundBox: true,
  boxColor: '#000000',
  boxOpacity: 75,
  marginBottomPct: 8,
  marginSidePct: 6,
  alignment: 'bottom',
  bilingualMode: 'translated-only',
  secondaryFontScale: 0.78
};

const INITIAL_CONFIG: PipelineConfig = {
  sourceLanguage: 'auto',
  targetLanguage: 'id',
  asrEngine: 'faster-whisper-local',
  whisperModel: 'large-v3-turbo',
  whisperDevice: 'auto',
  translationEngine: 'openai-gpt4o',
  translationFormality: 'formal-broadcast',
  contextWindowSize: 20,
  normalizeDialogueAudio: true,
  openaiApiKey: '',
  openaiBaseUrl: 'https://api.openai.com/v1',
  openaiModel: 'gpt-4o',
  geminiApiKey: '',
  geminiModel: 'gemini-2.5-pro',
  deeplApiKey: '',
  deeplUseFreeEndpoint: false,
  groqApiKey: '',
  ollamaBaseUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5:14b',
  ffmpegPath: 'ffmpeg',
  ffprobePath: 'ffprobe',
  pythonPath: 'python',
  qcPresetId: 'ebu-r37',
  glossary: []
};

function createSampleBroadcastProject(): MediaFileInfo {
  const sampleCues: SubtitleCue[] = [
    {
      id: 'sample-1',
      index: 1,
      startSec: 1.0,
      endSec: 4.4,
      originalText: 'Good evening, and welcome to our special broadcast from Jakarta.',
      translatedText: 'Selamat malam, selamat datang di siaran\nkhusus kami dari Jakarta.'
    },
    {
      id: 'sample-2',
      index: 2,
      startSec: 4.6,
      endSec: 8.2,
      originalText: 'Tonight we examine how next-generation satellite links transform live news.',
      translatedText: 'Malam ini kita mengulas peran satelit\ngenerasi baru dalam siaran berita langsung.'
    },
    {
      id: 'sample-3',
      index: 3,
      startSec: 8.4,
      endSec: 11.8,
      originalText: 'Our engineering team tested the MXF workflow across three regional studios.',
      translatedText: 'Tim teknis kami menguji alur kerja MXF\ndi tiga studio regional.'
    }
  ];

  return {
    id: `sample-${Date.now()}`,
    filePath: '',
    fileName: 'NEWS_SPECIAL_MASTER_25P.mxf',
    extension: 'MXF',
    fileSizeBytes: 1_420_000_000,
    container: 'MXF OP1A',
    durationSec: 15,
    videoCodec: 'MPEG2VIDEO',
    width: 1920,
    height: 1080,
    fps: 25,
    fpsRaw: '25/1',
    scanType: 'Progressive',
    colorSpace: 'BT709',
    bitrateMbps: 50.0,
    startTimecode: '10:00:00:00',
    audioTracks: [
      { index: 0, streamIndex: 1, codec: 'PCM_S24LE', channels: 2, channelLayout: 'stereo', sampleRate: 48000, title: 'Ch 1-2 Dialogue' },
      { index: 1, streamIndex: 2, codec: 'PCM_S24LE', channels: 2, channelLayout: 'stereo', sampleRate: 48000, title: 'Ch 3-4 M&E' }
    ],
    selectedAudioStreamIndex: 1,
    status: 'done',
    progressPct: 100,
    statusMessage: 'Proyek contoh broadcast siap diuji (editor, QC & ekspor).',
    cues: sampleCues
  };
}

export default function App() {
  const [capabilities, setCapabilities] = useState<SystemCapabilities | null>(null);
  const [config, setConfig] = useState<PipelineConfig>(INITIAL_CONFIG);
  const [style, setStyle] = useState<BurnInStyle>(INITIAL_STYLE);
  const [mediaList, setMediaList] = useState<MediaFileInfo[]>([]);
  const [activeMediaId, setActiveMediaId] = useState<string | null>(null);
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [seekRequest, setSeekRequest] = useState<number | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<{ type: 'info' | 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'info' | 'success' | 'error', text: string) => {
    setToast({ type, text });
    setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 5000);
  };

  useEffect(() => {
    const api = window.maxSubtitle;
    if (!api) return;
    api.getCapabilities().then(setCapabilities).catch(() => {});
    api.loadConfig().then(setConfig).catch(() => {});

    const unsub = api.onProgress((evt) => {
      setMediaList((prev) =>
        prev.map((m) =>
          m.id === evt.mediaId
            ? { ...m, status: evt.stage, progressPct: evt.progressPct, statusMessage: evt.message }
            : m
        )
      );
    });
    return () => unsub();
  }, []);

  const activeMedia = useMemo(
    () => mediaList.find((m) => m.id === activeMediaId) || null,
    [mediaList, activeMediaId]
  );

  const qcRules = BROADCAST_QC_PRESETS[config.qcPresetId] || BROADCAST_QC_PRESETS['ebu-r37'];
  const qcEval = useMemo(
    () => evaluateAllCuesQc(activeMedia?.cues || [], qcRules, activeMedia?.fps || 25),
    [activeMedia?.cues, activeMedia?.fps, qcRules]
  );

  const importPaths = async (paths: string[]) => {
    const api = window.maxSubtitle;
    if (!api || paths.length === 0) return;

    for (const p of paths) {
      try {
        const info = await api.probeMediaFile(p);
        setMediaList((prev) => [...prev, info]);
        setActiveMediaId(info.id);
        setCurrentTime(0);
      } catch (err: any) {
        showToast('error', err?.message || `Gagal membaca ${p}`);
      }
    }
  };

  const handleImportClick = async () => {
    const api = window.maxSubtitle;
    if (!api) {
      showToast('info', 'Mode pratinjau browser — jalankan di aplikasi desktop Windows 11 untuk import file.');
      return;
    }
    const paths = await api.selectVideoFiles();
    await importPaths(paths);
  };

  const handleLoadSample = () => {
    const sample = createSampleBroadcastProject();
    setMediaList((prev) => [...prev, sample]);
    setActiveMediaId(sample.id);
    setCurrentTime(1.5);
    showToast('info', 'Proyek contoh broadcast MXF dimuat.');
  };

  const updateActiveCues = (updater: (cues: SubtitleCue[]) => SubtitleCue[]) => {
    if (!activeMediaId) return;
    setMediaList((prev) =>
      prev.map((m) => (m.id === activeMediaId ? { ...m, cues: updater(m.cues) } : m))
    );
  };

  const handleUpdateConfig = (patch: Partial<PipelineConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      window.maxSubtitle?.saveConfig(next).catch(() => {});
      return next;
    });
  };

  const handleRunAutoTranslate = async () => {
    if (!activeMedia) return;
    if (!activeMedia.filePath) {
      showToast('info', 'Ini adalah proyek contoh. Import file video nyata (MXF/MP4/MOV/MPG) untuk menjalankan Auto-Translate.');
      return;
    }
    const api = window.maxSubtitle;
    if (!api) return;

    setIsBusy(true);
    try {
      const cues = await api.runAutoTranslate(activeMedia, config);
      setMediaList((prev) =>
        prev.map((m) => (m.id === activeMedia.id ? { ...m, cues, status: 'done', progressPct: 100 } : m))
      );
      showToast('success', `Auto-Translate selesai: ${cues.length} cue siap review & ekspor.`);
    } catch (err: any) {
      showToast('error', err?.message || 'Proses Auto-Translate gagal.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleAutoFixQc = () => {
    if (!activeMedia || activeMedia.cues.length === 0) return;
    const beforeCount = activeMedia.cues.length;
    const beforeQc = evaluateAllCuesQc(activeMedia.cues, qcRules, activeMedia.fps);
    const beforeIssues = beforeQc.errorCount + beforeQc.warningCount;

    const fixedCues = autoFixCuesForBroadcast(activeMedia.cues, qcRules, activeMedia.fps);
    const afterQc = evaluateAllCuesQc(fixedCues, qcRules, activeMedia.fps);
    const afterIssues = afterQc.errorCount + afterQc.warningCount;

    updateActiveCues(() => fixedCues);
    showToast(
      'success',
      `Auto-Fix QC (${qcRules.name}): ${beforeCount} → ${fixedCues.length} cue, isu QC ${beforeIssues} → ${afterIssues}.`
    );
  };

  const handleExportSubtitles = async (formats: SubtitleFormat[]) => {
    if (!activeMedia || activeMedia.cues.length === 0) return;
    const api = window.maxSubtitle;
    if (!api) return;

    const outputDir = await api.selectOutputDirectory();
    if (!outputDir) return;

    setIsBusy(true);
    try {
      const res = await api.exportSubtitles({
        mediaId: activeMedia.id,
        baseFileName: activeMedia.fileName,
        outputDir,
        formats,
        cues: activeMedia.cues,
        fps: activeMedia.fps,
        style,
        videoWidth: activeMedia.width,
        videoHeight: activeMedia.height,
        languageCode: config.targetLanguage
      });
      showToast('success', `${res.exportedFiles.length} file subtitle berhasil diekspor.`);
      await api.openPathInExplorer(outputDir);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengekspor subtitle.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleRenderBurnIn = async (codecPresetId: BroadcastCodecPresetId) => {
    if (!activeMedia || !activeMedia.filePath || activeMedia.cues.length === 0) return;
    const api = window.maxSubtitle;
    if (!api) return;

    const preset = BROADCAST_CODEC_PRESETS.find((p) => p.id === codecPresetId);
    const ext = preset?.extension || 'mp4';
    const stem = activeMedia.fileName.replace(/\.[^.]+$/, '');
    const outputPath = await api.selectSaveFile(`${stem}_${config.targetLanguage}_burnin.${ext}`, ext);
    if (!outputPath) return;

    setIsBusy(true);
    try {
      await api.renderBurnIn({
        mediaId: activeMedia.id,
        inputPath: activeMedia.filePath,
        outputPath,
        cues: activeMedia.cues,
        style,
        codecPresetId,
        videoWidth: activeMedia.width,
        videoHeight: activeMedia.height,
        fps: activeMedia.fps
      });
      showToast('success', 'Video burn-in broadcast selesai dirender.');
      await api.openPathInExplorer(outputPath);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal merender video burn-in.');
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-studio-frame text-studio-text overflow-hidden">
      {/* Native Windows 11 Frameless TitleBar */}
      <TitleBar
        capabilities={capabilities}
        onImport={handleImportClick}
        onAutoFixQc={handleAutoFixQc}
        onOpenSettings={() => setSettingsOpen(true)}
        hasActiveCues={Boolean(activeMedia && activeMedia.cues.length > 0)}
      />

      {/* Main 3-Column Broadcast Workspace */}
      <div className="flex-1 flex min-h-0">
        <MediaBin
          items={mediaList}
          activeId={activeMediaId}
          onSelect={(id) => {
            setActiveMediaId(id);
            setSelectedCueId(null);
            setCurrentTime(0);
          }}
          onImport={handleImportClick}
          onLoadSample={handleLoadSample}
          onRemove={(id) => {
            setMediaList((prev) => prev.filter((m) => m.id !== id));
            if (activeMediaId === id) setActiveMediaId(null);
          }}
          onDropFiles={importPaths}
        />

        {/* Center Stack: Broadcast Program Monitor + Subtitle Cue Grid */}
        <main className="flex-1 flex flex-col min-w-0 min-h-0">
          <BroadcastMonitor
            media={activeMedia}
            cues={activeMedia?.cues || []}
            style={style}
            currentTime={currentTime}
            onTimeChange={setCurrentTime}
            seekRequest={seekRequest}
          />

          <CueTable
            cues={activeMedia?.cues || []}
            qcReports={qcEval.reports}
            qcRules={qcRules}
            fps={activeMedia?.fps || 25}
            currentTime={currentTime}
            selectedCueId={selectedCueId}
            onSelectCue={(cue) => {
              setSelectedCueId(cue.id);
              setCurrentTime(cue.startSec + 0.05);
              setSeekRequest(cue.startSec + 0.05);
            }}
            onUpdateCue={(id, patch) =>
              updateActiveCues((cues) => cues.map((c) => (c.id === id ? { ...c, ...patch } : c)))
            }
            onAddCue={() =>
              updateActiveCues((cues) => {
                const lastEnd = cues.length > 0 ? cues[cues.length - 1].endSec + 0.2 : currentTime;
                const nextIdx = cues.length + 1;
                return [
                  ...cues,
                  {
                    id: `cue-${Date.now()}`,
                    index: nextIdx,
                    startSec: Number(lastEnd.toFixed(2)),
                    endSec: Number((lastEnd + 3.0).toFixed(2)),
                    originalText: '',
                    translatedText: ''
                  }
                ];
              })
            }
            onDeleteCue={(id) =>
              updateActiveCues((cues) =>
                cues.filter((c) => c.id !== id).map((c, idx) => ({ ...c, index: idx + 1 }))
              )
            }
            onShiftAllCues={(deltaSec) =>
              updateActiveCues((cues) =>
                cues.map((c) => ({
                  ...c,
                  startSec: Math.max(0, Number((c.startSec + deltaSec).toFixed(3))),
                  endSec: Math.max(0.2, Number((c.endSec + deltaSec).toFixed(3)))
                }))
              )
            }
          />
        </main>

        {/* Right Broadcast Inspector */}
        <InspectorPanel
          media={activeMedia}
          config={config}
          style={style}
          isBusy={isBusy}
          onUpdateConfig={handleUpdateConfig}
          onUpdateStyle={(patch) => setStyle((prev) => ({ ...prev, ...patch }))}
          onSelectAudioTrack={(streamIndex) => {
            if (!activeMediaId) return;
            setMediaList((prev) =>
              prev.map((m) =>
                m.id === activeMediaId ? { ...m, selectedAudioStreamIndex: streamIndex } : m
              )
            );
          }}
          onRunAutoTranslate={handleRunAutoTranslate}
          onExportSubtitles={handleExportSubtitles}
          onRenderBurnIn={handleRenderBurnIn}
        />
      </div>

      {/* Persistent Broadcast Status Bar */}
      <footer className="h-7 px-3 bg-studio-frame border-t border-studio-border flex items-center justify-between text-[11px] font-mono text-studio-subtle shrink-0 select-none">
        <div className="flex items-center gap-4">
          <span>QC: {qcRules.name}</span>
          {activeMedia && (
            <>
              <span className="text-studio-green">OK {qcEval.okCount}</span>
              <span className="text-studio-amber">WARN {qcEval.warningCount}</span>
              <span className="text-studio-red">ERR {qcEval.errorCount}</span>
            </>
          )}
        </div>
        <div className="flex items-center gap-4">
          <span>ASR: {config.asrEngine}</span>
          <span>MT: {config.translationEngine}</span>
          <span className="text-studio-muted">MaxSubtitle v1.0.0 — Copyright © iman.mn_</span>
        </div>
      </footer>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-10 right-5 z-50 px-3.5 py-2 rounded-sm border text-[12px] shadow-xl max-w-md ${
            toast.type === 'error'
              ? 'bg-[#2A1618] border-studio-red text-[#FFD4D4]'
              : toast.type === 'success'
              ? 'bg-[#14261E] border-studio-green text-[#D0F5E4]'
              : 'bg-studio-elevated border-studio-amber text-studio-text'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          config={config}
          onSave={(cfg) => {
            setConfig(cfg);
            window.maxSubtitle?.saveConfig(cfg).catch(() => {});
            setSettingsOpen(false);
            showToast('success', 'Pengaturan disimpan.');
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </div>
  );
}
