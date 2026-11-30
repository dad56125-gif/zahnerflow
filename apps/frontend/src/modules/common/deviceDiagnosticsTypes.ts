export interface DeviceDiagnostics {
  mode?: string | null;
  profile?: string | null;
  lastCommand?: string | null;
  lastError?: string | null;
  lastScanRange?: string | null;
  lastSuccessfulAddress?: number | string | null;
}

export interface CommandLogEntry {
  timestamp: string;
  direction: string;
  data: string;
  connection_id?: string | null;
  connectionId?: string | null;
  error?: string | null;
}
