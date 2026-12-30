export interface MapPoint {
  x: number;
  y: number;
  lat: number;
  lng: number;
}

/** Curve control point used by the fallback map so routes don't look ruler-straight. */
export const curveControl = (a: MapPoint, b: MapPoint) => {
  const mx = (a.x + b.x) / 2;
  const my = (a.y + b.y) / 2;
  return { x: mx - (b.y - a.y) * 0.16, y: my + (b.x - a.x) * 0.16 };
};
