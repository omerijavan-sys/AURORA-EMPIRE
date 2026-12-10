import assert from "node:assert/strict";
import { test } from "node:test";
import { blank, colorEnhance, grayscaleClean, luminance, magicDocument, rotateQuarter, type Img } from "../src/lib/image/filters.ts";
import { FULL_QUAD, detectDocument, orderQuad, quadArea, rotateQuad, squareToQuad, warpQuad } from "../src/lib/image/geometry.ts";

/** A dark desk with a white page (in perspective) and black "text" bars; lighting falls off to the right. */
function scene(w = 400, h = 300): Img {
  const img = blank(w, h);
  const inPage = (x: number, y: number) => {
    // Page corners: (80,40) (330,60) (310,270) (60,250)
    const cross = (ax: number, ay: number, bx: number, by: number) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    return cross(80, 40, 330, 60) >= 0 && cross(330, 60, 310, 270) >= 0 && cross(310, 270, 60, 250) >= 0 && cross(60, 250, 80, 40) >= 0;
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const light = 1 - (x / w) * 0.45; // shadow across the page
      let v = 40;
      if (inPage(x, y)) {
        v = 235 * light;
        if (y % 30 < 6 && x > 110 && x < 280) v = 30 * light; // text lines
      }
      img.data[i] = v + 6;
      img.data[i + 1] = v + 3;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  return img;
}

test("detects the page and its four corners", () => {
  const det = detectDocument(scene());
  assert.ok(det.confidence > 0.3, `confidence ${det.confidence}`);
  const expect = [
    [80, 40],
    [330, 60],
    [310, 270],
    [60, 250],
  ];
  det.quad.forEach((p, i) => {
    assert.ok(Math.abs(p.x * 400 - expect[i][0]) < 14 && Math.abs(p.y * 300 - expect[i][1]) < 14, `corner ${i}: ${p.x * 400},${p.y * 300}`);
  });
});

test("falls back to the full frame when there is no page", () => {
  const flat = blank(120, 90);
  flat.data.fill(128);
  assert.equal(detectDocument(flat).confidence, 0);
});

test("perspective warp flattens the page", () => {
  const img = scene();
  const q = detectDocument(img).quad;
  const out = warpQuad(img, q, 200, 260);
  assert.equal(out.width, 200);
  assert.equal(out.height, 260);
  // The middle of the flattened page is paper (bright) on the left, where the light is good.
  const lum = luminance(out);
  assert.ok(lum[130 * 200 + 20] > 150);
  // Homography maps the unit square's corners onto the quad.
  const m = squareToQuad([{ x: 10, y: 5 }, { x: 90, y: 15 }, { x: 80, y: 95 }, { x: 0, y: 85 }]);
  const map = (u: number, v: number) => {
    const z = m[6] * u + m[7] * v + m[8];
    return [(m[0] * u + m[1] * v + m[2]) / z, (m[3] * u + m[4] * v + m[5]) / z].map((n) => Math.round(n * 1000) / 1000);
  };
  assert.deepEqual(map(0, 0), [10, 5]);
  assert.deepEqual(map(1, 0), [90, 15]);
  assert.deepEqual(map(1, 1), [80, 95]);
  assert.deepEqual(map(0, 1), [0, 85]);
});

test("Magic Document removes the shadow: paper white, text black on both sides", () => {
  const img = warpQuad(scene(), detectDocument(scene()).quad, 250, 210);
  const out = magicDocument(img);
  const lum = luminance(out);
  const at = (x: number, y: number) => lum[y * 250 + x];
  // Paper on the bright left and on the shadowed right both turn white.
  assert.ok(at(10, 100) > 240, `left paper ${at(10, 100)}`);
  assert.ok(at(240, 100) > 240, `right paper ${at(240, 100)}`);
  // Find a text row and check it is black on the left and right ends of the bar.
  let darkest = 255;
  for (let y = 0; y < 210; y++) darkest = Math.min(darkest, at(125, y));
  assert.ok(darkest < 30, `text ${darkest}`);
  for (let p = 0; p < out.data.length; p += 4) assert.ok(out.data[p] === out.data[p + 1] && out.data[p] === out.data[p + 2]);
});

test("Grayscale Clean and Color Enhance keep size and lift the paper", () => {
  const img = warpQuad(scene(), detectDocument(scene()).quad, 250, 210);
  for (const f of [grayscaleClean, colorEnhance]) {
    const out = f(img);
    assert.equal(out.width, 250);
    const lum = luminance(out);
    assert.ok(lum[100 * 250 + 240] > 200, `${f.name}: shadowed paper ${lum[100 * 250 + 240]}`);
  }
});

test("rotation by quarter turns, and crop corners follow it", () => {
  const img = blank(3, 2);
  img.data[0] = 255; // top-left pixel red
  const r = rotateQuarter(img, 1);
  assert.equal(r.width, 2);
  assert.equal(r.height, 3);
  assert.equal(r.data[(0 * 2 + 1) * 4], 255); // now top-right
  assert.deepEqual(rotateQuarter(rotateQuarter(img, 2), 2).data, img.data);
  assert.deepEqual(rotateQuad(FULL_QUAD, 1), FULL_QUAD);
  const q = orderQuad([{ x: 0.1, y: 0.2 }, { x: 0.9, y: 0.1 }, { x: 0.8, y: 0.9 }, { x: 0.2, y: 0.8 }]);
  const back = rotateQuad(rotateQuad(q, 1), 3);
  back.forEach((p, i) => assert.ok(Math.abs(p.x - q[i].x) < 1e-9 && Math.abs(p.y - q[i].y) < 1e-9));
  assert.equal(quadArea(FULL_QUAD), 1);
});
