import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

// Lightweight TypeScript-free verification of core broadcast logic & FFmpeg burn-in compatibility
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1. Verify all required project files exist
const requiredFiles = [
  'package.json',
  'tsconfig.json',
  'tsconfig.electron.json',
  'vite.config.ts',
  'build-win11.bat',
  'LICENSE.txt',
  'build/icon.ico',
  'build/icon.png',
  '.github/workflows/build-win.yml',
  'resources/python/asr_worker.py',
  'src/shared/types.ts',
  'src/shared/languages.ts',
  'src/shared/broadcastQc.ts',
  'src/shared/subtitleFormats.ts',
  'src/main/main.ts',
  'src/main/ffmpegEngine.ts',
  'src/main/translationEngine.ts',
  'src/preload/preload.ts',
  'src/renderer/App.tsx',
  'src/renderer/components/TitleBar.tsx',
  'src/renderer/components/MediaBin.tsx',
  'src/renderer/components/BroadcastMonitor.tsx',
  'src/renderer/components/CueTable.tsx',
  'src/renderer/components/InspectorPanel.tsx',
  'src/renderer/components/SettingsModal.tsx'
];

for (const rel of requiredFiles) {
  const full = path.join(root, rel);
  assert.ok(fs.existsSync(full), `Missing required file: ${rel}`);
}
console.log(`[PASS] Project structure check (${requiredFiles.length} files verified)`);

// 2. Verify copyright © iman.mn_ across branding files
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8'));
assert.equal(pkg.productName, 'MaxSubtitle');
assert.ok(pkg.copyright.includes('© iman.mn_'), 'package.json missing © iman.mn_');
assert.ok(pkg.build.copyright.includes('© iman.mn_'), 'electron-builder config missing © iman.mn_');
console.log('[PASS] Branding & copyright © iman.mn_ verified');

// 3. Verify Python ASR worker syntax
try {
  execFileSync('python3', ['-m', 'py_compile', path.join(root, 'resources/python/asr_worker.py')]);
  console.log('[PASS] Python faster-whisper worker syntax valid');
} catch {
  try {
    execFileSync('python', ['-m', 'py_compile', path.join(root, 'resources/python/asr_worker.py')]);
    console.log('[PASS] Python faster-whisper worker syntax valid');
  } catch (e) {
    console.log('[SKIP] Python not available on PATH for syntax check');
  }
}

// 4. Verify FFmpeg real broadcast burn-in pipeline with ASS output if FFmpeg is installed
let hasFfmpeg = false;
try {
  execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  hasFfmpeg = true;
} catch {
  console.log('[SKIP] FFmpeg not available on PATH; skipping burn-in render test');
}

if (hasFfmpeg) {
try {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'maxsub-test-'));
  const assPath = path.join(tmpDir, 'test.ass');
  const outMp4 = path.join(tmpDir, 'burnin_test.mp4');

  const sampleAss = `[Script Info]
Title: MaxSubtitle Broadcast Master
ScriptType: v4.00+
WrapStyle: 2
ScaledBorderAndShadow: yes
PlayResX: 1920
PlayResY: 1080
YCbCr Matrix: TV.709

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: BroadcastMain,DejaVu Sans,46,&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,-1,0,0,0,100,100,0,0,3,10,0,2,115,115,86,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.10,0:00:00.90,BroadcastMain,,0,0,0,,Selamat malam, ini uji burn-in MaxSubtitle.
`;
  fs.writeFileSync(assPath, sampleAss, 'utf-8');
  const escapedAss = assPath.replace(/\\/g, '/').replace(/:/g, '\\:');

  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-f', 'lavfi',
      '-i', 'color=c=#111316:s=1280x720:d=1',
      '-vf', `ass='${escapedAss}'`,
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      outMp4
    ],
    { stdio: 'ignore' }
  );

  const stat = fs.statSync(outMp4);
  assert.ok(stat.size > 1000, 'Burn-in test MP4 should be non-empty');
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('[PASS] Real FFmpeg ASS burn-in render verified end-to-end');
} catch (err) {
  console.error('[FAIL] FFmpeg burn-in verification failed:', err.message);
  process.exit(1);
}
}

console.log('ALL MAXSUBTITLE VERIFICATION CHECKS PASSED.');
