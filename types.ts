
export interface SceneDescription {
  id: string;
  timestamp: number;
  text: string;
  trigger: 'change' | 'interval' | 'fallback';
  analysis?: SceneAnalysis;
}

export interface SceneAnalysis {
  isPersonVisible: boolean;
  personCount: number;
  personLocation: string;
  activity: 'sitting' | 'standing' | 'typing' | 'looking_at_screen' | 'gesturing' | 'other';
  activityDetail?: string;
  visibleObjects: string[];
  hasSignificantChange: boolean;
  finalDescription: string;
}

export interface AnalysisState {
  isAnalyzing: boolean;
  isQuotaExceeded: boolean;
  lastAnalysisTime: number;
  error: string | null;
}

export interface AppSettings {
  isMuted: boolean;
  sensitivity: number;
}

export interface Diagnostics {
  cameraActive: boolean;
  frameCaptured: boolean;
  frameBrightness: 'OK' | 'BLACK' | 'UNKNOWN';
  lastCaptureTime: number;
  resolution: string;
  latencyMs: number;
  droppedFrames: number;
}
