import { onTutorialTransportChange, tutorialTransport } from './tutorialEnvironment';
import { io, Socket } from 'socket.io-client';
import { getWsUrl } from './config/env.config';
import { getDesktopRuntimeBaseUrl } from './desktopBridge';
import { DEVICE_STATUS_UPDATE, RUNTIME_CONNECTED, WORKFLOW_SNAPSHOT } from '@zahnerflow/types';
import type {
  RuntimeDeviceStatusEnvelope, SerialPortOption, FurnaceConnectRequest, MfcConnectRequest,
  UserListResponse, UserSettingsResponse, CreateUserResponse, ExecutionReport, ReportEnvironment,
  ExecutionSnapshot,
  WorkflowNode,
  WorkflowUnrollPreview,
  RunMetadataValidationRequest, RunMetadataValidationResult,
} from '@zahnerflow/types';

type QueryValue = string | number | boolean | null | undefined;
type QueryParams = Record<string, QueryValue>;
type RequestBody = unknown;
type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH';

export interface UnrollPreviewRequest {
  nodes?: WorkflowNode[];
  workflowId?: string | null;
  autoStartupConfig?: Record<string, unknown>;
}

const deviceStatusUpdateEvent = DEVICE_STATUS_UPDATE;

export interface RuntimeError {
  code: string;
  message: string;
  status: number;
  details?: unknown;
}

function queryString(params?: QueryParams): string {
  if (!params) return '';
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) {
      search.set(key, String(value));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return null as T;
  const text = await response.text();
  if (!text.trim()) return null as T;
  return JSON.parse(text) as T;
}

const pendingRequests = new Set<Promise<unknown>>();
const teachingRequests = new Set<AbortController>();
export function cancelTeachingRequests() {
  teachingRequests.forEach(controller => controller.abort());
}
export async function settleRuntimeRequests() {
  do {
    await Promise.allSettled([...pendingRequests]);
    // Let business continuations finish and register dependent requests before switching scope.
    await new Promise(resolve => window.setTimeout(resolve, 0));
  } while (pendingRequests.size);
}

export async function runtimeRequest<T>(
  method: HttpMethod,
  endpoint: string,
  body?: RequestBody,
  params?: QueryParams
): Promise<T> {
  const controller = new AbortController();
  if (tutorialTransport) teachingRequests.add(controller);
  const request = tutorialTransport
    ? tutorialTransport.request(method, endpoint, body, () => runtimeHttpRequest<T>(method, endpoint, body, params, controller.signal))
    : runtimeHttpRequest<T>(method, endpoint, body, params);
  pendingRequests.add(request);
  try { return await request as T; }
  finally { pendingRequests.delete(request); teachingRequests.delete(controller); }

}

async function runtimeHttpRequest<T>(method: HttpMethod, endpoint: string, body?: RequestBody, params?: QueryParams, signal?: AbortSignal): Promise<T> {
  const runtimeBaseUrl = getDesktopRuntimeBaseUrl();
  const requestEndpoint = runtimeBaseUrl && endpoint.startsWith('/') ? `${runtimeBaseUrl}${endpoint}` : endpoint;
  const url = `${requestEndpoint}${queryString(params)}`;
  const init: RequestInit = {
    signal,
    method,
    headers: { 'Content-Type': 'application/json' },
  };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
  }

  try {
    const response = await fetch(url, init);
    if (!response.ok) {
      const payload: { detail?: unknown; error?: string; message?: string } =
        await parseResponse<{ detail?: unknown; error?: string; message?: string }>(response).catch(() => ({}));
      const detail = payload.detail;
      const message = typeof detail === 'string' ? detail
        : detail && typeof detail === 'object' && 'message' in detail ? String(detail.message)
        : payload.error || payload.message || response.statusText || `HTTP ${response.status}`;
      throw Object.assign(new Error(message), {
        code: `HTTP_${response.status}`, message, status: response.status, details: detail,
      } satisfies RuntimeError);
    }
    return await parseResponse<T>(response);
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    throw Object.assign(new Error(message), {
      code: 'NETWORK_ERROR', message, status: 0,
    } satisfies RuntimeError);
  }
}

const get = <T>(endpoint: string, params?: QueryParams) => runtimeRequest<T>('GET', endpoint, undefined, params);
const post = <T>(endpoint: string, body?: RequestBody, params?: QueryParams) =>
  runtimeRequest<T>('POST', endpoint, body, params);
const put = <T>(endpoint: string, body?: RequestBody, params?: QueryParams) =>
  runtimeRequest<T>('PUT', endpoint, body, params);
const del = <T>(endpoint: string, params?: QueryParams) => runtimeRequest<T>('DELETE', endpoint, undefined, params);

export type RuntimeEventHandler<T = unknown> = (payload: T) => void;

class RuntimeSocket {
  private socket: Socket | null = null;
  liveSnapshot: ExecutionSnapshot | null = null;
  private liveRuntimeId: string | null = null;
  private subscriptions = new Map<string, Set<RuntimeEventHandler>>();
  private teachingUnsubscribe: (() => void)[] = [];
  private liveObservers = new Set<(event: string, payload: unknown) => void>();
  private deferredLiveEvents: { event: string; payload: unknown }[] = [];

  constructor() {
    onTutorialTransportChange(() => {
      this.teachingUnsubscribe.splice(0).forEach(off => off());
      if (tutorialTransport) {
        for (const event of this.subscriptions.keys()) this.bindTeachingEvent(event);
        tutorialTransport.connect();
      }
    });
  }

  private dispatch(event: string, payload: unknown) {
    this.subscriptions.get(event)?.forEach(handler => handler(payload));
  }

  private receiveLive = (event: string, payload: unknown) => {
    if (event === WORKFLOW_SNAPSHOT) this.liveSnapshot = payload as ExecutionSnapshot;
    if (event === RUNTIME_CONNECTED) this.liveRuntimeId = (payload as { runtimeId: string }).runtimeId;
    if (tutorialTransport) this.deferredLiveEvents.push({ event, payload });
    else this.dispatch(event, payload);
    this.liveObservers.forEach(observer => observer(event, payload));
  };

  private bindTeachingEvent(event: string) {
    const source = tutorialTransport;
    if (!source || event === 'connect' || event === 'disconnect') return;
    this.teachingUnsubscribe.push(source.on(event, payload => {
      if (tutorialTransport === source) this.dispatch(event, payload);
    }));
  }

  onLiveEvent(observer: (event: string, payload: unknown) => void) {
    this.liveObservers.add(observer);
    return () => { this.liveObservers.delete(observer); };
  }

  restoreLiveEvents(runtimeId: string | null) {
    if (tutorialTransport) throw new Error('请先退出教学数据源');
    const restoredRuntimeId = runtimeId ?? this.liveRuntimeId;
    if (restoredRuntimeId) this.dispatch(RUNTIME_CONNECTED, { runtimeId: restoredRuntimeId });
    this.deferredLiveEvents.splice(0).forEach(({ event, payload }) => this.dispatch(event, payload));
  }

  connectSocket(): void {
    if (tutorialTransport) { tutorialTransport.connect(); return; }
    if (this.socket) return;
    this.socket = io(getWsUrl(), { transports: ['websocket'], timeout: 5000 });
    this.socket.onAny(this.receiveLive);
    this.socket.on('connect', () => this.receiveLive('connect', undefined));
    this.socket.on('disconnect', reason => this.receiveLive('disconnect', reason));
  }

  disconnectSocket(): void {
    if (tutorialTransport) { tutorialTransport.disconnect(); return; }
    this.socket?.disconnect();
    this.socket = null;
  }

  on<T = unknown>(event: string, handler: RuntimeEventHandler<T>): () => void {
    let handlers = this.subscriptions.get(event);
    if (!handlers) {
      handlers = new Set();
      this.subscriptions.set(event, handlers);
      this.bindTeachingEvent(event);
    }
    handlers.add(handler as RuntimeEventHandler);
    this.connectSocket();
    return () => { handlers.delete(handler as RuntimeEventHandler); };
  }

  onDeviceStatus(handler: RuntimeEventHandler<RuntimeDeviceStatusEnvelope>): () => void {
    return this.on(deviceStatusUpdateEvent, handler);
  }

  onConnect(handler: () => void): () => void { return this.on('connect', handler); }

  emit(event: string, payload?: unknown): void {
    if (tutorialTransport) { tutorialTransport.emit(event, payload); return; }
    this.connectSocket();
    this.socket?.emit(event, payload);
  }

  get connected(): boolean {
    return tutorialTransport ? tutorialTransport.connected : Boolean(this.socket?.connected);
  }
}

export const runtimeSocket = new RuntimeSocket();

function userPath(user: string) {
  return `/api/${encodeURIComponent(`users/${user}`)}`;
}

function furnacePresetPath(name: string) {
  // Encode the device subpath together so a preset named "." or ".." stays a name in the browser.
  return `/api/devices/furnace/${encodeURIComponent(`presets/${name}`)}`;
}

export const runtimeClient = {
  runtime: { snapshot: () => get<ExecutionSnapshot>('/api/runtime/snapshot') },
  workflows: {
    get: <T>(id: string) => get<T>(`/api/workflows/${encodeURIComponent(id)}`),
    toggleFavorite: <T = { id: string; isFavorite: boolean }>(id: string) =>
      post<T>(`/api/workflows/${encodeURIComponent(id)}/favorite`),
    updateName: <T = { id: string; name: string; updatedAt: string }>(id: string, name: string) =>
      post<T>(`/api/workflows/${encodeURIComponent(id)}/name`, { name }),
    summaries: <T>() => get<T>('/api/workflows/summaries'),
    map: <T>(params?: QueryParams) => get<T>('/api/workflows/map', params),
    executions: <T>(id: string, params?: QueryParams) =>
      get<T>(`/api/workflows/${encodeURIComponent(id)}/executions`, params),
    definition: <T>(id: string) => get<T>(`/api/workflows/${encodeURIComponent(id)}/definition`),
  },

  executions: {
    start: <T>(body: RequestBody) => post<T>('/api/executions', body),
    unrollPreview: (body: UnrollPreviewRequest) =>
      post<WorkflowUnrollPreview>('/api/executions/unroll-preview', body),
    estimate: <T>(body: RequestBody) => post<T>('/api/executions/estimate', body),
    list: <T>(params?: QueryParams) => get<T>('/api/executions', params),
    get: <T>(id: string) => get<T>(`/api/executions/${encodeURIComponent(id)}`),
    getReport: <T = ExecutionReport>(id: string, options?: { includeEnvironment: boolean }) =>
      get<T>(`/api/executions/${encodeURIComponent(id)}/report`, options && { include_environment: options.includeEnvironment }),
    stepEnvironment: (id: string, unrolledIndex: number) =>
      get<ReportEnvironment>(`/api/executions/${encodeURIComponent(id)}/steps/${unrolledIndex}/environment`),
    pause: <T = { message: string }>(id: string) => put<T>(`/api/executions/${encodeURIComponent(id)}/pause`),
    resume: <T = { message: string }>(id: string) => put<T>(`/api/executions/${encodeURIComponent(id)}/resume`),
    cancel: <T = { message: string }>(id: string) => del<T>(`/api/executions/${encodeURIComponent(id)}`),
    reset: <T = { success: boolean; message: string; timestamp: string }>() => post<T>('/api/executions/reset'),
  },

  devices: {
    serialPorts: () => get<SerialPortOption[]>('/api/devices/serial-ports'),
    furnace: {
      connect: <T>(config: FurnaceConnectRequest & { simulatorProfile?: string }) => post<T>('/api/devices/furnace/connect', config),
      disconnectDevice: <T = { device: string; connected: boolean }>() => post<T>('/api/devices/furnace/disconnect'),
      status: <T>() => get<T>('/api/devices/furnace/status'),
      runtimeStatus: () => get<RuntimeDeviceStatusEnvelope>('/api/devices/furnace/runtime/status'),
      commandLogs: <T = { logs: unknown[] }>() => get<T>('/api/devices/furnace/command-logs'),
      clearCommandLogs: <T = { logs: unknown[] }>() => post<T>('/api/devices/furnace/command-logs/clear'),
      run: <T>() => post<T>('/api/devices/furnace/run'),
      pause: <T>() => post<T>('/api/devices/furnace/pause'),
      stop: <T>() => post<T>('/api/devices/furnace/stop'),
      setSegment: <T>(segment: number) => post<T>('/api/devices/furnace/segment/set', { segment }),
      getProgramSegments: <T = { segments: unknown[] }>() => get<T>('/api/devices/furnace/program/segments'),
      setProgramSegments: <T>(segments: unknown[]) => post<T>('/api/devices/furnace/program/segments', { segments }),
      presets: {
        list: <T>() => get<T>('/api/devices/furnace/presets'),
        create: <T>(preset: RequestBody) => post<T>('/api/devices/furnace/presets', preset),
        get: <T>(name: string) => get<T>(furnacePresetPath(name)),
        update: <T>(name: string, segments: unknown[]) =>
          put<T>(furnacePresetPath(name), { segments }),
        delete: <T = { message: string }>(name: string) =>
          del<T>(furnacePresetPath(name)),
        clone: <T>(name: string, newName: string) =>
          post<T>(`${furnacePresetPath(name)}/clone`, { newName }),
        apply: <T>(name: string) => post<T>(`${furnacePresetPath(name)}/apply`),
      },
      activitySummary: <T>(params?: QueryParams) => get<T>('/api/devices/furnace/activity-summary', params),
      samples: <T>(params?: QueryParams) => get<T>('/api/devices/furnace/samples', params),
      temperatureLogs: <T>(params?: QueryParams) => get<T>('/api/devices/furnace/logs/temperature', params),
    },

    mfc: {
      connect: <T>(config: MfcConnectRequest & { simulatorProfile?: string }) => post<T>('/api/devices/mfc/connect', config),
      disconnectDevice: <T = { device: string; connected: boolean }>() => post<T>('/api/devices/mfc/disconnect'),
      status: <T>(address?: number) => get<T>('/api/devices/mfc/status', address === undefined ? undefined : { address }),
      runtimeStatus: () => get<RuntimeDeviceStatusEnvelope>('/api/devices/mfc/runtime/status'),
      commandLogs: <T = { logs: unknown[] }>() => get<T>('/api/devices/mfc/command-logs'),
      clearCommandLogs: <T = { logs: unknown[] }>() => post<T>('/api/devices/mfc/command-logs/clear'),
      scan: <T>(body: RequestBody = {}) => post<T>('/api/devices/mfc/scan', body),
      stopScan: <T = { active: boolean; message: string }>() => del<T>('/api/devices/mfc/scan'),
      devices: <T>() => get<T>('/api/devices/mfc/devices'),
      setpoint: <T>(body: RequestBody) => post<T>('/api/devices/mfc/setpoint', body),
      flowLogs: <T>(params?: QueryParams) => get<T>('/api/devices/mfc/logs/flow', params),
    },

    zahner: {
      connect: <T>(config: RequestBody) => post<T>('/api/devices/zahner-zennium/connect', config),
      disconnectDevice: <T = { device: string; connected: boolean }>() =>
        post<T>('/api/devices/zahner-zennium/disconnect'),
      status: <T>() => get<T>('/api/devices/zahner-zennium/status'),
      runtimeStatus: () => get<RuntimeDeviceStatusEnvelope>('/api/devices/zahner-zennium/runtime/status'),
      ports: <T = string[]>() => get<T>('/api/devices/zahner-zennium/ports'),
    },
  },

  users: {
    create: <T = CreateUserResponse>(body: RequestBody) => post<T>('/api/users', body),
    list: <T = UserListResponse>() => get<T>('/api/users'),
    delete: <T = { success: boolean; message: string }>(user: string, profileId: string) => del<T>(userPath(user), { profileId }),
    getSettings: <T = UserSettingsResponse>(user: string, profileId: string) => get<T>(`${userPath(user)}/settings`, { profileId }),
    saveSettings: <T>(user: string, settings: RequestBody, profileId: string) => put<T>(`${userPath(user)}/settings`, settings, { profileId }),
    saveSettingsSection: <T>(user: string, section: string, value: RequestBody, profileId: string) =>
      put<T>(`${userPath(user)}/settings/${encodeURIComponent(section)}`, value, { profileId }),
    testEmail: <T>(user: string, profileId: string) => post<T>(`${userPath(user)}/settings/test-email`, undefined, { profileId }),
  },

  files: {
    validateRunMetadata: (body: RunMetadataValidationRequest) =>
      post<RunMetadataValidationResult>('/api/files/validate-run-metadata', body),
    projects: <T = { success: boolean; projects: string[] }>(user: string) => get<T>('/api/files/projects', { user }),
    deleteProject: <T = { success: boolean; message: string }>(projectName: string, user: string) =>
      del<T>(`/api/files/projects/${encodeURIComponent(projectName)}`, { user }),
    browseSystemPath: <T = { success: boolean; path?: string; message?: string }>() =>
      get<T>('/api/files/browse-system-path'),
  },
};
