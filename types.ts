export enum RenderStatus {
  PENDING = 'PENDING',
  GENERATING_SCRIPT = 'GENERATING_SCRIPT',
  GENERATING_CODE = 'GENERATING_CODE',
  RENDERING = 'RENDERING',
  COMPLETED = 'COMPLETED',
  ERROR = 'ERROR',
}

export interface Scene {
  id: string;
  order: number;
  title: string;
  description: string;
  code: string;
  status: RenderStatus;
  videoUrl?: string; // Placeholder for the rendered video/gif
  thumbnailUrl?: string;
  lastError?: string;
  duration: number; // in seconds
}

export interface Project {
  id: string;
  topic: string;
  scenes: Scene[];
  script: string;
  isStitching: boolean;
  finalVideoUrl?: string;
}

export type GenerationStep = 
  | 'idle' 
  | 'analyzing' 
  | 'planning' 
  | 'coding' 
  | 'rendering' 
  | 'complete';
