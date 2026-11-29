export type SubtitleFormat = 'srt' | 'vtt' | 'ass' | 'ttml' | 'stl' | 'scc' | 'txt';

export type AsrEngine = 'faster-whisper-local' | 'openai-whisper' | 'groq-whisper';
export type TranslationEngine = 'openai-gpt4o' | 'gemini-pro' | 'deepl' | 'ollama-local' | 'passthrough';

export type BroadcastQcPresetId = 'ebu-r37' | 'netflix' | 'bbc' | 'kpi-id';

export interface BroadcastQcRules {
  id: BroadcastQcPresetId;
  name: string;
  maxCpl: number;
  maxCps: number;
  maxLines: number;
  minDurationSec: number;
  maxDurationSec: number;
  minGapFrames: number;
}

export interface AudioTrackInfo {
  index: number;
  streamIndex: number;
  codec: string;
  channels: number;
  channelLayout: string;
  sampleRate: number;
  language?: string;
  title?: string;
}

export interface MediaFileInfo {
  id: string;
  filePath: string;
  fileName: string;
  extension: string;
  fileSizeBytes: number;
  container: string;
  durationSec: number;
  videoCodec: string;
  width: number;
  height: number;
  fps: number;
  fpsRaw: string;
  scanType: 'Progressive' | 'Interlaced' | 'Unknown';
  colorSpace: string;
  bitrateMbps: number;
  startTimecode: string;
  audioTracks: AudioTrackInfo[];
  selectedAudioStreamIndex: number;
  previewUrl?: string;
  status: 'idle' | 'extracting' | 'transcribing' | 'translating' | 'rendering' | 'done' | 'error';
  progressPct: number;
  statusMessage?: string;
  cues: SubtitleCue[];
}

export interface SubtitleCue {
  id: string;
  index: number;
  startSec: number;
  endSec: number;
  originalText: string;
  translatedText: string;
  speaker?: string;
  locked?: boolean;
}

export type QcSeverity = 'ok' | 'warning' | 'error';

export interface CueQcReport {
  cueId: string;
  severity: QcSeverity;
  cpl: number;
  cps: number;
  lineCount: number;
  durationSec: number;
  issues: string[];
}

export interface BurnInStyle {
  fontFamily: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  primaryColor: string;     // #FFFFFF
  outlineColor: string;     // #000000
  outlineWidth: number;     // px
  shadowDepth: number;      // px
  backgroundBox: boolean;
  boxColor: string;         // #000000
  boxOpacity: number;       // 0..100
  marginBottomPct: number;  // Title-Safe default 8%
  marginSidePct: number;    // 5%
  alignment: 'bottom' | 'top';
  bilingualMode: 'translated-only' | 'bilingual-stack' | 'original-only';
  secondaryFontScale: number; // 0.78
}

export type BroadcastCodecPresetId =
  | 'mxf-xdcam-hd422'
  | 'mov-prores-422hq'
  | 'mov-prores-422'
  | 'mp4-h264-master'
  | 'mp4-hevc-10bit'
  | 'mpg-mpeg2-ps';

export interface BroadcastCodecPreset {
  id: BroadcastCodecPresetId;
  label: string;
  container: string;
  extension: string;
  description: string;
  videoCodecLabel: string;
  audioCodecLabel: string;
}

export interface GlossaryEntry {
  id: string;
  sourceTerm: string;
  targetTerm: string;
  notes?: string;
}

export interface PipelineConfig {
  sourceLanguage: string; // 'auto' or ISO 639-1
  targetLanguage: string; // ISO 639-1
  asrEngine: AsrEngine;
  whisperModel: 'large-v3' | 'large-v3-turbo' | 'medium' | 'small';
  whisperDevice: 'auto' | 'cuda' | 'cpu';
  translationEngine: TranslationEngine;
  translationFormality: 'formal-broadcast' | 'natural' | 'concise';
  contextWindowSize: number;
  normalizeDialogueAudio: boolean;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  geminiApiKey: string;
  geminiModel: string;
  deeplApiKey: string;
  deeplUseFreeEndpoint: boolean;
  groqApiKey: string;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ffmpegPath: string;
  ffprobePath: string;
  pythonPath: string;
  qcPresetId: BroadcastQcPresetId;
  glossary: GlossaryEntry[];
}

export interface PipelineProgressEvent {
  mediaId: string;
  stage: 'extracting' | 'transcribing' | 'translating' | 'rendering' | 'done' | 'error';
  progressPct: number;
  message: string;
}

export interface ExportSubtitlesRequest {
  mediaId: string;
  baseFileName: string;
  outputDir: string;
  formats: SubtitleFormat[];
  cues: SubtitleCue[];
  fps: number;
  style: BurnInStyle;
  videoWidth: number;
  videoHeight: number;
  languageCode: string;
}

export interface ExportSubtitlesResult {
  exportedFiles: { format: SubtitleFormat; filePath: string }[];
}

export interface BurnInRenderRequest {
  mediaId: string;
  inputPath: string;
  outputPath: string;
  cues: SubtitleCue[];
  style: BurnInStyle;
  codecPresetId: BroadcastCodecPresetId;
  videoWidth: number;
  videoHeight: number;
  fps: number;
}

export interface SystemCapabilities {
  ffmpegAvailable: boolean;
  ffmpegVersion: string;
  ffprobeAvailable: boolean;
  pythonAvailable: boolean;
  fasterWhisperAvailable: boolean;
  platform: string;
}

export interface MaxSubtitleAPI {
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  getCapabilities: () => Promise<SystemCapabilities>;
  loadConfig: () => Promise<PipelineConfig>;
  saveConfig: (config: PipelineConfig) => Promise<void>;
  selectVideoFiles: () => Promise<string[]>;
  selectOutputDirectory: () => Promise<string | null>;
  selectSaveFile: (defaultName: string, extension: string) => Promise<string | null>;
  probeMediaFile: (filePath: string) => Promise<MediaFileInfo>;
  runAutoTranslate: (
    media: MediaFileInfo,
    config: PipelineConfig
  ) => Promise<SubtitleCue[]>;
  exportSubtitles: (req: ExportSubtitlesRequest) => Promise<ExportSubtitlesResult>;
  renderBurnIn: (req: BurnInRenderRequest) => Promise<{ outputPath: string }>;
  openPathInExplorer: (targetPath: string) => Promise<void>;
  onProgress: (cb: (evt: PipelineProgressEvent) => void) => () => void;
}
