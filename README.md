# MaxSubtitle — Broadcast Auto-Translation & Subtitling Suite

**Copyright © iman.mn_**

Aplikasi desktop Windows 11 (`.exe`) untuk transkripsi, terjemahan otomatis akurasi tinggi, kontrol kualitas (Broadcast QC), ekspor multi-format subtitle, dan burn-in video standar siaran televisi.

## Fitur Utama Broadcast
- **Ingest Multi-Format Broadcast**: Mendukung `MXF` (OP1a/XDCAM HD422), `MOV` (ProRes 422/HQ), `MP4`, `MPG`/`MPEG-2`, `MKV`, `AVI`, `TS`/`M2TS`, `WEBM`, serta pemilihan multi-track audio dialog (khususnya file MXF 4–8 kanal).
- **Pipeline Akurasi Tinggi**:
  - **Speech-to-Text (ASR)**: `faster-whisper` lokal offline (`large-v3` / `large-v3-turbo` dengan Silero VAD & dukungan GPU NVIDIA CUDA) atau Cloud API (OpenAI Whisper / Groq Whisper Large-v3).
  - **Terjemahan Kontekstual Broadcast**: OpenAI GPT-4o, Google Gemini 2.5 Pro, DeepL API, atau Ollama lokal dengan jendela konteks antar-dialog, pilihan gaya bahasa siaran, serta **Glosarium Istilah Siaran**.
- **Broadcast QC & Timecode SMPTE**: Validasi otomatis CPL, CPS, durasi cue, overlap, dan jeda frame sesuai preset **EBU R37**, **TV Nasional / KPI Indonesia**, **Netflix**, atau **BBC**, lengkap dengan tombol **Auto-Fix QC**.
- **Ekspor 7 Format Subtitle**: `.srt`, `.vtt`, `.ass`, `.ttml` (IMSC1/EBU-TT-D), `.stl` (biner EBU Tech 3264), `.scc` (CEA-608), dan `.txt` (naskah bertimecode SMPTE), termasuk opsi **Bilingual Stack**.
- **Burn-In Video Master**: Pratinjau WYSIWYG dengan garis bantu **Title Safe (90%) & Action Safe (93%)**, serta preset codec output broadcast (`MXF OP1a XDCAM HD422 50Mbps`, `MOV ProRes 422 HQ`, `MOV ProRes 422`, `MP4 H.264 Broadcast Master`, `MP4 HEVC 10-bit`, `MPG MPEG-2 PS`).

## Cara Membuat Installer `.exe` Windows 11

### Opsi 1 — Build Lokal di PC Windows 11 (1 Klik)
1. Ekstrak arsip `MaxSubtitle-Win11-Project.zip`.
2. Pastikan **Node.js LTS (v20+)** sudah terinstal.
3. Klik ganda file **`build-win11.bat`**.
4. File installer siap instal akan muncul di `release\MaxSubtitle-Setup-1.0.0.exe`.

### Opsi 2 — Build Otomatis via GitHub Actions (Tanpa Setup Lokal)
1. Upload isi proyek ini ke repositori GitHub Anda.
2. Buka tab **Actions** → pilih workflow **Build MaxSubtitle Windows 11 Installer (.exe)** → klik **Run workflow**.
3. Unduh artefak **`MaxSubtitle-Win11-Installer`** yang berisi `MaxSubtitle-Setup-1.0.0.exe`.

## Prasyarat Runtime di Windows 11
- **FFmpeg & FFprobe**: Wajib tersedia di `PATH` Windows (atau atur lokasinya di menu **Pengaturan** dalam aplikasi). Instal cepat via PowerShell: `winget install Gyan.FFmpeg`.
- **Opsional (Transkripsi Offline)**: Instal Python 3.10+ lalu jalankan `pip install -r resources/python/requirements.txt` untuk menggunakan `faster-whisper` secara offline.
