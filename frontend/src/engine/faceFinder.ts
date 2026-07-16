/**
 * faceFinder.ts — backward-compat re-export from faceFinder/ module.
 * @deprecated Import from '@/engine/faceFinder' directly.
 */
export {
  findEnclosingFace,
  findEnclosingFaceWithExtra,
  findEnclosingFaceLegacy,
  tryAutoFace,
  collectPlanarEdges,
  splitAtIntersections,
  traceEnclosingFace,
  polygonKey,
} from './faceFinder/index';

export type { PlanarEdge, FaceResult } from './faceFinder/index';
