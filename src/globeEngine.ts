import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createEarthTextures } from './globeTexture';
import {
  classify24hTier,
  classifyTrafficTier,
  computeOneMinuteFade,
  type Aggregate24hArc,
  type ServerNode,
  type TrafficEvent,
} from './types';

const EARTH_RADIUS = 1.0;

export function latLonToVector3(lat: number, lon: number, radius: number): THREE.Vector3 {
  const phi = (lon + 180) * (Math.PI / 180);
  const theta = (90 - lat) * (Math.PI / 180);
  const x = -radius * Math.cos(phi) * Math.sin(theta);
  const y = radius * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return new THREE.Vector3(x, y, z);
}

function buildArcCurve(startLat: number, startLon: number, endLat: number, endLon: number): THREE.CatmullRomCurve3 {
  const start = latLonToVector3(startLat, startLon, EARTH_RADIUS);
  const end = latLonToVector3(endLat, endLon, EARTH_RADIUS);
  const startN = start.clone().normalize();
  const endN = end.clone().normalize();
  const dot = THREE.MathUtils.clamp(startN.dot(endN), -1, 1);
  const angle = Math.acos(dot);

  // 处理起止点重合或几乎对跖的边界情况；近距区域弧线采用更贴地优雅的高度
  const altitude = Math.max(0.035, Math.sin(Math.min(angle, Math.PI) * 0.5) * 0.36 + 0.025);
  const segments = 32;
  const pts: THREE.Vector3[] = [];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let dir: THREE.Vector3;
    if (angle < 0.002) {
      dir = startN.clone();
    } else if (angle > Math.PI - 0.02) {
      const midAxis = new THREE.Vector3(0, 1, 0).cross(startN).normalize();
      if (midAxis.lengthSq() < 0.001) midAxis.set(1, 0, 0);
      dir = startN.clone().applyAxisAngle(midAxis, angle * t).normalize();
    } else {
      const sinA = Math.sin(angle);
      const w1 = Math.sin((1 - t) * angle) / sinA;
      const w2 = Math.sin(t * angle) / sinA;
      dir = startN.clone().multiplyScalar(w1).add(endN.clone().multiplyScalar(w2)).normalize();
    }
    const lift = Math.sin(t * Math.PI) * altitude;
    pts.push(dir.multiplyScalar(EARTH_RADIUS + 0.004 + lift));
  }
  return new THREE.CatmullRomCurve3(pts);
}

function createOrientQuaternion(pos: THREE.Vector3): THREE.Quaternion {
  const normal = pos.clone().normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
}

function createArcTubeMaterial(
  colorInt: number,
  baseRadius: number,
  initialOpacity: number,
  radiusScaleUniform: { value: number },
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorInt) },
      uOpacity: { value: initialOpacity },
      uBaseRadius: { value: baseRadius },
      uRadiusScale: radiusScaleUniform,
    },
    vertexShader: `
      uniform float uBaseRadius;
      uniform float uRadiusScale;
      void main() {
        // TubeGeometry 的顶点法线即为指向管壁外的精确单位径向向量，直接在 GPU 缩放管径无任何几何重建开销
        vec3 scaledPos = position + normal * (uBaseRadius * (uRadiusScale - 1.0));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(scaledPos, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      void main() {
        gl_FragColor = vec4(uColor, uOpacity);
      }
    `,
    transparent: true,
    blending: THREE.NormalBlending,
    depthWrite: false,
  });
}

interface LiveArcRecord {
  event: TrafficEvent;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  totalIndices: number;
  pulse: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originDot: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  originPos: THREE.Vector3;
  isThreat: boolean;
}

interface History24hArcRecord {
  arc: Aggregate24hArc;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  pulse: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originDot: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originPos: THREE.Vector3;
  phaseOffset: number;
}

export interface HoverInfo {
  kind: 'server' | 'live' | 'history24h';
  screenX: number;
  screenY: number;
  server?: ServerNode;
  event?: TrafficEvent;
  ageSec?: number;
  stageLabel?: string;
  opacity?: number;
  historyArc?: Aggregate24hArc;
}

export class GlobeEngine {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;

  private readonly liveGroup = new THREE.Group();
  private readonly history24hGroup = new THREE.Group();
  private readonly serverGroup = new THREE.Group();

  private readonly liveArcs: LiveArcRecord[] = [];
  private readonly historyArcs: History24hArcRecord[] = [];

  private readonly sharedDotGeo = new THREE.SphereGeometry(0.0085, 10, 10);
  private readonly sharedPulseGeo = new THREE.SphereGeometry(0.011, 10, 10);
  private readonly sharedRingGeo = new THREE.RingGeometry(0.012, 0.02, 24);
  private readonly arcRadiusScaleUniform = { value: 1.0 };

  private serverNode: ServerNode;
  private serverPos = new THREE.Vector3();
  private serverCoreMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private serverBeamMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> | null = null;
  private serverRings: Array<{ mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; phase: number }> = [];

  private show24h = false;
  private autoRotate = true;
  private userInteracting = false;
  private rafId = 0;

  // 平滑镜头聚焦动画状态
  private focusAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTime: number;
    duration: number;
  } | null = null;

  // HTML 浮动服务器标牌与悬停回调
  private serverLabelEl: HTMLElement | null = null;
  private onHoverCallback: ((info: HoverInfo | null) => void) | null = null;
  private pointerPos: { x: number; y: number } | null = null;

  constructor(
    container: HTMLElement,
    serverNode: ServerNode,
    serverLabelEl: HTMLElement | null,
    onHover?: (info: HoverInfo | null) => void,
  ) {
    this.container = container;
    this.serverNode = serverNode;
    this.serverLabelEl = serverLabelEl;
    this.onHoverCallback = onHover ?? null;

    this.scene = new THREE.Scene();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    this.camera.position.copy(latLonToVector3(24, 112, 3.05));

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.22;
    this.controls.maxDistance = 5.2;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.85;
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 0.35;

    this.controls.addEventListener('start', () => {
      this.userInteracting = true;
      this.focusAnim = null;
    });
    this.controls.addEventListener('end', () => {
      this.userInteracting = false;
    });

    this.setupLights();
    this.setupStars();
    this.setupEarthAndAtmosphere();

    this.scene.add(this.serverGroup);
    this.scene.add(this.history24hGroup);
    this.scene.add(this.liveGroup);
    this.history24hGroup.visible = this.show24h;

    this.rebuildServerMarker();
    this.bindEvents();
    this.animate();
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0x88b4e6, 1.35);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.6);
    keyLight.position.set(5, 3, 4);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-4, -2, -5);
    this.scene.add(rimLight);
  }

  private setupStars(): void {
    const starCount = 1800;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 12 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0x93c5fd,
      size: 0.055,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private setupEarthAndAtmosphere(): void {
    const { colorMap, specularMap } = createEarthTextures();
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS, 96, 64);
    const earthMat = new THREE.MeshPhongMaterial({
      map: colorMap,
      specularMap,
      specular: new THREE.Color(0x1e4a73),
      shininess: 18,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.scene.add(earthMesh);

    // Fresnel 大气蓝光外辉光
    const atmosGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.075, 64, 48);
    const atmosMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.18, 0.68, 1.0, 0.72) * intensity;
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(atmosGeo, atmosMat));
  }

  public updateServerNode(node: ServerNode): void {
    this.serverNode = node;
    this.rebuildServerMarker();
  }

  private rebuildServerMarker(): void {
    while (this.serverGroup.children.length > 0) {
      const child = this.serverGroup.children[0];
      this.serverGroup.remove(child);
    }
    this.serverRings = [];
    this.serverCoreMesh = null;
    this.serverBeamMesh = null;
    this.serverPos = latLonToVector3(this.serverNode.lat, this.serverNode.lon, EARTH_RADIUS);
    const normal = this.serverPos.clone().normalize();
    const orient = createOrientQuaternion(this.serverPos);

    // 服务器核心光点
    const coreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x38f8ff }),
    );
    coreMesh.position.copy(this.serverPos).addScaledVector(normal, 0.004);
    this.serverGroup.add(coreMesh);
    this.serverCoreMesh = coreMesh;

    // 垂直信标光柱（平移原点至底部，缩放时底部始终紧贴地表）
    const beamHeight = 0.135;
    const beamGeo = new THREE.CylinderGeometry(0.002, 0.0058, beamHeight, 12);
    beamGeo.translate(0, beamHeight * 0.5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(this.serverPos);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
    this.serverGroup.add(beam);
    this.serverBeamMesh = beam;

    // 双层呼吸扩散光环
    for (let i = 0; i < 2; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x38f8ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.025, 32), ringMat);
      ring.position.copy(this.serverPos).addScaledVector(normal, 0.005);
      ring.quaternion.copy(orient);
      this.serverGroup.add(ring);
      this.serverRings.push({ mesh: ring, phase: i * 0.5 });
    }
  }

  public addLiveEvent(event: TrafficEvent): void {
    // 防止极端突发流量时 WebGL 对象过多，上限 160 条同时在屏实时弧线
    if (this.liveArcs.length >= 160) {
      this.disposeLiveArcAt(0);
    }

    const tier = classifyTrafficTier(event.bytes, event.threatLevel);
    const curve = buildArcCurve(event.lat, event.lon, this.serverNode.lat, this.serverNode.lon);
    const tubeGeo = new THREE.TubeGeometry(curve, 44, tier.arcRadius, 6, false);
    const totalIndices = tubeGeo.index ? tubeGeo.index.count : 0;
    tubeGeo.setDrawRange(0, 0);

    const tubeMat = createArcTubeMaterial(tier.colorInt, tier.arcRadius, 0.92, this.arcRadiusScaleUniform);
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    this.liveGroup.add(tube);

    const pulseMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pulse = new THREE.Mesh(this.sharedPulseGeo, pulseMat);
    pulse.position.copy(curve.getPoint(0));
    this.liveGroup.add(pulse);

    const originPos = latLonToVector3(event.lat, event.lon, EARTH_RADIUS + 0.005);
    const originDotMat = new THREE.MeshBasicMaterial({
      color: tier.colorInt,
      transparent: true,
      opacity: 1.0,
    });
    const originDot = new THREE.Mesh(this.sharedDotGeo, originDotMat);
    originDot.position.copy(originPos);
    this.liveGroup.add(originDot);

    const originRingMat = new THREE.MeshBasicMaterial({
      color: tier.colorInt,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const originRing = new THREE.Mesh(this.sharedRingGeo, originRingMat);
    originRing.position.copy(originPos);
    originRing.quaternion.copy(createOrientQuaternion(originPos));
    this.liveGroup.add(originRing);

    this.liveArcs.push({
      event,
      curve,
      tube,
      totalIndices,
      pulse,
      originDot,
      originRing,
      originPos,
      isThreat: event.threatLevel === 'high' || event.threatLevel === 'critical',
    });
  }

  public set24hArcs(arcs: Aggregate24hArc[]): void {
    // 清理旧的 24h 图层
    for (const item of this.historyArcs) {
      this.history24hGroup.remove(item.tube, item.pulse, item.originDot);
      item.tube.geometry.dispose();
      item.tube.material.dispose();
      item.pulse.material.dispose();
      item.originDot.material.dispose();
    }
    this.historyArcs.length = 0;

    arcs.forEach((arc, idx) => {
      const tier = classify24hTier(arc.totalBytes, arc.threatCount, arc.maxThreatLevel);
      const curve = buildArcCurve(arc.lat, arc.lon, this.serverNode.lat, this.serverNode.lon);
      const histRadius = tier.arcRadius * 0.72;
      const tubeGeo = new THREE.TubeGeometry(curve, 40, histRadius, 5, false);
      const tubeMat = createArcTubeMaterial(tier.colorInt, histRadius, 0.28, this.arcRadiusScaleUniform);
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      this.history24hGroup.add(tube);

      const pulseMat = new THREE.MeshBasicMaterial({
        color: tier.colorInt,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pulse = new THREE.Mesh(this.sharedPulseGeo, pulseMat);
      pulse.scale.setScalar(0.75);
      this.history24hGroup.add(pulse);

      const originPos = latLonToVector3(arc.lat, arc.lon, EARTH_RADIUS + 0.004);
      const originDotMat = new THREE.MeshBasicMaterial({
        color: tier.colorInt,
        transparent: true,
        opacity: 0.75,
      });
      const originDot = new THREE.Mesh(this.sharedDotGeo, originDotMat);
      originDot.scale.setScalar(0.85);
      originDot.position.copy(originPos);
      this.history24hGroup.add(originDot);

      this.historyArcs.push({
        arc,
        curve,
        tube,
        pulse,
        originDot,
        originPos,
        phaseOffset: (idx * 0.13) % 1,
      });
    });
  }

  public setShow24h(visible: boolean): void {
    this.show24h = visible;
    this.history24hGroup.visible = visible;
  }

  public setAutoRotate(enabled: boolean): void {
    this.autoRotate = enabled;
    this.controls.autoRotate = enabled;
  }

  public focusLatLon(lat: number, lon: number, distance = 2.65): void {
    const endPos = latLonToVector3(lat, lon, distance);
    this.focusAnim = {
      startPos: this.camera.position.clone(),
      endPos,
      startTime: performance.now(),
      duration: 850,
    };
  }

  public focusServer(): void {
    this.focusLatLon(this.serverNode.lat, this.serverNode.lon, 2.75);
  }

  public getLiveArcCount(): number {
    return this.liveArcs.length;
  }

  private disposeLiveArcAt(index: number): void {
    const item = this.liveArcs[index];
    this.liveGroup.remove(item.tube, item.pulse, item.originDot, item.originRing);
    item.tube.geometry.dispose();
    item.tube.material.dispose();
    item.pulse.material.dispose();
    item.originDot.material.dispose();
    item.originRing.material.dispose();
    this.liveArcs.splice(index, 1);
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private readonly handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerPos = { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  private readonly handlePointerLeave = (): void => {
    this.pointerPos = null;
    this.onHoverCallback?.(null);
  };

  private projectToScreen(pos: THREE.Vector3): { x: number; y: number; visible: boolean } {
    const camDir = this.camera.position.clone().normalize();
    const posDir = pos.clone().normalize();
    const visible = camDir.dot(posDir) > 0.08;
    const p = pos.clone().project(this.camera);
    const w = this.renderer.domElement.clientWidth;
    const h = this.renderer.domElement.clientHeight;
    return {
      x: (p.x * 0.5 + 0.5) * w,
      y: (-p.y * 0.5 + 0.5) * h,
      visible,
    };
  }

  private updateHover(nowMs: number): void {
    if (!this.onHoverCallback || !this.pointerPos || this.userInteracting) return;
    const { x, y } = this.pointerPos;
    const thresholdSq = 18 * 18;

    // 1. 优先检测服务器节点
    const srvScreen = this.projectToScreen(this.serverPos);
    if (srvScreen.visible) {
      const dx = srvScreen.x - x;
      const dy = srvScreen.y - y;
      if (dx * dx + dy * dy <= 24 * 24) {
        this.onHoverCallback({
          kind: 'server',
          screenX: srvScreen.x,
          screenY: srvScreen.y,
          server: this.serverNode,
        });
        return;
      }
    }

    // 2. 检测实时流量源 IP 落点（优先最新的）
    let bestLive: { item: LiveArcRecord; distSq: number; sx: number; sy: number } | null = null;
    for (let i = this.liveArcs.length - 1; i >= 0; i--) {
      const item = this.liveArcs[i];
      const sc = this.projectToScreen(item.originPos);
      if (!sc.visible) continue;
      const dx = sc.x - x;
      const dy = sc.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= thresholdSq && (!bestLive || d2 < bestLive.distSq)) {
        bestLive = { item, distSq: d2, sx: sc.x, sy: sc.y };
      }
    }
    if (bestLive) {
      const ageSec = Math.max(0, (nowMs - bestLive.item.event.ts) / 1000);
      const fade = computeOneMinuteFade(ageSec);
      this.onHoverCallback({
        kind: 'live',
        screenX: bestLive.sx,
        screenY: bestLive.sy,
        event: bestLive.item.event,
        ageSec,
        stageLabel: fade.stageLabel,
        opacity: fade.opacity,
      });
      return;
    }

    // 3. 若 24h 图层开启，检测 24h 源节点
    if (this.show24h) {
      let bestHist: { item: History24hArcRecord; distSq: number; sx: number; sy: number } | null = null;
      for (const item of this.historyArcs) {
        const sc = this.projectToScreen(item.originPos);
        if (!sc.visible) continue;
        const dx = sc.x - x;
        const dy = sc.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= thresholdSq && (!bestHist || d2 < bestHist.distSq)) {
          bestHist = { item, distSq: d2, sx: sc.x, sy: sc.y };
        }
      }
      if (bestHist) {
        this.onHoverCallback({
          kind: 'history24h',
          screenX: bestHist.sx,
          screenY: bestHist.sy,
          historyArc: bestHist.item.arc,
        });
        return;
      }
    }

    this.onHoverCallback(null);
  }

  private readonly animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const nowPerf = performance.now();
    const nowMs = Date.now();
    const sec = nowPerf * 0.001;

    // 镜头平滑聚焦动画
    if (this.focusAnim) {
      const t = Math.min(1, (nowPerf - this.focusAnim.startTime) / this.focusAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      const startN = this.focusAnim.startPos.clone().normalize();
      const endN = this.focusAnim.endPos.clone().normalize();
      const curDist = THREE.MathUtils.lerp(this.focusAnim.startPos.length(), this.focusAnim.endPos.length(), ease);
      const curDir = startN.lerp(endN, ease).normalize();
      this.camera.position.copy(curDir.multiplyScalar(curDist));
      if (t >= 1) this.focusAnim = null;
    }

    this.controls.autoRotate = this.autoRotate && !this.userInteracting && !this.focusAnim;
    this.controls.update();

    // 根据镜头距地表距离动态缩放弧线粗细与节点/波纹尺寸（放大查看细节时自动收细，不遮挡视野）
    const surfDist = Math.max(0.18, this.camera.position.length() - EARTH_RADIUS);
    const arcScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.95), 0.13, 1.35);
    const markerScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.88), 0.15, 1.28);
    const beamScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.75), 0.24, 1.2);
    this.arcRadiusScaleUniform.value = arcScale;

    if (this.serverCoreMesh) {
      this.serverCoreMesh.scale.setScalar(markerScale * 0.88);
    }
    if (this.serverBeamMesh) {
      this.serverBeamMesh.scale.set(beamScale, beamScale, beamScale);
    }

    // 服务器呼吸脉冲环（随缩放自适应）
    for (const r of this.serverRings) {
      const p = (sec * 0.55 + r.phase) % 1;
      const scale = (1 + p * 3.0) * markerScale * 0.82;
      r.mesh.scale.setScalar(scale);
      r.mesh.material.opacity = (1 - p) * 0.62;
    }

    // 更新服务器 2D 标牌位置（标名「服务器」，贴合动态光柱顶端）
    if (this.serverLabelEl) {
      const tipPos = this.serverPos
        .clone()
        .normalize()
        .multiplyScalar(EARTH_RADIUS + 0.14 * beamScale);
      const proj = this.projectToScreen(tipPos);
      this.serverLabelEl.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      this.serverLabelEl.style.opacity = proj.visible ? '1' : '0.18';
    }

    // 更新所有 1 分钟内实时流量弧线（严格 60s 多段渐隐 + 生长动画 + 缩放自适应节点与脉冲）
    for (let i = this.liveArcs.length - 1; i >= 0; i--) {
      const item = this.liveArcs[i];
      const ageSec = (nowMs - item.event.ts) / 1000;

      // 一次（非持续连接）最多显示 60 秒
      if (!item.event.persistent && ageSec >= 60) {
        this.disposeLiveArcAt(i);
        continue;
      }

      const fade = item.event.persistent
        ? { opacity: 0.92, stageIndex: 1, stageLabel: '持续连接' }
        : computeOneMinuteFade(ageSec);

      // 入场 0.65 秒弧线从源 IP 生长落到服务器
      const growT = Math.min(1, Math.max(0.02, ageSec / 0.65));
      item.tube.geometry.setDrawRange(0, Math.floor(item.totalIndices * growT));
      item.tube.material.uniforms.uOpacity.value = fade.opacity * 0.92;

      // 头部脉冲光球：首次飞射 + 前 25 秒内周期性沿弧线飞向服务器
      if (ageSec < 25 || item.event.persistent) {
        const pulseT = ageSec < 0.65 ? growT : ((ageSec * 0.52) % 1);
        item.pulse.visible = true;
        item.pulse.position.copy(item.curve.getPoint(pulseT));
        item.pulse.material.opacity = fade.opacity * (item.isThreat ? 0.95 : 0.85);
        item.pulse.scale.setScalar((item.isThreat ? 1.1 : 0.8) * markerScale);
      } else {
        item.pulse.visible = false;
      }

      // 源 IP 落点圆点与扩散波纹同步随多段透明度渐隐，并随缩放自适应大小
      item.originDot.material.opacity = fade.opacity;
      item.originDot.scale.setScalar(markerScale * 0.78);
      const ringPhase = (ageSec * (item.isThreat ? 1.3 : 0.8)) % 1;
      item.originRing.scale.setScalar((1 + ringPhase * (item.isThreat ? 2.3 : 1.5)) * markerScale * 0.72);
      item.originRing.material.opacity = fade.opacity * (1 - ringPhase) * 0.56;
    }

    // 更新 24 小时历史弧线流光动画与节点缩放
    if (this.show24h) {
      for (const item of this.historyArcs) {
        const t = (sec * 0.16 + item.phaseOffset) % 1;
        item.pulse.position.copy(item.curve.getPoint(t));
        item.pulse.scale.setScalar(markerScale * 0.62);
        item.originDot.scale.setScalar(markerScale * 0.68);
      }
    }

    this.updateHover(nowMs);
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
