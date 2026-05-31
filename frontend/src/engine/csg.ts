/**
 * Minimal CSG (Constructive Solid Geometry) for Three.js BufferGeometry.
 * Based on the BSP tree algorithm.
 */
import * as THREE from 'three';

// --- Data structures ---

class CSGVertex {
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  constructor(pos: THREE.Vector3, normal: THREE.Vector3) {
    this.pos = pos.clone();
    this.normal = normal.clone();
  }
  clone() { return new CSGVertex(this.pos, this.normal); }
  flip() { this.normal.negate(); }
  interpolate(other: CSGVertex, t: number) {
    return new CSGVertex(
      this.pos.clone().lerp(other.pos, t),
      this.normal.clone().lerp(other.normal, t).normalize()
    );
  }
}

class CSGPlane {
  normal: THREE.Vector3;
  w: number;
  static EPSILON = 1e-5;

  constructor(normal: THREE.Vector3, w: number) {
    this.normal = normal;
    this.w = w;
  }

  static fromPoints(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) {
    const n = new THREE.Vector3().crossVectors(
      new THREE.Vector3().subVectors(b, a),
      new THREE.Vector3().subVectors(c, a)
    ).normalize();
    return new CSGPlane(n, n.dot(a));
  }

  clone() { return new CSGPlane(this.normal.clone(), this.w); }
  flip() { this.normal.negate(); this.w = -this.w; }

  splitPolygon(polygon: CSGPolygon, coplanarFront: CSGPolygon[], coplanarBack: CSGPolygon[], front: CSGPolygon[], back: CSGPolygon[]) {
    const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;
    let polygonType = 0;
    const types: number[] = [];

    for (const v of polygon.vertices) {
      const t = this.normal.dot(v.pos) - this.w;
      const type = (t < -CSGPlane.EPSILON) ? BACK : (t > CSGPlane.EPSILON) ? FRONT : COPLANAR;
      polygonType |= type;
      types.push(type);
    }

    switch (polygonType) {
      case COPLANAR:
        (this.normal.dot(polygon.plane.normal) > 0 ? coplanarFront : coplanarBack).push(polygon);
        break;
      case FRONT:
        front.push(polygon);
        break;
      case BACK:
        back.push(polygon);
        break;
      case SPANNING: {
        const f: CSGVertex[] = [], b: CSGVertex[] = [];
        for (let i = 0; i < polygon.vertices.length; i++) {
          const j = (i + 1) % polygon.vertices.length;
          const ti = types[i], tj = types[j];
          const vi = polygon.vertices[i], vj = polygon.vertices[j];
          if (ti !== BACK) f.push(vi);
          if (ti !== FRONT) b.push(vi);
          if ((ti | tj) === SPANNING) {
            const t = (this.w - this.normal.dot(vi.pos)) / this.normal.dot(new THREE.Vector3().subVectors(vj.pos, vi.pos));
            const v = vi.interpolate(vj, t);
            f.push(v);
            b.push(v.clone());
          }
        }
        if (f.length >= 3) front.push(new CSGPolygon(f));
        if (b.length >= 3) back.push(new CSGPolygon(b));
        break;
      }
    }
  }
}

class CSGPolygon {
  vertices: CSGVertex[];
  plane: CSGPlane;
  constructor(vertices: CSGVertex[]) {
    this.vertices = vertices;
    this.plane = CSGPlane.fromPoints(vertices[0].pos, vertices[1].pos, vertices[2].pos);
  }
  clone() { return new CSGPolygon(this.vertices.map(v => v.clone())); }
  flip() {
    this.vertices.reverse().forEach(v => v.flip());
    this.plane.flip();
  }
}

class BSPNode {
  plane: CSGPlane | null = null;
  front: BSPNode | null = null;
  back: BSPNode | null = null;
  polygons: CSGPolygon[] = [];

  constructor(polygons?: CSGPolygon[]) {
    if (polygons && polygons.length) this.build(polygons);
  }

  clone(): BSPNode {
    const node = new BSPNode();
    node.plane = this.plane?.clone() || null;
    node.front = this.front?.clone() || null;
    node.back = this.back?.clone() || null;
    node.polygons = this.polygons.map(p => p.clone());
    return node;
  }

  invert() {
    this.polygons.forEach(p => p.flip());
    this.plane?.flip();
    this.front?.invert();
    this.back?.invert();
    [this.front, this.back] = [this.back, this.front];
  }

  clipPolygons(polygons: CSGPolygon[]): CSGPolygon[] {
    if (!this.plane) return [...polygons];
    let front: CSGPolygon[] = [], back: CSGPolygon[] = [];
    for (const p of polygons) {
      this.plane.splitPolygon(p, front, back, front, back);
    }
    front = this.front ? this.front.clipPolygons(front) : front;
    back = this.back ? this.back.clipPolygons(back) : [];
    return [...front, ...back];
  }

  clipTo(bsp: BSPNode) {
    this.polygons = bsp.clipPolygons(this.polygons);
    this.front?.clipTo(bsp);
    this.back?.clipTo(bsp);
  }

  allPolygons(): CSGPolygon[] {
    let polys = [...this.polygons];
    if (this.front) polys = polys.concat(this.front.allPolygons());
    if (this.back) polys = polys.concat(this.back.allPolygons());
    return polys;
  }

  build(polygons: CSGPolygon[]) {
    if (!polygons.length) return;
    if (!this.plane) this.plane = polygons[0].plane.clone();
    const front: CSGPolygon[] = [], back: CSGPolygon[] = [];
    for (const p of polygons) {
      this.plane.splitPolygon(p, this.polygons, this.polygons, front, back);
    }
    if (front.length) {
      if (!this.front) this.front = new BSPNode();
      this.front.build(front);
    }
    if (back.length) {
      if (!this.back) this.back = new BSPNode();
      this.back.build(back);
    }
  }
}

// --- CSG class ---

class CSG {
  polygons: CSGPolygon[];
  constructor() { this.polygons = []; }

  static fromGeometry(geom: THREE.BufferGeometry, matrix?: THREE.Matrix4): CSG {
    const csg = new CSG();
    const pos = geom.getAttribute('position');
    const norm = geom.getAttribute('normal');
    const idx = geom.index;

    if (!pos || !norm) return csg;

    const getVertex = (i: number) => {
      const p = new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i));
      const n = new THREE.Vector3(norm.getX(i), norm.getY(i), norm.getZ(i));
      if (matrix) { p.applyMatrix4(matrix); n.transformDirection(matrix); }
      return new CSGVertex(p, n);
    };

    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let i = 0; i < triCount; i++) {
      const a = idx ? idx.getX(i * 3) : i * 3;
      const b = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
      const c = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
      const verts = [getVertex(a), getVertex(b), getVertex(c)];
      // Skip degenerate triangles
      const edge1 = new THREE.Vector3().subVectors(verts[1].pos, verts[0].pos);
      const edge2 = new THREE.Vector3().subVectors(verts[2].pos, verts[0].pos);
      if (edge1.cross(edge2).lengthSq() > 1e-10) {
        csg.polygons.push(new CSGPolygon(verts));
      }
    }
    return csg;
  }

  toGeometry(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];

    for (const poly of this.polygons) {
      // Triangulate polygon (fan from first vertex)
      for (let i = 1; i < poly.vertices.length - 1; i++) {
        const verts = [poly.vertices[0], poly.vertices[i], poly.vertices[i + 1]];
        for (const v of verts) {
          positions.push(v.pos.x, v.pos.y, v.pos.z);
          normals.push(v.normal.x, v.normal.y, v.normal.z);
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return geom;
  }

  union(other: CSG): CSG {
    const a = new BSPNode(this.polygons.map(p => p.clone()));
    const b = new BSPNode(other.polygons.map(p => p.clone()));
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    const result = new CSG();
    result.polygons = a.allPolygons();
    return result;
  }

  subtract(other: CSG): CSG {
    const a = new BSPNode(this.polygons.map(p => p.clone()));
    const b = new BSPNode(other.polygons.map(p => p.clone()));
    a.invert();
    a.clipTo(b);
    b.clipTo(a);
    b.invert();
    b.clipTo(a);
    b.invert();
    a.build(b.allPolygons());
    a.invert();
    const result = new CSG();
    result.polygons = a.allPolygons();
    return result;
  }

  intersect(other: CSG): CSG {
    const a = new BSPNode(this.polygons.map(p => p.clone()));
    const b = new BSPNode(other.polygons.map(p => p.clone()));
    a.invert();
    b.clipTo(a);
    b.invert();
    a.clipTo(b);
    b.clipTo(a);
    a.build(b.allPolygons());
    a.invert();
    const result = new CSG();
    result.polygons = a.allPolygons();
    return result;
  }
}

// --- Public API ---

export function csgUnion(geomA: THREE.BufferGeometry, matrixA: THREE.Matrix4, geomB: THREE.BufferGeometry, matrixB: THREE.Matrix4): THREE.BufferGeometry {
  const a = CSG.fromGeometry(geomA, matrixA);
  const b = CSG.fromGeometry(geomB, matrixB);
  return a.union(b).toGeometry();
}

export function csgSubtract(geomA: THREE.BufferGeometry, matrixA: THREE.Matrix4, geomB: THREE.BufferGeometry, matrixB: THREE.Matrix4): THREE.BufferGeometry {
  const a = CSG.fromGeometry(geomA, matrixA);
  const b = CSG.fromGeometry(geomB, matrixB);
  return a.subtract(b).toGeometry();
}

export function csgIntersect(geomA: THREE.BufferGeometry, matrixA: THREE.Matrix4, geomB: THREE.BufferGeometry, matrixB: THREE.Matrix4): THREE.BufferGeometry {
  const a = CSG.fromGeometry(geomA, matrixA);
  const b = CSG.fromGeometry(geomB, matrixB);
  return a.intersect(b).toGeometry();
}
