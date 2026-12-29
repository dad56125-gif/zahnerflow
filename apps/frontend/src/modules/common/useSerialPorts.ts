import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { SerialPortOption } from '@zahnerflow/types';
import { runtimeClient } from '../../runtimeClient';
import { onTutorialTransportChange, tutorialTransport, workspaceGeneration } from '../../tutorialEnvironment';

export type SerialDevice = NonNullable<SerialPortOption['rememberedDevice']>;

const simulatorPort: SerialPortOption = {
  port: 'COM_SIMULATOR', adapterId: null, rememberedDevice: null, inUseBy: null,
};

export function useSerialPorts(device: SerialDevice, enabled: boolean, simulator: boolean) {
  const transport = useSyncExternalStore(onTutorialTransportChange, () => tutorialTransport);
  const [ports, setPorts] = useState<SerialPortOption[]>([]);
  const [manual, setManual] = useState<SerialPortOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<symbol | null>(null);

  const refresh = useCallback(async () => {
    const id = Symbol();
    request.current = id;
    const generation = workspaceGeneration;
    const current = () => id === request.current && generation === workspaceGeneration;
    setLoading(true);
    setFailed(false);
    try {
      const items = simulator ? [simulatorPort] : await runtimeClient.devices.serialPorts();
      if (!current()) return;
      setPorts(items);
      // 人工改选只跟随同一条可确认的转接线，不能让复用的 COM 号继承选择。
      setManual(previous => previous?.adapterId
        ? items.find(item => item.adapterId === previous.adapterId && !item.inUseBy) ?? null
        : null);
    } catch {
      if (!current()) return;
      setPorts([]);
      setManual(null);
      setFailed(true);
    } finally {
      if (current()) setLoading(false);
    }
  }, [simulator]);

  useEffect(() => {
    setPorts([]);
    setManual(null);
    if (enabled) void refresh();
    return () => { request.current = null; };
  }, [device, enabled, refresh, transport]);

  const match = ports.find(item => item.adapterId && item.rememberedDevice === device && !item.inUseBy);
  const selected = simulator ? simulatorPort : manual ?? match;
  return { ports, selected, automatic: !!match && !manual, select: setManual, refresh, loading, failed };
}
