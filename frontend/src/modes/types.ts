export type ModeType = 'preschool' | 'school' | 'student' | 'pro';

export interface ModeConfig {
  id: ModeType;
  name: string;
  description: string;
  icon: string;
  color: string;
  
  features: {
    draw: boolean;
    modify: boolean;
    materials: boolean;
    export: boolean;
    advanced: boolean;
    csg: boolean;
    measurements: boolean;
  };

  tools: Record<string, boolean>;

  ui: {
    layout: 'simple' | 'guided' | 'standard' | 'advanced';
    showGrid: boolean;
    showAxis: boolean;
    showDimensions: boolean;
    showProperties: boolean;
    showLayers: boolean;
    showHistory: boolean;
    simplifiedControls: boolean;
    guidedMode: boolean;
    tooltips: 'always' | 'hover' | 'never';
  };

  performance: {
    maxObjects: number;
    maxVertices: number;
    shadowQuality: 'none' | 'low' | 'medium' | 'high';
    antialiasing: boolean;
    postProcessing: boolean;
  };

  restrictions: {
    maxUndoSteps: number;
    allowFileImport: boolean;
    allowCloudSync: boolean;
  };
}
