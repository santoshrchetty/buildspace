/**
 * Edge operations — barrel export.
 *
 * All geometry is stored and operated on in world coordinates.
 * Profile planes are consumed as metadata — never inferred from vertices.
 */
export { objectToCSG } from './objectToCSG';
export { detectEdges, findClosestEdge, getInFacePerp } from './edgeDetection';
export { applyChamferToEdge } from './chamfer';
export { applyFilletToEdge } from './fillet';
export type { Edge } from './edgeDetection';
