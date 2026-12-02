import React, { memo, useState, useEffect } from 'react';
import type { ProgramSegment } from '../../modules/furnace/furnaceTypes';
import { segmentInputsFrom, validateSegmentInputs, type SegmentInputs } from '../../modules/furnace/segmentValidation';
import { SpacedCjkText } from '../common/SpacedCjkText';
import { ConfirmDialog } from '../shared/ConfirmDialog';
import { useAppStore } from '../../state/appStore';
import { SegmentEditor } from './components/SegmentEditor';

interface ProgramEditorProps {
  segments: ProgramSegment[];
  isConnected: boolean;
  isLoading: boolean;
  onRead: () => Promise<ProgramSegment[] | null>;
  onWrite: (segments: ProgramSegment[]) => Promise<boolean>;
}

export const ProgramEditor: React.FC<ProgramEditorProps> = memo(({
  segments, isConnected, isLoading, onRead, onWrite,
}) => {
  const [inputs, setInputs] = useState<SegmentInputs>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingWrite, setPendingWrite] = useState<ProgramSegment[] | null>(null);

  useEffect(() => {
    setInputs(segmentInputsFrom(segments));
    setErrors({});
  }, [segments]);

  const handleWrite = () => {
    const result = validateSegmentInputs(inputs, 'write');
    setErrors(result.errors);
    const notify = useAppStore.getState().addNotification;
    if (Object.keys(result.errors).length) {
      notify({ type: 'warning', title: '输入有误', message: '请修正标记的程序段后再写入。' });
      return;
    }
    if (!result.segments.length) {
      notify({ type: 'warning', title: '数据为空', message: '请输入至少一个程序段的温度或时间数据！' });
      return;
    }
    setPendingWrite(result.segments);
  };

  return (
    <div className="presets-tab">
      <div className="control-bar">
        <button
          className="btn btn--sm btn--primary"
          onClick={() => void onRead()}
          disabled={!isConnected || isLoading}
        >
          {isLoading ? <SpacedCjkText text="读取中..." /> : <SpacedCjkText text="读取程序段" />}
        </button>
        <button
          className="btn btn--sm btn--success"
          onClick={handleWrite}
          disabled={!isConnected || isLoading}
        >
          {isLoading ? <SpacedCjkText text="写入中..." /> : <SpacedCjkText text="写入程序段" />}
        </button>
      </div>
      <SegmentEditor isConnected={isConnected} inputs={inputs} setInputs={setInputs}
        errors={errors} setErrors={setErrors} />
      <ConfirmDialog
        open={pendingWrite !== null}
        title="写入程序段"
        message="确认写入程序段到管式炉？"
        confirmText="确认写入"
        variant="warning"
        onOpenChange={open => { if (!open) setPendingWrite(null); }}
        onConfirm={() => {
          if (pendingWrite && isConnected && !isLoading) {
            void onWrite(pendingWrite);
          }
        }}
      />
    </div>
  );
});
