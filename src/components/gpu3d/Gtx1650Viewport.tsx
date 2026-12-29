import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { ChevronDown, ChevronUp, Pause, Play, RotateCcw } from 'lucide-react';
import { buildGtx1650Model, type Gtx1650ModelHandle } from './buildGtx1650Model.ts';
import { createContactShadowTexture } from './proceduralTextures.ts';

type CameraPreset = 'hero' | 'fans' | 'edge' | 'backplate';

interface CameraPose {
  pos: [number, number, number];
  target: [number, number, number];
}

const CAMERA_PRESETS: Record<CameraPreset, CameraPose> = {
  hero: { pos: [3.35, 1.85, 5.15], target: [0, 0, 0] },
  fans: { pos: [0, 0.15, 5.85], target: [0, 0, 0] },
  edge: { pos: [1.5, 3.2, 3.5], target: [0.1, 0.35, 0] },
  backplate: { pos: [-2.8, 1.5, -5.2], target: [0, 0, 0] },
};

const _targetPos = new THREE.Vector3();
const _targetLook = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface Gtx1650ViewportProps {
  fanRpm: number | null;
  fanPercent: number | null;
  utilization: number | null;
  temperature: number | null;
  isSimulated: boolean;
  sourceLabel: string;
}

export function Gtx1650Viewport({
  fanRpm,
  fanPercent,
  utilization,
  temperature,
  isSimulated,
  sourceLabel,
}: Gtx1650ViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activePreset, setActivePreset] = useState<CameraPreset>('hero');
  const [explode, setExplode] = useState(0);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [fanPaused, setFanPaused] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Store reactive telemetry & controls in refs so the WebGL loop never rebuilds
  const telemetryRef = useRef({
    fanRpm,
    fanPercent,
    utilization,
    temperature,
    explode,
    autoOrbit,
    fanPaused,
  });

  useEffect(() => {
    telemetryRef.current = {
      fanRpm,
      fanPercent,
      utilization,
      temperature,
      explode,
      autoOrbit,
      fanPaused,
    };
  }, [fanRpm, fanPercent, utilization, temperature, explode, autoOrbit, fanPaused]);

  const transitionRef = useRef<{
    active: boolean;
    pos: THREE.Vector3;
    target: THREE.Vector3;
  }>({
    active: false,
    pos: new THREE.Vector3(...CAMERA_PRESETS.hero.pos),
    target: new THREE.Vector3(...CAMERA_PRESETS.hero.target),
  });

  const handleSelectPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    const pose = CAMERA_PRESETS[preset];
    transitionRef.current = {
      active: true,
      pos: new THREE.Vector3(...pose.pos),
      target: new THREE.Vector3(...pose.target),
    };
  };

  const handleResetView = () => {
    setExplode(0);
    setAutoOrbit(false);
    handleSelectPreset('hero');
  };

  // Keyboard shortcut 'H' to toggle bottom control dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey
      ) {
        return;
      }
      if (e.key.toLowerCase() === 'h') {
        setControlsCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setWebglError('WebGL hardware acceleration is unavailable in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(container.clientWidth, container.clientHeight);
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Graphics context was lost. Please refresh to restore the 3D viewport.');
    };
    const onContextRestored = () => setWebglError(null);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0d10);
    scene.fog = new THREE.FogExp2(0x0b0d10, 0.055);

    // Procedural studio environment reflections
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // Camera & OrbitControls
    const camera = new THREE.PerspectiveCamera(
      34,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      40,
    );
    camera.position.set(...CAMERA_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 10.5;
    controls.maxPolarAngle = Math.PI * 0.88;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.target.set(...CAMERA_PRESETS.hero.target);
    controls.update();

    const cancelTransitionOnDrag = () => {
      transitionRef.current.active = false;
    };
    controls.addEventListener('start', cancelTransitionOnDrag);

    // Balanced 3-point warm/cool studio lighting rig
    const hemiLight = new THREE.HemisphereLight(0xb8c7d9, 0x16181d, 0.65);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff4e6, 2.35);
    keyLight.position.set(5.5, 6.2, 5.2);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 20;
    keyLight.shadow.camera.left = -4.5;
    keyLight.shadow.camera.right = 4.5;
    keyLight.shadow.camera.top = 4.5;
    keyLight.shadow.camera.bottom = -4.5;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xc2d5ec, 0.9);
    fillLight.position.set(-5.2, 2.5, 3.8);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xdff5bd, 0.85);
    rimLight.position.set(-2.5, 4.2, -5.5);
    scene.add(rimLight);

    // Authentic elongated specular highlights on metal bevels (skipped on software WebGL)
    let softboxLeft: THREE.RectAreaLight | null = null;
    let softboxTop: THREE.RectAreaLight | null = null;
    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      softboxLeft = new THREE.RectAreaLight(0xffffff, 2.2, 4.8, 1.4);
      softboxLeft.position.set(-4.2, 3.0, 4.5);
      softboxLeft.lookAt(0, 0, 0);
      scene.add(softboxLeft);

      softboxTop = new THREE.RectAreaLight(0xdcf5b0, 1.4, 5.5, 1.2);
      softboxTop.position.set(0.5, 4.6, 1.2);
      softboxTop.lookAt(0, 0.2, 0);
      scene.add(softboxTop);
    }

    // Build GTX 1650 model
    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const model: Gtx1650ModelHandle = buildGtx1650Model(maxAniso);
    model.root.rotation.x = -0.04;
    scene.add(model.root);

    // Soft grounded radial contact shadow directly beneath the card
    const shadowTex = createContactShadowTexture();
    const shadowPlaneGeo = new THREE.PlaneGeometry(6.8, 2.8);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -1.62;
    scene.add(shadowPlane);

    // Subtle hairline studio turntable ring beneath card
    const turntableRingGeo = new THREE.RingGeometry(2.65, 2.675, 96);
    const turntableRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const turntableRing = new THREE.Mesh(turntableRingGeo, turntableRingMat);
    turntableRing.rotation.x = -Math.PI / 2;
    turntableRing.position.y = -1.64;
    scene.add(turntableRing);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // ResizeObserver for crisp container-fitted canvas
    const handleResize = () => {
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Smooth animation state (zero GC allocations inside loop)
    let frameId = 0;
    let isDisposed = false;
    let lastTime = performance.now();
    let elapsed = 0;
    let currentAngularVel = 4.2; // rad/s smoothed
    let currentExplode = 0;
    let currentGlow = 0.65;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function computeTargetFanOmega(): number {
      const state = telemetryRef.current;
      if (state.fanPaused || prefersReducedMotion) return 0;

      if (state.fanRpm !== null && Number.isFinite(state.fanRpm)) {
        if (state.fanRpm <= 0) return 0;
        // Map real 0..3200 RPM to visually legible smooth spin (prevents stroboscopic aliasing)
        const normalized = Math.min(state.fanRpm / 3200, 1.15);
        return 2.6 + normalized * 14.5;
      }

      if (state.fanPercent !== null && Number.isFinite(state.fanPercent)) {
        if (state.fanPercent <= 0) return 0;
        return 2.6 + (Math.min(state.fanPercent, 100) / 100) * 13.5;
      }

      // Decorative fallback rotation when RPM sensor is unavailable
      return 4.8;
    }

    function tick() {
      if (isDisposed) return;

      // Pause GPU animation work when browser tab is hidden
      if (document.hidden) {
        frameId = window.setTimeout(tick, 400);
        return;
      }

      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      elapsed += dt;

      const state = telemetryRef.current;

      // Smooth fan rotation speed ramping
      const targetOmega = computeTargetFanOmega();
      currentAngularVel = THREE.MathUtils.damp(currentAngularVel, targetOmega, 2.8, dt);
      model.fanPivots[0].rotation.z -= currentAngularVel * dt;
      model.fanPivots[1].rotation.z -= currentAngularVel * dt;

      // Smooth subtle floating hover motion (disabled when reduced motion or software GL)
      if (!prefersReducedMotion && !isSoftwareGl) {
        model.root.position.y = Math.sin(elapsed * 0.9) * 0.045;
      }

      // Smooth exploded-view layer separation
      currentExplode = THREE.MathUtils.damp(currentExplode, state.explode, 5.2, dt);
      const ex = currentExplode;
      model.layers.backplate.position.z = -ex * 0.95;
      model.layers.pcb.position.z = -ex * 0.35;
      model.layers.heatsink.position.z = ex * 0.12;
      model.layers.shroud.position.z = ex * 0.68;
      model.layers.fans.position.z = ex * 1.18;
      model.layers.ioBracket.position.x = -ex * 0.65;

      // Restrained NVIDIA green edge indicator responding gently to load
      const utilNorm = state.utilization !== null ? state.utilization / 100 : 0.25;
      const targetGlow = 0.35 + utilNorm * 0.85;
      currentGlow = THREE.MathUtils.damp(currentGlow, targetGlow, 3.0, dt);
      model.accentBarMaterial.emissiveIntensity = currentGlow;

      // Smooth camera preset transitions
      if (transitionRef.current.active) {
        _targetPos.copy(transitionRef.current.pos);
        _targetLook.copy(transitionRef.current.target);
        const lerpAlpha = 1 - Math.exp(-5.0 * dt);
        camera.position.lerp(_targetPos, lerpAlpha);
        controls.target.lerp(_targetLook, lerpAlpha);
        if (
          camera.position.distanceTo(_targetPos) < 0.025 &&
          controls.target.distanceTo(_targetLook) < 0.02
        ) {
          camera.position.copy(_targetPos);
          controls.target.copy(_targetLook);
          transitionRef.current.active = false;
        }
      }

      controls.autoRotate = state.autoOrbit && !isSoftwareGl && !prefersReducedMotion;
      controls.autoRotateSpeed = 1.15;
      controls.update();

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', cancelTransitionOnDrag);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      model.dispose();
      shadowPlaneGeo.dispose();
      shadowPlaneMat.dispose();
      shadowTex.dispose();
      turntableRingGeo.dispose();
      turntableRingMat.dispose();
      envTarget.dispose();
      if (softboxLeft) scene.remove(softboxLeft);
      if (softboxTop) scene.remove(softboxTop);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const fanDescriptor = fanPaused
    ? 'Fan Animation Paused'
    : fanRpm !== null
      ? `${Math.round(fanRpm).toLocaleString()} RPM · ${isSimulated ? 'Simulated' : 'Sensor'}`
      : fanPercent !== null
        ? `${Math.round(fanPercent)}% Duty · RPM Unavailable`
        : 'Decorative Spin · RPM Unavailable';

  return (
    <section
      aria-label="3D NVIDIA GeForce GTX 1650 visualizer"
      className="relative w-full h-[460px] sm:h-[520px] lg:h-[560px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#0b0d10]"
    >
      {/* Dedicated WebGL container (no sibling DOM nodes or backdrop-blur inside) */}
      <div
        ref={mountRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        aria-label="Interactive 3D model of dual-fan GeForce GTX 1650"
      />

      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#0b0d10] p-6 text-center">
          <div className="max-w-md space-y-2">
            <h2 className="text-lg font-semibold text-[#f3f4f6]">3D Viewport Unavailable</h2>
            <p className="text-sm text-[#9ca3af]">{webglError}</p>
          </div>
        </div>
      )}

      {/* Minimal top-left identity overlay (zero pills, unboxed metadata) */}
      <div className="pointer-events-none absolute top-5 left-6 right-6 flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#f3f4f6]">
            NVIDIA GeForce GTX 1650
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#9ca3af]">
            <span>Turing TU117</span>
            <span aria-hidden="true">·</span>
            <span>4GB VRAM</span>
            <span aria-hidden="true">·</span>
            <span className={isSimulated ? 'text-[#f59e0b]' : 'text-[#76b900]'}>{sourceLabel}</span>
          </div>
        </div>
        <div className="text-right font-mono text-xs tabular-nums text-[#9ca3af]">
          <span>{fanDescriptor}</span>
        </div>
      </div>

      {/* Collapsible unified bottom control dock (solid rgba surface, no backdrop-filter over WebGL) */}
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex flex-col items-center max-w-[94vw] z-10">
        <button
          type="button"
          onClick={() => setControlsCollapsed((prev) => !prev)}
          aria-expanded={!controlsCollapsed}
          aria-label={controlsCollapsed ? 'Show 3D controls' : 'Hide 3D controls'}
          className="mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-white/[0.1] bg-[#14171d]/92 px-3 py-1 text-[11px] font-medium text-[#9ca3af] hover:text-[#f3f4f6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {controlsCollapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" />
              Show Controls
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" />
              Hide Controls
            </>
          )}
        </button>

        {!controlsCollapsed && (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 rounded-xl border border-white/[0.1] bg-[#14171d]/94 px-3.5 py-2 shadow-2xl">
            {/* Camera View Presets */}
            <div className="flex items-center gap-1" role="group" aria-label="Camera views">
              {(
                [
                  { id: 'hero', label: 'Hero' },
                  { id: 'fans', label: 'Fans' },
                  { id: 'edge', label: 'Edge' },
                  { id: 'backplate', label: 'Backplate' },
                ] as { id: CameraPreset; label: string }[]
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activePreset === preset.id
                      ? 'bg-[#76b900] text-[#090a0c]'
                      : 'text-[#d1d5db] hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="hidden sm:block h-5 w-px bg-white/[0.1]" aria-hidden="true" />

            {/* Exploded View Slider */}
            <label className="flex items-center gap-2.5 text-xs text-[#9ca3af] whitespace-nowrap shrink-0">
              <span>Explode</span>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={Math.round(explode * 100)}
                onChange={(e) => setExplode(Number(e.target.value) / 100)}
                className="ds-slider w-24"
                aria-label="Exploded view separation"
              />
              <span className="font-mono tabular-nums text-[#d1d5db] w-8 text-right">
                {Math.round(explode * 100)}%
              </span>
            </label>

            <div className="hidden sm:block h-5 w-px bg-white/[0.1]" aria-hidden="true" />

            {/* Rotation & Reset Controls */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setAutoOrbit((prev) => !prev)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  autoOrbit
                    ? 'bg-white/[0.14] text-white'
                    : 'text-[#9ca3af] hover:bg-white/[0.06] hover:text-[#f3f4f6]'
                }`}
              >
                Auto-Orbit
              </button>

              <button
                type="button"
                onClick={() => setFanPaused((prev) => !prev)}
                aria-label={fanPaused ? 'Resume fan animation' : 'Pause fan animation'}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium text-[#9ca3af] hover:bg-white/[0.06] hover:text-[#f3f4f6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {fanPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {fanPaused ? 'Spin' : 'Pause'}
              </button>

              <button
                type="button"
                onClick={handleResetView}
                aria-label="Reset 3D view"
                className="inline-flex items-center justify-center p-1.5 rounded-md text-[#9ca3af] hover:bg-white/[0.06] hover:text-[#f3f4f6] transition-colors cursor-pointer"
                title="Reset view"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
