import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { GlossaryEntry, PipelineConfig, SubtitleCue } from '../shared/types';
import { BROADCAST_QC_PRESETS, autoFixCuesForBroadcast, clampToMaxLines, secondsToSmpte } from '../shared/broadcastQc';
import { SUPPORTED_LANGUAGES, getLanguageName } from '../shared/languages';
import { prepareCloudWhisperChunks } from './ffmpegEngine';

interface RawSegment {
  start: number;
  end: number;
  text: string;
}

/**
 * Resolves the bundled faster-whisper Python worker path in both dev and packaged Electron apps.
 */
function getPythonWorkerPath(): string {
  const packaged = path.join(process.resourcesPath || '', 'python', 'asr_worker.py');
  if (fs.existsSync(packaged)) return packaged;
  return path.resolve(__dirname, '../../resources/python/asr_worker.py');
}

/**
 * Stage 1: High-Accuracy Speech-to-Text (ASR)
 */
export async function transcribeAudioFile(
  wavPath: string,
  config: PipelineConfig,
  onProgress?: (pct: number, msg: string) => void
): Promise<SubtitleCue[]> {
  let segments: RawSegment[] = [];

  if (config.asrEngine === 'faster-whisper-local') {
    segments = await runLocalFasterWhisper(wavPath, config, onProgress);
  } else if (config.asrEngine === 'openai-whisper') {
    segments = await runCloudWhisperApi(
      wavPath,
      `${(config.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/audio/transcriptions`,
      config.openaiApiKey,
      'whisper-1',
      config.sourceLanguage,
      config.ffmpegPath || 'ffmpeg',
      onProgress
    );
  } else if (config.asrEngine === 'groq-whisper') {
    segments = await runCloudWhisperApi(
      wavPath,
      'https://api.groq.com/openai/v1/audio/transcriptions',
      config.groqApiKey,
      'whisper-large-v3',
      config.sourceLanguage,
      config.ffmpegPath || 'ffmpeg',
      onProgress
    );
  }

  return segments.map((seg, i) => ({
    id: `cue-${i + 1}-${Date.now()}`,
    index: i + 1,
    startSec: Number(seg.start.toFixed(3)),
    endSec: Number(seg.end.toFixed(3)),
    originalText: seg.text.trim(),
    translatedText: seg.text.trim()
  }));
}

function runLocalFasterWhisper(
  wavPath: string,
  config: PipelineConfig,
  onProgress?: (pct: number, msg: string) => void
): Promise<RawSegment[]> {
  return new Promise((resolve, reject) => {
    const workerScript = getPythonWorkerPath();
    if (!fs.existsSync(workerScript)) {
      reject(new Error(`Worker Python ASR tidak ditemukan di ${workerScript}`));
      return;
    }

    const args = [
      workerScript,
      '--audio', wavPath,
      '--model', config.whisperModel || 'large-v3-turbo',
      '--device', config.whisperDevice || 'auto'
    ];
    if (config.sourceLanguage && config.sourceLanguage !== 'auto') {
      args.push('--language', config.sourceLanguage);
    }

    const proc = spawn(config.pythonPath || 'python', args, { windowsHide: true });
    let stdoutBuf = '';
    let stderrBuf = '';
    let finalSegments: RawSegment[] = [];

    proc.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString();
      const lines = stdoutBuf.split('\n');
      stdoutBuf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'progress' && onProgress) {
            onProgress(msg.pct ?? 0, msg.message || 'Memproses transkripsi lokal...');
          } else if (msg.type === 'result' && Array.isArray(msg.segments)) {
            finalSegments = msg.segments;
          } else if (msg.type === 'error') {
            stderrBuf += msg.message + '\n';
          }
        } catch {
          // Ignore non-JSON log lines
        }
      }
    });

    proc.stderr.on('data', (d) => (stderrBuf += d.toString()));
    proc.on('error', (err) => reject(new Error(`Gagal menjalankan Python faster-whisper: ${err.message}`)));
    proc.on('close', (code) => {
      if (code === 0 && finalSegments.length > 0) {
        resolve(finalSegments);
      } else {
        reject(
          new Error(
            `Transkripsi lokal gagal (kode ${code}). Pastikan faster-whisper terinstal (pip install faster-whisper). Detail: ${stderrBuf.slice(-400)}`
          )
        );
      }
    });
  });
}

interface WhisperWord {
  word: string;
  start: number;
  end: number;
}

const MUSIC_TAG_REGEX =
  /^(?:[\[(\{♪♫\s]*(?:music|musik|instrumental|song|singing|melody|bgm|backsound|upbeat music|soft music|dramatic music|background music|music playing|musik bermain|musik latar|lagu|bernyanyi|intro music|outro music|applause and music|musik penutup|musik pembuka)[\])\}♪♫.\s]*|[♪♫\s]+)$/i;

const HALLUCINATION_REGEX =
  /^(?:thank you(?: for watching)?|thanks for watching|please subscribe|subscribe to (?:my|our) channel|like and subscribe|subtitles? by .*|translated by .*|terima kasih (?:telah|sudah) menonton|jangan lupa subscribe.*|mbc 뉴스.*|amara\.org.*|\.\.\.)[!.,\s]*$/i;

function normalizeMusicOrFilterHallucination(text: string, noSpeechProb?: number): string | null {
  const cleaned = (text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  if (MUSIC_TAG_REGEX.test(cleaned)) return '♪';
  if (typeof noSpeechProb === 'number' && noSpeechProb >= 0.65 && cleaned.length < 40) {
    return null;
  }
  if (HALLUCINATION_REGEX.test(cleaned)) {
    return null;
  }
  return cleaned;
}

/**
 * Groups word-level timestamps from Cloud Whisper into broadcast cues that start and end
 * at the exact spoken audio word boundaries (splitting cleanly on pauses > 0.45s).
 */
function splitCloudWordsForBroadcast(
  words: WhisperWord[],
  offsetSec: number,
  maxChars = 76,
  maxDuration = 5.5,
  pauseGap = 0.45
): RawSegment[] {
  const cues: RawSegment[] = [];
  let buf: WhisperWord[] = [];

  const flush = () => {
    if (buf.length === 0) return;
    const rawText = buf
      .map((w) => w.word)
      .join(' ')
      .replace(/\s+([.,!?;:])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    const normalized = normalizeMusicOrFilterHallucination(rawText);
    if (normalized) {
      const start = Math.max(0, Number(buf[0].start) + offsetSec);
      const end = Math.max(start + 0.25, Number(buf[buf.length - 1].end) + offsetSec);
      cues.push({ start, end, text: normalized });
    }
    buf = [];
  };

  for (const w of words) {
    const token = String(w.word || '').trim();
    if (!token) continue;
    const start = Number(w.start ?? 0);
    const end = Number(w.end ?? start);
    if (buf.length > 0) {
      const curText = buf.map((x) => x.word).join(' ').trim();
      const gap = start - Number(buf[buf.length - 1].end ?? 0);
      const dur = end - Number(buf[0].start ?? 0);
      const endsSentence = /[.!?。？！]$/.test(curText);
      if (
        curText.length + 1 + token.length > maxChars ||
        dur > maxDuration ||
        gap > pauseGap ||
        (endsSentence && curText.length >= 20)
      ) {
        flush();
      }
    }
    buf.push({ word: token, start, end });
  }
  flush();
  return cues;
}

async function runCloudWhisperApi(
  wavPath: string,
  endpoint: string,
  apiKey: string,
  model: string,
  sourceLanguage: string,
  ffmpegPath = 'ffmpeg',
  onProgress?: (pct: number, msg: string) => void
): Promise<RawSegment[]> {
  if (!apiKey) {
    throw new Error(`API Key belum diisi untuk engine transkripsi (${model}). Buka menu Pengaturan untuk mengisi API Key.`);
  }

  onProgress?.(10, 'Mengompresi audio & memeriksa ukuran untuk Whisper API (<20 MB)...');
  const chunks = await prepareCloudWhisperChunks(wavPath, ffmpegPath);
  const tempDir = chunks[0]?.tempDir;

  try {
    const allSegments: RawSegment[] = [];
    let previousTailPrompt = '';

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      const pctBase = 15 + Math.round((i / chunks.length) * 75);
      const sizeMb = (fs.statSync(chunk.filePath).size / (1024 * 1024)).toFixed(2);
      const label =
        chunks.length > 1
          ? `Mengunggah segmen ${i + 1}/${chunks.length} (${sizeMb} MB) ke ${model}...`
          : `Mengunggah audio terkompresi (${sizeMb} MB) ke ${model}...`;
      onProgress?.(pctBase, label);

      const fileBuffer = fs.readFileSync(chunk.filePath);
      const blob = new Blob([new Uint8Array(fileBuffer)], { type: chunk.mimeType });
      const form = new FormData();
      form.append('file', blob, path.basename(chunk.filePath));
      form.append('model', model);
      form.append('response_format', 'verbose_json');
      form.append('timestamp_granularities[]', 'word');
      form.append('timestamp_granularities[]', 'segment');
      if (sourceLanguage && sourceLanguage !== 'auto') {
        form.append('language', sourceLanguage.split('-')[0]);
      }
      if (previousTailPrompt) {
        form.append('prompt', previousTailPrompt);
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Whisper API error (${res.status}): ${errText.slice(0, 300)}`);
      }

      const json: any = await res.json();
      let chunkSegments: RawSegment[] = [];

      // Prefer exact word-level timestamps so subtitle in/out locks tightly to spoken audio
      if (Array.isArray(json.words) && json.words.length > 0) {
        chunkSegments = splitCloudWordsForBroadcast(json.words, chunk.offsetSec);
      } else if (Array.isArray(json.segments) && json.segments.length > 0) {
        for (const s of json.segments) {
          const normalized = normalizeMusicOrFilterHallucination(
            String(s.text ?? ''),
            typeof s.no_speech_prob === 'number' ? s.no_speech_prob : undefined
          );
          if (!normalized) continue;
          chunkSegments.push({
            start: Number(s.start ?? 0) + chunk.offsetSec,
            end: Number(s.end ?? 0) + chunk.offsetSec,
            text: normalized
          });
        }
      } else if (json.text) {
        const normalized = normalizeMusicOrFilterHallucination(String(json.text));
        if (normalized) {
          chunkSegments.push({
            start: chunk.offsetSec,
            end: chunk.offsetSec + Math.min(5, chunk.durationSec),
            text: normalized
          });
        }
      }

      // Preserve any explicit music segments from json.segments that word-level output may omit
      if (Array.isArray(json.segments) && chunkSegments.length > 0) {
        for (const s of json.segments) {
          const rawTxt = String(s.text ?? '').trim();
          if (MUSIC_TAG_REGEX.test(rawTxt)) {
            const mStart = Number(s.start ?? 0) + chunk.offsetSec;
            const mEnd = Number(s.end ?? mStart + 2) + chunk.offsetSec;
            const overlaps = chunkSegments.some((c) => c.start < mEnd && c.end > mStart);
            if (!overlaps) {
              chunkSegments.push({ start: mStart, end: mEnd, text: '♪' });
            }
          }
        }
        chunkSegments.sort((a, b) => a.start - b.start);
      }

      allSegments.push(...chunkSegments);

      const spokenOnly = chunkSegments.filter((s) => s.text !== '♪');
      if (spokenOnly.length > 0) {
        previousTailPrompt = spokenOnly
          .slice(-2)
          .map((s) => s.text)
          .join(' ')
          .slice(-180);
      }
    }

    onProgress?.(95, `Transkripsi selesai (${allSegments.length} segmen dari ${chunks.length} bagian audio).`);
    return allSegments;
  } finally {
    if (tempDir && fs.existsSync(tempDir)) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }
}

/**
 * Lightweight high-confidence language check so cues that are ALREADY purely in the
 * target language (e.g., Indonesian dialogue inside a bilingual EN+ID video when
 * target is Indonesian) are NOT translated (left blank in translatedText).
 */
const STOPWORDS_BY_LANG: Record<string, Set<string>> = {
  id: new Set([
    'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'tidak',
    'adalah', 'pada', 'juga', 'akan', 'ada', 'kita', 'kami', 'saya', 'aku', 'anda',
    'kamu', 'mereka', 'dia', 'beliau', 'bisa', 'sudah', 'telah', 'dalam', 'sebagai',
    'atau', 'karena', 'tetapi', 'tapi', 'namun', 'lebih', 'sangat', 'harus', 'dapat',
    'masih', 'hanya', 'cuma', 'semua', 'jadi', 'kalau', 'jika', 'bila', 'saat',
    'ketika', 'seperti', 'selamat', 'terima', 'kasih', 'pemirsa', 'hari', 'malam',
    'pagi', 'siang', 'sore', 'sekarang', 'lagi', 'belum', 'banyak', 'oleh', 'tentang',
    'antara', 'bahwa', 'hingga', 'sampai', 'melalui', 'menjadi', 'membuat', 'melakukan',
    'halo', 'baik', 'iya', 'ya', 'nggak', 'gak', 'enggak', 'bukan', 'sini', 'situ',
    'sana', 'apa', 'siapa', 'bagaimana', 'kenapa', 'mengapa', 'berapa', 'kapan',
    'dimana', 'mana', 'sekali', 'banget', 'terus', 'lalu', 'kemudian', 'memang',
    'mungkin', 'pasti', 'benar', 'betul', 'salah', 'baru', 'lama', 'besar', 'kecil',
    'orang', 'waktu', 'tahun', 'bulan', 'minggu', 'acara', 'berita', 'indonesia'
  ]),
  en: new Set([
    'the', 'and', 'is', 'are', 'was', 'were', 'to', 'of', 'in', 'that', 'it',
    'for', 'on', 'with', 'as', 'this', 'but', 'from', 'by', 'they', 'we',
    'you', 'have', 'has', 'had', 'not', 'what', 'when', 'where', 'which',
    'their', 'there', 'about', 'would', 'could', 'should', 'will', 'can',
    'been', 'being', 'into', 'than', 'then', 'them', 'these', 'those', 'our',
    'your', 'here', 'welcome', 'today', 'tonight', 'thank', 'thanks', 'very',
    'just', 'also', 'because', 'through', 'between', 'after', 'before', 'hello',
    'good', 'morning', 'evening', 'everyone', 'people', 'really', 'know', 'think'
  ]),
  ms: new Set([
    'yang', 'dan', 'di', 'ke', 'dari', 'ini', 'itu', 'untuk', 'dengan', 'tidak',
    'adalah', 'pada', 'juga', 'akan', 'ada', 'kita', 'kami', 'saya', 'anda',
    'mereka', 'boleh', 'sudah', 'telah', 'dalam', 'sebagai', 'atau', 'kerana',
    'tetapi', 'namun', 'lebih', 'sangat', 'mesti', 'dapat', 'masih', 'hanya'
  ])
};

function isMusicCueText(text: string): boolean {
  return MUSIC_TAG_REGEX.test((text || '').trim());
}

function isAlreadyTargetLanguage(text: string, targetLanguageCode: string): boolean {
  const cleaned = (text || '').trim();
  if (!cleaned) return true;
  if (isMusicCueText(cleaned)) return false;

  // Pure numbers / punctuation do not need translation
  if (/^[\d\s.,!?;:'"()\-–—\[\]%]+$/.test(cleaned)) {
    return true;
  }

  const baseLang = (targetLanguageCode || '').toLowerCase().split('-')[0];

  // Script-based detection for non-Latin languages
  if (baseLang === 'ja' && /[\u3040-\u30ff]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;
  if (baseLang === 'ko' && /[\uac00-\ud7af]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;
  if (baseLang === 'zh' && /[\u4e00-\u9fff]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;
  if (baseLang === 'ar' && /[\u0600-\u06ff]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;
  if (baseLang === 'th' && /[\u0e00-\u0e7f]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;
  if (baseLang === 'ru' && /[\u0400-\u04ff]/.test(cleaned) && !/[A-Za-z]{4,}/.test(cleaned)) return true;

  const targetWords = STOPWORDS_BY_LANG[baseLang];
  if (!targetWords) return false;

  const tokens = cleaned
    .toLowerCase()
    .replace(/[^a-z\u00c0-\u024f\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  if (tokens.length === 0) return false;

  let targetHits = 0;
  let otherLangHits = 0;

  for (const tok of tokens) {
    if (targetWords.has(tok)) targetHits++;
    for (const [langKey, wordSet] of Object.entries(STOPWORDS_BY_LANG)) {
      if (langKey === baseLang) continue;
      if ((baseLang === 'id' && langKey === 'ms') || (baseLang === 'ms' && langKey === 'id')) continue;
      if (wordSet.has(tok) && !targetWords.has(tok)) {
        otherLangHits++;
      }
    }
  }

  if (otherLangHits > 0) return false;
  const ratio = targetHits / tokens.length;
  return (targetHits >= 2 && ratio >= 0.2) || (tokens.length <= 5 && targetHits >= 1 && ratio >= 0.25);
}

/**
 * Builds the broadcast-grade system prompt for LLM translation engines (GPT-4o / Gemini / Ollama).
 */
function buildBroadcastTranslationPrompt(
  targetLanguageCode: string,
  formality: PipelineConfig['translationFormality'],
  maxCpl: number,
  glossary: GlossaryEntry[]
): string {
  const langName = getLanguageName(targetLanguageCode);
  const formalityDesc =
    formality === 'formal-broadcast'
      ? 'Formal, jernih, dan baku standar berita/dokumenter televisi (broadcast journalism).'
      : formality === 'concise'
      ? 'Ringkas, padat, dan cepat dibaca (optimal untuk dialog cepat dan batas CPS ketat).'
      : 'Natural, idiomatis, dan akurat sesuai konteks dialog siaran.';

  const glossaryBlock =
    glossary.length > 0
      ? `\nGLOSARIUM WAJIB (gunakan terjemahan persis berikut):\n${glossary
          .map((g) => `- "${g.sourceTerm}" => "${g.targetTerm}"${g.notes ? ` (${g.notes})` : ''}`)
          .join('\n')}\n`
      : '';

  return `Anda adalah penerjemah subtitle siaran televisi profesional (Broadcast Subtitler).
Tugas: Terjemahkan setiap segmen subtitle ke bahasa target: ${langName}.
Gaya bahasa: ${formalityDesc}
Aturan KETAT broadcast (WAJIB DIPATUHI):
1. SINKRONISASI TIMECODE 1-KE-1: Setiap cue memiliki timecode (start, end, duration_sec) dan batas karakter (max_chars). JANGAN PERNAH memindahkan, menggeser, menggabungkan, atau menghapus isi kalimat antar ID cue. Terjemahan pada setiap ID harus persis sesuai ucapan pada timecode tersebut.
2. MAKSIMAL 2 BARIS (HARD LIMIT): Setiap hasil terjemahan WAJIB maksimal 2 baris saja (tidak boleh lebih dari 2 baris, maksimal ${maxCpl} karakter per baris, total maksimal ${maxCpl * 2} karakter). Sesuaikan kepadatan kalimat dengan max_chars agar pas dengan durasi timecode.
3. AUDIO SUDAH BERBAHASA TARGET (TIDAK PERLU DITERJEMAHKAN):
   - Jika sebuah cue SUDAH sepenuhnya berbahasa ${langName} (misalnya dialog bahasa Indonesia saat bahasa target adalah Bahasa Indonesia), JANGAN diterjemahkan dan kembalikan string kosong "" pada field "text" ({"id": "...", "text": ""}).
   - Jika dalam satu cue ada campuran bahasa asing dan ${langName}, terjemahkan HANYA bagian bahasa asingnya ke ${langName} sehingga kalimat tetap utuh dan alami.
4. MUSIK / INSTRUMENTAL: Jika cue hanya berupa musik, nyanyian tanpa dialog penting, atau tag musik ([Music], (Musik), ♪), kembalikan HANYA simbol "♪" tanpa kata-kata tambahan.
5. Jumlah item output HARUS sama persis dengan jumlah input dan menggunakan ID yang sama persis.
6. Kembalikan HANYA objek JSON valid dengan format: {"translations": [{"id": "cue-id", "text": "hasil terjemahan atau kosong jika sudah bahasa target"}]}.${glossaryBlock}`;
}

/**
 * Stage 2: High-Accuracy Context-Aware Broadcast Translation
 */
export async function translateSubtitleCues(
  cues: SubtitleCue[],
  config: PipelineConfig,
  fps = 25,
  onProgress?: (pct: number, msg: string) => void
): Promise<SubtitleCue[]> {
  if (cues.length === 0 || config.translationEngine === 'passthrough') {
    return cues;
  }

  const rules = BROADCAST_QC_PRESETS[config.qcPresetId] || BROADCAST_QC_PRESETS['ebu-r37'];
  const hardMaxLines = Math.min(2, Math.max(1, rules.maxLines || 2));
  const batchSize = Math.max(5, Math.min(40, config.contextWindowSize || 20));
  const translatedMap = new Map<string, string>();

  // Pre-classify music cues ('♪') and cues already purely in target language (skip -> '')
  const cuesNeedingTranslation: SubtitleCue[] = [];
  let skippedTargetCount = 0;
  for (const cue of cues) {
    if (isMusicCueText(cue.originalText)) {
      translatedMap.set(cue.id, '♪');
    } else if (isAlreadyTargetLanguage(cue.originalText, config.targetLanguage)) {
      translatedMap.set(cue.id, '');
      skippedTargetCount++;
    } else {
      cuesNeedingTranslation.push(cue);
    }
  }

  const totalBatches = Math.ceil(cuesNeedingTranslation.length / batchSize);

  for (let b = 0; b < totalBatches; b++) {
    const startIdx = b * batchSize;
    const batch = cuesNeedingTranslation.slice(startIdx, startIdx + batchSize);
    const firstCueIdx = cues.findIndex((c) => c.id === batch[0].id);
    const prevContext = firstCueIdx > 0 ? cues.slice(Math.max(0, firstCueIdx - 3), firstCueIdx) : [];

    onProgress?.(
      Math.round((b / Math.max(1, totalBatches)) * 95),
      `Menerjemahkan batch ${b + 1}/${totalBatches} (${config.translationEngine})${
        skippedTargetCount > 0 ? ` — ${skippedTargetCount} cue sudah bahasa target dilewati` : ''
      }...`
    );

    let batchResult: Record<string, string> = {};

    if (config.translationEngine === 'deepl') {
      batchResult = await translateBatchDeepL(batch, config);
    } else if (config.translationEngine === 'openai-gpt4o') {
      batchResult = await translateBatchOpenAI(batch, prevContext, config, rules.maxCpl, rules.maxCps, fps);
    } else if (config.translationEngine === 'gemini-pro') {
      batchResult = await translateBatchGemini(batch, prevContext, config, rules.maxCpl, rules.maxCps, fps);
    } else if (config.translationEngine === 'ollama-local') {
      batchResult = await translateBatchOllama(batch, prevContext, config, rules.maxCpl, rules.maxCps, fps);
    }

    for (const cue of batch) {
      if (Object.prototype.hasOwnProperty.call(batchResult, cue.id)) {
        const val = (batchResult[cue.id] || '').trim();
        translatedMap.set(cue.id, isMusicCueText(val) ? '♪' : val);
      } else {
        translatedMap.set(cue.id, (cue.originalText || '').trim());
      }
    }
  }

  const updated = cues.map((c) => ({
    ...c,
    translatedText: translatedMap.has(c.id) ? (translatedMap.get(c.id) as string) : c.translatedText
  }));

  onProgress?.(100, 'Menerapkan sinkronisasi timecode dialog & batas maksimal 2 baris...');
  const qcFixed = autoFixCuesForBroadcast(updated, { ...rules, maxLines: hardMaxLines }, fps);
  return qcFixed.map((c) => {
    const t = (c.translatedText || '').trim();
    if (!t || t === '♪') return { ...c, translatedText: t };
    return {
      ...c,
      translatedText: clampToMaxLines(t, rules.maxCpl, hardMaxLines)
    };
  });
}

function buildTimedBatchPayload(
  batch: SubtitleCue[],
  prevContext: SubtitleCue[],
  maxCpl: number,
  maxCps: number,
  fps: number
) {
  return {
    previous_context: prevContext.map((c) => c.originalText),
    cues_to_translate: batch.map((c) => {
      const durationSec = Number(Math.max(0.4, c.endSec - c.startSec).toFixed(2));
      const maxChars = Math.min(maxCpl * 2, Math.max(20, Math.floor(durationSec * maxCps)));
      return {
        id: c.id,
        start: secondsToSmpte(c.startSec, fps),
        end: secondsToSmpte(c.endSec, fps),
        duration_sec: durationSec,
        max_chars: maxChars,
        text: c.originalText
      };
    })
  };
}

async function translateBatchDeepL(
  batch: SubtitleCue[],
  config: PipelineConfig
): Promise<Record<string, string>> {
  if (!config.deeplApiKey) {
    throw new Error('DeepL API Key belum diisi. Silakan lengkapi di Pengaturan.');
  }

  const langObj = SUPPORTED_LANGUAGES.find((l) => l.code === config.targetLanguage);
  const targetLang = langObj?.deeplTarget || config.targetLanguage.toUpperCase();
  const targetBase = config.targetLanguage.toLowerCase().split('-')[0];
  const baseUrl = config.deeplUseFreeEndpoint
    ? 'https://api-free.deepl.com/v2/translate'
    : 'https://api.deepl.com/v2/translate';

  const body: any = {
    text: batch.map((c) => c.originalText),
    target_lang: targetLang,
    preserve_formatting: true
  };
  if (config.translationFormality === 'formal-broadcast') {
    body.formality = 'prefer_more';
  }

  const res = await fetch(baseUrl, {
    method: 'POST',
    headers: {
      Authorization: `DeepL-Auth-Key ${config.deeplApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) {
    throw new Error(`DeepL API error (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const json: any = await res.json();
  const out: Record<string, string> = {};
  (json.translations || []).forEach((item: any, idx: number) => {
    const cue = batch[idx];
    if (!cue) return;
    const detected = String(item.detected_source_language || '').toLowerCase().split('-')[0];
    // Skip subtitle translation when DeepL detects dialogue is already in target language
    out[cue.id] = detected && detected === targetBase ? '' : item.text;
  });
  return out;
}

async function translateBatchOpenAI(
  batch: SubtitleCue[],
  prevContext: SubtitleCue[],
  config: PipelineConfig,
  maxCpl: number,
  maxCps: number,
  fps: number
): Promise<Record<string, string>> {
  if (!config.openaiApiKey) {
    throw new Error('OpenAI API Key belum diisi. Silakan lengkapi di Pengaturan.');
  }

  const systemPrompt = buildBroadcastTranslationPrompt(
    config.targetLanguage,
    config.translationFormality,
    maxCpl,
    config.glossary
  );

  const payload = buildTimedBatchPayload(batch, prevContext, maxCpl, maxCps, fps);

  const endpoint = `${(config.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: config.openaiModel || 'gpt-4o',
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(payload) }
      ]
    })
  });

  if (!res.ok) {
    throw new Error(`OpenAI Translation error (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const json: any = await res.json();
  const content = json.choices?.[0]?.message?.content || '{}';
  return parseLlmTranslationJson(content);
}

async function translateBatchGemini(
  batch: SubtitleCue[],
  prevContext: SubtitleCue[],
  config: PipelineConfig,
  maxCpl: number,
  maxCps: number,
  fps: number
): Promise<Record<string, string>> {
  if (!config.geminiApiKey) {
    throw new Error('Gemini API Key belum diisi. Silakan lengkapi di Pengaturan.');
  }

  const systemPrompt = buildBroadcastTranslationPrompt(
    config.targetLanguage,
    config.translationFormality,
    maxCpl,
    config.glossary
  );
  const model = config.geminiModel || 'gemini-2.5-pro';
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;

  const payload = buildTimedBatchPayload(batch, prevContext, maxCpl, maxCps, fps);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json'
      }
    })
  });

  if (!res.ok) {
    throw new Error(`Gemini API error (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const json: any = await res.json();
  const content = json.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  return parseLlmTranslationJson(content);
}

async function translateBatchOllama(
  batch: SubtitleCue[],
  prevContext: SubtitleCue[],
  config: PipelineConfig,
  maxCpl: number,
  maxCps: number,
  fps: number
): Promise<Record<string, string>> {
  const systemPrompt = buildBroadcastTranslationPrompt(
    config.targetLanguage,
    config.translationFormality,
    maxCpl,
    config.glossary
  );
  const endpoint = `${(config.ollamaBaseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`;
  const payload = buildTimedBatchPayload(batch, prevContext, maxCpl, maxCps, fps);

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: config.ollamaModel || 'qwen2.5:14b',
      stream: false,
      format: 'json',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: JSON.stringify(payload) }
      ]
    })
  });

  if (!res.ok) {
    throw new Error(`Ollama Local error (${res.status}): ${(await res.text()).slice(0, 300)}`);
  }

  const json: any = await res.json();
  return parseLlmTranslationJson(json.message?.content || '{}');
}

function parseLlmTranslationJson(raw: string): Record<string, string> {
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  const out: Record<string, string> = {};
  if (Array.isArray(parsed.translations)) {
    for (const item of parsed.translations) {
      if (item && typeof item.id === 'string' && typeof item.text === 'string') {
        out[item.id] = item.text;
      }
    }
  }
  return out;
}
