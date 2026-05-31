// modes/types.ts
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

// modes/configs/preschool.config.ts
export const preschoolConfig: ModeConfig = {
  id: 'preschool',
  name: 'Preschool Mode',
  description: 'Simple shapes and colors for young learners',
  icon: '🎨',
  color: '#FF6B9D',

  features: {
    draw: true,
    modify: false,
    materials: true, // Only basic colors
    export: false,
    advanced: false,
    csg: false,
    measurements: false,
  },

  tools: {
    'select': true,
    'box': true,
    'sphere': true,
    'cylinder': true,
    'color': true,
    // All other tools disabled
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

// modes/configs/school.config.ts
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
    export: true, // Simple formats only
    advanced: false,
    csg: false,
    measurements: true,
  },

  tools: {
    'select': true,
    'move': true,
    'rotate': true,
    'box': true,
    'sphere': true,
    'cylinder': true,
    'rectangle': true,
    'circle': true,
    'extrude': true,
    'color': true,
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

// modes/configs/student.config.ts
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
    // All tools enabled
    'select': true,
    'move': true,
    'rotate': true,
    'scale': true,
    'box': true,
    'sphere': true,
    'cylinder': true,
    'rectangle': true,
    'circle': true,
    'polyline': true,
    'arc': true,
    'wall': true,
    'extrude': true,
    'pushpull': true,
    'fillet': true,
    'chamfer': true,
    'union': true,
    'subtract': true,
    'intersect': true,
    'material': true,
    'measure': true,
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

// modes/configs/pro.config.ts
export const proConfig: ModeConfig = {
  id: 'pro',
  name: 'Professional Mode',
  description: 'Advanced modeling tools for professionals',
  icon: '💼',
  color: '#9C27B0',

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
    // All tools enabled + pro-only tools
    'select': true,
    'move': true,
    'rotate': true,
    'scale': true,
    'box': true,
    'sphere': true,
    'cylinder': true,
    'rectangle': true,
    'circle': true,
    'polyline': true,
    'arc': true,
    'wall': true,
    'extrude': true,
    'pushpull': true,
    'fillet': true,
    'chamfer': true,
    'union': true,
    'subtract': true,
    'intersect': true,
    'material': true,
    'measure': true,
    'array': true,
    'mirror': true,
    'shell': true,
    'offset': true,
  },

  ui: {
    layout: 'advanced',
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
    maxObjects: 1000,
    maxVertices: 1000000,
    shadowQuality: 'high',
    antialiasing: true,
    postProcessing: true,
  },

  restrictions: {
    maxUndoSteps: 100,
    allowFileImport: true,
    allowCloudSync: true,
  },
};

// modes/ModeContext.tsx
import { createContext, useContext, ReactNode } from 'react';
import { ModeType, ModeConfig } from './types';

interface ModeContextValue {
  currentMode: ModeType;
  config: ModeConfig;
  setMode: (mode: ModeType) => void;
  isFeatureEnabled: (feature: keyof ModeConfig['features']) => boolean;
  isToolEnabled: (toolId: string) => boolean;
}

const ModeContext = createContext<ModeContextValue | undefined>(undefined);

export const useMode = () => {
  const context = useContext(ModeContext);
  if (!context) {
    throw new Error('useMode must be used within ModeProvider');
  }
  return context;
};

export { ModeContext };

// modes/ModeProvider.tsx
import { useState, useMemo, ReactNode } from 'react';
import { ModeContext } from './ModeContext';
import { ModeType, ModeConfig } from './types';
import { preschoolConfig } from './configs/preschool.config';
import { schoolConfig } from './configs/school.config';
import { studentConfig } from './configs/student.config';
import { proConfig } from './configs/pro.config';

const MODE_CONFIGS: Record<ModeType, ModeConfig> = {
  preschool: preschoolConfig,
  school: schoolConfig,
  student: studentConfig,
  pro: proConfig,
};

interface ModeProviderProps {
  children: ReactNode;
  initialMode?: ModeType;
}

export function ModeProvider({ children, initialMode = 'student' }: ModeProviderProps) {
  const [currentMode, setCurrentMode] = useState<ModeType>(initialMode);

  const value = useMemo(() => {
    const config = MODE_CONFIGS[currentMode];

    return {
      currentMode,
      config,
      setMode: setCurrentMode,
      isFeatureEnabled: (feature: keyof ModeConfig['features']) => {
        return config.features[feature];
      },
      isToolEnabled: (toolId: string) => {
        return config.tools[toolId] ?? false;
      },
    };
  }, [currentMode]);

  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

// modes/guards/FeatureGuard.tsx
import { ReactNode } from 'react';
import { useMode } from '../ModeContext';
import { ModeConfig } from '../types';

interface FeatureGuardProps {
  feature: keyof ModeConfig['features'];
  children: ReactNode;
  fallback?: ReactNode;
}

export function FeatureGuard({ feature, children, fallback = null }: FeatureGuardProps) {
  const { isFeatureEnabled } = useMode();

  if (!isFeatureEnabled(feature)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}

// modes/guards/ToolGuard.tsx
import { ReactNode } from 'react';
import { useMode } from '../ModeContext';

interface ToolGuardProps {
  toolId: string;
  children: ReactNode;
  fallback?: ReactNode;
}

export function ToolGuard({ toolId, children, fallback = null }: ToolGuardProps) {
  const { isToolEnabled } = useMode();

  if (!isToolEnabled(toolId)) {
    return <>{fallback}</>;
  }

  return <>{children}</>;
}

// Example usage in UI:
/*
import { useMode } from '@/modes/ModeContext';
import { FeatureGuard } from '@/modes/guards/FeatureGuard';
import { ToolGuard } from '@/modes/guards/ToolGuard';

function Toolbar() {
  const { config } = useMode();

  return (
    <div className="toolbar">
      <ToolGuard toolId="box">
        <IconButton icon="cube" onClick={() => activateTool('box')} />
      </ToolGuard>

      <ToolGuard toolId="fillet">
        <IconButton icon="fillet" onClick={() => activateTool('fillet')} />
      </ToolGuard>

      <FeatureGuard feature="csg">
        <div className="csg-tools">
          <IconButton icon="union" onClick={() => activateTool('union')} />
          <IconButton icon="subtract" onClick={() => activateTool('subtract')} />
        </div>
      </FeatureGuard>
    </div>
  );
}
*/
