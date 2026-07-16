/**
 * @deprecated Import from '@/engine/edgeOps' directory instead.
 * This file re-exports for backward compatibility.
 */
export { objectToCSG } from './edgeOps/objectToCSG';
export { detectEdges, findClosestEdge, getInFacePerp } from './edgeOps/edgeDetection';
export { applyChamferToEdge } from './edgeOps/chamfer';
export { applyFilletToEdge } from './edgeOps/fillet';
export type { Edge } from './edgeOps/edgeDetection';
