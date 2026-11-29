import { app, BrowserWindow, dialog, ipcMain, protocol, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import {
  BurnInRenderRequest,
  ExportSubtitlesRequest,
  MediaFileInfo,
  PipelineConfig,
  PipelineProgressEvent
} from '../shared/types';
import {
  exportToAss,
  exportToEbuStlBuffer,
  exportToScc,
  exportToSrt,
  exportToTranscript,
  exportToTtml,
  exportToVtt,
  getFormatMeta
} from '../shared/subtitleFormats';
import {
  checkSystemCapabilities,
  extractAudioForAsr,
  probeBroadcastMedia,
  renderBurnInVideo
} from './ffmpegEngine';
import { transcribeAudioFile, translateSubtitleCues } from './translationEngine';

let mainWindow: BrowserWindow | null = null;

const DEFAULT_CONFIG: PipelineConfig = {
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

function getConfigPath(): string {
  return path.join(app.getPath('userData'), 'maxsubtitle-config.json');
}

function loadConfigSync(): PipelineConfig {
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf-8'));
      return { ...DEFAULT_CONFIG, ...parsed };
    }
  } catch {
    // Fallback to defaults
  }
  return { ...DEFAULT_CONFIG };
}

function saveConfigSync(cfg: PipelineConfig): void {
  const p = getConfigPath();
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(cfg, null, 2), 'utf-8');
}

function sendProgress(evt: PipelineProgressEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('pipeline:progress', evt);
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 1180,
    minHeight: 740,
    frame: false,
    backgroundColor: '#111316',
    title: 'MaxSubtitle — Broadcast Auto-Translator',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  if (process.env.VITE_DEV_SERVER_URL || !app.isPackaged) {
    const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
    if (!app.isPackaged && process.env.NODE_ENV === 'development') {
      mainWindow.loadURL(devUrl);
    } else {
      const indexHtml = path.join(__dirname, '../../dist/index.html');
      if (fs.existsSync(indexHtml)) {
        mainWindow.loadFile(indexHtml);
      } else {
        mainWindow.loadURL(devUrl);
      }
    }
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }
}

app.whenReady().then(() => {
  // Custom protocol for local video preview playback inside Electron renderer
  protocol.registerFileProtocol('maxmedia', (request, callback) => {
    const urlPath = decodeURIComponent(request.url.replace(/^maxmedia:\/\/\/?/, ''));
    callback({ path: urlPath });
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Window controls
ipcMain.handle('window:control', (_e, action: 'minimize' | 'maximize' | 'close') => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') {
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  } else if (action === 'close') mainWindow.close();
});

ipcMain.handle('system:capabilities', async () => {
  const cfg = loadConfigSync();
  return checkSystemCapabilities(cfg.ffmpegPath, cfg.ffprobePath, cfg.pythonPath);
});

ipcMain.handle('config:load', () => loadConfigSync());
ipcMain.handle('config:save', (_e, cfg: PipelineConfig) => saveConfigSync(cfg));

ipcMain.handle('dialog:selectVideos', async () => {
  if (!mainWindow) return [];
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Import Video Broadcast — MaxSubtitle',
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Broadcast & Video Formats',
        extensions: ['mxf', 'mp4', 'mpg', 'mpeg', 'mov', 'mkv', 'avi', 'ts', 'm2ts', 'webm', 'wmv', 'flv', 'm4v', 'wav', 'mp3']
      },
      { name: 'All Files', extensions: ['*'] }
    ]
  });
  return res.canceled ? [] : res.filePaths;
});

ipcMain.handle('dialog:selectOutputDir', async () => {
  if (!mainWindow) return null;
  const res = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih Folder Output — MaxSubtitle',
    properties: ['openDirectory', 'createDirectory']
  });
  return res.canceled ? null : res.filePaths[0];
});

ipcMain.handle('dialog:selectSaveFile', async (_e, defaultName: string, extension: string) => {
  if (!mainWindow) return null;
  const res = await dialog.showSaveDialog(mainWindow, {
    title: 'Simpan Video Burn-In — MaxSubtitle',
    defaultPath: defaultName,
    filters: [{ name: `${extension.toUpperCase()} Broadcast Video`, extensions: [extension] }]
  });
  return res.canceled ? null : res.filePath || null;
});

ipcMain.handle('media:probe', async (_e, filePath: string) => {
  const cfg = loadConfigSync();
  const info = await probeBroadcastMedia(filePath, cfg.ffprobePath);
  info.previewUrl = `maxmedia:///${filePath.replace(/\\/g, '/')}`;
  return info;
});

ipcMain.handle('pipeline:autoTranslate', async (_e, media: MediaFileInfo, config: PipelineConfig) => {
  let tempWav: string | null = null;
  try {
    sendProgress({
      mediaId: media.id,
      stage: 'extracting',
      progressPct: 5,
      message: 'Mengekstrak track audio dialog 16 kHz PCM...'
    });

    tempWav = await extractAudioForAsr(
      media.filePath,
      media.selectedAudioStreamIndex,
      config.normalizeDialogueAudio,
      config.ffmpegPath,
      (pct) =>
        sendProgress({
          mediaId: media.id,
          stage: 'extracting',
          progressPct: Math.round(pct * 0.25),
          message: `Ekstraksi audio dialog (${pct}%)...`
        }),
      media.durationSec
    );

    sendProgress({
      mediaId: media.id,
      stage: 'transcribing',
      progressPct: 28,
      message: `Menjalankan transkripsi presisi tinggi (${config.asrEngine})...`
    });

    const rawCues = await transcribeAudioFile(tempWav, config, (pct, msg) =>
      sendProgress({
        mediaId: media.id,
        stage: 'transcribing',
        progressPct: 28 + Math.round(pct * 0.37),
        message: msg
      })
    );

    sendProgress({
      mediaId: media.id,
      stage: 'translating',
      progressPct: 68,
      message: `Menerjemahkan ${rawCues.length} cue ke bahasa target...`
    });

    const translated = await translateSubtitleCues(rawCues, config, media.fps, (pct, msg) =>
      sendProgress({
        mediaId: media.id,
        stage: 'translating',
        progressPct: 68 + Math.round(pct * 0.30),
        message: msg
      })
    );

    sendProgress({
      mediaId: media.id,
      stage: 'done',
      progressPct: 100,
      message: `Selesai — ${translated.length} cue terverifikasi Broadcast QC.`
    });

    return translated;
  } catch (err: any) {
    sendProgress({
      mediaId: media.id,
      stage: 'error',
      progressPct: 0,
      message: err?.message || 'Terjadi kesalahan pada pipeline.'
    });
    throw err;
  } finally {
    if (tempWav && fs.existsSync(tempWav)) {
      try { fs.unlinkSync(tempWav); } catch {}
    }
  }
});

ipcMain.handle('subtitle:export', async (_e, req: ExportSubtitlesRequest) => {
  fs.mkdirSync(req.outputDir, { recursive: true });
  const stem = req.baseFileName.replace(/\.[^.]+$/, '');
  const exportedFiles: { format: any; filePath: string }[] = [];

  for (const fmt of req.formats) {
    const meta = getFormatMeta(fmt);
    const outPath = path.join(req.outputDir, `${stem}_${req.languageCode}.${meta.ext}`);

    if (fmt === 'srt') {
      fs.writeFileSync(outPath, '\uFEFF' + exportToSrt(req.cues, req.style.bilingualMode), 'utf-8');
    } else if (fmt === 'vtt') {
      fs.writeFileSync(outPath, exportToVtt(req.cues, req.style.bilingualMode), 'utf-8');
    } else if (fmt === 'ass') {
      fs.writeFileSync(outPath, exportToAss(req.cues, req.style, req.videoWidth, req.videoHeight), 'utf-8');
    } else if (fmt === 'ttml') {
      fs.writeFileSync(outPath, exportToTtml(req.cues, req.languageCode, req.style.bilingualMode), 'utf-8');
    } else if (fmt === 'stl') {
      const buf = exportToEbuStlBuffer(req.cues, req.fps, req.style.bilingualMode, stem);
      fs.writeFileSync(outPath, Buffer.from(buf));
    } else if (fmt === 'scc') {
      fs.writeFileSync(outPath, exportToScc(req.cues, req.fps, req.style.bilingualMode), 'utf-8');
    } else if (fmt === 'txt') {
      fs.writeFileSync(outPath, exportToTranscript(req.cues, req.fps, req.style.bilingualMode), 'utf-8');
    }

    exportedFiles.push({ format: fmt, filePath: outPath });
  }

  return { exportedFiles };
});

ipcMain.handle('video:renderBurnIn', async (_e, req: BurnInRenderRequest) => {
  const cfg = loadConfigSync();
  sendProgress({
    mediaId: req.mediaId,
    stage: 'rendering',
    progressPct: 2,
    message: 'Memulai render burn-in broadcast...'
  });

  const result = await renderBurnInVideo(req, cfg.ffmpegPath, 0, (pct) =>
    sendProgress({
      mediaId: req.mediaId,
      stage: 'rendering',
      progressPct: pct,
      message: `Merender video burn-in (${pct}%)...`
    })
  );

  sendProgress({
    mediaId: req.mediaId,
    stage: 'done',
    progressPct: 100,
    message: 'Render video burn-in selesai.'
  });

  return result;
});

ipcMain.handle('shell:openPath', async (_e, targetPath: string) => {
  if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
    shell.showItemInFolder(targetPath);
  } else {
    await shell.openPath(targetPath);
  }
});
