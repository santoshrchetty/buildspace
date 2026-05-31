'use client';

import { createContext, useContext } from 'react';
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
export type { ModeContextValue };
