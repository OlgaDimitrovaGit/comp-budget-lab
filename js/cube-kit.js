// Shared cube kit: geometry, signs, colour atlases and shader of the hero cubes.
import * as THREE from '../vendor/three/three.module.js';

function buildCubeGeometry(radius = 0.012, steps = 5) {
  const faces = [
    { n: [0, 0, 1], up: [0, -1, 0], right: [-1, 0, 0], tile: 0 },
    { n: [0, 1, 0], up: [0, 0, 1], right: [-1, 0, 0], tile: 1 },
    { n: [1, 0, 0], up: [0, 0, 1], right: [0, 1, 0], tile: 2 },
    { n: [0, 0, -1], up: [0, -1, 0], right: [1, 0, 0], tile: 0 },
    { n: [0, -1, 0], up: [0, 0, 1], right: [1, 0, 0], tile: 1 },
    { n: [-1, 0, 0], up: [0, 0, 1], right: [0, -1, 0], tile: 2 },
  ];
  const stops = [];
  for (let i = 0; i <= steps; i += 1) stops.push(-0.5 + (radius * i) / steps);
  for (let i = steps; i >= 0; i -= 1) stops.push(0.5 - (radius * i) / steps);

  const position = [];
  const normal = [];
  const uv = [];
  const edge = [];
  const index = [];
  const inner = 0.5 - radius;
  const clamp = (v) => Math.min(inner, Math.max(-inner, v));

  faces.forEach((f) => {
    const base = position.length / 3;
    stops.forEach((b) => {
      stops.forEach((a) => {
        const p = [0, 1, 2].map((k) => f.n[k] * 0.5 + f.right[k] * a + f.up[k] * b);
        const q = p.map(clamp);
        const d = new THREE.Vector3(p[0] - q[0], p[1] - q[1], p[2] - q[2]).normalize();
        position.push(q[0] + d.x * radius, q[1] + d.y * radius, q[2] + d.z * radius);
        normal.push(d.x, d.y, d.z);
        const s = Math.min(0.996, Math.max(0.004, a + 0.5));
        const t = Math.min(0.996, Math.max(0.004, b + 0.5));
        uv.push((f.tile + s) / 3, t);
        edge.push(1 - Math.abs(d.x * f.n[0] + d.y * f.n[1] + d.z * f.n[2]));
      });
    });
    const row = stops.length;
    for (let j = 0; j < row - 1; j += 1) {
      for (let i = 0; i < row - 1; i += 1) {
        const a = base + j * row + i;
        index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aEdge', new THREE.Float32BufferAttribute(edge, 1));
  geometry.setIndex(index);
  return geometry;
}

/* Signs are drawn as vector strokes on a 100x100 box. */
const SIGNS = [
  (c) => {
    // Euro sign: an open "C" with two bars.
    c.lineWidth = 13;
    c.beginPath();
    c.arc(60, 50, 33, -Math.PI * 0.3, Math.PI * 0.3, true);
    c.stroke();
    c.beginPath();
    c.moveTo(12, 42); c.lineTo(60, 42);
    c.moveTo(12, 60); c.lineTo(54, 60);
    c.stroke();
  },
  (c) => {
    c.lineWidth = 13;
    c.beginPath(); c.arc(29, 30, 15, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(71, 70, 15, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(76, 12); c.lineTo(24, 88); c.stroke();
  },
  (c) => {
    c.lineWidth = 15;
    c.beginPath();
    c.moveTo(80, 26); c.lineTo(80, 16); c.lineTo(22, 16); c.lineTo(52, 50);
    c.lineTo(22, 84); c.lineTo(80, 84); c.lineTo(80, 74);
    c.stroke();
  },
  (c) => {
    c.lineWidth = 15;
    c.beginPath();
    c.moveTo(50, 17); c.lineTo(85, 83); c.lineTo(15, 83); c.closePath();
    c.stroke();
  },
];

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

function colourAtlas(grid, n, tile) {
  const atlas = makeCanvas(tile * 3, tile);
  const ctx = atlas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  grid.forEach((cells, faceIndex) => {
    const small = makeCanvas(n, n);
    const sctx = small.getContext('2d');
    const image = sctx.createImageData(n, n);
    for (let row = 0; row < n; row += 1) {
      for (let col = 0; col < n; col += 1) {
        const from = (row * n + col) * 3;
        const to = ((n - 1 - row) * n + col) * 4;
        image.data[to] = cells[from];
        image.data[to + 1] = cells[from + 1];
        image.data[to + 2] = cells[from + 2];
        image.data[to + 3] = 255;
      }
    }
    sctx.putImageData(image, 0, 0);
    ctx.drawImage(small, 0.5, 0.5, n - 1, n - 1, faceIndex * tile, 0, tile, tile);
  });
  return atlas;
}

function maskAtlas(sign, tile) {
  const atlas = makeCanvas(tile * 3, tile);
  const ctx = atlas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  ctx.filter = `blur(${tile / 340}px)`;
  ctx.strokeStyle = '#fff';
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'butt';
  for (let i = 0; i < 3; i += 1) {
    ctx.save();
    const size = tile * 0.54;
    ctx.translate(i * tile + (tile - size) / 2, (tile - size) / 2);
    ctx.scale(size / 100, size / 100);
    sign(ctx);
    ctx.restore();
  }
  return atlas;
}

function texture(canvas, renderer) {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  return map;
}

const CUBE_VERTEX = /* glsl */`
  attribute float aEdge;
  varying vec2 vUv; varying vec3 vN; varying vec3 vLocal; varying float vEdge;
  void main() {
    vUv = uv; vEdge = aEdge; vLocal = normal;
    vN = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

const CUBE_FRAGMENT = /* glsl */`
  precision highp float;
  uniform sampler2D uColor; uniform sampler2D uMask; uniform vec2 uTexel; uniform mat3 uRest;
  varying vec2 vUv; varying vec3 vN; varying vec3 vLocal; varying float vEdge;
  float grain(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 c = min(texture2D(uColor, vUv).rgb, vec3(0.90, 0.895, 0.93));
    float m = texture2D(uMask, vUv).r;
    float dx = texture2D(uMask, vUv + vec2(uTexel.x, 0.)).r - texture2D(uMask, vUv - vec2(uTexel.x, 0.)).r;
    float dy = texture2D(uMask, vUv + vec2(0., uTexel.y)).r - texture2D(uMask, vUv - vec2(0., uTexel.y)).r;
    float warm = clamp((c.r - c.b) * 5.0, 0.0, 1.0);
    c = mix(c, c * mix(0.8, 0.46, warm), smoothstep(0.3, 0.7, m));
    c += (-dx * 0.6 + dy * 0.8) * 0.12;
    c = mix(c, vec3(0.97, 0.97, 0.985), clamp(vEdge * 1.5, 0., 1.) * 0.62);
    vec3 light = normalize(vec3(0.3, 0.7, 0.6));
    float delta = dot(normalize(vN), light) - dot(normalize(uRest * vLocal), light);
    c *= 1.0 + 0.24 * delta;
    c += (grain(gl_FragCoord.xy) - 0.5) * 0.012;
    gl_FragColor = vec4(c, 1.0);
  }`;

export { buildCubeGeometry, SIGNS, makeCanvas, colourAtlas, maskAtlas, texture, CUBE_VERTEX, CUBE_FRAGMENT };
