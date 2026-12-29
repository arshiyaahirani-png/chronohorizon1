import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAB_BODIES, type LabBody } from '../data/labBodies';
import { setChronoBridge } from './chronoBridge';

export interface LabBridge {
  getScreenBodies: () => Array<{ id: string; name: string; x: number; y: number; r: number; visible: boolean }>;
  orbit: (dx: number, dy: number) => void;
  zoom: (d: number) => void;
  select: (id: string) => void;
  resetView: () => void;
}

export interface LabApi {
  focus: (id: string | null) => void;
  focusWormhole: () => void;
  setWormhole: (on: boolean) => void;
  tourWormhole: () => void;
  setCollapse: (v: number) => void;
  setTde: (on: boolean) => void;
  setAero: (on: boolean) => void;
  setBhsMode: (on: boolean) => void;
  applyFilter: (mode: 'optical' | 'eht' | 'jwst') => void;
  /** Live dilation info consumed by the HUD each frame. */
  readTelemetry: () => {
    dilation: number;
    z: number;
    wormholeActive: boolean;
    wormholeTransit: boolean;
    wormholeProgress: number;
  };
}

interface LabSceneOptions {
  mount: HTMLDivElement;
  selected: string | null;
  onSelect: (id: string | null) => void;
  collapseRef: { current: number };
}

function canvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function starTexture(colorA: string, colorB: string, seed: number): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx) => {
    const image = ctx.createImageData(512, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 512; x++) {
        const wave = Math.sin(x * 0.09 + y * 0.035 + seed) * 0.5
          + Math.sin(x * 0.031 - y * 0.11 + seed * 0.7) * 0.5;
        const grain = Math.sin((x + y * 3) * 0.19 + seed) * 0.12;
        const t = THREE.MathUtils.clamp(0.5 + wave * 0.22 + grain, 0, 1);
        const ca = new THREE.Color(colorA);
        const cb = new THREE.Color(colorB);
        const c = ca.lerp(cb, t);
        const i = (y * 512 + x) * 4;
        image.data[i] = c.r * 255;
        image.data[i + 1] = c.g * 255;
        image.data[i + 2] = c.b * 255;
        image.data[i + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
  });
}

function earthTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#15558c';
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 38; i++) {
      ctx.beginPath();
      const x = (i * 137 + 41) % 512;
      const y = (i * 83 + 19) % 256;
      ctx.ellipse(x, y, 24 + (i % 5) * 8, 10 + (i % 3) * 6, i * 0.37, 0, Math.PI * 2);
      ctx.fillStyle = i % 4 === 0 ? '#b69a5d' : i % 3 === 0 ? '#6f963f' : '#8fb15a';
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 18; i++) {
      ctx.beginPath();
      ctx.arc((i * 91) % 512, (i * 47) % 256, 4 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function limeTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx) => {
    const gradient = ctx.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#1b4f8a');
    gradient.addColorStop(0.28, '#60a5fa');
    gradient.addColorStop(0.55, '#93c5fd');
    gradient.addColorStop(1, '#0e315b');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let y = 18; y < 256; y += 28) {
      ctx.fillRect(0, y, 512, 3 + (y % 7));
    }
  });
}

function fresnelMaterial(color: number, intensity = 0.55): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { glowColor: { value: new THREE.Color(color) }, intensity: { value: intensity } },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float intensity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float rim = pow(1.0 - max(dot(vNormal, vView), 0.0), 2.4);
        gl_FragColor = vec4(glowColor, rim * intensity);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.BackSide,
  });
}

export function createLabScene({ mount, selected, onSelect, collapseRef }: LabSceneOptions): {
  api: LabApi;
  bridge: LabBridge;
  dispose: () => void;
  setAudioOn: (on: boolean) => void;
  telemetry: {
    dilation: number;
    z: number;
    earthSec: number;
    probeSec: number;
    wormholeActive: boolean;
    wormholeTransit: boolean;
    wormholeProgress: number;
  };
  registerContextLost: (cb: () => void) => void;
} {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050814);

  const camera = new THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 400);
  camera.position.set(0, 17, 42);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  mount.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enableZoom = true;
  controls.minDistance = 4.5;
  controls.maxDistance = 110;
  controls.minPolarAngle = 0.08;
  controls.maxPolarAngle = Math.PI - 0.08;

  // starfield
  const starGeo = new THREE.BufferGeometry();
  const starCount = 1800;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount * 3; i++) starPos[i] = (Math.random() - 0.5) * 260;
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMaterial = new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.45 });
  scene.add(new THREE.Points(starGeo, starMaterial));

  scene.add(new THREE.AmbientLight(0x93c5fd, 0.8));
  const keyLight = new THREE.PointLight(0xffffff, 3, 220);
  keyLight.position.set(20, 25, 20);
  scene.add(keyLight);

  // tilted accretion disk shared by the black-hole models
  const diskGeo = new THREE.RingGeometry(3.2, 7.6, 128);
  const diskMat = new THREE.MeshBasicMaterial({
    color: 0xf59e0b,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const disk = new THREE.Mesh(diskGeo, diskMat);
  disk.rotation.x = Math.PI / 2.45;
  disk.rotation.z = -0.12;
  scene.add(disk);

  const innerDisk = new THREE.Mesh(
    new THREE.TorusGeometry(3.05, 0.16, 16, 128),
    new THREE.MeshBasicMaterial({ color: 0xffe7b0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
  );
  innerDisk.rotation.x = Math.PI / 2.45;
  innerDisk.rotation.z = -0.12;
  scene.add(innerDisk);

  // TDE debris stream
  const tdePts: THREE.Vector3[] = [];
  for (let i = 0; i < 240; i++) {
    const a = (i / 240) * Math.PI * 4;
    const r = 4 + (i / 240) * 18;
    tdePts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a * 2) * 1.4, Math.sin(a) * r));
  }
  const tdeLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(tdePts),
    new THREE.LineBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0.7 }),
  );
  tdeLine.visible = false;
  scene.add(tdeLine);

  // aerophysics bow-shock shell
  const bowShock = new THREE.Mesh(
    new THREE.SphereGeometry(2.2, 24, 16, 0, Math.PI),
    new THREE.MeshBasicMaterial({ color: 0xfb7185, wireframe: true, transparent: true, opacity: 0.45 }),
  );
  bowShock.visible = false;
  scene.add(bowShock);

  const wormholeGroup = new THREE.Group();
  const throatGeometry = new THREE.BufferGeometry();
  const throatRings = 72;
  const throatSegments = 64;
  const throatPositions: number[] = [];
  const throatUvs: number[] = [];
  const throatIndices: number[] = [];
  for (let ring = 0; ring <= throatRings; ring++) {
    const t = ring / throatRings;
    const z = (t - 0.5) * 24;
    const centerX = 1.6 * Math.sin(Math.PI * t);
    const centerY = 0.8 * Math.sin(Math.PI * 2 * t);
    const radius = 1.15 + 3.35 * Math.pow(Math.abs(2 * t - 1), 2);
    for (let segment = 0; segment <= throatSegments; segment++) {
      const angle = (segment / throatSegments) * Math.PI * 2;
      throatPositions.push(
        centerX + Math.cos(angle) * radius,
        centerY + Math.sin(angle) * radius,
        z,
      );
      throatUvs.push(segment / throatSegments, t);
      if (ring < throatRings && segment < throatSegments) {
        const a = ring * (throatSegments + 1) + segment;
        const b = a + throatSegments + 1;
        throatIndices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  throatGeometry.setAttribute('position', new THREE.Float32BufferAttribute(throatPositions, 3));
  throatGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(throatUvs, 2));
  throatGeometry.setIndex(throatIndices);
  throatGeometry.computeVertexNormals();
  const throatMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float waves = 0.5 + 0.5 * sin(vUv.y * 74.0 - uTime * 2.4 + sin(vUv.x * 18.0) * 2.0);
        float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.0);
        vec3 color = mix(vec3(0.19, 0.16, 0.92), vec3(0.15, 0.91, 0.96), waves);
        color = mix(color, vec3(0.98, 0.31, 0.76), smoothstep(0.76, 1.0, vUv.y));
        gl_FragColor = vec4(color, 0.2 + waves * 0.2 + rim * 0.48);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  wormholeGroup.add(new THREE.Mesh(throatGeometry, throatMaterial));
  for (const z of [-12, 12]) {
    const mouth = new THREE.Group();
    mouth.position.z = z;
    mouth.add(new THREE.Mesh(
      new THREE.TorusGeometry(4.5, 0.2, 20, 128),
      new THREE.MeshBasicMaterial({ color: 0x6cecff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending }),
    ));
    mouth.add(new THREE.Mesh(
      new THREE.TorusGeometry(3.9, 0.08, 16, 128),
      new THREE.MeshBasicMaterial({ color: 0xff70d2, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending }),
    ));
    wormholeGroup.add(mouth);
    const mouthLight = new THREE.PointLight(0x5deaff, 3, 18);
    mouthLight.position.set(0, 0, z);
    wormholeGroup.add(mouthLight);
  }
  wormholeGroup.visible = false;
  scene.add(wormholeGroup);

  const meshes: THREE.Mesh[] = [];
  const rimMeshes: THREE.Mesh[] = [];
  const extras = new Map<string, THREE.Object3D[]>();

  LAB_BODIES.forEach((b, idx) => {
    const isBlackHole = b.id === 'sgr' || b.id === 'm87' || b.id === 'cyg' || b.id === 'bhs';
    let material: THREE.MeshStandardMaterial;
    let map: THREE.CanvasTexture | undefined;

    if (b.id === 'sun') {
      map = starTexture('#fff2a1', '#ff5c18', 19);
      material = new THREE.MeshStandardMaterial({
        map,
        emissive: new THREE.Color(0xff8a24),
        emissiveMap: map,
        emissiveIntensity: 1.2,
        roughness: 0.9,
      });
    } else if (b.id === 'earth') {
      map = earthTexture();
      material = new THREE.MeshStandardMaterial({ map, roughness: 0.72, metalness: 0.02 });
    } else if (isBlackHole) {
      material = new THREE.MeshStandardMaterial({
        color: 0x020205,
        emissive: 0x000000,
        roughness: 0.15,
        metalness: 0.05,
      });
    } else {
      map = limeTexture();
      material = new THREE.MeshStandardMaterial({ map, roughness: 0.62 });
    }

    const mesh = new THREE.Mesh(new THREE.SphereGeometry(b.radius, 64, 64), material);
    mesh.position.set(b.dist, 0, idx === 0 ? 0 : idx % 2 ? 7 : -7);
    mesh.userData.bodyId = b.id;
    scene.add(mesh);
    meshes.push(mesh);

    const rimColor = isBlackHole ? 0xffc27a : b.id === 'earth' ? 0x69b9ff : b.id === 'sun' ? 0xffa75a : b.color;
    const rim = new THREE.Mesh(
      new THREE.SphereGeometry(b.radius * 1.035, 48, 48),
      fresnelMaterial(rimColor, isBlackHole ? 0.9 : b.id === 'earth' ? 0.7 : 0.42),
    );
    rim.position.copy(mesh.position);
    rim.userData.bodyId = b.id;
    scene.add(rim);
    rimMeshes.push(rim);

    if (isBlackHole) {
      const bodyExtras: THREE.Object3D[] = [];
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(b.radius * 1.48, b.radius * 0.11, 18, 128),
        new THREE.MeshBasicMaterial({
          color: b.id === 'cyg' ? 0x72b7ff : 0xffa83d,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.rotation.x = Math.PI / 2.45;
      halo.rotation.z = -0.12;
      halo.position.copy(mesh.position);
      scene.add(halo);
      bodyExtras.push(halo);

      const photonRing = new THREE.Mesh(
        new THREE.TorusGeometry(b.radius * 1.1, b.radius * 0.035, 12, 128),
        new THREE.MeshBasicMaterial({
          color: b.id === 'cyg' ? 0xb9ddff : 0xffe0a3,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      photonRing.position.copy(mesh.position);
      scene.add(photonRing);
      bodyExtras.push(photonRing);

      if (b.id === 'm87' || b.id === 'bhs') {
        for (const sign of [-1, 1]) {
          const jet = new THREE.Mesh(
            new THREE.ConeGeometry(b.radius * 0.42, b.radius * (b.id === 'm87' ? 5.8 : 3.8), 24, 1, true),
            new THREE.MeshBasicMaterial({
              color: b.id === 'm87' ? 0x6dbcff : 0xff6f91,
              transparent: true,
              opacity: 0.18,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
              side: THREE.DoubleSide,
            }),
          );
          jet.position.copy(mesh.position);
          jet.position.y += sign * b.radius * (b.id === 'm87' ? 3.1 : 2.1);
          jet.userData.offsetSign = sign;
          jet.userData.offsetLength = b.radius * (b.id === 'm87' ? 3.1 : 2.1);
          jet.rotation.z = sign > 0 ? 0 : Math.PI;
          scene.add(jet);
          bodyExtras.push(jet);
        }
      }
      extras.set(b.id, bodyExtras);
    }
  });

  // camera transition
  let transition: { target: THREE.Vector3; camPos: THREE.Vector3; t: number } | null = null;
  let wormholeTour: { curve: THREE.CatmullRomCurve3; elapsed: number; duration: number } | null = null;
  let wormholeMode = false;
  let currentFilter: 'optical' | 'eht' | 'jwst' = 'optical';
  const filterBackgrounds = { optical: 0x050814, eht: 0x0d0804, jwst: 0x14050c };

  const cancelWormholeTour = () => {
    if (!wormholeTour) return;
    wormholeTour = null;
    controls.enabled = true;
    telemetry.wormholeTransit = false;
    telemetry.wormholeProgress = 0;
  };

  function startFocus(p: THREE.Vector3, offset: THREE.Vector3) {
    cancelWormholeTour();
    transition = { target: p.clone(), camPos: p.clone().add(offset), t: 0 };
  }
  const onManualStart = () => {
    transition = null;
    cancelWormholeTour();
  };
  controls.addEventListener('start', onManualStart);
  renderer.domElement.addEventListener('pointerdown', onManualStart);
  renderer.domElement.addEventListener('wheel', onManualStart, { passive: true });
  renderer.domElement.addEventListener('touchstart', onManualStart, { passive: true });

  function focusOn(id: string | null) {
    if (!id) {
      startFocus(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 14, 34));
      return;
    }
    const mesh = meshes.find((m) => m.userData.bodyId === id);
    const body = LAB_BODIES.find((b) => b.id === id);
    if (!mesh || !body) return;
    startFocus(mesh.position.clone(), new THREE.Vector3(0, 3.2, body.radius * 4.5 + 3));
  }
  function setWormhole(on: boolean) {
    wormholeMode = on;
    wormholeGroup.visible = on;
    telemetry.wormholeActive = on;
    starMaterial.color.setHex(on ? 0xb8a5ff : 0xcbd5e1);
    scene.background = new THREE.Color(on ? 0x09051b : filterBackgrounds[currentFilter]);
    if (!on) cancelWormholeTour();
  }
  function focusWormhole() {
    setWormhole(true);
    startFocus(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 8, 36));
  }
  function tourWormhole() {
    setWormhole(true);
    transition = null;
    controls.enabled = false;
    const entrance = new THREE.Vector3(0, 0, 18);
    const center = new THREE.Vector3(1.6, 0, 0);
    const exit = new THREE.Vector3(0, 0, -22);
    const points = [
      camera.position.clone(),
      entrance,
      new THREE.Vector3(1.2, 0.4, 8),
      center,
      new THREE.Vector3(1.2, -0.4, -8),
      exit,
      new THREE.Vector3(0, 2, -30),
    ];
    wormholeTour = {
      curve: new THREE.CatmullRomCurve3(points),
      elapsed: 0,
      duration: 5,
    };
    telemetry.wormholeTransit = true;
    telemetry.wormholeProgress = 0;
  }
  if (selected) focusOn(selected);

  // picking (click vs drag distinguished by movement threshold)
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt: { x: number; y: number } | null = null;
  function pickAt(cx: number, cy: number): LabBody | null {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const id = hits[0].object.userData.bodyId as string;
    return LAB_BODIES.find((b) => b.id === id) ?? null;
  }
  function onPointerDown(e: PointerEvent) {
    downAt = { x: e.clientX, y: e.clientY };
  }
  function onPointerUp(e: PointerEvent) {
    if (!downAt) return;
    const moved = Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y);
    downAt = null;
    if (moved > 6) return;
    const hit = pickAt(e.clientX, e.clientY);
    if (hit) onSelectRef.current(hit.id);
  }
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', onPointerDown);
  dom.addEventListener('pointerup', onPointerUp);

  const onSelectRef = { current: onSelect };

  // bridge for hand control
  const bridge = {
    getScreenBodies: () =>
      LAB_BODIES.map((b) => {
        const mesh = meshes.find((m) => m.userData.bodyId === b.id)!;
        tmp.copy(mesh.position);
        tmp.project(camera);
        const behind = tmp.z > 1;
        const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
        const dist = camera.position.distanceTo(mesh.position);
        const r = (b.radius / Math.max(0.1, dist)) * (window.innerHeight / (2 * Math.tan(((camera.fov / 2) * Math.PI) / 180)));
        return { id: b.id, name: b.name, x: sx, y: sy, r, visible: !behind };
      }),
    orbit: (dx: number, dy: number) => {
      transition = null;
      cancelWormholeTour();
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -dx);
      offset.y = THREE.MathUtils.clamp(offset.y + dy * 18, -45, 45);
      camera.position.copy(controls.target).add(offset);
    },
    zoom: (d: number) => {
      transition = null;
      cancelWormholeTour();
      const offset = camera.position.clone().sub(controls.target);
      const len = Math.max(4.5, Math.min(110, offset.length() * (1 - d * 0.15)));
      camera.position.copy(controls.target).addScaledVector(offset.normalize(), len);
    },
    select: (id: string) => onSelectRef.current(id),
    resetView: () => onSelectRef.current(null),
  };
  setChronoBridge({
    getScreenBodies: bridge.getScreenBodies,
    orbit: bridge.orbit,
    zoom: bridge.zoom,
    select: (id) => {
      if (id) bridge.select(id);
    },
    resetView: bridge.resetView,
  });

  // web audio
  let audioCtx: AudioContext | null = null;
  let osc: OscillatorNode | null = null;
  // (created lazily on first toggle so page load never starts audio)
  function ensureAudio() {
    if (!audioCtx) {
      audioCtx = new AudioContext();
      osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      gain.gain.value = 0.03;
      osc.type = 'sine';
      osc.connect(gain).connect(audioCtx.destination);
      osc.start();
    }
    return { audioCtx, osc: osc! };
  }
  function setAudioOn(on: boolean) {
    if (on) {
      const { audioCtx: ctx } = ensureAudio();
      void ctx.resume();
    } else if (audioCtx) {
      void audioCtx.suspend();
    }
  }

  // telemetry readout
  const telemetry = {
    dilation: 1,
    z: 0,
    earthSec: 0,
    probeSec: 0,
    wormholeActive: false,
    wormholeTransit: false,
    wormholeProgress: 0,
  };

  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3();
  let earthSec = 0;
  let probeSec = 0;
  let raf = 0;

  function animate() {
    raf = requestAnimationFrame(animate);
    const dt = Math.min(0.05, clock.getDelta());
    const now = performance.now();

    meshes.forEach((m, idx) => {
      const b = LAB_BODIES[idx];
      if (b.dist !== 0) {
        const angle = now * 0.00025 * b.speed + idx;
        m.position.x = Math.cos(angle) * Math.abs(b.dist);
        m.position.z = Math.sin(angle) * Math.abs(b.dist);
      }
      m.rotation.y += dt * (b.id === 'earth' ? 0.12 : b.id === 'sun' ? 0.05 : 0.08);
      const rim = rimMeshes[idx];
      if (rim) rim.position.copy(m.position);
      const extrasForBody = extras.get(b.id);
      if (extrasForBody) {
        extrasForBody.forEach((extra) => {
          extra.position.copy(m.position);
          if (typeof extra.userData.offsetSign === 'number') {
            extra.position.y += extra.userData.offsetSign * extra.userData.offsetLength;
          }
        });
      }
      if (b.id === 'sun') {
        const c = collapseRef.current;
        const factor = c < 1 ? 1 + c * 0.8 : Math.max(0.25, 1.8 - (c - 1) * 0.75);
        m.scale.setScalar(factor);
        const sunMat = m.material as THREE.MeshStandardMaterial;
        sunMat.emissive.setHex(c > 2 ? 0x3b82f6 : c > 1 ? 0xef4444 : 0xfacc15);
      }
    });

    const earthMesh = meshes.find((m) => m.userData.bodyId === 'earth')!;
    const sgrMesh = meshes.find((m) => m.userData.bodyId === 'sgr')!;
    disk.position.copy(sgrMesh.position);
    innerDisk.position.copy(sgrMesh.position);
    bowShock.position.copy(earthMesh.position).add(new THREE.Vector3(0, 0, 1.2));
    bowShock.rotation.y += dt * 1.4;
    disk.rotation.z += dt * 0.35;
    if (tdeLine.visible) tdeLine.rotation.y += dt * 0.4;

    if (transition) {
      transition.t = Math.min(1, transition.t + dt * 2.4);
      controls.target.lerp(transition.target, transition.t);
      camera.position.lerp(transition.camPos, transition.t);
      if (transition.t >= 1) transition = null;
    }

    throatMaterial.uniforms.uTime.value = now * 0.001;
    if (wormholeTour) {
      wormholeTour.elapsed = Math.min(wormholeTour.duration, wormholeTour.elapsed + dt);
      const progress = wormholeTour.elapsed / wormholeTour.duration;
      camera.position.copy(wormholeTour.curve.getPoint(progress));
      const lookProgress = progress > 0.96 ? Math.max(0, progress - 0.035) : Math.min(1, progress + 0.035);
      controls.target.copy(wormholeTour.curve.getPoint(lookProgress));
      telemetry.wormholeProgress = progress;
      if (progress >= 1) {
        wormholeTour = null;
        controls.enabled = true;
        telemetry.wormholeTransit = false;
        telemetry.wormholeProgress = 1;
      }
    }

    controls.update();

    const distToCenter = Math.max(2.6, camera.position.length());
    const dilation = THREE.MathUtils.clamp(Math.sqrt(Math.max(0.02, 1 - 2.4 / distToCenter)), 0.08, 1);
    earthSec += dt;
    probeSec += dt * dilation;
    telemetry.dilation = dilation;
    telemetry.z = 1 / dilation - 1;
    telemetry.earthSec = earthSec;
    telemetry.probeSec = probeSec;

    if (audioCtx && osc && audioCtx.state === 'running') {
      osc.frequency.setTargetAtTime(110 + (1 - dilation) * 320, audioCtx.currentTime, 0.08);
    }

    renderer.render(scene, camera);
  }

  function onResize() {
    if (!mount.clientWidth) return;
    camera.aspect = mount.clientWidth / mount.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(mount.clientWidth, mount.clientHeight);
  }
  window.addEventListener('resize', onResize);

  const onContextLost = (e: Event) => {
    e.preventDefault();
    onContextLostCallback();
  };
  let onContextLostCallback: () => void = () => {};
  dom.addEventListener('webglcontextlost', onContextLost);

  animate();

  const api: LabApi = {
    focus: focusOn,
    setCollapse: (v) => {
      collapseRef.current = v;
    },
    setTde: (on) => {
      tdeLine.visible = on;
    },
    setAero: (on) => {
      bowShock.visible = on;
    },
    setBhsMode: (on) => {
      const bhs = meshes.find((m) => m.userData.bodyId === 'bhs');
      if (!bhs) return;
      const mat = bhs.material as THREE.MeshStandardMaterial;
      mat.emissive.setHex(on ? 0xff1e56 : 0xf43f5e);
      bhs.scale.setScalar(on ? 1.55 : 1);
    },
    focusWormhole,
    setWormhole,
    tourWormhole,
    applyFilter: (mode) => {
      const tints = { optical: 0xf59e0b, eht: 0xff5500, jwst: 0xf43f5e };
      currentFilter = mode;
      diskMat.color.setHex(tints[mode]);
      scene.background = new THREE.Color(wormholeMode ? 0x09051b : filterBackgrounds[mode]);
    },
    readTelemetry: () => ({
      dilation: telemetry.dilation,
      z: telemetry.z,
      wormholeActive: telemetry.wormholeActive,
      wormholeTransit: telemetry.wormholeTransit,
      wormholeProgress: telemetry.wormholeProgress,
    }),
  };

  return {
    api,
    bridge,
    dispose,
    setAudioOn,
    telemetry,
    registerContextLost: (cb: () => void) => {
      onContextLostCallback = cb;
    },
  };

  function dispose() {
    cancelAnimationFrame(raf);
    setChronoBridge(null);
    window.removeEventListener('resize', onResize);
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('pointerup', onPointerUp);
    dom.removeEventListener('webglcontextlost', onContextLost);
    dom.removeEventListener('pointerdown', onManualStart);
    dom.removeEventListener('wheel', onManualStart);
    dom.removeEventListener('touchstart', onManualStart);
    controls.dispose();
    renderer.dispose();
    mount.removeChild(dom);
    scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const mat = obj.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat.dispose();
      }
    });
  }
}
