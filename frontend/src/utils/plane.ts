'use client';

import type { PlaneType } from '@/engine/sketchPlane';

// Coordinate convention: X=horizontal, Y=horizontal depth, Z=vertical (up)
// Three.js uses Y-up internally, so Three.js Y = world Z, Three.js Z = world Y.
//
// PlaneType UV mapping (u,v → world x,y,z):
//   'xy'  — ground plane  (Z=offset): u=X, v=Y  → [u, v, offset]  (Three.js: [u, offset, v])
//   'xz'  — front plane   (Y=offset): u=X, v=Z  → [u, offset, v]  (Three.js: [u, v, offset])
//   'yz'  — side plane    (X=offset): u=Y, v=Z  → [offset, u, v]  (Three.js: [offset, v, u])
//
// All Three.js positions are stored as [threeX, threeY, threeZ] = [worldX, worldZ, worldY].

export function planeUVToWorld(
    point: [number, number],
    planeType: PlaneType,
    offset: number,
): [number, number, number] {
    const [u, v] = point;
    // Returns Three.js [x, y, z] where Three.js y = world Z, Three.js z = world Y
    if (planeType === 'xy') return [u, offset, v];   // ground: Z=offset, u=X, v=Y(depth)
    if (planeType === 'xz') return [u, v, offset];   // front:  Y=offset, u=X, v=Z(up)
    return [offset, v, u];                            // side:   X=offset, u=Y(depth), v=Z(up)
}

export function worldToPlaneUV(
    world: [number, number, number],
    planeType: PlaneType,
): [number, number] {
    const [x, y, z] = world; // Three.js coords: y=worldZ(up), z=worldY(depth)
    if (planeType === 'xy') return [x, z];   // u=X, v=Y(depth)
    if (planeType === 'xz') return [x, y];   // u=X, v=Z(up)
    return [z, y];                            // u=Y(depth), v=Z(up)
}

export function projectWorldToPlane(
    world: [number, number, number],
    planeType: PlaneType,
    offset: number,
): [number, number, number] {
    const uv = worldToPlaneUV(world, planeType);
    return planeUVToWorld(uv, planeType, offset);
}

export function planeAxisValue(
    world: [number, number, number],
    planeType: PlaneType,
): number {
    if (planeType === 'xy') return world[1]; // Three.js Y = world Z (vertical offset)
    if (planeType === 'xz') return world[2]; // Three.js Z = world Y (depth offset)
    return world[0];                          // Three.js X = world X (side offset)
}
