#!/usr/bin/env python3
"""
MaxSubtitle — Local High-Accuracy Broadcast ASR Worker
Copyright © iman.mn_

Uses faster-whisper (CTranslate2) with Silero VAD and word-level timestamps
to produce broadcast-aligned subtitle segments offline on Windows 11 (CUDA/CPU).
"""

import argparse
import json
import re
import sys


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


MUSIC_TAG_RE = re.compile(
    r"^(?:[\[(\{♪♫\s]*(?:music|musik|instrumental|song|singing|melody|bgm|backsound|upbeat music|soft music|dramatic music|background music|music playing|musik bermain|musik latar|lagu|bernyanyi|intro music|outro music)[\])\}♪♫.\s]*|[♪♫\s]+)$",
    re.IGNORECASE,
)


def normalize_text(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    if not cleaned:
        return ""
    if MUSIC_TAG_RE.match(cleaned):
        return "♪"
    return cleaned


def split_words_for_broadcast(words, max_chars=78, max_duration=6.0, pause_gap=0.55):
    """Groups word-level timestamps into natural broadcast cues (<= 2 lines x 42 chars)."""
    cues = []
    buf = []

    def flush():
        if not buf:
            return
        text = normalize_text("".join(w.word for w in buf))
        if text:
            cues.append({
                "start": round(float(buf[0].start), 3),
                "end": round(float(buf[-1].end), 3),
                "text": text,
            })
        buf.clear()

    for w in words:
        if buf:
            cur_text = "".join(x.word for x in buf).strip()
            gap = float(w.start) - float(buf[-1].end)
            dur = float(w.end) - float(buf[0].start)
            ends_sentence = cur_text.endswith((".", "?", "!", "。", "？", "！"))
            if (
                len(cur_text) + len(w.word) > max_chars
                or dur > max_duration
                or gap > pause_gap
                or (ends_sentence and len(cur_text) >= 24)
            ):
                flush()
        buf.append(w)

    flush()
    return cues


def main():
    parser = argparse.ArgumentParser(description="MaxSubtitle faster-whisper ASR worker")
    parser.add_argument("--audio", required=True, help="Path to 16kHz mono WAV audio")
    parser.add_argument("--model", default="large-v3-turbo", help="Whisper model size")
    parser.add_argument("--device", default="auto", choices=["auto", "cuda", "cpu"])
    parser.add_argument("--language", default=None, help="Optional ISO 639-1 source language")
    args = parser.parse_args()

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        emit({
            "type": "error",
            "message": "Paket 'faster-whisper' belum terinstal. Jalankan: pip install faster-whisper"
        })
        sys.exit(1)

    device = args.device
    compute_type = "float16" if device == "cuda" else "int8"
    if device == "auto":
        try:
            import torch
            if torch.cuda.is_available():
                device = "cuda"
                compute_type = "float16"
            else:
                device = "cpu"
                compute_type = "int8"
        except Exception:
            device = "cpu"
            compute_type = "int8"

    emit({"type": "progress", "pct": 10, "message": f"Memuat model Whisper {args.model} ({device.upper()})..."})
    model = WhisperModel(args.model, device=device, compute_type=compute_type)

    emit({"type": "progress", "pct": 25, "message": "Menganalisis ucapan dengan Silero VAD..."})
    segments_gen, info = model.transcribe(
        args.audio,
        language=args.language,
        beam_size=5,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 400},
        word_timestamps=True,
    )

    total_dur = max(float(getattr(info, "duration", 1.0) or 1.0), 1.0)
    all_cues = []

    for seg in segments_gen:
        if getattr(seg, "no_speech_prob", 0.0) >= 0.65 and not MUSIC_TAG_RE.match((seg.text or "").strip()):
            continue
        if getattr(seg, "words", None):
            all_cues.extend(split_words_for_broadcast(seg.words))
        else:
            text = normalize_text(seg.text or "")
            if text:
                all_cues.append({
                    "start": round(float(seg.start), 3),
                    "end": round(float(seg.end), 3),
                    "text": text,
                })
        pct = min(98, 25 + int((float(seg.end) / total_dur) * 73))
        emit({"type": "progress", "pct": pct, "message": f"Transkripsi segmen ({len(all_cues)} cue)..."})

    emit({
        "type": "result",
        "language": getattr(info, "language", "unknown"),
        "segments": all_cues,
    })


if __name__ == "__main__":
    main()
