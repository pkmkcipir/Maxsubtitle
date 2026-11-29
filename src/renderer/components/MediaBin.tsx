import React from 'react';
import { FileVideo, FolderPlus, Layers, Trash2 } from 'lucide-react';
import { MediaFileInfo } from '../../shared/types';
import { secondsToSmpte } from '../../shared/broadcastQc';

interface MediaBinProps {
  items: MediaFileInfo[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onImport: () => void;
  onLoadSample: () => void;
  onRemove: (id: string) => void;
  onDropFiles: (paths: string[]) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let i = 0;
  while (val >= 1024 && i < units.length - 1) {
    val /= 1024;
    i++;
  }
  return `${val.toFixed(1)} ${units[i]}`;
}

export const MediaBin: React.FC<MediaBinProps> = ({
  items,
  activeId,
  onSelect,
  onImport,
  onLoadSample,
  onRemove,
  onDropFiles
}) => {
  const [dragOver, setDragOver] = React.useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const files = Array.from(e.dataTransfer.files)
      .map((f: any) => f.path as string)
      .filter(Boolean);
    if (files.length > 0) {
      onDropFiles(files);
    }
  };

  return (
    <aside
      className={`w-64 bg-studio-panel border-r border-studio-border flex flex-col shrink-0 ${
        dragOver ? 'ring-1 ring-inset ring-studio-amber bg-studio-surface' : ''
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="h-9 px-3 border-b border-studio-border flex items-center justify-between bg-studio-surface/60">
        <div className="flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-studio-amber" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-studio-muted">
            Media Bin ({items.length})
          </span>
        </div>
        <button
          onClick={onImport}
          className="text-[11px] text-studio-amber hover:text-studio-amberHover font-medium flex items-center gap-1"
        >
          <FolderPlus className="w-3 h-3" />
          Tambah
        </button>
      </div>

      {/* Media List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {items.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-8 border border-dashed border-studio-border rounded-sm">
            <FileVideo className="w-7 h-7 text-studio-subtle mb-2.5 stroke-[1.5]" />
            <p className="text-[12px] text-studio-text font-medium mb-1">
              Tarik & lepas video di sini
            </p>
            <p className="text-[11px] text-studio-subtle mb-4">
              Mendukung MXF, MOV, MP4, MPG, MKV, TS, ProRes, XDCAM
            </p>
            <div className="flex flex-col gap-1.5 w-full">
              <button
                onClick={onImport}
                className="w-full py-1.5 px-3 bg-studio-amber hover:bg-studio-amberHover text-studio-frame font-semibold text-[12px] rounded-sm transition-colors"
              >
                Pilih File Video
              </button>
              <button
                onClick={onLoadSample}
                className="w-full py-1.5 px-3 bg-studio-elevated hover:bg-studio-border text-studio-muted hover:text-studio-text text-[11px] rounded-sm transition-colors"
              >
                Muat Proyek Contoh Broadcast
              </button>
            </div>
          </div>
        ) : (
          items.map((item) => {
            const isActive = item.id === activeId;
            return (
              <div
                key={item.id}
                onClick={() => onSelect(item.id)}
                className={`group p-2.5 rounded-sm border cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-studio-surface border-studio-amber/70'
                    : 'bg-studio-frame/50 border-studio-border hover:border-studio-borderStrong'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="px-1 py-0.2 bg-studio-elevated border border-studio-border text-[9px] font-mono font-semibold text-studio-amber uppercase rounded-[2px]">
                        {item.extension || 'VID'}
                      </span>
                      <span className="text-[12px] font-medium text-studio-text truncate" title={item.fileName}>
                        {item.fileName}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRemove(item.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 text-studio-subtle hover:text-studio-red p-0.5 transition-opacity"
                    title="Hapus dari daftar"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Technical Broadcast Spec Strip */}
                <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono text-studio-muted tabular-nums">
                  <span>{item.width}x{item.height}</span>
                  <span className="text-right">{item.fps} fps</span>
                  <span>{item.videoCodec}</span>
                  <span className="text-right">{secondsToSmpte(item.durationSec, item.fps)}</span>
                  <span className="text-studio-subtle">{item.audioTracks.length} Audio Ch</span>
                  <span className="text-right text-studio-subtle">{formatBytes(item.fileSizeBytes)}</span>
                </div>

                {/* Status / Progress */}
                <div className="mt-2 pt-1.5 border-t border-studio-border/60 flex items-center justify-between text-[10px]">
                  <span
                    className={`font-mono uppercase ${
                      item.status === 'done'
                        ? 'text-studio-green'
                        : item.status === 'error'
                        ? 'text-studio-red'
                        : item.status === 'idle'
                        ? 'text-studio-subtle'
                        : 'text-studio-amber'
                    }`}
                  >
                    {item.status === 'idle'
                      ? 'Siap'
                      : item.status === 'done'
                      ? `${item.cues.length} Cue`
                      : item.status}
                  </span>
                  {item.progressPct > 0 && item.progressPct < 100 && (
                    <span className="font-mono text-studio-amber tabular-nums">
                      {item.progressPct}%
                    </span>
                  )}
                </div>
                {item.progressPct > 0 && item.progressPct < 100 && (
                  <div className="mt-1 h-1 bg-studio-frame rounded-full overflow-hidden">
                    <div
                      className="h-full bg-studio-amber transition-all duration-200"
                      style={{ width: `${item.progressPct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
