'use client';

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
