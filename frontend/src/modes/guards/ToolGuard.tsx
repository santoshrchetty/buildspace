'use client';

'use client';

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
