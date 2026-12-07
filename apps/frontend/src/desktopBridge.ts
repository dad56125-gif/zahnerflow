import type { DirectorySelectionResult, ZahnerflowDesktopBridge } from '@zahnerflow/types';
export type { DirectorySelectionResult, ZahnerflowDesktopBridge } from '@zahnerflow/types';

declare global {
    interface Window {
        zahnerflowDesktop?: ZahnerflowDesktopBridge;
    }
}

export function hasDesktopBridge(): boolean {
    return Boolean(window.zahnerflowDesktop);
}

export function getDesktopRuntimeBaseUrl(): string {
    return window.zahnerflowDesktop?.getRuntimeBaseUrl() || '';
}

export async function selectDesktopDirectory(): Promise<DirectorySelectionResult | null> {
    if (!window.zahnerflowDesktop) return null;
    return window.zahnerflowDesktop.selectDirectory();
}
