// Live hero cubes of the portfolio page: the site's cubes, placed around the portrait in screen pixels.
import * as THREE from '../vendor/three/three.module.js';
import { HERO_DATA as DATA } from './hero-data.js';
import { buildCubeGeometry, SIGNS, colourAtlas, maskAtlas, texture, CUBE_VERTEX, CUBE_FRAGMENT } from './cube-kit.js';

const canvas = document.getElementById('cubes');

/* Each cube: x, y (centre, px), s (edge, px), g (colour and sign), tilt [x, y, z] added to the rest pose.
   Keep in step with .cube-1 to .cube-4 in portfolio.css, which place the still versions. */
function layout() {
  const r = document.querySelector('.portrait').getBoundingClientRect();
  const o = canvas.getBoundingClientRect();
  const X = (k) => r.left - o.left + r.width * k;
  const Y = (k) => r.top - o.top + r.height * k;
  const u = r.height / 620;
  return [
    { x: X(0.02), y: Y(0.86), s: 168 * u, g: 0, tilt: [0, 0, 0] },
    { x: X(0.985), y: Y(0.74), s: 122 * u, g: 1, tilt: [0.25, 0.5, 0.1] },
    { x: X(0.05), y: Y(0.13), s: 84 * u, g: 2, tilt: [-0.3, 0.4, 0.3] },
    { x: X(0.3), y: Y(1.0), s: 78 * u, g: 3, tilt: [0.4, -0.3, 0.2] },
  ];
}

const SHADOW = `precision highp float; varying vec2 v; uniform float a;
  void main(){ float d = dot(v, v); gl_FragColor = vec4(0.36, 0.36, 0.46, a * exp(-d * 4.5) * (1.0 - smoothstep(0.7, 1.0, d))); }`;

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(0, 0);
  const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -3000, 3000);
  const scene = new THREE.Scene();
  const r = DATA.rotation;
  const restMatrix = new THREE.Matrix4().set(...r[0], 0, ...r[1], 0, ...r[2], 0, 0, 0, 0, 1);
  const rest = new THREE.Quaternion().setFromRotationMatrix(restMatrix);
  const restNormal = new THREE.Matrix3().setFromMatrix4(restMatrix);
  const tile = 512;
  const materials = SIGNS.map((sign, i) => new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: texture(colourAtlas(DATA.gradients[i], DATA.gradN, tile), renderer) },
      uMask: { value: texture(maskAtlas(sign, tile), renderer) },
      uTexel: { value: new THREE.Vector2(1.6 / (tile * 3), 1.6 / tile) },
      uRest: { value: restNormal },
    },
    vertexShader: CUBE_VERTEX,
    fragmentShader: CUBE_FRAGMENT,
  }));
  const geometry = buildCubeGeometry(0.02);
  const plane = new THREE.PlaneGeometry(2, 2);
  let W; let H; let items = [];
  const cubes = [];

  function resize() {
    W = canvas.clientWidth; H = canvas.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    camera.right = W; camera.top = H;
    camera.updateProjectionMatrix();
    items = layout();
    items.forEach((p, i) => {
      if (cubes[i]) return;
      const mesh = new THREE.Mesh(geometry, materials[p.g]);
      const shade = new THREE.Mesh(plane, new THREE.ShaderMaterial({
        uniforms: { a: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SHADOW,
      }));
      shade.renderOrder = -1;
      mesh.frustumCulled = false; shade.frustumCulled = false;
      scene.add(shade, mesh);
      cubes[i] = { mesh, shade, dx: 0, dy: 0, vx: 0, vy: 0 };
    });
    cubes.forEach((c, i) => { c.mesh.visible = c.shade.visible = i < items.length; });
  }

  const pointer = { x: -1e4, y: -1e4 };
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const b = canvas.getBoundingClientRect();
    pointer.x = e.clientX - b.left; pointer.y = e.clientY - b.top;
  });

  const spin = new THREE.Quaternion(); const euler = new THREE.Euler(); const tilt = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  function draw(t) {
    items.forEach((p, i) => {
      const c = cubes[i];
      const t0 = 0.1 + i * 0.2;
      const left = t < t0 ? 1 : Math.exp(-3.1 * (t - t0));
      const bob = Math.sin(t * 0.8 + i * 1.7) * p.s * 0.025 * (1 - left);
      const ax = p.x + c.dx; const ay = p.y + c.dy;
      const gx = ax - pointer.x; const gy = ay - pointer.y; const d = Math.hypot(gx, gy) || 1;
      const push = Math.max(0, 1 - d / (p.s * 1.5)) * 1.5;
      c.vx = (c.vx + (gx / d) * push - c.dx * 0.018) * 0.9;
      c.vy = (c.vy + (gy / d) * push - c.dy * 0.018) * 0.9;
      c.dx += c.vx; c.dy += c.vy;
      /* Arrive from the right, clear of the text. */
      const x = p.x + c.dx + left * (W - p.x + p.s * 2);
      const y = p.y + c.dy + bob;
      c.mesh.position.set(x, H - y, i * 260 - 1300);
      c.mesh.scale.setScalar(p.s);
      axis.set(0.5 - (i % 3) * 0.45, 0.8, 0.3 - (i % 2) * 0.8).normalize();
      spin.setFromAxisAngle(axis, 2.6 * left);
      euler.set(p.tilt[0] + c.dy * 0.008, p.tilt[1] + c.dx * 0.008 + bob * 0.012, p.tilt[2]);
      tilt.setFromEuler(euler);
      c.mesh.quaternion.copy(tilt).multiply(rest).multiply(spin);
      c.shade.position.set(x - p.s * 0.12, H - y - p.s * 0.62, -1500);
      c.shade.scale.set(p.s * 1.15, p.s * 0.6, 1);
      c.shade.material.uniforms.a.value = 0.42 * (1 - left);
    });
    renderer.render(scene, camera);
  }

  resize();
  let clock = 0; let last = 0; let visible = true;
  function frame(now) {
    if (last) clock += Math.min(0.05, (now - last) / 1000);
    last = now;
    draw(clock);
    if (visible) requestAnimationFrame(frame); else last = 0;
  }
  requestAnimationFrame(frame);
  new ResizeObserver(() => { resize(); draw(clock); }).observe(canvas);
  new IntersectionObserver(([e]) => {
    const was = visible; visible = e.isIntersecting;
    if (visible && !was) requestAnimationFrame(frame);
  }).observe(canvas);
}
start();
