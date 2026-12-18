// Bossfrommars — board drawing helpers.
// An arrow is ONE filled outline built around a centre line: a rounded tail
// cap, a straight (or filleted) shaft, then a solid head. Building it as a
// single polygon means no seams or notches where the head meets the shaft, and
// the knight's elbow gets a real quarter-circle bend instead of two rectangles
// butted together.
(function () {
  const P = (v) => Number(v).toFixed(3);

  function unit(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len, len];
  }

  function poly(pts, color, extra) {
    return '<polygon points="' + pts.map((q) => P(q[0]) + ',' + P(q[1])).join(' ') +
      '" fill="' + color + '" stroke="' + color + '" stroke-width="' + (extra || .018) +
      '" stroke-linejoin="round"/>';
  }

  // ---- centre-line helpers ----------------------------------------------
  // An arrow is one continuous outline built around a centre line: straight for
  // a normal move, a quarter-circle fillet for a knight's elbow. Offsetting that
  // line to both sides and walking the result gives a single filled polygon with
  // no seams, which is what makes it look like chess.com's arrows instead of two
  // rectangles butted together.
  const norm = (x, y) => {
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };

  // straight run, then (optionally) a fillet, then straight into the head
  function centreLine(ax, ay, bx, by, opts) {
    const o = opts || {};
    const [ux, uy, len] = unit(ax, ay, bx, by);
    const startIn = o.startIn === undefined ? .12 : o.startIn;
    const headL = o.headL || .42;
    const sx = ax + ux * startIn, sy = ay + uy * startIn;

    // a knight's arrow runs along one axis first, then turns into the target.
    // The corner is taken from the TARGET square, so both legs stay axis-aligned.
    let cx = bx, cy = by, bend = false;
    if (o.knight) {
      if (Math.abs(bx - ax) >= Math.abs(by - ay)) { cx = bx; cy = sy; }
      else { cx = sx; cy = by; }
      bend = Math.abs(cx - bx) > 1e-3 || Math.abs(cy - by) > 1e-3;
    }

    if (!bend) {
      const ex = bx - ux * Math.min(headL, len * .58);
      const ey = by - uy * Math.min(headL, len * .58);
      return { pts: [[sx, sy], [ex, ey]], ex, ey, ux, uy, bend: false };
    }

    // leg 2 runs from the corner into the target; the head sits on that line
    const [u2x, u2y] = unit(cx, cy, bx, by);
    const run2 = Math.hypot(bx - cx, by - cy);
    const hb = Math.min(headL, run2 * .6);
    const ex = bx - u2x * hb, ey = by - u2y * hb;
    const [u1x, u1y] = unit(sx, sy, cx, cy);
    const run1 = Math.hypot(cx - sx, cy - sy);

    // fillet: smooth quarter bend, short enough to fit both legs
    const r = Math.max(.1, Math.min(o.bendR || .36, run1 * .55, run2 * .55));
    const p1x = cx - u1x * r, p1y = cy - u1y * r;
    const p2x = cx + u2x * r, p2y = cy + u2y * r;
    const ox = p1x + u2x * r, oy = p1y + u2y * r;
    const a0 = Math.atan2(p1y - oy, p1x - ox);
    const a1 = Math.atan2(p2y - oy, p2x - ox);
    let d = a1 - a0;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const pts = [[sx, sy], [p1x, p1y]];
    const steps = 12;
    for (let i = 1; i < steps; i++) {
      const a = a0 + d * (i / steps);
      pts.push([ox + Math.cos(a) * r, oy + Math.sin(a) * r]);
    }
    pts.push([p2x, p2y], [ex, ey]);
    return { pts, ex, ey, ux: u2x, uy: u2y, bend: true };
  }

  // normals for every point of a polyline
  function normalsAt(pts) {
    return pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      const [ux, uy] = norm(b[0] - a[0], b[1] - a[1]);
      return [-uy, ux];
    });
  }

  /** full <g> for one arrow — a single filled outline plus a rounded tail */
  function arrow(ax, ay, bx, by, color, opts) {
    const o = opts || {};
    const w = o.width || .17;               // shaft thickness, in squares
    const headW = o.headW || .46;
    const headL = o.headL || .42;
    const op = o.opacity === undefined ? .86 : o.opacity;
    const h = w / 2;

    const line = centreLine(ax, ay, bx, by, {
      knight: o.knight, headL: headL, bendR: o.bendR, startIn: o.startIn
    });
    const pts = line.pts;
    const nrm = normalsAt(pts);
    const left = pts.map((p, i) => [p[0] + nrm[i][0] * h, p[1] + nrm[i][1] * h]);
    const right = pts.map((p, i) => [p[0] - nrm[i][0] * h, p[1] - nrm[i][1] * h]);

    // rounded tail: half a circle at the start, bulging AWAY from the head
    const cap = [];
    const [n0x, n0y] = nrm[0];
    const s0 = Math.atan2(n0y, n0x);
    for (let i = 1; i < 8; i++) {
      const a = s0 + Math.PI * (i / 8);
      cap.push([pts[0][0] + Math.cos(a) * h, pts[0][1] + Math.sin(a) * h]);
    }

    // the head sits on the last point, along the final direction
    const nEnd = nrm[nrm.length - 1];
    const baseP = pts[pts.length - 1];
    const out = []
      .concat(left)
      .concat([
        [baseP[0] + nEnd[0] * headW / 2, baseP[1] + nEnd[1] * headW / 2],
        [bx, by],
        [baseP[0] - nEnd[0] * headW / 2, baseP[1] - nEnd[1] * headW / 2]
      ])
      .concat(right.slice().reverse())
      .concat(cap);

    return '<g opacity="' + op + '" class="bfm-arrow' + (line.bend ? ' bfm-arrow-bend' : '') + '">' +
      poly(out, color, .022) + '</g>';
  }

  /** numbered disc that sits on the arrow head, like chess.com's 1 / 2 / 3 */
  function numberDisc(cx, cy, r, n, color) {
    return '<g class="bfm-arrow-num">' +
      '<circle cx="' + P(cx) + '" cy="' + P(cy) + '" r="' + r + '" fill="' + color + '"/>' +
      '<text x="' + P(cx) + '" y="' + P(cy + r * .35) + '" text-anchor="middle" ' +
      'font-family="Arial,Helvetica,sans-serif" font-size="' + P(r * 1.28) + '" font-weight="700" ' +
      'fill="#fff">' + n + '</text></g>';
  }

  window.BFMDraw = { arrow, numberDisc, centreLine, unit, poly };
})();
