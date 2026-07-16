import { create } from 'zustand';
import * as THREE from 'three';

export type PlaneType = 'xy' | 'xz' | 'yz';

function makePlane(type: PlaneType, offset: number): THREE.Plane {
  switch (type) {
    case 'xy': return new THREE.Plane(new THREE.Vector3(0, 1, 0), -offset);
    case 'xz': return new THREE.Plane(new THREE.Vector3(0, 0, 1), -offset);
    case 'yz': return new THREE.Plane(new THREE.Vector3(1, 0, 0), -offset);
  }
}

interface PlaneState {
  planeType: PlaneType;
  offset: number;
  threePlane: THREE.Plane;
  setPlane: (type: PlaneType) => void;
  setOffset: (offset: number) => void;
}

export const usePlaneStore = create<PlaneState>((set, get) => ({
  planeType: 'xy',
  offset: 0,
  threePlane: makePlane('xy', 0),
  setPlane: (planeType) => set({ planeType, threePlane: makePlane(planeType, get().offset) }),
  setOffset: (offset) => set({ offset, threePlane: makePlane(get().planeType, offset) }),
}));
