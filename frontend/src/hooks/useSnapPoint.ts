'use client';

/**
 * Legacy compatibility wrapper — delegates to the new unified snap engine.
 * Tools still import useSnapPoint() and get back SnapPreview; internally
 * this calls useSnap() so there's only one snapping implementation.
 *
 * @deprecated Migrate tools to useSnap() directly, then remove this file.
 */
import { useCallback } from 'react';
import type { SnapPreview, SnapTargetType } from '@/engine/snapManager';
import { useSnap } from './useSnap';
import { SnapType, type SnapResult } from '@/engine/snapping';

const TYPE_MAP: Record<SnapType, SnapTargetType> = {
  [SnapType.Endpoint]: 'vertex',
  [SnapType.Intersection]: 'intersection',
  [SnapType.Midpoint]: 'midpoint',
  [SnapType.Center]: 'center',
  [SnapType.Nearest]: 'edge',
  [SnapType.Grid]: 'grid',
  [SnapType.None]: 'plane',
};

export function useSnapPoint(selectedIds?: string[]) {
  const getSnap = useSnap(selectedIds);

  const getSnapLegacy = useCallback(
    (nativeEvent: PointerEvent): SnapPreview | null => {
      const result = getSnap(nativeEvent);
      if (!result) return null;
      return snapResultToPreview(result);
    },
    [getSnap],
  );

  return getSnapLegacy;
}

function snapResultToPreview(r: SnapResult): SnapPreview {
  const targetType = TYPE_MAP[r.type] ?? 'plane';
  return {
    actualPoint: r.world,
    projectedPoint: r.world, // new engine always returns on-plane points
    target: {
      point: r.world,
      normal: [0, 1, 0],
      type: targetType,
      label: r.label,
      objectId: r.objectId,
    },
    label: r.label,
    uv: r.uv,
  };
}
