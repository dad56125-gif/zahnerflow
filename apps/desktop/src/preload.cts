import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopUpdateState, ZahnerflowDesktopBridge } from '@zahnerflow/types';
export type { DirectorySelectionResult, ZahnerflowDesktopBridge } from '@zahnerflow/types';

const desktopBridge: ZahnerflowDesktopBridge = {
  updates: {
    getState: () => ipcRenderer.invoke('updates:get-state'),
    check: () => ipcRenderer.invoke('updates:check'),
    download: () => ipcRenderer.invoke('updates:download'),
    cancel: () => ipcRenderer.invoke('updates:cancel'),
    revealFile: () => ipcRenderer.invoke('updates:reveal-file'),
    onStateChanged: (callback: (state: DesktopUpdateState) => void) => {
      const handler = (_event: Electron.IpcRendererEvent, state: DesktopUpdateState) => callback(state);
      ipcRenderer.on('updates:state', handler);
      return () => ipcRenderer.removeListener('updates:state', handler);
    },
  },
  selectDirectory: () => ipcRenderer.invoke('dialog:select-directory'),
  getRuntimeBaseUrl: () => ipcRenderer.sendSync('runtime:get-base-url'),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  isMaximized: () => ipcRenderer.sendSync('window:is-maximized'),
  onMaximizedChanged: (callback: (maximized: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, maximized: boolean) => callback(maximized);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => ipcRenderer.removeListener('window:maximized-changed', handler);
  },
};

contextBridge.exposeInMainWorld('zahnerflowDesktop', desktopBridge);
