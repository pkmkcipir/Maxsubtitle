import React from 'react';
import {
  FolderPlus,
  Minus,
  Settings,
  Square,
  Wrench,
  X
} from 'lucide-react';
import { SystemCapabilities } from '../../shared/types';

interface TitleBarProps {
  capabilities: SystemCapabilities | null;
  onImport: () => void;
  onAutoFixQc: () => void;
  onOpenSettings: () => void;
  hasActiveCues: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  capabilities,
  onImport,
  onAutoFixQc,
  onOpenSettings,
  hasActiveCues
}) => {
  const handleWin = (action: 'minimize' | 'maximize' | 'close') => {
    window.maxSubtitle?.windowControl(action);
  };

  return (
    <header className="h-10 bg-studio-frame border-b border-studio-border flex items-center justify-between select-none titlebar-drag shrink-0">
      {/* Left: Brand Identity + Command Strip */}
      <div className="flex items-center h-full">
        <div className="flex items-center gap-2.5 px-3.5 h-full border-r border-studio-border">
          {/* Custom Geometric Broadcast Frame Mark */}
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            className="shrink-0"
            aria-hidden="true"
          >
            <rect x="2" y="4" width="20" height="16" rx="2" stroke="#D98A2B" strokeWidth="2" />
            <line x1="6" y1="15" x2="18" y2="15" stroke="#E6E9EF" strokeWidth="2" />
            <line x1="8" y1="18" x2="16" y2="18" stroke="#9AA3B2" strokeWidth="1.5" />
            <rect x="5" y="7" width="4" height="4" fill="#D98A2B" />
          </svg>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold tracking-tight text-[13px] text-studio-text">
              MaxSubtitle
            </span>
            <span className="text-[10px] font-mono uppercase tracking-widest text-studio-subtle">
              Broadcast
            </span>
          </div>
        </div>

        {/* Menu / Quick Actions */}
        <nav className="flex items-center gap-1 px-2 titlebar-no-drag">
          <button
            onClick={onImport}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[12px] text-studio-text hover:bg-studio-elevated rounded-sm transition-colors"
            title="Import Media Broadcast (Ctrl+O)"
          >
            <FolderPlus className="w-3.5 h-3.5 text-studio-amber" />
            <span>Import Media</span>
          </button>

          <button
            onClick={onAutoFixQc}
            disabled={!hasActiveCues}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[12px] text-studio-muted hover:text-studio-text hover:bg-studio-elevated disabled:opacity-40 disabled:pointer-events-none rounded-sm transition-colors"
            title="Perbaiki otomatis CPL, overlap, dan jeda antar cue"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Auto-Fix QC</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 px-2.5 py-1 text-[12px] text-studio-muted hover:text-studio-text hover:bg-studio-elevated rounded-sm transition-colors"
            title="Pengaturan Engine ASR, API Terjemahan & Standar Broadcast"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Pengaturan</span>
          </button>
        </nav>
      </div>

      {/* Right: Engine Telemetry + Native Windows 11 Controls */}
      <div className="flex items-center h-full titlebar-no-drag">
        <div className="hidden md:flex items-center gap-3 px-3 text-[11px] font-mono text-studio-muted border-r border-studio-border h-full">
          <span className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                capabilities?.ffmpegAvailable ? 'bg-studio-green' : 'bg-studio-red'
              }`}
            />
            FFmpeg
          </span>
          <span className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                capabilities?.fasterWhisperAvailable ? 'bg-studio-green' : 'bg-studio-amber'
              }`}
            />
            Local ASR
          </span>
        </div>

        <div className="flex items-center h-full">
          <button
            onClick={() => handleWin('minimize')}
            className="h-full w-11 flex items-center justify-center text-studio-muted hover:bg-studio-elevated hover:text-studio-text transition-colors"
            aria-label="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => handleWin('maximize')}
            className="h-full w-11 flex items-center justify-center text-studio-muted hover:bg-studio-elevated hover:text-studio-text transition-colors"
            aria-label="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => handleWin('close')}
            className="h-full w-11 flex items-center justify-center text-studio-muted hover:bg-studio-red hover:text-white transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
