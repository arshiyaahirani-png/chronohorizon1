import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LAB_BODIES, type LabBody } from '../data/labBodies';

export interface LabBridge {
  getScreenBodies: () => Array<{ id: string; name: string; x: number; y: number; r: number; visible: boolean }>;
  orbit: (dx: number, dy: number) => void;
  zoom: (d: number) => void;
  select: (id: string) => void;
  resetView: () => void;
}

export interface LabApi {
  focus: (id: string | null) => void;
  setCollapse: (v: number) => void;
  setTde: (on: boolean) => void;
  setAero: (on: boolean) => void;
  setBhsMode: (on: boolean) => void;
  applyFilter: (mode: 'optical' | 'eht' | 'jwst') => void;
  /** Live dilation info consumed by the HUD each frame. */
  readTelemetry: () => { dilation: number; z: number };
}

interface LabSceneOptions {
  mount: HTMLDivElement;
  selected: string | null;
  onSelect: (id: string | null) => void;
  collapseRef: { current: number };
}

export function createLabScene({ mount, selected, onSelect, collapseRef }: LabSceneOptions): {
  api: LabApi;
  bridge: LabBridge;
  dispose: () => void;
  setAudioOn: (on: boolean) => void;
  telemetry: { dilation: number; z: number; earthSec: number; probeSec: number };
  registerContextLost: (cb: () => void) => void;
} {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050814);

  const camera = new THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 400);
  camera.position.set(0, 14, 34);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  mount.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 4.5;
  controls.maxDistance = 110;

  // starfield
  const starGeo = new THREE.BufferGeometry();
  const starCount = 1800;
  const starPos = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount * 3; i++) starPos[i] = (Math.random() - 0.5) * 260;
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcbd5e1, size: 0.45 })));

  scene.add(new THREE.AmbientLight(0x93c5fd, 0.8));
  const keyLight = new THREE.PointLight(0xffffff, 3, 220);
  keyLight.position.set(20, 25, 20);
  scene.add(keyLight);

  // accretion ring
  const diskGeo = new THREE.RingGeometry(3.2, 7.6, 64);
  const diskMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, transparent: true, opacity: 0.55 });
  const disk = new THREE.Mesh(diskGeo, diskMat);
  disk.rotation.x = Math.PI / 2.4;
  scene.add(disk);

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

  const meshes: THREE.Mesh[] = [];
  LAB_BODIES.forEach((b, idx) => {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(b.radius, 32, 32),
      new THREE.MeshStandardMaterial({ color: b.color, emissive: b.color, emissiveIntensity: b.emissiveIntensity, roughness: 0.45 }),
    );
    mesh.position.set(b.dist, 0, idx === 0 ? 0 : idx % 2 ? 7 : -7);
    mesh.userData.bodyId = b.id;
    scene.add(mesh);
    meshes.push(mesh);
  });

  // camera transition
  let transition: { target: THREE.Vector3; camPos: THREE.Vector3; t: number } | null = null;
  function startFocus(p: THREE.Vector3, offset: THREE.Vector3) {
    transition = { target: p.clone(), camPos: p.clone().add(offset), t: 0 };
  }
  const onManualStart = () => {
    transition = null;
  };
  controls.addEventListener('start', onManualStart);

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
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), -dx);
      offset.y = THREE.MathUtils.clamp(offset.y + dy * 18, -45, 45);
      camera.position.copy(controls.target).add(offset);
    },
    zoom: (d: number) => {
      const offset = camera.position.clone().sub(controls.target);
      const len = Math.max(4.5, Math.min(110, offset.length() * (1 - d * 0.15)));
      camera.position.copy(controls.target).addScaledVector(offset.normalize(), len);
    },
    select: (id: string) => onSelectRef.current(id),
    resetView: () => onSelectRef.current(null),
  };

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
  const telemetry = { dilation: 1, z: 0, earthSec: 0, probeSec: 0 };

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
      if (b.id === 'sun') {
        const c = collapseRef.current;
        const factor = c < 1 ? 1 + c * 0.8 : Math.max(0.25, 1.8 - (c - 1) * 0.75);
        m.scale.setScalar(factor);
        const sunMat = m.material as THREE.MeshStandardMaterial;
        sunMat.emissive.setHex(c > 2 ? 0x3b82f6 : c > 1 ? 0xef4444 : 0xfacc15);
      }
    });

    const earthMesh = meshes.find((m) => m.userData.bodyId === 'earth')!;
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
    applyFilter: (mode) => {
      const tints = { optical: 0xf59e0b, eht: 0xff5500, jwst: 0xf43f5e };
      diskMat.color.setHex(tints[mode]);
      scene.background = new THREE.Color(mode === 'jwst' ? 0x14050c : mode === 'eht' ? 0x0d0804 : 0x050814);
    },
    readTelemetry: () => ({ dilation: telemetry.dilation, z: telemetry.z }),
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
    window.removeEventListener('resize', onResize);
    dom.removeEventListener('pointerdown', onPointerDown);
    dom.removeEventListener('pointerup', onPointerUp);
    dom.removeEventListener('webglcontextlost', onContextLost);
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
