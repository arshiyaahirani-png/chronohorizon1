import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { BODIES, CelestialBody, orbitAngularSpeed } from '../data/bodies';
import { buildBodyVisuals, glowSpriteTexture, ringTexture } from '../three/textures';
import { buildWellContours } from '../three/wellContours';
import { setChronoBridge } from '../three/chronoBridge';

interface SceneProps {
  selected: string | null;
  onSelect: (id: string | null) => void;
  resetSignal: number;
  showWell: boolean;
  orbitsPlaying: boolean;
  /** Probe distance from the selected body's center, in body radii. */
  probeDistance: number;
  collapseByBody: Record<string, number>;
}

/* ---------------- Starfield ---------------- */

function buildStarfield(scene: THREE.Scene) {
  const makeLayer = (count: number, radius: number, size: number, opacity: number, color: number) => {
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = radius * (0.85 + Math.random() * 0.3);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta) * 0.6;
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size,
      color,
      transparent: true,
      opacity,
      sizeAttenuation: true,
      depthWrite: false,
    });
    scene.add(new THREE.Points(geo, mat));
  };

  makeLayer(3500, 300, 0.35, 0.9, 0xffffff);
  makeLayer(2500, 340, 0.55, 0.7, 0x9ecbff);
  makeLayer(1200, 380, 0.8, 0.55, 0xffd9a0);
  makeLayer(600, 420, 1.2, 0.4, 0xffffff);
}

/* ---------------- Component ---------------- */

export default function Scene({
  selected,
  onSelect,
  resetSignal,
  showWell,
  orbitsPlaying,
  probeDistance,
  collapseByBody,
}: SceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const labelsHostRef = useRef<HTMLDivElement>(null);
  const cameraApiRef = useRef<{ focus: (id: string | null) => void } | null>(null);
  const wellRef = useRef<{ update: (b: CelestialBody | null, t: number) => void } | null>(null);
  const selectedRef = useRef<string | null>(null);
  const showWellRef = useRef(showWell);
  showWellRef.current = showWell;
  const orbitsPlayingRef = useRef(orbitsPlaying);
  orbitsPlayingRef.current = orbitsPlaying;
  const probeDistanceRef = useRef(probeDistance);
  probeDistanceRef.current = probeDistance;
  const collapseByBodyRef = useRef(collapseByBody);
  collapseByBodyRef.current = collapseByBody;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  // label selection styling
  useEffect(() => {
    labelsHostRef.current?.querySelectorAll<HTMLDivElement>('[data-body-id]').forEach((el) => {
      const isSel = el.dataset.bodyId === selected;
      el.style.color = isSel ? 'rgb(255,255,255)' : '';
      el.style.borderColor = isSel ? 'rgba(103,232,249,0.9)' : '';
      el.style.backgroundColor = isSel ? 'rgba(8,145,178,0.35)' : '';
      el.style.opacity = selected && !isSel ? '0.35' : '1';
    });
  }, [selected]);

  useEffect(() => {
    const mount = mountRef.current!;
    const labelsHost = labelsHostRef.current!;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x02030a, 0.0016);
    scene.background = new THREE.Color(0x02030a);

    const camera = new THREE.PerspectiveCamera(55, mount.clientWidth / mount.clientHeight, 0.1, 2000);
    camera.position.set(0, 85, 150);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    mount.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight(0x334455, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 0.9);
    key.position.set(10, 20, 10);
    scene.add(key);

    buildStarfield(scene);

    /* ----- body groups + orbit rings ----- */
    const bodyMeshes: Record<string, THREE.Mesh> = {};
    const groups: Record<string, THREE.Group> = {};
    const orbitAngles: Record<string, number> = {};
    const collapseEffects: Record<
      string,
      {
        rim: THREE.ShaderMaterial;
        light: THREE.PointLight;
        disk: THREE.Mesh;
        diskMaterial: THREE.MeshBasicMaterial;
        photonRing: THREE.Mesh;
        photonMaterial: THREE.MeshBasicMaterial;
      }
    > = {};
    const animators: Array<(t: number) => void> = [];
    const disposables: Array<{ dispose: () => void }> = [];

    // thin glowing orbit rings around the Sun
    BODIES.forEach((b) => {
      if (!b.orbitRadius) return;
      const SEG = 256;
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * b.orbitRadius, 0, Math.sin(a) * b.orbitRadius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.14,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      scene.add(new THREE.Line(geo, mat));
      disposables.push(geo, mat);
    });

    BODIES.forEach((b) => {
      const group = new THREE.Group();
      if (b.orbitRadius !== undefined && b.orbitPhase !== undefined) {
        orbitAngles[b.id] = b.orbitPhase;
        group.position.set(
          Math.cos(b.orbitPhase) * b.orbitRadius,
          b.yLift ?? 0,
          Math.sin(b.orbitPhase) * b.orbitRadius
        );
      } else {
        group.position.set(...b.position);
      }
      scene.add(group);
      groups[b.id] = group;

      const visuals = buildBodyVisuals(b);
      if (visuals.map) disposables.push(visuals.map);
      if (visuals.cloudMap) disposables.push(visuals.cloudMap);

      const mat = new THREE.MeshStandardMaterial({
        map: visuals.map ?? null,
        emissive: new THREE.Color(b.luminous ? '#ffffff' : '#000000'),
        emissiveMap: b.luminous ? visuals.map ?? null : null,
        emissiveIntensity: b.luminous ? 1.4 : 0,
        roughness: b.luminous ? 1 : b.surfaceType === 'gas' || b.surfaceType === 'ice' ? 0.85 : 0.9,
        metalness: 0,
      });
      if (b.luminous) mat.color.set('#ffffff');

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(b.displayRadius, 64, 64), mat);
      mesh.userData.bodyId = b.id;
      group.add(mesh);
      bodyMeshes[b.id] = mesh;

      if (visuals.cloudMap) {
        const cloudMat = new THREE.MeshStandardMaterial({
          map: visuals.cloudMap,
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          roughness: 1,
        });
        const clouds = new THREE.Mesh(new THREE.SphereGeometry(b.displayRadius * 1.02, 48, 48), cloudMat);
        group.add(clouds);
        animators.push((t) => {
          clouds.rotation.y = t * 0.02;
        });
      }

      if (b.rings) {
        const ringGeo = new THREE.RingGeometry(b.displayRadius * 1.4, b.displayRadius * 2.3, 96);
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        const v3 = new THREE.Vector3();
        for (let i = 0; i < posAttr.count; i++) {
          v3.fromBufferAttribute(posAttr, i);
          const dist = v3.length();
          const min = b.displayRadius * 1.4;
          const max = b.displayRadius * 2.3;
          uvAttr.setXY(i, (dist - min) / (max - min), 0.5);
        }
        const ringMap = ringTexture();
        disposables.push(ringMap);
        const ringMat = new THREE.MeshBasicMaterial({
          map: ringMap,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          opacity: 0.95,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = Math.PI / 2 - 0.35;
        ring.rotation.y = 0.12;
        group.add(ring);
      }

      if (b.atmoColor) {
        const atmoMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(b.atmoColor),
          transparent: true,
          opacity: 0.28 * (b.atmoStrength ?? 0.5),
          side: THREE.BackSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const atmo = new THREE.Mesh(new THREE.SphereGeometry(b.displayRadius * 1.06, 48, 48), atmoMat);
        group.add(atmo);
      }

      if (b.luminous) {
        const rimGeometry = new THREE.SphereGeometry(b.displayRadius * 1.18, 48, 48);
        const rimMaterial = new THREE.ShaderMaterial({
          uniforms: {
            glowColor: { value: new THREE.Color(b.glowColor ?? '#ffcc88') },
            rimOpacity: { value: 1 },
          },
          vertexShader: `
            varying vec3 vNormal;
            varying vec3 vViewPosition;
            void main() {
              vNormal = normalize(normalMatrix * normal);
              vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
              vViewPosition = -viewPosition.xyz;
              gl_Position = projectionMatrix * viewPosition;
            }
          `,
          fragmentShader: `
            uniform vec3 glowColor;
            uniform float rimOpacity;
            varying vec3 vNormal;
            varying vec3 vViewPosition;
            void main() {
              float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.2);
              gl_FragColor = vec4(glowColor, rim * 0.8 * rimOpacity);
            }
          `,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.FrontSide,
          toneMapped: false,
        });
        const rimGlow = new THREE.Mesh(rimGeometry, rimMaterial);
        group.add(rimGlow);
        disposables.push(rimGeometry, rimMaterial);

        const light = new THREE.PointLight(new THREE.Color(b.glowColor ?? '#ffcc88'), 2.4, 260, 1.6);
        group.add(light);

        const diskMaterial = new THREE.MeshBasicMaterial({
          color: b.glowColor ?? '#ff9d55',
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const disk = new THREE.Mesh(
          new THREE.TorusGeometry(b.displayRadius * 1.65, b.displayRadius * 0.11, 12, 96),
          diskMaterial,
        );
        disk.rotation.x = Math.PI / 2 - 0.35;
        disk.rotation.z = 0.14;
        group.add(disk);

        const photonMaterial = new THREE.MeshBasicMaterial({
          color: '#ffe6ad',
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const photonRing = new THREE.Mesh(
          new THREE.TorusGeometry(b.displayRadius * 1.18, b.displayRadius * 0.035, 10, 96),
          photonMaterial,
        );
        photonRing.rotation.x = Math.PI / 2 - 0.35;
        group.add(photonRing);
        collapseEffects[b.id] = { rim: rimMaterial, light, disk, diskMaterial, photonRing, photonMaterial };
        disposables.push(disk.geometry, diskMaterial, photonRing.geometry, photonMaterial);
      }

      if (visuals.starAnim) {
        animators.push(visuals.starAnim.update);
      }
    });

    const sunLight = new THREE.PointLight(0xfff2dd, 3.2, 700, 1.2);
    scene.add(sunLight);

    /* ----- observer probe ----- */
    const probe = new THREE.Group();
    const probeCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.32, 0),
      new THREE.MeshStandardMaterial({ color: 0x7df9ff, emissive: 0x39d8e0, emissiveIntensity: 2.2, metalness: 0.3, roughness: 0.3 })
    );
    probe.add(probeCore);
    const probeGlowTex = glowSpriteTexture('#67e8f9');
    disposables.push(probeGlowTex);
    const probeSprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: probeGlowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        opacity: 0.9,
      })
    );
    probeSprite.scale.setScalar(2.2);
    probe.add(probeSprite);
    // tether line from probe to body center
    const tetherGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
    const tetherMat = new THREE.LineBasicMaterial({
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tether = new THREE.Line(tetherGeo, tetherMat);
    scene.add(tether);
    scene.add(probe);
    const PROBE_DIR = new THREE.Vector3(1, 0.22, 0.55).normalize();
    probe.visible = false;
    tether.visible = false;

    /* ----- gravity-well contour rings ----- */
    const well = buildWellContours();
    scene.add(well.group);
    wellRef.current = well;

    /* ----- labels ----- */
    const labelEls = BODIES.map((b) => {
      const el = document.createElement('div');
      el.className =
        'pointer-events-auto cursor-pointer select-none px-2 py-0.5 text-[10px] font-medium tracking-[0.18em] uppercase text-cyan-100/85 bg-black/40 border border-cyan-400/25 rounded backdrop-blur-sm transition-colors duration-200 hover:bg-cyan-500/25 hover:border-cyan-300/70 hover:text-white';
      el.style.cssText += 'position:absolute;transform:translate(-50%,-150%);text-shadow:0 0 8px rgba(0,255,255,0.45);';
      el.textContent = b.name;
      el.dataset.bodyId = b.id;
      labelsHost.appendChild(el);
      return el;
    });

    /* ----- controls ----- */
    const dom = renderer.domElement;
    const controls = new OrbitControls(camera, dom);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.enableZoom = true;
    controls.minPolarAngle = 0.08;
    controls.maxPolarAngle = Math.PI - 0.08;
    controls.minDistance = 2;
    controls.maxDistance = 500;

    setChronoBridge({
      getScreenBodies: () =>
        BODIES.map((b) => {
          tmp.copy(groups[b.id].position);
          tmp.project(camera);
          const behind = tmp.z > 1;
          const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
          const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
          const dist = camera.position.distanceTo(groups[b.id].position);
          const r = (b.displayRadius / Math.max(0.1, dist)) * (window.innerHeight / (2 * Math.tan(((camera.fov / 2) * Math.PI) / 180)));
          return { id: b.id, name: b.name, x: sx, y: sy, r, visible: !behind };
        }),
      orbit: (dx, dy) => {
        const offset = camera.position.clone().sub(controls.target);
        const sph = new THREE.Spherical().setFromVector3(offset);
        sph.theta -= dx;
        sph.phi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.phi - dy));
        camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph));
      },
      zoom: (d) => {
        const offset = camera.position.clone().sub(controls.target);
        const len = Math.max(2, Math.min(500, offset.length() * (1 - d * 0.15)));
        camera.position.copy(controls.target).addScaledVector(offset.normalize(), len);
      },
      select: (id) => onSelectRef.current(id),
      resetView: () => onSelectRef.current(null),
    });

    /* ----- camera transitions + follow ----- */
    const camAnim = { active: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1.5 };
    const tgtAnim = { active: false, from: new THREE.Vector3(), to: new THREE.Vector3(), t: 0, dur: 1.5 };
    const cancelCameraAnimation = () => {
      camAnim.active = false;
      tgtAnim.active = false;
    };
    const onUserCameraInput = () => cancelCameraAnimation();
    controls.addEventListener('start', onUserCameraInput);
    dom.addEventListener('pointerdown', onUserCameraInput);
    dom.addEventListener('wheel', onUserCameraInput, { passive: true });
    dom.addEventListener('touchstart', onUserCameraInput, { passive: true });
    const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const lastFocusPos = new THREE.Vector3();
    let hasLastFocus = false;

    function focusOn(id: string | null) {
      const b = id ? BODIES.find((x) => x.id === id) : null;
      if (b) {
        const p = groups[b.id].position;
        const dist = b.displayRadius * 4.2 + 3;
        const dir = new THREE.Vector3(0.55, 0.4, 1).normalize();
        camAnim.to.copy(p).addScaledVector(dir, dist);
        tgtAnim.to.copy(p);
      } else {
        camAnim.to.set(0, 85, 150);
        tgtAnim.to.set(0, 0, 0);
        hasLastFocus = false;
      }
      camAnim.from.copy(camera.position);
      tgtAnim.from.copy(controls.target);
      camAnim.t = 0;
      tgtAnim.t = 0;
      camAnim.active = true;
      tgtAnim.active = true;
      if (b) {
        lastFocusPos.copy(groups[b.id].position);
        hasLastFocus = true;
      }
    }
    cameraApiRef.current = { focus: focusOn };

    /* ----- picking ----- */
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();
    let hovered: string | null = null;

    function pick(ev: PointerEvent): string | null {
      const rect = dom.getBoundingClientRect();
      mouse.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(Object.values(bodyMeshes), false);
      return hits.length ? (hits[0].object.userData.bodyId as string) : null;
    }

    let downAt: { x: number; y: number } | null = null;
    function onPointerDown(ev: PointerEvent) {
      downAt = { x: ev.clientX, y: ev.clientY };
    }
    function onPointerUp(ev: PointerEvent) {
      if (!downAt) return;
      const moved = Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y);
      downAt = null;
      if (moved > 6) return;
      onSelectRef.current(pick(ev));
    }
    function onPointerMove(ev: PointerEvent) {
      const id = pick(ev);
      if (id !== hovered) {
        hovered = id;
        dom.style.cursor = id ? 'pointer' : 'grab';
      }
    }
    dom.addEventListener('pointerdown', onPointerDown);
    dom.addEventListener('pointerup', onPointerUp);
    dom.addEventListener('pointermove', onPointerMove);

    function onResize() {
      if (!mount.clientWidth) return;
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    }
    window.addEventListener('resize', onResize);

    /* ----- animate ----- */
    const clock = new THREE.Clock();
    const tmp = new THREE.Vector3();
    const probeAnchor = new THREE.Vector3();
    let elapsed = 0;

    function animate() {
      requestAnimationFrame(animate);
      const dt = clock.getDelta();
      elapsed += dt;

      // orbital motion
      BODIES.forEach((b) => {
        if (b.orbitRadius) {
          if (orbitsPlayingRef.current) {
            orbitAngles[b.id] += orbitAngularSpeed(b) * dt;
          }
          groups[b.id].position.set(
            Math.cos(orbitAngles[b.id]) * b.orbitRadius,
            b.yLift ?? 0,
            Math.sin(orbitAngles[b.id]) * b.orbitRadius
          );
        }
        const mesh = bodyMeshes[b.id];
        mesh.rotation.y += dt * b.rotationSpeed;
        const sel = selectedRef.current === b.id;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        if (b.luminous) {
          const collapse = THREE.MathUtils.clamp(collapseByBodyRef.current[b.id] ?? 0, 0, 100) / 100;
          const luminosity = Math.max(0, 1 - collapse);
          const target = (sel ? 2.2 : 1.4) * luminosity;
          mesh.scale.setScalar(1 - collapse * 0.62);
          mat.color.setScalar(1 - collapse * 0.96);
          mat.emissiveIntensity += (target - mat.emissiveIntensity) * Math.min(1, dt * 4);

          const effects = collapseEffects[b.id];
          if (effects) {
            effects.rim.uniforms.rimOpacity.value = luminosity;
            effects.light.intensity = 2.4 * luminosity;
            const diskStrength = THREE.MathUtils.clamp((collapse - 0.2) / 0.8, 0, 1);
            const photonStrength = THREE.MathUtils.clamp((collapse - 0.56) / 0.44, 0, 1);
            effects.diskMaterial.opacity = diskStrength * 0.78;
            effects.photonMaterial.opacity = photonStrength * 0.92;
            effects.disk.visible = diskStrength > 0;
            effects.photonRing.visible = photonStrength > 0;
            effects.disk.rotation.y += dt * 0.08;
            effects.photonRing.rotation.y -= dt * 0.035;
          }
        }
      });

      // camera follows the focused body between transitions
      const selBody = selectedRef.current ? BODIES.find((b) => b.id === selectedRef.current) ?? null : null;
      if (selBody && hasLastFocus && !camAnim.active) {
        const p = groups[selBody.id].position;
        tmp.copy(p).sub(lastFocusPos);
        camera.position.add(tmp);
        controls.target.add(tmp);
        lastFocusPos.copy(p);
      }
      if (camAnim.active) {
        camAnim.t = Math.min(1, camAnim.t + dt / camAnim.dur);
        if (selBody) {
          // chase the moving target while animating
          const p = groups[selBody.id].position;
          const dist = selBody.displayRadius * 4.2 + 3;
          const dir = new THREE.Vector3(0.55, 0.4, 1).normalize();
          camAnim.to.copy(p).addScaledVector(dir, dist);
          tgtAnim.to.copy(p);
        }
        camera.position.lerpVectors(camAnim.from, camAnim.to, easeInOut(camAnim.t));
        if (camAnim.t >= 1) camAnim.active = false;
      }
      if (tgtAnim.active) {
        tgtAnim.t = Math.min(1, tgtAnim.t + dt / tgtAnim.dur);
        controls.target.lerpVectors(tgtAnim.from, tgtAnim.to, easeInOut(tgtAnim.t));
        if (tgtAnim.t >= 1) tgtAnim.active = false;
      }
      controls.update();

      animators.forEach((fn) => fn(elapsed));

      // probe placement
      if (selBody) {
        const p = groups[selBody.id].position;
        const dist = selBody.displayRadius * Math.max(1.15, probeDistanceRef.current);
        probe.position.copy(p).addScaledVector(PROBE_DIR, dist);
        probe.visible = true;
        tether.visible = true;
        probeAnchor.copy(p).addScaledVector(PROBE_DIR, selBody.displayRadius * 1.02);
        const tArr = tetherGeo.attributes.position as THREE.BufferAttribute;
        (tArr.array as Float32Array).set([probeAnchor.x, probeAnchor.y, probeAnchor.z, probe.position.x, probe.position.y, probe.position.z]);
        tArr.needsUpdate = true;
        probeCore.rotation.y += dt * 1.5;
        probeCore.rotation.x += dt * 0.8;
      } else {
        probe.visible = false;
        tether.visible = false;
      }

      well.update(showWellRef.current ? selBody : null, elapsed);

      // labels track live positions
      BODIES.forEach((b, i) => {
        const el = labelEls[i];
        tmp.copy(groups[b.id].position);
        tmp.y += b.displayRadius + 1.1;
        tmp.project(camera);
        const visible = tmp.z < 1;
        el.style.display = visible ? 'block' : 'none';
        el.style.left = `${(tmp.x * 0.5 + 0.5) * 100}%`;
        el.style.top = `${(-tmp.y * 0.5 + 0.5) * 100}%`;
      });

      renderer.render(scene, camera);
    }
    animate();

    return () => {
      setChronoBridge(null);
      window.removeEventListener('resize', onResize);
      dom.removeEventListener('pointerdown', onPointerDown);
      dom.removeEventListener('pointerup', onPointerUp);
      dom.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('pointerdown', onUserCameraInput);
      dom.removeEventListener('wheel', onUserCameraInput);
      dom.removeEventListener('touchstart', onUserCameraInput);
      controls.removeEventListener('start', onUserCameraInput);
      labelEls.forEach((el) => el.remove());
      disposables.forEach((d) => d.dispose());
      controls.dispose();
      renderer.dispose();
      mount.removeChild(renderer.domElement);
    };
  }, []);

  // selection -> camera
  useEffect(() => {
    selectedRef.current = selected;
    cameraApiRef.current?.focus(selected);
  }, [selected, resetSignal]);

  return (
    <div className="absolute inset-0">
      <div ref={mountRef} className="absolute inset-0" />
      <div
        ref={labelsHostRef}
        className="pointer-events-none absolute inset-0 overflow-hidden"
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.dataset.bodyId) onSelect(t.dataset.bodyId);
        }}
      />
    </div>
  );
}
