import { ModeConfig } from '../types';

export const studentConfig: ModeConfig = {
  id: 'student',
  name: 'Student Mode',
  description: 'Full creator tools for design students',
  icon: '🎓',
  color: '#2196F3',

  features: {
    draw: true,
    modify: true,
    materials: true,
    export: true,
    advanced: true,
    csg: true,
    measurements: true,
  },

  tools: {
    'select': true,
    'move': true,
    'rotate': true,
    'pan': true,
    'object': true,
    'rectangle': true,
    'circle': true,
    'line': true,
    'arc': true,
    'wall': true,
    'extrude': true,
    'pushpull': true,
    'fillet': true,
    'chamfer': true,
    'join': true,
    'cut': true,
    'trim': true,
    'measure': true,
    'floor': true,
  },

  ui: {
    layout: 'standard',
    showGrid: true,
    showAxis: true,
    showDimensions: true,
    showProperties: true,
    showLayers: true,
    showHistory: true,
    simplifiedControls: false,
    guidedMode: false,
    tooltips: 'hover',
  },

  performance: {
    maxObjects: 200,
    maxVertices: 200000,
    shadowQuality: 'high',
    antialiasing: true,
    postProcessing: true,
  },

  restrictions: {
    maxUndoSteps: 50,
    allowFileImport: true,
    allowCloudSync: true,
  },
};
