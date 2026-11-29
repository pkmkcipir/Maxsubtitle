export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  deeplTarget?: string;
  rtl?: boolean;
  cjk?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'id', name: 'Indonesian', nativeName: 'Bahasa Indonesia', deeplTarget: 'ID' },
  { code: 'en', name: 'English (US/Broadcast)', nativeName: 'English', deeplTarget: 'EN-US' },
  { code: 'en-GB', name: 'English (UK/BBC)', nativeName: 'English (UK)', deeplTarget: 'EN-GB' },
  { code: 'ms', name: 'Malay', nativeName: 'Bahasa Melayu' },
  { code: 'jv', name: 'Javanese', nativeName: 'Basa Jawa' },
  { code: 'su', name: 'Sundanese', nativeName: 'Basa Sunda' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語', deeplTarget: 'JA', cjk: true },
  { code: 'ko', name: 'Korean', nativeName: '한국어', deeplTarget: 'KO', cjk: true },
  { code: 'zh-Hans', name: 'Chinese (Simplified)', nativeName: '简体中文', deeplTarget: 'ZH-HANS', cjk: true },
  { code: 'zh-Hant', name: 'Chinese (Traditional)', nativeName: '繁體中文', deeplTarget: 'ZH-HANT', cjk: true },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية', deeplTarget: 'AR', rtl: true },
  { code: 'fr', name: 'French', nativeName: 'Français', deeplTarget: 'FR' },
  { code: 'de', name: 'German', nativeName: 'Deutsch', deeplTarget: 'DE' },
  { code: 'es', name: 'Spanish', nativeName: 'Español', deeplTarget: 'ES' },
  { code: 'pt', name: 'Portuguese (Brazil)', nativeName: 'Português', deeplTarget: 'PT-BR' },
  { code: 'it', name: 'Italian', nativeName: 'Italiano', deeplTarget: 'IT' },
  { code: 'nl', name: 'Dutch', nativeName: 'Nederlands', deeplTarget: 'NL' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский', deeplTarget: 'RU' },
  { code: 'tr', name: 'Turkish', nativeName: 'Türkçe', deeplTarget: 'TR' },
  { code: 'th', name: 'Thai', nativeName: 'ไทย' },
  { code: 'vi', name: 'Vietnamese', nativeName: 'Tiếng Việt' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'tl', name: 'Filipino / Tagalog', nativeName: 'Tagalog' },
  { code: 'pl', name: 'Polish', nativeName: 'Polski', deeplTarget: 'PL' },
  { code: 'sv', name: 'Swedish', nativeName: 'Svenska', deeplTarget: 'SV' },
  { code: 'uk', name: 'Ukrainian', nativeName: 'Українська', deeplTarget: 'UK' }
];

export const BROADCAST_CODEC_PRESETS = [
  {
    id: 'mxf-xdcam-hd422' as const,
    label: 'MXF OP1a — XDCAM HD422 50Mbps',
    container: 'MXF OP1a',
    extension: 'mxf',
    description: 'Standar master siaran TV (MPEG-2 4:2:2 50Mbps, PCM 24-bit 48kHz)',
    videoCodecLabel: 'MPEG-2 4:2:2 @ 50 Mbps',
    audioCodecLabel: 'PCM 24-bit 48 kHz'
  },
  {
    id: 'mov-prores-422hq' as const,
    label: 'MOV — Apple ProRes 422 HQ',
    container: 'QuickTime MOV',
    extension: 'mov',
    description: 'Master pascaproduksi & arsip siaran 10-bit 4:2:2',
    videoCodecLabel: 'ProRes 422 HQ (10-bit)',
    audioCodecLabel: 'PCM 24-bit 48 kHz'
  },
  {
    id: 'mov-prores-422' as const,
    label: 'MOV — Apple ProRes 422',
    container: 'QuickTime MOV',
    extension: 'mov',
    description: 'Distribusi editing broadcast & NLE workflow',
    videoCodecLabel: 'ProRes 422 (10-bit)',
    audioCodecLabel: 'PCM 16-bit 48 kHz'
  },
  {
    id: 'mp4-h264-master' as const,
    label: 'MP4 — H.264 Broadcast Master',
    container: 'MP4',
    extension: 'mp4',
    description: 'High Profile Rec.709 CRF 16 untuk OTT, streaming & review klien',
    videoCodecLabel: 'H.264 High (CRF 16)',
    audioCodecLabel: 'AAC-LC 320 kbps'
  },
  {
    id: 'mp4-hevc-10bit' as const,
    label: 'MP4 — HEVC / H.265 10-bit',
    container: 'MP4',
    extension: 'mp4',
    description: 'Efisiensi bitrate tinggi untuk 4K UHD & distribusi digital',
    videoCodecLabel: 'H.265 Main10 (CRF 18)',
    audioCodecLabel: 'AAC-LC 320 kbps'
  },
  {
    id: 'mpg-mpeg2-ps' as const,
    label: 'MPG — MPEG-2 Broadcast Program Stream',
    container: 'MPEG-2 PS',
    extension: 'mpg',
    description: 'Kompatibel dengan playout server broadcast legacy',
    videoCodecLabel: 'MPEG-2 @ 25 Mbps',
    audioCodecLabel: 'MP2 384 kbps'
  }
];

export function getLanguageName(code: string): string {
  if (code === 'auto') return 'Deteksi Otomatis';
  const found = SUPPORTED_LANGUAGES.find((l) => l.code === code);
  return found ? `${found.name} (${found.nativeName})` : code;
}
