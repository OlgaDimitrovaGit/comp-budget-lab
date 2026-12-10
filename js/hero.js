import * as THREE from '../vendor/three/three.module.js';
import { HERO_DATA as DATA } from './hero-data.js';
import { buildCubeGeometry, SIGNS, makeCanvas, colourAtlas, maskAtlas, texture, CUBE_VERTEX, CUBE_FRAGMENT } from './cube-kit.js';

const END = 3.25;
const PAGE = { w: 1440, h: 900, cx: 720, cy: 450 };

/* Flight of each cube, in layout pixels: start time, start point and measured end point. */
const FLIGHTS = [
  { t0: 0.75, from: [935, 186], to: [630, 570], axis: [0.5, 0.8, 0.3] },
  { t0: 1.0, from: [1184, 122], to: [895, 500], axis: [-0.4, 0.7, 0.6] },
  { t0: 1.25, from: [1376, 74], to: [1145, 435], axis: [0.7, 0.4, -0.6] },
  { t0: 1.5, from: [1509, -102], to: [1360, 375], axis: [0.3, -0.8, 0.5] },
];

/* Lower ribbon edge at rest, measured every 20 layout pixels. */
const RIBBON_EDGE = [[693, 770], [700, 769], [720, 765], [740, 760], [760, 755], [780, 750], [800, 745],
  [820, 739], [840, 732], [860, 725], [880, 716], [900, 709], [920, 706], [940, 705], [960, 699], [980, 687],
  [1000, 675], [1020, 677], [1040, 676], [1060, 671], [1080, 665], [1100, 660], [1120, 654], [1140, 649],
  [1160, 643], [1180, 637], [1200, 632], [1220, 627], [1240, 621], [1260, 616], [1280, 610], [1300, 605],
  [1320, 599], [1340, 593], [1360, 588], [1380, 582], [1400, 577], [1420, 571], [1480, 554], [1700, 492]];

const SHADOWS = [
  // x, y, radius x, radius y, angle, strength, cube index
  [440, 712, 125, 11, -0.2, 0.26, 0],
  [565, 688, 85, 24, -0.22, 0.28, 0],
  [835, 610, 95, 34, -0.3, 0.3, 1],
  [1085, 548, 100, 30, -0.27, 0.3, 2],
  [1335, 486, 100, 28, -0.27, 0.3, 3],
];

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/* Remaining share of the flight: fast entry, long braking, exactly zero at the end. */
function flightLeft(time, t0) {
  const rate = 3.4;
  const tail = Math.exp(-rate * (END - t0));
  return (Math.exp(-rate * (time - t0)) - tail) / (1 - tail);
}


const RIBBON_VERTEX = /* glsl */`
  attribute vec2 aFlat; attribute vec2 aRest; attribute vec2 aR; attribute float aWidth;
  uniform float uSweep;
  varying vec2 vP; varying vec2 vR; varying float vM; varying float vWidth;
  void main() {
    vM = smoothstep(0.0, 0.32, uSweep * 1.32 - aR.x);
    vec2 p = mix(aFlat, aRest, vM);
    vP = aRest; vR = aR; vWidth = aWidth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
  }`;

const RIBBON_FRAGMENT = /* glsl */`
  precision highp float;
  uniform vec4 uFold;
  varying vec2 vP; varying vec2 vR; varying float vM; varying float vWidth;
  float band(float x, float a, float b, float e) { return smoothstep(a, a + e, x) * (1.0 - smoothstep(b - e, b, x)); }
  float envelope(float x) { return uFold.x * band(x, 640.0, 905.0, 80.0) + uFold.y * band(x, 835.0, 1030.0, 70.0); }
  float height(float x, float v) {
    float a = sin(v * 11.0 + 2.4 * sin(x / 96.0 + v * 2.6) + 1.1 * sin(x / 43.0 + 1.0));
    return a * envelope(x) * smoothstep(0.03, 0.24, v) * (1.0 - 0.45 * smoothstep(0.86, 1.0, v));
  }
  float wedge(float x, float v, float x0, float len, float depth) {
    if (x > x0) return 0.0;
    float k = clamp((x - x0 + len) / len, 0.0, 1.0);
    float tip = 1.0 - smoothstep(x0 - 7.0, x0, x);
    return k * tip * (1.0 - smoothstep(depth * k * 0.6, depth * k + 0.001, 1.0 - v));
  }
  void main() {
    float x = vP.x, v = vR.y;
    float h = height(x, v);
    float hx = (height(x + 1.5, v) - height(x - 1.5, v)) / 3.0 * 34.0;
    float hv = (height(x, v + 0.012) - height(x, v - 0.012)) / 0.024 * 0.16;
    vec3 n = normalize(vec3(-hx, -hv, 1.0));
    vec3 l = normalize(vec3(-0.35, -0.55, 0.76));
    float diffuse = dot(n, l);
    float spec = pow(max(dot(n, normalize(l + vec3(0.0, 0.0, 1.0))), 0.0), 46.0);

    vec3 flatTone = vec3(0.867, 0.847, 0.847);
    vec3 cream = mix(vec3(0.957, 0.925, 0.871), vec3(0.982, 0.966, 0.936), smoothstep(880.0, 1090.0, x));
    vec3 c = cream;
    float env = clamp(envelope(x), 0.0, 1.0);
    c = mix(c, vec3(0.76, 0.64, 0.45), smoothstep(-0.1, -0.95, h) * env * 0.8);
    c *= mix(1.0, 0.91 + 0.13 * diffuse, env);
    c += spec * env * 0.26;

    float wave = uFold.y * exp(-pow((x - 1085.0) / 42.0, 2.0)) * (1.0 - smoothstep(0.1, 0.8, v));
    c = mix(c, vec3(0.80, 0.745, 0.68), wave * 0.62);

    float crease = max(wedge(x, v, 1173.0, 46.0, 0.14) * uFold.z, wedge(x, v, 1413.0, 32.0, 0.13) * uFold.w);
    c = mix(c, vec3(0.70, 0.575, 0.365), crease);

    c = mix(flatTone, c, vM);
    float rim = max(1.0 - smoothstep(2.0, 3.4, (1.0 - v) * vWidth), 1.0 - smoothstep(1.4, 2.6, vR.x * 800.0));
    c = mix(c, vec3(0.784, 0.698, 0.573), rim);
    gl_FragColor = vec4(c, 1.0);
  }`;

const SHADOW_FRAGMENT = /* glsl */`
  precision highp float;
  uniform vec4 uA[5]; uniform vec3 uB[5];
  varying vec2 vP;
  void main() {
    float a = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 d = vP - uA[i].xy;
      float cs = cos(uB[i].x), sn = sin(uB[i].x);
      vec2 r = vec2(d.x * cs + d.y * sn, -d.x * sn + d.y * cs) / uA[i].zw;
      a = max(a, uB[i].y * uB[i].z * exp(-dot(r, r)));
    }
    gl_FragColor = vec4(0.56, 0.56, 0.64, a);
  }`;

function ribbonGeometry() {
  const segments = 260;
  const edgeY = (x) => {
    for (let i = 1; i < RIBBON_EDGE.length; i += 1) {
      if (x <= RIBBON_EDGE[i][0]) {
        const [x0, y0] = RIBBON_EDGE[i - 1];
        const [x1, y1] = RIBBON_EDGE[i];
        return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
      }
    }
    return RIBBON_EDGE[RIBBON_EDGE.length - 1][1];
  };
  const pos = []; const flat = []; const rest = []; const across = []; const width = []; const index = [];
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const topX = 547 + u * (1700 - 547);
    const botX = 693 + u * (1700 - 693);
    const top = [topX, 741 - 0.253 * (topX - 547)];
    const bot = [botX, edgeY(botX)];
    const flatTopX = 575 + u * (1700 - 575);
    const flatBotX = 742 + u * (1700 - 742);
    const flatTop = [flatTopX, 745 - 0.4566 * (flatTopX - 575)];
    const flatBot = [flatBotX, 765 - 0.4656 * (flatBotX - 742)];
    const w = Math.hypot(bot[0] - top[0], bot[1] - top[1]) * 0.42;
    [0, 0.25, 0.5, 0.75, 1].forEach((v) => {
      rest.push(top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v);
      flat.push(flatTop[0] + (flatBot[0] - flatTop[0]) * v, flatTop[1] + (flatBot[1] - flatTop[1]) * v);
      across.push(u, v);
      width.push(w);
      pos.push(0, 0, 0);
    });
  }
  for (let i = 0; i < segments; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      const a = i * 5 + j;
      index.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFlat', new THREE.Float32BufferAttribute(flat, 2));
  g.setAttribute('aRest', new THREE.Float32BufferAttribute(rest, 2));
  g.setAttribute('aR', new THREE.Float32BufferAttribute(across, 2));
  g.setAttribute('aWidth', new THREE.Float32BufferAttribute(width, 1));
  g.setIndex(index);
  return g;
}

function createScene(canvas) {
  // Phones skip multisampling: at 2x pixel ratio the edges stay clean and the fill cost halves.
  const small = window.matchMedia('(max-width: 760px)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: !small, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;

  const fov = THREE.MathUtils.radToDeg(2 * Math.atan(PAGE.h / 2 / DATA.focal));
  const camera = new THREE.PerspectiveCamera(fov, PAGE.w / PAGE.h, 10, 200);
  const flatCamera = new THREE.OrthographicCamera(0, PAGE.w, 0, PAGE.h, -10, 10);
  const cubeScene = new THREE.Scene();
  const flatScene = new THREE.Scene();

  const shadowUniforms = {
    uA: { value: SHADOWS.map((s) => new THREE.Vector4(s[0], s[1], s[2], s[3])) },
    uB: { value: SHADOWS.map((s) => new THREE.Vector3(s[4], s[5], 0)) },
  };
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.ShaderMaterial({
      uniforms: shadowUniforms,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: SHADOW_FRAGMENT,
    }),
  );
  shadow.renderOrder = 0;
  shadow.frustumCulled = false;
  flatScene.add(shadow);

  const ribbonUniforms = { uSweep: { value: 0 }, uFold: { value: new THREE.Vector4() } };
  const ribbon = new THREE.Mesh(ribbonGeometry(), new THREE.ShaderMaterial({
    uniforms: ribbonUniforms,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    vertexShader: RIBBON_VERTEX,
    fragmentShader: RIBBON_FRAGMENT,
  }));
  ribbon.renderOrder = 1;
  ribbon.frustumCulled = false;
  flatScene.add(ribbon);

  const r = DATA.rotation;
  const restMatrix = new THREE.Matrix4().set(
    r[0][0], r[0][1], r[0][2], 0,
    r[1][0], r[1][1], r[1][2], 0,
    r[2][0], r[2][1], r[2][2], 0,
    0, 0, 0, 1,
  );
  const restQuat = new THREE.Quaternion().setFromRotationMatrix(restMatrix);
  const restNormal = new THREE.Matrix3().setFromMatrix4(restMatrix);

  const geometry = buildCubeGeometry();
  const tile = window.innerWidth <= 760 ? 256 : 512;
  const cubes = DATA.positions.map((position, i) => {
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: texture(colourAtlas(DATA.gradients[i], DATA.gradN, tile), renderer) },
        uMask: { value: texture(maskAtlas(SIGNS[i], tile), renderer) },
        uTexel: { value: new THREE.Vector2(1.6 / (tile * 3), 1.6 / tile) },
        uRest: { value: restNormal },
      },
      vertexShader: CUBE_VERTEX,
      fragmentShader: CUBE_FRAGMENT,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    cubeScene.add(mesh);
    return { mesh, rest: new THREE.Vector3(...position), axis: new THREE.Vector3(...FLIGHTS[i].axis).normalize() };
  });

  const spin = new THREE.Quaternion();

  function draw(time) {
    cubes.forEach((cube, i) => {
      const f = FLIGHTS[i];
      const started = time >= f.t0 - 0.25;
      cube.mesh.visible = started;
      if (started) {
        const left = time >= END ? 0 : flightLeft(time, f.t0);
        const depth = -cube.rest.z;
        cube.mesh.position.set(
          cube.rest.x + (((f.from[0] - f.to[0]) * left) / DATA.focal) * depth,
          cube.rest.y - (((f.from[1] - f.to[1]) * left) / DATA.focal) * depth,
          cube.rest.z,
        );
        spin.setFromAxisAngle(cube.axis, 2.2 * left);
        cube.mesh.quaternion.copy(restQuat).multiply(spin);
      }
      const landed = smooth(f.t0 + 0.2, f.t0 + 1.2, time);
      shadowUniforms.uB.value[i + 1].z = landed;
      if (i === 0) shadowUniforms.uB.value[0].z = landed;
    });
    ribbonUniforms.uSweep.value = smooth(0.9, 2.9, time);
    ribbonUniforms.uFold.value.set(
      smooth(0.95, 2.1, time),
      smooth(1.2, 2.4, time),
      smooth(1.6, 2.7, time),
      smooth(2.0, 3.0, time),
    );
    renderer.clear();
    renderer.render(flatScene, flatCamera);
    renderer.clearDepth();
    renderer.render(cubeScene, camera);
  }

  function resize(width, height) {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    // Same query as the stacked hero in site.css: scene scaled to the width, under the copy.
    const phone = window.matchMedia('(max-width: 760px), (max-width: 1023px) and (orientation: portrait)').matches;
    // The phone view spans layout x 455…1535: the left edge of the first cube to the right
    // edge of the fourth, with a margin, so all four land whole on any width.
    const scale = phone ? width / 1080 : height / PAGE.h;
    const viewW = width / scale;
    const viewH = height / scale;
    const offsetX = (phone ? 1535 : PAGE.w) - viewW;
    // Phones raise the band by --cube-lift (sections.js), so a tall screen's spare height
    // splits above and below the cubes.
    const lift = phone && window.heroCubeLift ? window.heroCubeLift() : 0;
    const offsetY = phone ? 790 - (height - 24 - lift) / scale : 0;
    camera.setViewOffset(PAGE.w, PAGE.h, offsetX, offsetY, viewW, viewH);
    flatCamera.left = offsetX;
    flatCamera.right = offsetX + viewW;
    flatCamera.top = offsetY;
    flatCamera.bottom = offsetY + viewH;
    flatCamera.updateProjectionMatrix();
  }

  return { draw, resize };
}

// copy: false leaves the text where it is (phones show it at once, so it is the first
// paint) and plays only the cube drop.
function introTimeline(state, onTick, copy = true) {
  const { gsap } = window;
  const q = (s) => gsap.utils.toArray(s);
  const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
  gsap.set('[data-intro], [data-line]', { visibility: 'visible' });

  if (!copy) {
    // Phones skip the lead-in that the desktop spends on the copy: the clock starts as
    // the first cube appears. (A fade-in of the canvas was tried; it delayed LCP ~0.4 s.)
    const lead = FLIGHTS[0].t0 - 0.3;
    state.time = lead;
    tl.to(state, { time: END, duration: END - lead, ease: 'none', onUpdate: onTick }, 0);
    return tl;
  }
  tl.to(state, { time: END, duration: END, ease: 'none', onUpdate: onTick }, 0);
  tl.from('[data-intro="logo"]', { y: -44, autoAlpha: 0, duration: 0.5 }, 0.25);
  tl.from('[data-intro="drop"]', { y: -11, autoAlpha: 0, duration: 0.5 }, 0.5);
  tl.from('[data-intro="pill"]', { scaleY: 0.04, autoAlpha: 0, duration: 0.5 }, 0.5);
  tl.from('[data-intro="pill"] span', { autoAlpha: 0, duration: 0.25 }, 0.85);
  tl.from('[data-intro="note"]', { y: -8, autoAlpha: 0, duration: 0.25 }, 0.75);
  q('[data-line]').forEach((line) => {
    const delay = { 1: 0.75, 2: 1.0, 3: 1.25 }[line.dataset.line];
    tl.from(line, { yPercent: -112, duration: 0.5 }, delay);
  });
  return tl;
}

function start() {
  if (!window.gsap) return;
  window.heroStarted = true;
  const canvas = document.getElementById('hero-canvas');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const phone = document.documentElement.classList.contains('stills');
  const state = { time: still ? END : 0 };

  let scene = null;
  try {
    scene = createScene(canvas);
    // The canvas, not the hero: on phones it stops above the buttons under the cubes.
    scene.resize(canvas.clientWidth, canvas.clientHeight);
  } catch (error) {
    canvas.remove();
    scene = null;
  }
  const paint = () => {
    if (scene) scene.draw(state.time);
  };
  canvas.addEventListener('webglcontextrestored', paint);

  if (still) {
    window.gsap.set('[data-intro], [data-line]', { visibility: 'visible' });
    paint();
  } else {
    // Warm-up draw compiles shaders and uploads textures before the clock starts,
    // so the intro does not skip its first frames. Phones start the clock at the first
    // cube, so the warm-up draw is that moment, not the empty ribbon.
    if (phone) state.time = FLIGHTS[0].t0 - 0.3;
    paint();
    requestAnimationFrame(() => {
      const tl = introTimeline(state, paint, !phone);
      // A device that cannot keep up gets the settled picture instead of a stutter:
      // after the first 12 frames, an average above 40 ms a frame ends the drop.
      let n = 0, t0 = 0;
      const watch = (t) => {
        if (n === 0) t0 = t;
        if (++n <= 12) { requestAnimationFrame(watch); return; }
        if ((t - t0) / (n - 1) > 40 && tl.progress() < 1) tl.progress(1);
      };
      requestAnimationFrame(watch);
    });
  }

  new ResizeObserver(() => {
    if (!scene) return;
    scene.resize(canvas.clientWidth, canvas.clientHeight);
    paint();
  }).observe(canvas);
}

start();
