import React, { memo, useState, useEffect, useCallback, useRef } from 'react';
import type { DeviceError, FurnacePresetMeta, ProgramSegment } from '../../modules/furnace/furnaceTypes';
import { runtimeClient } from '../../runtimeClient';
import { ControlBar } from './components/ControlBar';
import { SegmentEditor } from './components/SegmentEditor';
import { segmentInputsFrom, validateSegmentInputs, type SegmentInputs } from '../../modules/furnace/segmentValidation';
import { toFurnaceDeviceError } from '../../modules/furnace/furnaceError';
import { FurnaceErrorBanner } from './FurnaceErrorBanner';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useAppStore } from '../../state/appStore';

interface PresetManagerProps {
  presets: FurnacePresetMeta[];
  isConnected: boolean;
  isLoading: boolean;
  onSetSegments: (segments: ProgramSegment[]) => Promise<boolean>;
  onGetSegments: () => Promise<ProgramSegment[] | null>;
  onLoadPresets: () => Promise<boolean>;
  onCreatePreset: (preset: { name: string; segments: ProgramSegment[]; summary?: string }) => Promise<boolean>;
  onUpdatePreset: (name: string, segments: ProgramSegment[]) => Promise<boolean>;
}

export const PresetManager: React.FC<PresetManagerProps> = memo(({
  presets,
  isConnected,
  isLoading,
  onSetSegments,
  onGetSegments,
  onLoadPresets,
  onCreatePreset,
  onUpdatePreset,
}) => {
  const [inputs, setInputs] = useState<SegmentInputs>({});
  const [currentPresetName, setCurrentPresetName] = useState('');
  const [selectedPresetName, setSelectedPresetName] = useState('');
  const [validationErrors, setValidationErrors] = useState<{ [key: string]: string }>({});
  const [presetError, setPresetError] = useState<DeviceError | null>(null);
  // 预设选择/读取运行的请求代次，用于拒绝乱序旧回包
  const presetRequestRef = useRef(0);

  useEffect(() => () => {
    presetRequestRef.current += 1;
  }, []);

  // 预设选择处理 - 选中即加载预设数据到输入框，不影响名称输入框
  const handlePresetSelect = useCallback(async (presetName: string) => {
    const requestId = ++presetRequestRef.current;
    setPresetError(null);
    if (!presetName) {
      setSelectedPresetName('');
      return;
    }
    try {
      const preset = await runtimeClient.devices.furnace.presets.get<{ segments: ProgramSegment[] }>(presetName);
      if (requestId !== presetRequestRef.current) return;
      setSelectedPresetName(presetName);
      setInputs(segmentInputsFrom(preset.segments));
      setValidationErrors({});
    } catch (error) {
      if (requestId !== presetRequestRef.current) return;
      setPresetError(toFurnaceDeviceError(error, '读取预设失败'));
      console.error('Failed to load preset:', error);
    }
  }, []);

  const [confirmation, setConfirmation] = useState<{ action: 'write' | 'overwrite'; segments: ProgramSegment[] } | null>(null);

  const executeWrite = useCallback(async (segments: ProgramSegment[]) => {
    setPresetError(null);
    if (await onSetSegments(segments)) await onGetSegments();
  }, [onGetSegments, onSetSegments]);

  const validatedInputs = (action: 'write' | 'save') => {
    const result = validateSegmentInputs(inputs, action);
    setValidationErrors(result.errors);
    const notify = useAppStore.getState().addNotification;
    if (Object.keys(result.errors).length) {
      notify({ type: 'warning', title: '输入有误', message: '请修正标记的程序段后再继续。' });
      return null;
    }
    if (!result.segments.length) {
      notify({ type: 'warning', title: '数据为空', message: '请输入至少一个程序段的温度或时间数据！' });
      return null;
    }
    return result.segments;
  };

  const handleWrite = () => {
    const segments = validatedInputs('write');
    if (segments) setConfirmation({ action: 'write', segments });
  };

  // 新建处理 - 清空数据和输入框，脱钩下拉菜单
  const handleNew = useCallback(() => {
    presetRequestRef.current += 1;
    setInputs({});
    setCurrentPresetName('');
    setSelectedPresetName('');
    setValidationErrors({});
  }, []);

  const executeSave = useCallback(async (validatedSegments: ProgramSegment[], isOverwrite: boolean) => {
    const notify = useAppStore.getState().addNotification;
    try {
      const saved = isOverwrite
        ? await onUpdatePreset(currentPresetName, validatedSegments)
        : await onCreatePreset({
          name: currentPresetName,
          segments: validatedSegments,
          summary: `预设程序段：${currentPresetName}`
        });

      if (!saved) return;

      await onLoadPresets();
      notify({ type: 'success', title: '保存成功', message: `预设 "${currentPresetName}" 保存成功！` });
    } catch (error) {
      const deviceError = toFurnaceDeviceError(error, '保存失败');
      setPresetError(deviceError);
      console.error('Failed to save preset:', error);
      notify({ type: 'error', title: '保存失败', message: deviceError.message });
    }
  }, [currentPresetName, onCreatePreset, onLoadPresets, onUpdatePreset]);

  // 保存处理 - 校验输入框，智能判断覆盖或新建
  const handleSave = async () => {
    const notify = useAppStore.getState().addNotification;
    if (!currentPresetName.trim()) {
      notify({ type: 'warning', title: '缺少名称', message: '请输入预设名称！' });
      return;
    }

    const segments = validatedInputs('save');
    if (!segments) return;
    setPresetError(null);
    if (presets.some(p => p.name === currentPresetName)) {
      setConfirmation({ action: 'overwrite', segments });
      return;
    }
    await executeSave(segments, false);
  };

  // 读取运行处理 - 直接从设置程序段复制数据到预设程序段
  const handleLoadRun = useCallback(async () => {
    const requestId = ++presetRequestRef.current;
    setPresetError(null);
    try {
      const loadedSegments = await onGetSegments();
      if (requestId !== presetRequestRef.current) return;
      if (!loadedSegments) return;
      setInputs(segmentInputsFrom(loadedSegments));
      setCurrentPresetName('');
      setSelectedPresetName('');
      setValidationErrors({});
    } catch (error) {
      if (requestId !== presetRequestRef.current) return;
      setPresetError(toFurnaceDeviceError(error, '读取运行程序段失败'));
      console.error('Failed to load running segments:', error);
    }
  }, [onGetSegments]);

  const hasValidData = Object.values(inputs).some(value => value.trim() !== '');

  return (
    <div className="presets-tab">
      {presetError && (
        <FurnaceErrorBanner
          error={presetError}
          onClear={() => setPresetError(null)}
        />
      )}

      {/* 顶部控制栏 */}
      <ControlBar
        presets={presets}
        isConnected={isConnected}
        isLoading={isLoading}
        current_preset_name={currentPresetName}
        selected_preset_name={selectedPresetName}
        has_valid_data={hasValidData}
        on_preset_select={handlePresetSelect}
        on_write={handleWrite}
        on_preset_name_change={setCurrentPresetName}
        on_new={handleNew}
        on_save={handleSave}
        on_load_run={handleLoadRun}
      />

      {/* 程序段编辑器 */}
      <SegmentEditor
        isConnected={isConnected}
        inputs={inputs}
        setInputs={setInputs}
        errors={validationErrors}
        setErrors={setValidationErrors}
      />

      <ConfirmDialog
        open={confirmation !== null}
        title={confirmation?.action === 'overwrite' ? '覆盖预设' : '写入程序段'}
        message={confirmation?.action === 'overwrite' ? `确认覆盖预设 [${currentPresetName}] 吗？` : '确认写入程序段到管式炉？'}
        confirmText="确认"
        variant="warning"
        onOpenChange={open => { if (!open) setConfirmation(null); }}
        onConfirm={() => {
          if (!confirmation || !isConnected || isLoading) return;
          return confirmation.action === 'write'
            ? executeWrite(confirmation.segments)
            : executeSave(confirmation.segments, true);
        }}
      />
    </div>
  );
});
