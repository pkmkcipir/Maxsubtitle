import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { GlossaryEntry, PipelineConfig, SubtitleCue } from '../shared/types';
import { BROADCAST_QC_PRESETS, autoFixCuesForBroadcast, wrapBroadcastLines } from '../shared/broadcastQc';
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
      const chunkSegments: RawSegment[] = (json.segments || []).map((s: any) => ({
        start: Number(s.start ?? 0) + chunk.offsetSec,
        end: Number(s.end ?? 0) + chunk.offsetSec,
        text: String(s.text ?? '').trim()
      })).filter((s: RawSegment) => s.text.length > 0);

      if (chunkSegments.length === 0 && json.text) {
        chunkSegments.push({
          start: chunk.offsetSec,
          end: chunk.offsetSec + Math.min(5, chunk.durationSec),
          text: String(json.text).trim()
        });
      }

      allSegments.push(...chunkSegments);

      if (chunkSegments.length > 0) {
        previousTailPrompt = chunkSegments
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
Aturan ketat broadcast:
1. Pertahankan makna, nuansa, istilah teknis, dan koherensi antar-cue secara akurat.
2. Usahakan setiap cue ringkas agar nyaman dibaca di layar TV (maksimal 2 baris, ~${maxCpl} karakter per baris).
3. Jangan menggabungkan atau menghapus nomor ID cue. Jumlah output harus sama persis dengan input.
4. Kembalikan HANYA objek JSON valid dengan format: {"translations": [{"id": "cue-id", "text": "hasil terjemahan"}]}.${glossaryBlock}`;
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
  const batchSize = Math.max(5, Math.min(40, config.contextWindowSize || 20));
  const translatedMap = new Map<string, string>();

  const totalBatches = Math.ceil(cues.length / batchSize);

  for (let b = 0; b < totalBatches; b++) {
    const startIdx = b * batchSize;
    const batch = cues.slice(startIdx, startIdx + batchSize);
    const prevContext = startIdx > 0 ? cues.slice(Math.max(0, startIdx - 3), startIdx) : [];

    onProgress?.(
      Math.round(((b) / totalBatches) * 95),
      `Menerjemahkan batch ${b + 1}/${totalBatches} (${config.translationEngine})...`
    );

    let batchResult: Record<string, string> = {};

    if (config.translationEngine === 'deepl') {
      batchResult = await translateBatchDeepL(batch, config);
    } else if (config.translationEngine === 'openai-gpt4o') {
      batchResult = await translateBatchOpenAI(batch, prevContext, config, rules.maxCpl);
    } else if (config.translationEngine === 'gemini-pro') {
      batchResult = await translateBatchGemini(batch, prevContext, config, rules.maxCpl);
    } else if (config.translationEngine === 'ollama-local') {
      batchResult = await translateBatchOllama(batch, prevContext, config, rules.maxCpl);
    }

    for (const cue of batch) {
      const rawText = batchResult[cue.id] || cue.originalText;
      translatedMap.set(cue.id, wrapBroadcastLines(rawText, rules.maxCpl, rules.maxLines));
    }
  }

  const updated = cues.map((c) => ({
    ...c,
    translatedText: translatedMap.get(c.id) ?? c.translatedText
  }));

  onProgress?.(100, 'Menerapkan validasi & penyesuaian Broadcast QC...');
  return autoFixCuesForBroadcast(updated, rules, fps);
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
    if (batch[idx]) out[batch[idx].id] = item.text;
  });
  return out;
}

async function translateBatchOpenAI(
  batch: SubtitleCue[],
  prevContext: SubtitleCue[],
  config: PipelineConfig,
  maxCpl: number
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

  const payload = {
    previous_context: prevContext.map((c) => c.originalText),
    cues_to_translate: batch.map((c) => ({ id: c.id, text: c.originalText }))
  };

  const endpoint = `${(config.openaiBaseUrl || 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.openaiApiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model: config.openaiModel || 'gpt-4o',
      temperature: 0.15,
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
  maxCpl: number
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

  const payload = {
    previous_context: prevContext.map((c) => c.originalText),
    cues_to_translate: batch.map((c) => ({ id: c.id, text: c.originalText }))
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(payload) }] }],
      generationConfig: {
        temperature: 0.15,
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
  maxCpl: number
): Promise<Record<string, string>> {
  const systemPrompt = buildBroadcastTranslationPrompt(
    config.targetLanguage,
    config.translationFormality,
    maxCpl,
    config.glossary
  );
  const endpoint = `${(config.ollamaBaseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '')}/api/chat`;
  const payload = {
    previous_context: prevContext.map((c) => c.originalText),
    cues_to_translate: batch.map((c) => ({ id: c.id, text: c.originalText }))
  };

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
