declare module 'polygon-clipping' {
  type Pair = [number, number];
  type Ring = Pair[];
  type Polygon = Ring[];
  type MultiPolygon = Polygon[];

  interface PolygonClipping {
    union(subject: MultiPolygon, ...clips: MultiPolygon[]): MultiPolygon;
    intersection(subject: MultiPolygon, ...clips: MultiPolygon[]): MultiPolygon;
    difference(subject: MultiPolygon, ...clips: MultiPolygon[]): MultiPolygon;
    xor(subject: MultiPolygon, ...clips: MultiPolygon[]): MultiPolygon;
  }

  const polygonClipping: PolygonClipping;
  export default polygonClipping;
}
