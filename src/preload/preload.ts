import { contextBridge, ipcRenderer } from 'electron';
import { MaxSubtitleAPI, PipelineProgressEvent } from '../shared/types';

const api: MaxSubtitleAPI = {
  windowControl: (action) => ipcRenderer.invoke('window:control', action),
  getCapabilities: () => ipcRenderer.invoke('system:capabilities'),
  loadConfig: () => ipcRenderer.invoke('config:load'),
  saveConfig: (config) => ipcRenderer.invoke('config:save', config),
  selectVideoFiles: () => ipcRenderer.invoke('dialog:selectVideos'),
  selectOutputDirectory: () => ipcRenderer.invoke('dialog:selectOutputDir'),
  selectSaveFile: (defaultName, extension) =>
    ipcRenderer.invoke('dialog:selectSaveFile', defaultName, extension),
  probeMediaFile: (filePath) => ipcRenderer.invoke('media:probe', filePath),
  runAutoTranslate: (media, config) => ipcRenderer.invoke('pipeline:autoTranslate', media, config),
  exportSubtitles: (req) => ipcRenderer.invoke('subtitle:export', req),
  renderBurnIn: (req) => ipcRenderer.invoke('video:renderBurnIn', req),
  openPathInExplorer: (targetPath) => ipcRenderer.invoke('shell:openPath', targetPath),
  onProgress: (cb: (evt: PipelineProgressEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: PipelineProgressEvent) => cb(data);
    ipcRenderer.on('pipeline:progress', listener);
    return () => ipcRenderer.removeListener('pipeline:progress', listener);
  }
};

contextBridge.exposeInMainWorld('maxSubtitle', api);
