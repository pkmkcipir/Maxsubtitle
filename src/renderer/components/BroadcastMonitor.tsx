import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Grid,
  Pause,
  Play,
  Volume2,
  VolumeX
} from 'lucide-react';
import { BurnInStyle, MediaFileInfo, SubtitleCue } from '../../shared/types';
import { secondsToSmpte } from '../../shared/broadcastQc';

interface BroadcastMonitorProps {
  media: MediaFileInfo | null;
  cues: SubtitleCue[];
  style: BurnInStyle;
  currentTime: number;
  onTimeChange: (sec: number) => void;
  seekRequest: number | null;
}

export const BroadcastMonitor: React.FC<BroadcastMonitorProps> = ({
  media,
  cues,
  style,
  currentTime,
  onTimeChange,
  seekRequest
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [showSafeGuides, setShowSafeGuides] = useState(true);

  const fps = media?.fps || 25;
  const duration = media?.durationSec || 60;

  useEffect(() => {
    if (seekRequest !== null && videoRef.current) {
      videoRef.current.currentTime = seekRequest;
    }
  }, [seekRequest]);

  // Demo timer when playing a sample clip without an HTML5-playable video source
  useEffect(() => {
    if (!isPlaying || media?.previewUrl) return;
    const interval = setInterval(() => {
      onTimeChange(currentTime + 0.1 >= duration ? 0 : currentTime + 0.1);
    }, 100);
    return () => clearInterval(interval);
  }, [isPlaying, media?.previewUrl, currentTime, duration, onTimeChange]);

  const togglePlay = () => {
    if (videoRef.current && media?.previewUrl) {
      if (videoRef.current.paused) {
        videoRef.current.play().catch(() => {});
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    } else {
      setIsPlaying((p) => !p);
    }
  };

  const stepFrame = (deltaFrames: number) => {
    const next = Math.max(0, Math.min(duration, currentTime + deltaFrames / fps));
    onTimeChange(next);
    if (videoRef.current) videoRef.current.currentTime = next;
  };

  const activeCue = cues.find((c) => currentTime >= c.startSec && currentTime <= c.endSec);

  const hexToRgba = (hex: string, opacityPct: number) => {
    const c = hex.replace('#', '');
    const r = parseInt(c.slice(0, 2), 16) || 0;
    const g = parseInt(c.slice(2, 4), 16) || 0;
    const b = parseInt(c.slice(4, 6), 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${(opacityPct / 100).toFixed(2)})`;
  };

  const renderOverlayText = () => {
    if (!activeCue) return null;
    const trans = activeCue.translatedText?.trim() || '';
    const orig = activeCue.originalText?.trim() || '';
    const singleText = style.bilingualMode === 'original-only' ? orig : trans;
    if (style.bilingualMode !== 'bilingual-stack' && !singleText) return null;
    if (style.bilingualMode === 'bilingual-stack' && !trans) return null;

    const textShadow = style.backgroundBox
      ? 'none'
      : `0 0 ${style.outlineWidth * 1.4}px ${style.outlineColor}, ${style.shadowDepth}px ${style.shadowDepth}px ${style.shadowDepth + 2}px rgba(0,0,0,0.9)`;

    const baseStyle: React.CSSProperties = {
      fontFamily: style.fontFamily,
      fontSize: `${Math.max(12, Math.round(style.fontSize * 0.42))}px`,
      fontWeight: style.bold ? 700 : 500,
      fontStyle: style.italic ? 'italic' : 'normal',
      color: style.primaryColor,
      backgroundColor: style.backgroundBox ? hexToRgba(style.boxColor, style.boxOpacity) : 'transparent',
      padding: style.backgroundBox ? '3px 10px' : '0 4px',
      borderRadius: '2px',
      textShadow,
      lineHeight: 1.32,
      whiteSpace: 'pre-wrap'
    };

    return (
      <div
        className="absolute left-0 right-0 flex flex-col items-center pointer-events-none px-4"
        style={{
          [style.alignment === 'top' ? 'top' : 'bottom']: `${style.marginBottomPct}%`,
          paddingLeft: `${style.marginSidePct}%`,
          paddingRight: `${style.marginSidePct}%`
        }}
      >
        {style.bilingualMode === 'bilingual-stack' ? (
          <div className="text-center" style={baseStyle}>
            <div>{trans || orig}</div>
            {orig && trans && orig !== trans && (
              <div
                style={{
                  fontSize: `${Math.max(10, Math.round(style.fontSize * 0.42 * style.secondaryFontScale))}px`,
                  color: '#D5DCE6',
                  marginTop: '2px'
                }}
              >
                {orig}
              </div>
            )}
          </div>
        ) : (
          <div className="text-center" style={baseStyle}>
            {singleText}
          </div>
        )}
      </div>
    );
  };

  return (
    <section className="bg-studio-frame border-b border-studio-border flex flex-col shrink-0">
      {/* Monitor Header Strip */}
      <div className="h-8 px-3 bg-studio-panel border-b border-studio-border flex items-center justify-between text-[11px]">
        <div className="flex items-center gap-3">
          <span className="font-semibold uppercase tracking-wider text-studio-muted">
            Program Monitor
          </span>
          {media && (
            <span className="font-mono text-studio-subtle">
              {media.width}x{media.height} · {media.fps} fps · {media.colorSpace} · {media.scanType}
            </span>
          )}
        </div>
        <button
          onClick={() => setShowSafeGuides((v) => !v)}
          className={`flex items-center gap-1.5 px-2 py-0.5 rounded-sm border text-[10px] font-mono transition-colors ${
            showSafeGuides
              ? 'border-studio-amber/60 bg-studio-amberDim text-studio-amber'
              : 'border-studio-border text-studio-subtle hover:text-studio-text'
          }`}
          title="Tampilkan Action Safe (93%) & Title Safe (90%) SMPTE"
        >
          <Grid className="w-3 h-3" />
          SAFE AREA
        </button>
      </div>

      {/* 16:9 Matte Broadcast Viewport */}
      <div className="relative bg-black flex items-center justify-center h-[270px] overflow-hidden select-none">
        <div className="relative aspect-video h-full max-w-full bg-[#0A0B0D] flex items-center justify-center overflow-hidden">
          {media?.previewUrl ? (
            <video
              ref={videoRef}
              src={media.previewUrl}
              muted={isMuted}
              onTimeUpdate={(e) => onTimeChange((e.target as HTMLVideoElement).currentTime)}
              onEnded={() => setIsPlaying(false)}
              className="w-full h-full object-contain"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-studio-subtle bg-[#0C0E12]">
              <div className="text-[11px] font-mono uppercase tracking-widest text-studio-subtle/70">
                {media ? `${media.container} · ${media.videoCodec} MASTER PREVIEW` : 'NO SIGNAL — IMPORT MEDIA BROADCAST'}
              </div>
              {media && (
                <div className="mt-1 text-[10px] font-mono text-studio-subtle/50">
                  Pratinjau overlay subtitle real-time aktif (tekan Play untuk simulasi timecode)
                </div>
              )}
            </div>
          )}

          {/* SMPTE Action Safe (93%) & Title Safe (90%) Reticle */}
          {showSafeGuides && (
            <div className="absolute inset-0 pointer-events-none">
              <div
                className="absolute border border-dashed border-white/15"
                style={{ top: '3.5%', bottom: '3.5%', left: '3.5%', right: '3.5%' }}
              />
              <div
                className="absolute border border-studio-amber/30"
                style={{ top: '5%', bottom: '5%', left: '5%', right: '5%' }}
              />
              <span className="absolute top-[5.5%] left-[5.8%] text-[8px] font-mono text-studio-amber/50 tracking-wider">
                TITLE SAFE 90%
              </span>
            </div>
          )}

          {/* Live WYSIWYG Subtitle Burn-In Overlay */}
          {renderOverlayText()}
        </div>
      </div>

      {/* Transport & SMPTE Timecode Bar */}
      <div className="h-10 px-3 bg-studio-panel border-t border-studio-border flex items-center gap-3">
        {/* Timecode Display */}
        <div className="px-2.5 py-1 bg-studio-frame border border-studio-border rounded-sm font-mono text-[13px] font-semibold text-studio-amber tabular-nums tracking-wider">
          {secondsToSmpte(currentTime, fps)}
        </div>

        {/* Transport Controls */}
        <div className="flex items-center gap-1">
          <button
            onClick={() => stepFrame(-1)}
            className="p-1.5 text-studio-muted hover:text-studio-text hover:bg-studio-elevated rounded-sm"
            title="Mundur 1 Frame"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={togglePlay}
            className="px-2.5 py-1 bg-studio-elevated hover:bg-studio-border text-studio-text rounded-sm flex items-center gap-1"
            title="Play / Pause (Space)"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => stepFrame(1)}
            className="p-1.5 text-studio-muted hover:text-studio-text hover:bg-studio-elevated rounded-sm"
            title="Maju 1 Frame"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Scrub Timeline */}
        <input
          type="range"
          min={0}
          max={Math.max(duration, 1)}
          step={0.04}
          value={Math.min(currentTime, duration)}
          onChange={(e) => {
            const val = parseFloat(e.target.value);
            onTimeChange(val);
            if (videoRef.current) videoRef.current.currentTime = val;
          }}
          className="flex-1 h-1.5 cursor-pointer"
        />

        {/* Total Duration + Mute */}
        <span className="font-mono text-[11px] text-studio-subtle tabular-nums">
          {secondsToSmpte(duration, fps)}
        </span>

        <button
          onClick={() => setIsMuted((m) => !m)}
          className="p-1 text-studio-muted hover:text-studio-text"
          title="Mute / Unmute"
        >
          {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        </button>
      </div>
    </section>
  );
};
