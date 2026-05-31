'use client';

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
