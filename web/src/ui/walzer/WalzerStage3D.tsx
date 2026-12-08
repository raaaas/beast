import { useEffect, useRef, useState } from "preact/hooks";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { WalzerTrack } from "../../walzer/compiler";

export type CameraPreset = "isometric" | "vortex" | "deck";

interface WalzerStage3DProps {
  tracks: WalzerTrack[];
  bpm: number;
  playing: boolean;
  intensity: number;
  activeBar: number;
  getAnalysers?: () => (AnalyserNode | null)[];
  heightClass?: string;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  isometric: { pos: [8.4, 6.4, 8.8], target: [0, 1.35, 0] },
  vortex: { pos: [0.2, 4.0, 9.6], target: [0, 1.6, 0] },
  deck: { pos: [0.01, 12.2, 4.2], target: [0, 0.4, 0] },
};

function detectSoftwareGl(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))
      : String(gl.getParameter(gl.RENDERER));
    return /SwiftShader|llvmpipe|Software|Mesa|ANGLE.*SwiftShader/i.test(renderer);
  } catch {
    return false;
  }
}

export function WalzerStage3D({
  tracks,
  bpm,
  playing,
  intensity,
  activeBar,
  getAnalysers,
  heightClass = "h-[248px]",
}: WalzerStage3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [preset, setPreset] = useState<CameraPreset>("isometric");
  const [webglError, setWebglError] = useState<string | null>(null);

  const stateRef = useRef({
    tracks,
    bpm,
    playing,
    intensity,
    activeBar,
    preset,
    getAnalysers,
  });
  stateRef.current = { tracks, bpm, playing, intensity, activeBar, preset, getAnalysers };

  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError("WebGL unavailable in this browser.");
      return;
    }

    const gl = renderer.getContext();
    const isSoftwareGl = detectSoftwareGl(gl);
    const dpr = window.devicePixelRatio || 1;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(dpr, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.25;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = Math.max(host.clientWidth || 640, 320);
    const height = Math.max(host.clientHeight || 248, 200);
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090b14");
    scene.fog = new THREE.FogExp2("#090b14", 0.032);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.isometric.pos);
    camera.lookAt(...CAMERA_PRESETS.isometric.target);

    // RoomEnvironment PBR reflections on every device
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.78;

    // Warm/cool 3-point club stage lighting
    const hemi = new THREE.HemisphereLight("#9cc4ff", "#251238", 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight("#d4ff7a", 2.2);
    keyLight.position.set(7, 12, 8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 32;
      keyLight.shadow.camera.left = -10;
      keyLight.shadow.camera.right = 10;
      keyLight.shadow.camera.top = 10;
      keyLight.shadow.camera.bottom = -10;
    }
    scene.add(keyLight);

    const rimLight = new THREE.PointLight("#ff4fd8", 24, 28, 1.4);
    rimLight.position.set(-7.0, 5.2, -5.5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight("#22d3ee", 20, 26, 1.4);
    fillLight.position.set(6.5, 4.0, -5.0);
    scene.add(fillLight);

    // Stage Floor + Hexagonal Club Plinth (composite multi-part geometry)
    const stageGroup = new THREE.Group();
    scene.add(stageGroup);

    const floorGeo = new THREE.CircleGeometry(18, 48);
    const floorMat = new THREE.MeshStandardMaterial({
      color: "#0e1220",
      roughness: 0.65,
      metalness: 0.35,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.02;
    floor.receiveShadow = !isSoftwareGl;
    stageGroup.add(floor);

    const gridHelper = new THREE.GridHelper(22, 22, "#2f4166", "#1a2238");
    gridHelper.position.y = 0.01;
    stageGroup.add(gridHelper);

    const plinthGeo = new THREE.CylinderGeometry(5.5, 6.0, 0.36, 6);
    const plinthMat = new THREE.MeshStandardMaterial({
      color: "#171d30",
      roughness: 0.35,
      metalness: 0.72,
    });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = 0.18;
    plinth.receiveShadow = !isSoftwareGl;
    stageGroup.add(plinth);

    const rimRingGeo = new THREE.TorusGeometry(5.65, 0.075, 12, 6);
    const rimRingMat = new THREE.MeshStandardMaterial({
      color: "#b6ff3b",
      emissive: "#b6ff3b",
      emissiveIntensity: 1.25,
      roughness: 0.25,
      metalness: 0.85,
    });
    const rimRing = new THREE.Mesh(rimRingGeo, rimRingMat);
    rimRing.rotation.x = Math.PI / 2;
    rimRing.rotation.z = Math.PI / 6;
    rimRing.position.y = 0.38;
    stageGroup.add(rimRing);

    // Central Psytrance Harmonic Core (multi-part faceted crystal + orbiting gyro rings)
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 2.25;
    scene.add(coreGroup);

    const innerCrystalGeo = new THREE.OctahedronGeometry(1.05, 0);
    const innerCrystalMat = new THREE.MeshStandardMaterial({
      color: "#f052ff",
      emissive: "#b824d6",
      emissiveIntensity: 1.05,
      roughness: 0.16,
      metalness: 0.82,
      flatShading: true,
    });
    const innerCrystal = new THREE.Mesh(innerCrystalGeo, innerCrystalMat);
    innerCrystal.castShadow = !isSoftwareGl;
    coreGroup.add(innerCrystal);

    const outerCageGeo = new THREE.IcosahedronGeometry(1.52, 0);
    const outerCageMat = new THREE.MeshStandardMaterial({
      color: "#38bdf8",
      emissive: "#22d3ee",
      emissiveIntensity: 0.85,
      wireframe: true,
      roughness: 0.25,
      metalness: 0.85,
    });
    const outerCage = new THREE.Mesh(outerCageGeo, outerCageMat);
    coreGroup.add(outerCage);

    const gyro1Geo = new THREE.TorusGeometry(2.15, 0.055, 12, 48);
    const gyro1Mat = new THREE.MeshStandardMaterial({
      color: "#b6ff3b",
      emissive: "#b6ff3b",
      emissiveIntensity: 0.95,
      roughness: 0.2,
      metalness: 0.88,
    });
    const gyro1 = new THREE.Mesh(gyro1Geo, gyro1Mat);
    coreGroup.add(gyro1);

    const gyro2Geo = new THREE.TorusGeometry(2.58, 0.045, 12, 48);
    const gyro2Mat = new THREE.MeshStandardMaterial({
      color: "#22d3ee",
      emissive: "#22d3ee",
      emissiveIntensity: 0.85,
      roughness: 0.22,
      metalness: 0.88,
    });
    const gyro2 = new THREE.Mesh(gyro2Geo, gyro2Mat);
    coreGroup.add(gyro2);

    // 32 Isometric Pitch/Spectrum Monoliths (InstancedMesh — zero allocations in loop)
    const BAR_COUNT = 32;
    const barGeo = new THREE.BoxGeometry(0.46, 1.0, 0.46);
    barGeo.translate(0, 0.5, 0);
    const barMat = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      emissive: "#24304a",
      emissiveIntensity: 0.45,
      roughness: 0.26,
      metalness: 0.62,
    });
    const barsMesh = new THREE.InstancedMesh(barGeo, barMat, BAR_COUNT);
    barsMesh.castShadow = !isSoftwareGl;
    barsMesh.receiveShadow = !isSoftwareGl;
    scene.add(barsMesh);

    const dummy = new THREE.Object3D();
    const tmpColor = new THREE.Color();
    const desiredCamPos = new THREE.Vector3(...CAMERA_PRESETS.isometric.pos);
    const desiredTarget = new THREE.Vector3(...CAMERA_PRESETS.isometric.target);
    const lookTarget = new THREE.Vector3(...CAMERA_PRESETS.isometric.target);
    const fftBins = new Uint8Array(64);
    const fftScratch = new Uint8Array(64);
    const smoothedLevels = new Float32Array(BAR_COUNT);
    const barAngles = new Float32Array(BAR_COUNT);
    const barRadii = new Float32Array(BAR_COUNT);

    for (let i = 0; i < BAR_COUNT; i++) {
      barAngles[i] = (i / BAR_COUNT) * Math.PI * 2;
      barRadii[i] = i % 2 === 0 ? 4.4 : 3.6;
      smoothedLevels[i] = 0.38 + 0.22 * Math.sin(i * 0.65);
    }

    const paletteFallback = [
      new THREE.Color("#b6ff3b"),
      new THREE.Color("#22d3ee"),
      new THREE.Color("#d946ef"),
      new THREE.Color("#fbbf24"),
      new THREE.Color("#f43f5e"),
      new THREE.Color("#38bdf8"),
    ];

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect || rect.width < 10 || rect.height < 10) return;
      camera.aspect = rect.width / rect.height;
      camera.updateProjectionMatrix();
      renderer.setSize(rect.width, rect.height, false);
    });
    ro.observe(host);

    let stopped = false;
    let rafId = 0;
    let timerId = 0;
    let prevMs = performance.now();
    let elapsed = 0;

    function afterDraw(next: () => void) {
      if (stopped) return;
      if (!isSoftwareGl) {
        rafId = requestAnimationFrame(next);
        return;
      }
      const gl2 = gl as WebGL2RenderingContext;
      if (typeof gl2.fenceSync === "function") {
        const sync = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl2.flush();
        const poll = () => {
          if (stopped) {
            if (sync) gl2.deleteSync(sync);
            return;
          }
          if (!sync || gl2.clientWaitSync(sync, 0, 0) !== gl2.TIMEOUT_EXPIRED) {
            if (sync) gl2.deleteSync(sync);
            timerId = window.setTimeout(next, 80);
          } else {
            timerId = window.setTimeout(poll, 16);
          }
        };
        timerId = window.setTimeout(poll, 16);
      } else {
        timerId = window.setTimeout(next, 80);
      }
    }

    function tick() {
      if (stopped) return;
      const now = performance.now();
      const dt = Math.min(0.08, Math.max(0.004, (now - prevMs) / 1000));
      prevMs = now;
      elapsed += dt;

      const s = stateRef.current;
      const beatRate = s.bpm / 60;
      const beatPhase = (elapsed * beatRate) % 1;
      const kickEnv = s.playing ? Math.pow(1 - beatPhase, 3.0) : 0.24 + 0.14 * Math.sin(elapsed * 1.8);

      let hasLiveAudio = false;
      fftBins.fill(0);
      const analysers = s.getAnalysers?.() ?? [];
      for (let a = 0; a < analysers.length; a++) {
        const node = analysers[a];
        if (!node) continue;
        node.getByteFrequencyData(fftScratch);
        const count = Math.min(fftBins.length, node.frequencyBinCount);
        for (let i = 0; i < count; i++) {
          const v = fftScratch[i] ?? 0;
          if (v > 6) hasLiveAudio = true;
          if (v > (fftBins[i] ?? 0)) fftBins[i] = v;
        }
      }

      const activeTracks = s.tracks.filter((t) => !t.muted && s.intensity + 0.001 >= t.minIntensity);
      const trackCount = Math.max(1, activeTracks.length);

      let bassEnergy = kickEnv;
      for (let i = 0; i < BAR_COUNT; i++) {
        const liveNorm = hasLiveAudio ? (fftBins[i] ?? 0) / 255 : 0;
        const harmonic =
          s.playing
            ? 0.34 +
              0.55 * kickEnv * (i % 4 === 0 ? 1.15 : 0.68) +
              0.35 *
                Math.abs(Math.sin(elapsed * beatRate * Math.PI * (1 + (i % 5) * 0.25) + i * 0.45)) *
                (0.4 + s.intensity * 0.6)
            : 0.28 + 0.24 * Math.abs(Math.sin(elapsed * 1.4 + i * 0.42));

        const targetLevel = Math.min(1, Math.max(liveNorm, harmonic * (0.62 + Math.min(trackCount, 6) * 0.07)));
        const current = smoothedLevels[i] ?? 0.3;
        const next = current + (targetLevel - current) * Math.min(1, dt * 14);
        smoothedLevels[i] = next;
        if (i < 4) bassEnergy = Math.max(bassEnergy, next);

        const angle = (barAngles[i] ?? 0) + elapsed * (s.playing ? 0.14 : 0.05);
        const radius = barRadii[i] ?? 4.0;
        const barH = 0.45 + next * 3.2;

        dummy.position.set(Math.cos(angle) * radius, 0.36, Math.sin(angle) * radius);
        dummy.rotation.set(0, -angle, 0);
        dummy.scale.set(1, barH, 1);
        dummy.updateMatrix();
        barsMesh.setMatrixAt(i, dummy.matrix);

        const track = activeTracks[i % trackCount];
        if (track) {
          tmpColor.set(track.color);
        } else {
          tmpColor.copy(paletteFallback[i % paletteFallback.length]!);
        }
        tmpColor.multiplyScalar(0.75 + next * 0.75);
        barsMesh.setColorAt(i, tmpColor);
      }
      barsMesh.instanceMatrix.needsUpdate = true;
      if (barsMesh.instanceColor) barsMesh.instanceColor.needsUpdate = true;

      const spin = s.playing ? 0.85 + s.intensity * 1.1 : 0.34;
      innerCrystal.rotation.y += dt * spin * 1.1;
      innerCrystal.rotation.x += dt * spin * 0.55;
      innerCrystal.scale.setScalar(0.96 + bassEnergy * 0.28);
      innerCrystalMat.emissiveIntensity = 0.75 + bassEnergy * 1.05;

      outerCage.rotation.y -= dt * spin * 0.7;
      outerCage.rotation.z += dt * spin * 0.45;
      outerCage.scale.setScalar(1.02 + bassEnergy * 0.16);

      gyro1.rotation.x = elapsed * spin * 0.9;
      gyro1.rotation.y = elapsed * spin * 0.55;
      gyro2.rotation.y = -elapsed * spin * 0.85;
      gyro2.rotation.z = elapsed * spin * 0.4;

      rimRingMat.emissiveIntensity = 0.85 + kickEnv * 1.1;
      rimLight.intensity = 18 + bassEnergy * 16;

      const targetPreset = CAMERA_PRESETS[s.preset];
      const orbitOffset = Math.sin(elapsed * 0.24) * 0.65;
      desiredCamPos.set(
        targetPreset.pos[0] + orbitOffset,
        targetPreset.pos[1],
        targetPreset.pos[2] + Math.cos(elapsed * 0.24) * 0.45,
      );
      desiredTarget.set(...targetPreset.target);
      camera.position.lerp(desiredCamPos, Math.min(1, dt * 4.5));
      lookTarget.lerp(desiredTarget, Math.min(1, dt * 5));
      camera.lookAt(lookTarget);

      renderer.render(scene, camera);
      afterDraw(tick);
    }

    tick();

    return () => {
      stopped = true;
      cancelAnimationFrame(rafId);
      clearTimeout(timerId);
      ro.disconnect();
      barGeo.dispose();
      barMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      plinthGeo.dispose();
      plinthMat.dispose();
      rimRingGeo.dispose();
      rimRingMat.dispose();
      innerCrystalGeo.dispose();
      innerCrystalMat.dispose();
      outerCageGeo.dispose();
      outerCageMat.dispose();
      gyro1Geo.dispose();
      gyro1Mat.dispose();
      gyro2Geo.dispose();
      gyro2Mat.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div class={`relative w-full shrink-0 overflow-hidden rounded-sm border border-outline bg-[#090b14] ${heightClass}`}>
      <div ref={mountRef} class="h-full w-full" aria-label="Walzer 3D isometric spectrum stage" />
      {webglError ? (
        <div class="absolute inset-0 flex items-center justify-center bg-[#090b14] text-xs text-on-surface-dim">
          {webglError}
        </div>
      ) : null}

      {/* Crisp dark solid controls (no backdrop-blur over WebGL) */}
      <div class="pointer-events-auto absolute left-3 top-3 flex items-center gap-2">
        <span class="rounded-sm border border-outline bg-[#0d1019] px-2 py-1 font-label text-[11px] font-semibold uppercase tracking-wider text-primary">
          WALZER 3D STAGE
        </span>
        <span class="rounded-sm border border-outline bg-[#0d1019] px-2 py-1 font-mono text-[11px] text-on-surface-dim">
          BAR {activeBar} · {bpm} BPM
        </span>
      </div>

      <div class="pointer-events-auto absolute right-3 top-3 flex items-center gap-1 rounded-sm border border-outline bg-[#0d1019] p-0.5">
        {(["isometric", "vortex", "deck"] as CameraPreset[]).map((cam) => (
          <button
            key={cam}
            type="button"
            onClick={() => setPreset(cam)}
            class={`rounded-sm px-2.5 py-1 font-label text-[10px] font-semibold uppercase tracking-wider transition-colors ${
              preset === cam
                ? "bg-primary text-[#0a0b10]"
                : "text-on-surface-dim hover:text-on-surface"
            }`}
          >
            {cam}
          </button>
        ))}
      </div>
    </div>
  );
}
