import type { WorkflowNode } from '@zahnerflow/types';

export interface TutorialCheck {
  selector?: string;
  absent?: boolean;
  text?: string;
  count?: number;
  nodeTypes?: string[];
  parameter?: [string, string, number];
  phase?: string;
  selected?: string;
  user?: string;
  chartPoints?: number;
  selectedId?: string;
  nodeParameter?: [string, string, number | string | boolean];
}

export interface TutorialStep {
  title: string;
  text: string;
  target: string;
  action?: 'click' | 'type' | 'drag' | 'context' | 'hold';
  value?: string;
  destination?: string;
  check: TutorialCheck;
}

export interface TutorialLesson {
  id: string;
  group: string;
  title: string;
  summary: string;
  outline: { title: string; text: string }[];
  seed: 'empty' | 'ocp' | 'sequence' | 'loop';
  steps: TutorialStep[];
  initialNodes?: WorkflowNode[];
}
