import { ModeConfig } from '../types';

export const schoolConfig: ModeConfig = {
  id: 'school',
  name: 'School Mode',
  description: 'Guided learning with basic 3D tools',
  icon: '🏫',
  color: '#4CAF50',

  features: {
    draw: true,
    modify: true,
    materials: true,
    export: true,
    advanced: false,
    csg: false,
    measurements: true,
  },

  tools: {
    'select': true,
    'move': true,
    'rotate': true,
    'object': true,
    'rectangle': true,
    'circle': true,
    'extrude': true,
    'measure': true,
  },

  ui: {
    layout: 'guided',
    showGrid: true,
    showAxis: true,
    showDimensions: true,
    showProperties: true,
    showLayers: false,
    showHistory: true,
    simplifiedControls: true,
    guidedMode: true,
    tooltips: 'hover',
  },

  performance: {
    maxObjects: 50,
    maxVertices: 50000,
    shadowQuality: 'medium',
    antialiasing: true,
    postProcessing: false,
  },

  restrictions: {
    maxUndoSteps: 20,
    allowFileImport: true,
    allowCloudSync: true,
  },
};
