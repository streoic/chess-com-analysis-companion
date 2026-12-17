export type Orientation = 'white' | 'black';

export interface Settings {
  enabled: boolean;
  elo: number;
  depth: number;
  showArrows: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  elo: 1500,
  depth: 12,
  showArrows: true,
};

export interface BridgeState {
  fen: string | null;
  orientation: Orientation | null;
  error?: string;
}

export interface AnalyzeRequest {
  type: 'analyze';
  id: number;
  fen: string;
  depth: number;
  elo: number;
}

export interface EngineResult {
  type: 'result';
  id: number;
  bestmove: string;
}
