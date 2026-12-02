/**
 * @zahnerflow/types
 *
 * 共享契约优先从 contracts 导出；其余手写辅助类型在此集中补充导出。
 */

import type { DesktopUpdateBridge } from './desktopUpdate.js';

export * from './contracts/index.js';
export type { DesktopUpdateStatus, DesktopUpdateRelease, DesktopUpdateState, DesktopUpdateBridge } from './desktopUpdate.js';

export interface DirectorySelectionResult {
  canceled: boolean;
  path?: string;
}

export interface ZahnerflowDesktopBridge {
  updates: DesktopUpdateBridge;
  selectDirectory: () => Promise<DirectorySelectionResult>;
  getRuntimeBaseUrl: () => string;
  windowMinimize: () => void;
  windowToggleMaximize: () => void;
  windowClose: () => void;
  isMaximized: () => boolean;
  onMaximizedChanged: (callback: (maximized: boolean) => void) => () => void;
}

export type {
  RuntimeDeviceState,
  RuntimeDeviceStatusEnvelope
} from './contracts/runtimeDevice.js';
