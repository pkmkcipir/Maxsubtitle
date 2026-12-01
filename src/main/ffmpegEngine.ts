import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
  AudioTrackInfo,
  BroadcastCodecPresetId,
  BurnInRenderRequest,
  MediaFileInfo,
  SystemCapabilities
} from '../shared/types';
import { exportToAss } from '../shared/subtitleFormats';

function runCommandCapture(cmd: string, args: string[], timeoutMs = 15000): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const proc = spawn(cmd, args, { windowsHide: true });
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        proc.kill();
        resolve({ code: -1, stdout, stderr: 'Command timed out' });
      }
    }, timeoutMs);

    proc.stdout.on('data', (d) => (stdout += d.toString()));
    proc.stderr.on('data', (d) => (stderr += d.toString()));
    proc.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: -1, stdout, stderr: err.message });
      }
    });
    proc.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ code: code ?? -1, stdout, stderr });
      }
    });
  });
}

/**
 * Resolves FFmpeg/FFprobe binary path, prioritizing binaries bundled inside
 * resources/ffmpeg/ (for zero-setup Windows 11 installs) unless a valid custom
 * path is explicitly configured by the user.
 */
export function resolveFfmpegBinary(
  binaryName: 'ffmpeg' | 'ffprobe',
  configuredPath?: string
): string {
  const trimmed = (configuredPath || '').trim();
  const isDefault =
    !trimmed ||
    trimmed.toLowerCase() === binaryName ||
    trimmed.toLowerCase() === `${binaryName}.exe`;

  if (!isDefault && fs.existsSync(trimmed)) {
    return trimmed;
  }

  const exeName = process.platform === 'win32' ? `${binaryName}.exe` : binaryName;
  const candidates = [
    path.join(process.resourcesPath || '', 'ffmpeg', exeName),
    path.resolve(__dirname, '../../resources/ffmpeg', exeName)
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return trimmed || binaryName;
}

export async function checkSystemCapabilities(
  ffmpegPath = 'ffmpeg',
  ffprobePath = 'ffprobe',
  pythonPath = 'python'
): Promise<SystemCapabilities> {
  const resolvedFfmpeg = resolveFfmpegBinary('ffmpeg', ffmpegPath);
  const resolvedFfprobe = resolveFfmpegBinary('ffprobe', ffprobePath);
  const [ffRes, fpRes, pyRes] = await Promise.all([
    runCommandCapture(resolvedFfmpeg, ['-version'], 5000),
    runCommandCapture(resolvedFfprobe, ['-version'], 5000),
    runCommandCapture(pythonPath, ['-c', 'import faster_whisper; print("OK")'], 8000)
  ]);

  let pythonAvailable = pyRes.code === 0;
  let fasterWhisperAvailable = pyRes.code === 0 && pyRes.stdout.includes('OK');

  if (!pythonAvailable) {
    const pyCheck = await runCommandCapture(pythonPath, ['--version'], 4000);
    pythonAvailable = pyCheck.code === 0;
  }

  const versionMatch = ffRes.stdout.match(/ffmpeg version ([^\s]+)/i);

  return {
    ffmpegAvailable: ffRes.code === 0,
    ffmpegVersion: versionMatch ? versionMatch[1] : 'Not Detected',
    ffprobeAvailable: fpRes.code === 0,
    pythonAvailable,
    fasterWhisperAvailable,
    platform: process.platform
  };
}

function parseRationalFps(raw?: string): number {
  if (!raw || raw === '0/0') return 25;
  const [num, den] = raw.split('/').map(Number);
  if (!num || !den) return 25;
  return Number((num / den).toFixed(3));
}

export async function probeBroadcastMedia(
  filePath: string,
  ffprobePath = 'ffprobe'
): Promise<MediaFileInfo> {
  const resolvedFfprobe = resolveFfmpegBinary('ffprobe', ffprobePath);
  const res = await runCommandCapture(
    resolvedFfprobe,
    ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath],
    20000
  );

  if (res.code !== 0) {
    throw new Error(`FFprobe gagal membaca media: ${res.stderr || 'Pastikan FFprobe terinstal di PATH.'}`);
  }

  const data = JSON.parse(res.stdout);
  const streams: any[] = data.streams || [];
  const format = data.format || {};

  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStreams = streams.filter((s) => s.codec_type === 'audio');

  const audioTracks: AudioTrackInfo[] = audioStreams.map((s, i) => ({
    index: i,
    streamIndex: s.index,
    codec: (s.codec_name || 'pcm').toUpperCase(),
    channels: s.channels || 2,
    channelLayout: s.channel_layout || `${s.channels || 2}ch`,
    sampleRate: parseInt(s.sample_rate || '48000', 10),
    language: s.tags?.language || undefined,
    title: s.tags?.title || s.tags?.handler_name || `Audio Track ${i + 1}`
  }));

  const fpsRaw = videoStream?.r_frame_rate || videoStream?.avg_frame_rate || '25/1';
  const fps = parseRationalFps(fpsRaw);
  const fieldOrder: string = videoStream?.field_order || 'progressive';
  const scanType: MediaFileInfo['scanType'] =
    fieldOrder === 'progressive'
      ? 'Progressive'
      : ['tt', 'bb', 'tb', 'bt'].includes(fieldOrder)
      ? 'Interlaced'
      : 'Unknown';

  const startTimecode =
    videoStream?.tags?.timecode ||
    format?.tags?.timecode ||
    streams.find((s) => s.codec_tag_string === 'tmcd')?.tags?.timecode ||
    '00:00:00:00';

  const stats = fs.existsSync(filePath) ? fs.statSync(filePath) : { size: 0 };
  const ext = path.extname(filePath).replace('.', '').toUpperCase();
  const durationSec = parseFloat(format.duration || videoStream?.duration || '0') || 0;
  const bitrateMbps = format.bit_rate ? Number((parseInt(format.bit_rate, 10) / 1_000_000).toFixed(2)) : 0;

  return {
    id: `media-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    filePath,
    fileName: path.basename(filePath),
    extension: ext,
    fileSizeBytes: stats.size,
    container: (format.format_name || ext).split(',')[0].toUpperCase(),
    durationSec,
    videoCodec: (videoStream?.codec_name || 'N/A').toUpperCase(),
    width: videoStream?.width || 1920,
    height: videoStream?.height || 1080,
    fps,
    fpsRaw,
    scanType,
    colorSpace: (videoStream?.color_space || 'bt709').toUpperCase(),
    bitrateMbps,
    startTimecode,
    audioTracks,
    selectedAudioStreamIndex: audioTracks[0]?.streamIndex ?? 0,
    status: 'idle',
    progressPct: 0,
    cues: []
  };
}

/**
 * Extracts selected audio stream from any broadcast format (MXF/MOV/MPG/MP4/MKV)
 * to 16 kHz mono PCM WAV for maximum ASR accuracy.
 */
export function extractAudioForAsr(
  inputPath: string,
  audioStreamIndex: number,
  normalizeDialogue: boolean,
  ffmpegPath = 'ffmpeg',
  onProgress?: (pct: number) => void,
  durationSec = 0
): Promise<string> {
  return new Promise((resolve, reject) => {
    const outWav = path.join(os.tmpdir(), `maxsub_audio_${Date.now()}.wav`);
    const args = [
      '-y',
      '-i',
      inputPath,
      '-map',
      `0:${audioStreamIndex}`,
      '-vn',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le'
    ];

    if (normalizeDialogue) {
      args.push('-af', 'highpass=f=80,lowpass=f=7800,loudnorm=I=-16:TP=-1.5:LRA=11');
    }

    args.push(outWav);

    const resolvedFfmpeg = resolveFfmpegBinary('ffmpeg', ffmpegPath);
    const proc = spawn(resolvedFfmpeg, args, { windowsHide: true });
    let errBuf = '';

    proc.stderr.on('data', (chunk) => {
      const str = chunk.toString();
      errBuf += str;
      if (onProgress && durationSec > 0) {
        const m = str.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (m) {
          const cur = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
          onProgress(Math.min(99, Math.round((cur / durationSec) * 100)));
        }
      }
    });

    proc.on('error', (err) => reject(new Error(`FFmpeg gagal dijalankan: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outWav)) {
        resolve(outWav);
      } else {
        reject(new Error(`Ekstraksi audio gagal (kode ${code}): ${errBuf.slice(-400)}`));
      }
    });
  });
}

export interface CloudAudioChunk {
  filePath: string;
  offsetSec: number;
  durationSec: number;
  mimeType: string;
  tempDir: string;
}

function runFfmpegEncode(ffmpegPath: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let errBuf = '';
    proc.stderr.on('data', (chunk) => {
      errBuf += chunk.toString();
    });
    proc.on('error', (err) => reject(new Error(`FFmpeg gagal dijalankan: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Kompresi audio FFmpeg gagal (kode ${code}): ${errBuf.slice(-400)}`));
    });
  });
}

/**
 * Compresses 16 kHz PCM WAV to compact mono 48 kbps MP3 (or AAC fallback) and
 * automatically splits into sequential chunks under maxChunkBytes (default 20 MB)
 * so Groq/OpenAI Whisper API never triggers HTTP 413 Request Entity Too Large.
 */
export async function prepareCloudWhisperChunks(
  wavPath: string,
  ffmpegPath = 'ffmpeg',
  maxChunkBytes = 20 * 1024 * 1024,
  chunkDurationSec = 1200
): Promise<CloudAudioChunk[]> {
  const resolvedFfmpeg = resolveFfmpegBinary('ffmpeg', ffmpegPath);
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxsub_cloud_asr_'));
  const wavStat = fs.statSync(wavPath);
  // 16 kHz * 16-bit mono PCM = 32,000 bytes/sec (minus 44-byte WAV header)
  const totalDurationSec = Math.max(1, (wavStat.size - 44) / 32000);

  const encodeSegment = async (
    outBase: string,
    offsetSec?: number,
    durationSec?: number
  ): Promise<{ filePath: string; mimeType: string }> => {
    const mp3Path = `${outBase}.mp3`;
    const baseArgs = ['-y'];
    if (offsetSec !== undefined && durationSec !== undefined) {
      baseArgs.push('-ss', offsetSec.toFixed(3), '-t', durationSec.toFixed(3));
    }
    baseArgs.push('-i', wavPath, '-vn', '-ac', '1', '-ar', '16000');

    try {
      await runFfmpegEncode(resolvedFfmpeg, [...baseArgs, '-c:a', 'libmp3lame', '-b:a', '48k', mp3Path]);
      if (fs.existsSync(mp3Path) && fs.statSync(mp3Path).size > 0) {
        return { filePath: mp3Path, mimeType: 'audio/mpeg' };
      }
    } catch {
      // Fallback to AAC/M4A if libmp3lame is unavailable in user's FFmpeg build
    }

    const m4aPath = `${outBase}.m4a`;
    await runFfmpegEncode(resolvedFfmpeg, [...baseArgs, '-c:a', 'aac', '-b:a', '48k', m4aPath]);
    return { filePath: m4aPath, mimeType: 'audio/mp4' };
  };

  try {
    // Fast path: compress full audio into a single compact file (~0.36 MB/min -> up to ~55 min under 20 MB)
    const single = await encodeSegment(path.join(tempDir, 'chunk_000'));
    const singleSize = fs.statSync(single.filePath).size;

    if (singleSize <= maxChunkBytes) {
      return [
        {
          filePath: single.filePath,
          offsetSec: 0,
          durationSec: totalDurationSec,
          mimeType: single.mimeType,
          tempDir
        }
      ];
    }

    // Remove oversized single file and split into safe fixed-duration chunks (~7.2 MB per 20-min chunk)
    try { fs.unlinkSync(single.filePath); } catch {}

    const chunks: CloudAudioChunk[] = [];
    let offset = 0;
    let idx = 0;
    while (offset < totalDurationSec - 0.1) {
      const segDur = Math.min(chunkDurationSec, totalDurationSec - offset);
      const outBase = path.join(tempDir, `chunk_${String(idx).padStart(3, '0')}`);
      const encoded = await encodeSegment(outBase, offset, segDur);
      chunks.push({
        filePath: encoded.filePath,
        offsetSec: offset,
        durationSec: segDur,
        mimeType: encoded.mimeType,
        tempDir
      });
      offset += segDur;
      idx += 1;
    }

    return chunks;
  } catch (err) {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    throw err;
  }
}

/**
 * Escapes file paths for FFmpeg libass filter on both Windows (C:\...) and POSIX.
 */
export function escapeAssFilterPath(filePath: string): string {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

/**
 * Builds FFmpeg encoding flags tailored to broadcast delivery standards.
 */
export function buildBroadcastCodecArgs(presetId: BroadcastCodecPresetId): string[] {
  switch (presetId) {
    case 'mxf-xdcam-hd422':
      return [
        '-c:v', 'mpeg2video',
        '-pix_fmt', 'yuv422p',
        '-b:v', '50M',
        '-minrate', '50M',
        '-maxrate', '50M',
        '-bufsize', '17825792',
        '-g', '12',
        '-bf', '2',
        '-flags', '+ildct+ilme',
        '-c:a', 'pcm_s24le',
        '-ar', '48000',
        '-f', 'mxf'
      ];
    case 'mov-prores-422hq':
      return [
        '-c:v', 'prores_ks',
        '-profile:v', '3',
        '-vendor', 'apl0',
        '-pix_fmt', 'yuv422p10le',
        '-c:a', 'pcm_s24le',
        '-ar', '48000'
      ];
    case 'mov-prores-422':
      return [
        '-c:v', 'prores_ks',
        '-profile:v', '2',
        '-vendor', 'apl0',
        '-pix_fmt', 'yuv422p10le',
        '-c:a', 'pcm_s16le',
        '-ar', '48000'
      ];
    case 'mp4-hevc-10bit':
      return [
        '-c:v', 'libx265',
        '-preset', 'medium',
        '-crf', '18',
        '-pix_fmt', 'yuv420p10le',
        '-tag:v', 'hvc1',
        '-c:a', 'aac',
        '-b:a', '320k',
        '-ar', '48000',
        '-movflags', '+faststart'
      ];
    case 'mpg-mpeg2-ps':
      return [
        '-c:v', 'mpeg2video',
        '-b:v', '25M',
        '-maxrate', '25M',
        '-bufsize', '10M',
        '-pix_fmt', 'yuv420p',
        '-c:a', 'mp2',
        '-b:a', '384k',
        '-ar', '48000'
      ];
    case 'mp4-h264-master':
    default:
      return [
        '-c:v', 'libx264',
        '-profile:v', 'high',
        '-level', '4.2',
        '-preset', 'medium',
        '-crf', '16',
        '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709',
        '-color_trc', 'bt709',
        '-colorspace', 'bt709',
        '-c:a', 'aac',
        '-b:a', '320k',
        '-ar', '48000',
        '-movflags', '+faststart'
      ];
  }
}

/**
 * Burns styled ASS subtitles directly into the output broadcast video file.
 */
export function renderBurnInVideo(
  req: BurnInRenderRequest,
  ffmpegPath = 'ffmpeg',
  durationSec = 0,
  onProgress?: (pct: number) => void
): Promise<{ outputPath: string }> {
  return new Promise((resolve, reject) => {
    const tempAss = path.join(os.tmpdir(), `maxsub_burnin_${Date.now()}.ass`);
    const assContent = exportToAss(req.cues, req.style, req.videoWidth, req.videoHeight);
    fs.writeFileSync(tempAss, assContent, 'utf-8');

    const filterArg = `ass='${escapeAssFilterPath(tempAss)}'`;
    const codecArgs = buildBroadcastCodecArgs(req.codecPresetId);

    const args = [
      '-y',
      '-i',
      req.inputPath,
      '-vf',
      filterArg,
      ...codecArgs,
      req.outputPath
    ];

    const resolvedFfmpeg = resolveFfmpegBinary('ffmpeg', ffmpegPath);
    const proc = spawn(resolvedFfmpeg, args, { windowsHide: true });
    let errBuf = '';

    proc.stderr.on('data', (chunk) => {
      const str = chunk.toString();
      errBuf += str;
      if (onProgress && durationSec > 0) {
        const m = str.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (m) {
          const cur = parseInt(m[1], 10) * 3600 + parseInt(m[2], 10) * 60 + parseFloat(m[3]);
          onProgress(Math.min(99, Math.round((cur / durationSec) * 100)));
        }
      }
    });

    proc.on('error', (err) => {
      try { fs.unlinkSync(tempAss); } catch {}
      reject(new Error(`FFmpeg burn-in gagal dijalankan: ${err.message}`));
    });

    proc.on('close', (code) => {
      try { fs.unlinkSync(tempAss); } catch {}
      if (code === 0 && fs.existsSync(req.outputPath)) {
        resolve({ outputPath: req.outputPath });
      } else {
        reject(new Error(`Render burn-in gagal (kode ${code}): ${errBuf.slice(-500)}`));
      }
    });
  });
}
