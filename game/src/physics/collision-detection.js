// Narrow-phase collision: given two bodies, find where they touch. Each test answers a manifold
// (a normal pointing from the first body to the second, and one or two contact points with their
// depth and a feature id that stays the same while the same corners stay in touch), or null.

/** Where bodies `a` and `b` overlap, or null when they do not. */
export function findContactManifold(a, b) {
  const kindA = a.shape.kind;
  const kindB = b.shape.kind;
  if (kindA === 'circle' && kindB === 'circle') return collideCircles(a, b);
  if (kindA === 'polygon' && kindB === 'circle') return collidePolygonCircle(a, b, false);
  if (kindA === 'circle' && kindB === 'polygon') return collidePolygonCircle(b, a, true);
  return collidePolygons(a, b);
}

function collideCircles(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const reach = a.shape.radius + b.shape.radius;
  const distSq = dx * dx + dy * dy;
  if (distSq >= reach * reach) return null;
  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-9 ? dx / dist : 0;
  const ny = dist > 1e-9 ? dy / dist : -1;
  return {
    nx,
    ny,
    points: [{ x: a.x + nx * a.shape.radius, y: a.y + ny * a.shape.radius, depth: reach - dist, feature: 0 }],
  };
}

/** Polygon against circle; `flipped` says the circle is really the first body, so the normal turns round. */
function collidePolygonCircle(polygon, circle, flipped) {
  const verts = polygon.worldVertices;
  const normals = polygon.worldNormals;
  const radius = circle.shape.radius;
  let bestSeparation = -Infinity;
  let bestEdge = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const separation = (circle.x - verts[i].x) * normals[i].x + (circle.y - verts[i].y) * normals[i].y;
    if (separation > radius) return null;
    if (separation > bestSeparation) {
      bestSeparation = separation;
      bestEdge = i;
    }
  }
  const v1 = verts[bestEdge];
  const v2 = verts[(bestEdge + 1) % verts.length];
  let nx = normals[bestEdge].x;
  let ny = normals[bestEdge].y;
  let depth = radius - bestSeparation;
  if (bestSeparation > 1e-6) {
    // The centre is outside: it may be nearest a corner rather than the face.
    const along1 = (circle.x - v1.x) * (v2.x - v1.x) + (circle.y - v1.y) * (v2.y - v1.y);
    const along2 = (circle.x - v2.x) * (v1.x - v2.x) + (circle.y - v2.y) * (v1.y - v2.y);
    const corner = along1 <= 0 ? v1 : along2 <= 0 ? v2 : null;
    if (corner !== null) {
      const cx = circle.x - corner.x;
      const cy = circle.y - corner.y;
      const dist = Math.hypot(cx, cy);
      if (dist > radius) return null;
      if (dist > 1e-9) {
        nx = cx / dist;
        ny = cy / dist;
      }
      depth = radius - dist;
    }
  }
  const point = { x: circle.x - nx * radius, y: circle.y - ny * radius, depth, feature: bestEdge };
  return flipped ? { nx: -nx, ny: -ny, points: [point] } : { nx, ny, points: [point] };
}

/** The edge of `p` that keeps `q` furthest away, and by how much (negative when they overlap along it). */
function findLeastPenetratingEdge(p, q) {
  const verts = p.worldVertices;
  const normals = p.worldNormals;
  const others = q.worldVertices;
  let bestSeparation = -Infinity;
  let bestEdge = 0;
  for (let i = 0; i < verts.length; i += 1) {
    const nx = normals[i].x;
    const ny = normals[i].y;
    let deepest = Infinity;
    for (let j = 0; j < others.length; j += 1) {
      const d = (others[j].x - verts[i].x) * nx + (others[j].y - verts[i].y) * ny;
      if (d < deepest) deepest = d;
    }
    if (deepest > bestSeparation) {
      bestSeparation = deepest;
      bestEdge = i;
    }
  }
  return { separation: bestSeparation, edge: bestEdge };
}

/** Keep the part of a two-point segment on the inner side of the plane dot(n, p) <= offset. */
function clipSegmentToPlane(segment, nx, ny, offset) {
  const out = [];
  const d0 = segment[0].x * nx + segment[0].y * ny - offset;
  const d1 = segment[1].x * nx + segment[1].y * ny - offset;
  if (d0 <= 0) out.push(segment[0]);
  if (d1 <= 0) out.push(segment[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({
      x: segment[0].x + t * (segment[1].x - segment[0].x),
      y: segment[0].y + t * (segment[1].y - segment[0].y),
      id: d0 > 0 ? segment[0].id + 2 : segment[1].id + 2,
    });
  }
  return out;
}

function collidePolygons(a, b) {
  const faceA = findLeastPenetratingEdge(a, b);
  if (faceA.separation > 0) return null;
  const faceB = findLeastPenetratingEdge(b, a);
  if (faceB.separation > 0) return null;

  // The reference face is the one the bodies overlap least along; the other body's most
  // opposed edge (the incident edge) is clipped against it.
  const flipped = faceB.separation > faceA.separation + 0.0005;
  const reference = flipped ? b : a;
  const incident = flipped ? a : b;
  const refEdge = flipped ? faceB.edge : faceA.edge;
  const refNormal = reference.worldNormals[refEdge];

  let incEdge = 0;
  let lowestDot = Infinity;
  for (let i = 0; i < incident.worldNormals.length; i += 1) {
    const d = incident.worldNormals[i].x * refNormal.x + incident.worldNormals[i].y * refNormal.y;
    if (d < lowestDot) {
      lowestDot = d;
      incEdge = i;
    }
  }
  const incVerts = incident.worldVertices;
  const i1 = incVerts[incEdge];
  const i2 = incVerts[(incEdge + 1) % incVerts.length];
  let segment = [
    { x: i1.x, y: i1.y, id: 0 },
    { x: i2.x, y: i2.y, id: 1 },
  ];

  const refVerts = reference.worldVertices;
  const r1 = refVerts[refEdge];
  const r2 = refVerts[(refEdge + 1) % refVerts.length];
  let tx = r2.x - r1.x;
  let ty = r2.y - r1.y;
  const length = Math.hypot(tx, ty) || 1;
  tx /= length;
  ty /= length;
  segment = clipSegmentToPlane(segment, -tx, -ty, -(r1.x * tx + r1.y * ty));
  if (segment.length < 2) return null;
  segment = clipSegmentToPlane(segment, tx, ty, r2.x * tx + r2.y * ty);
  if (segment.length < 2) return null;

  const points = [];
  for (const p of segment) {
    const separation = (p.x - r1.x) * refNormal.x + (p.y - r1.y) * refNormal.y;
    if (separation <= 0) {
      points.push({
        x: p.x - refNormal.x * separation * 0.5,
        y: p.y - refNormal.y * separation * 0.5,
        depth: -separation,
        feature: (flipped ? 1000 : 0) + refEdge * 100 + incEdge * 10 + p.id,
      });
    }
  }
  if (points.length === 0) return null;
  return flipped ? { nx: -refNormal.x, ny: -refNormal.y, points } : { nx: refNormal.x, ny: refNormal.y, points };
}
