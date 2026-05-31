import { ModeConfig } from '../types';

export const preschoolConfig: ModeConfig = {
  id: 'preschool',
  name: 'Preschool Mode',
  description: 'Simple shapes and colors for young learners',
  icon: '🎨',
  color: '#FF6B9D',

  features: {
    draw: true,
    modify: false,
    materials: true,
    export: false,
    advanced: false,
    csg: false,
    measurements: false,
  },

  tools: {
    'select': true,
    'object': true,
  },

  ui: {
    layout: 'simple',
    showGrid: false,
    showAxis: false,
    showDimensions: false,
    showProperties: false,
    showLayers: false,
    showHistory: false,
    simplifiedControls: true,
    guidedMode: true,
    tooltips: 'always',
  },

  performance: {
    maxObjects: 20,
    maxVertices: 10000,
    shadowQuality: 'low',
    antialiasing: false,
    postProcessing: false,
  },

  restrictions: {
    maxUndoSteps: 5,
    allowFileImport: false,
    allowCloudSync: false,
  },
};
