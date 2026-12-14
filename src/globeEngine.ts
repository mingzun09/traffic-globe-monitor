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
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

export function latLonToVector3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (lon + 180) * (Math.PI / 180);
  const theta = (90 - lat) * (Math.PI / 180);
  return out.set(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function buildArcCurve(startLat: number, startLon: number, endLat: number, endLon: number): THREE.CatmullRomCurve3 {
  const start = latLonToVector3(startLat, startLon, EARTH_RADIUS);
  const end = latLonToVector3(endLat, endLon, EARTH_RADIUS);
  const startN = start.clone().normalize();
  const endN = end.clone().normalize();
  const dot = THREE.MathUtils.clamp(startN.dot(endN), -1, 1);
  const angle = Math.acos(dot);

  const altitude = Math.max(0.035, Math.sin(Math.min(angle, Math.PI) * 0.5) * 0.36 + 0.025);
  const segments = 28;
  const pts: THREE.Vector3[] = new Array(segments + 1);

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
      dir = startN.clone().multiplyScalar(w1).addScaledVector(endN, w2).normalize();
    }
    const lift = Math.sin(t * Math.PI) * altitude;
    pts[i] = dir.multiplyScalar(EARTH_RADIUS + 0.004 + lift);
  }
  return new THREE.CatmullRomCurve3(pts);
}

function createOrientQuaternion(pos: THREE.Vector3): THREE.Quaternion {
  const normal = pos.clone().normalize();
  return new THREE.Quaternion().setFromUnitVectors(AXIS_Z, normal);
}

const ARC_VERTEX_SHADER = `
  uniform float uBaseRadius;
  uniform float uRadiusScale;
  void main() {
    vec3 scaledPos = position + normal * (uBaseRadius * (uRadiusScale - 1.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(scaledPos, 1.0);
  }
`;

const ARC_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uColor, uOpacity);
  }
`;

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
    vertexShader: ARC_VERTEX_SHADER,
    fragmentShader: ARC_FRAGMENT_SHADER,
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
  fullyGrown: boolean;
  pulse: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originDot: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  originPos: THREE.Vector3;
  originDir: THREE.Vector3;
  isThreat: boolean;
}

interface History24hArcRecord {
  arc: Aggregate24hArc;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  pulse: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originDot: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  originPos: THREE.Vector3;
  originDir: THREE.Vector3;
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

interface ProjectedScreenPoint {
  x: number;
  y: number;
  visible: boolean;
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
  private readonly pendingEvents: TrafficEvent[] = [];

  private readonly sharedDotGeo = new THREE.SphereGeometry(0.0085, 8, 8);
  private readonly sharedPulseGeo = new THREE.SphereGeometry(0.0105, 8, 8);
  private readonly sharedRingGeo = new THREE.RingGeometry(0.012, 0.0195, 20);
  private readonly arcRadiusScaleUniform = { value: 1.0 };

  // 预分配临时向量与投影输出对象，确保 requestAnimationFrame 每帧 0 堆对象分配（消除 GC 掉帧）
  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpTipPos = new THREE.Vector3();
  private readonly tmpProj: ProjectedScreenPoint = { x: 0, y: 0, visible: false };

  // 缓存画布几何尺寸，彻底消除 pointermove 与每帧投影时的 getBoundingClientRect / clientWidth 强制重排
  private viewW = 1280;
  private viewH = 720;
  private viewLeft = 0;
  private viewTop = 0;

  private serverNode: ServerNode;
  private serverPos = new THREE.Vector3();
  private serverDir = new THREE.Vector3();
  private serverCoreMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  private serverBeamMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial> | null = null;
  private serverRings: Array<{ mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; phase: number }> = [];

  private show24h = false;
  private autoRotate = true;
  private userInteracting = false;
  private interactionEndAt = 0;
  private pointerDirty = false;
  private lastHoverCheckMs = 0;
  private hoverWasActive = false;
  private lastLabelX = -9999;
  private lastLabelY = -9999;
  private lastLabelVis = '';
  private rafId = 0;

  private focusAnim: {
    startPos: THREE.Vector3;
    endPos: THREE.Vector3;
    startTime: number;
    duration: number;
  } | null = null;

  private serverLabelEl: HTMLElement | null = null;
  private onHoverCallback: ((info: HoverInfo | null) => void) | null = null;
  private onInteractionChange: ((active: boolean) => void) | null = null;
  private pointerX = 0;
  private pointerY = 0;
  private hasPointer = false;

  constructor(
    container: HTMLElement,
    serverNode: ServerNode,
    serverLabelEl: HTMLElement | null,
    onHover?: (info: HoverInfo | null) => void,
    onInteractionChange?: (active: boolean) => void,
  ) {
    this.container = container;
    this.serverNode = serverNode;
    this.serverLabelEl = serverLabelEl;
    this.onHoverCallback = onHover ?? null;
    this.onInteractionChange = onInteractionChange ?? null;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05080f);

    this.viewW = container.clientWidth || window.innerWidth;
    this.viewH = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, this.viewW / this.viewH, 0.1, 100);
    this.camera.position.copy(latLonToVector3(serverNode.lat, serverNode.lon, 2.85));

    // alpha: false + stencil: false 开启浏览器硬件直通翻转合成（Direct Composition），省去全屏 4K Alpha 混合开销
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(this.viewW, this.viewH);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    container.appendChild(this.renderer.domElement);
    this.syncCanvasBounds();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.22;
    this.controls.maxDistance = 5.2;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.85;
    this.controls.autoRotate = this.autoRotate;
    this.controls.autoRotateSpeed = 0.32;

    this.controls.addEventListener('start', () => {
      this.userInteracting = true;
      this.focusAnim = null;
      if (this.hoverWasActive) {
        this.hoverWasActive = false;
        this.onHoverCallback?.(null);
      }
      this.onInteractionChange?.(true);
    });
    this.controls.addEventListener('end', () => {
      this.userInteracting = false;
      this.interactionEndAt = performance.now();
      this.pointerDirty = true;
      this.onInteractionChange?.(false);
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

  /** 判断当前是否处于用户拖拽/滚轮阻尼过渡期（用于侧栏延后重度 DOM 更新） */
  public isInteracting(): boolean {
    return this.userInteracting || performance.now() - this.interactionEndAt < 140;
  }

  private syncCanvasBounds(): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.viewLeft = rect.left;
    this.viewTop = rect.top;
    if (rect.width > 0 && rect.height > 0) {
      this.viewW = rect.width;
      this.viewH = rect.height;
    }
  }

  private setupLights(): void {
    const ambient = new THREE.AmbientLight(0x93bce8, 1.42);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xe0f2fe, 1.55);
    keyLight.position.set(5, 3, 4);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.85);
    rimLight.position.set(-4, -2, -5);
    this.scene.add(rimLight);
  }

  private setupStars(): void {
    const starCount = 1100;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 13 + Math.random() * 26;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = r * Math.cos(phi);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xb8c7dc,
      size: 0.042,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private setupEarthAndAtmosphere(): void {
    const { colorMap, specularMap } = createEarthTextures();
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS, 80, 56);
    const earthMat = new THREE.MeshPhongMaterial({
      map: colorMap,
      specularMap,
      specular: new THREE.Color(0x163554),
      shininess: 14,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.scene.add(earthMesh);

    const atmosGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.068, 56, 40);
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
          float intensity = pow(0.64 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.5);
          gl_FragColor = vec4(0.22, 0.54, 0.92, 0.46) * intensity;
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
    latLonToVector3(this.serverNode.lat, this.serverNode.lon, EARTH_RADIUS, this.serverPos);
    this.serverDir.copy(this.serverPos).normalize();
    const orient = createOrientQuaternion(this.serverPos);

    const coreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.012, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xe2f1ff }),
    );
    coreMesh.position.copy(this.serverPos).addScaledVector(this.serverDir, 0.004);
    this.serverGroup.add(coreMesh);
    this.serverCoreMesh = coreMesh;

    const beamHeight = 0.095;
    const beamGeo = new THREE.CylinderGeometry(0.0014, 0.0038, beamHeight, 10);
    beamGeo.translate(0, beamHeight * 0.5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.copy(this.serverPos);
    beam.quaternion.setFromUnitVectors(AXIS_Y, this.serverDir);
    this.serverGroup.add(beam);
    this.serverBeamMesh = beam;

    for (let i = 0; i < 2; i++) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.016, 0.0205, 28), ringMat);
      ring.position.copy(this.serverPos).addScaledVector(this.serverDir, 0.005);
      ring.quaternion.copy(orient);
      this.serverGroup.add(ring);
      this.serverRings.push({ mesh: ring, phase: i * 0.5 });
    }
  }

  public addLiveEvent(event: TrafficEvent): void {
    // 拖拽旋转期间将新几何体实例化入队并在渲染帧分摊（每帧最多实例化 2 条），彻底避免拖拽中途突发几何构建卡顿
    if (this.userInteracting) {
      this.pendingEvents.push(event);
      if (this.pendingEvents.length > 48) {
        this.pendingEvents.shift();
      }
      return;
    }
    this.instantiateLiveArc(event);
  }

  private instantiateLiveArc(event: TrafficEvent): void {
    if (this.liveArcs.length >= 150) {
      this.disposeLiveArcAt(0);
    }

    const tier = classifyTrafficTier(event.bytes, event.threatLevel);
    const curve = buildArcCurve(event.lat, event.lon, this.serverNode.lat, this.serverNode.lon);
    const tubeGeo = new THREE.TubeGeometry(curve, 32, tier.arcRadius, 5, false);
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
    curve.getPoint(0, pulse.position);
    this.liveGroup.add(pulse);

    const originPos = latLonToVector3(event.lat, event.lon, EARTH_RADIUS + 0.005);
    const originDir = originPos.clone().normalize();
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
      fullyGrown: false,
      pulse,
      originDot,
      originRing,
      originPos,
      originDir,
      isThreat: event.threatLevel === 'high' || event.threatLevel === 'critical',
    });
  }

  public set24hArcs(arcs: Aggregate24hArc[]): void {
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
      const tubeGeo = new THREE.TubeGeometry(curve, 30, histRadius, 4, false);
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
      const originDir = originPos.clone().normalize();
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
        originDir,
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
      duration: 820,
    };
  }

  public focusServer(): void {
    this.focusLatLon(this.serverNode.lat, this.serverNode.lon, 2.75);
  }

  public getLiveArcCount(): number {
    return this.liveArcs.length + this.pendingEvents.length;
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
    window.addEventListener('resize', this.handleResize, { passive: true });
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove, { passive: true });
    this.renderer.domElement.addEventListener('pointerleave', this.handlePointerLeave, { passive: true });
  }

  private readonly handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.viewW = w;
    this.viewH = h;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.syncCanvasBounds();
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    // 零 DOM 读取：直接使用缓存的画布偏移量，绝不在拖拽高频事件中触发 getBoundingClientRect()
    this.pointerX = e.clientX - this.viewLeft;
    this.pointerY = e.clientY - this.viewTop;
    this.hasPointer = true;
    this.pointerDirty = true;
  };

  private readonly handlePointerLeave = (): void => {
    this.hasPointer = false;
    this.pointerDirty = false;
    if (this.hoverWasActive) {
      this.hoverWasActive = false;
      this.onHoverCallback?.(null);
    }
  };

  /** 零分配屏幕投影（复用 tmpCamDir、tmpVecA 与 tmpProj） */
  private projectToScreenFast(pos: THREE.Vector3, unitDir: THREE.Vector3): ProjectedScreenPoint {
    const visible = this.tmpCamDir.dot(unitDir) > 0.08;
    this.tmpVecA.copy(pos).project(this.camera);
    this.tmpProj.x = (this.tmpVecA.x * 0.5 + 0.5) * this.viewW;
    this.tmpProj.y = (-this.tmpVecA.y * 0.5 + 0.5) * this.viewH;
    this.tmpProj.visible = visible;
    return this.tmpProj;
  }

  private updateHover(nowMs: number): void {
    if (!this.onHoverCallback || !this.hasPointer || this.userInteracting) return;
    // 指针未移动且地球静止时按 65ms 节流悬停检测，降低不必要计算
    if (!this.pointerDirty && nowMs - this.lastHoverCheckMs < 65) return;
    this.pointerDirty = false;
    this.lastHoverCheckMs = nowMs;

    const x = this.pointerX;
    const y = this.pointerY;
    const thresholdSq = 18 * 18;

    const srvScreen = this.projectToScreenFast(this.serverPos, this.serverDir);
    if (srvScreen.visible) {
      const dx = srvScreen.x - x;
      const dy = srvScreen.y - y;
      if (dx * dx + dy * dy <= 24 * 24) {
        this.hoverWasActive = true;
        this.onHoverCallback({
          kind: 'server',
          screenX: srvScreen.x,
          screenY: srvScreen.y,
          server: this.serverNode,
        });
        return;
      }
    }

    let bestLive: LiveArcRecord | null = null;
    let bestLiveDistSq = Infinity;
    let bestLiveX = 0;
    let bestLiveY = 0;
    for (let i = this.liveArcs.length - 1; i >= 0; i--) {
      const item = this.liveArcs[i];
      const sc = this.projectToScreenFast(item.originPos, item.originDir);
      if (!sc.visible) continue;
      const dx = sc.x - x;
      const dy = sc.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 <= thresholdSq && d2 < bestLiveDistSq) {
        bestLive = item;
        bestLiveDistSq = d2;
        bestLiveX = sc.x;
        bestLiveY = sc.y;
      }
    }
    if (bestLive) {
      const ageSec = Math.max(0, (nowMs - bestLive.event.ts) / 1000);
      const fade = computeOneMinuteFade(ageSec);
      this.hoverWasActive = true;
      this.onHoverCallback({
        kind: 'live',
        screenX: bestLiveX,
        screenY: bestLiveY,
        event: bestLive.event,
        ageSec,
        stageLabel: fade.stageLabel,
        opacity: fade.opacity,
      });
      return;
    }

    if (this.show24h) {
      let bestHist: History24hArcRecord | null = null;
      let bestHistDistSq = Infinity;
      let bestHistX = 0;
      let bestHistY = 0;
      for (let i = 0; i < this.historyArcs.length; i++) {
        const item = this.historyArcs[i];
        const sc = this.projectToScreenFast(item.originPos, item.originDir);
        if (!sc.visible) continue;
        const dx = sc.x - x;
        const dy = sc.y - y;
        const d2 = dx * dx + dy * dy;
        if (d2 <= thresholdSq && d2 < bestHistDistSq) {
          bestHist = item;
          bestHistDistSq = d2;
          bestHistX = sc.x;
          bestHistY = sc.y;
        }
      }
      if (bestHist) {
        this.hoverWasActive = true;
        this.onHoverCallback({
          kind: 'history24h',
          screenX: bestHistX,
          screenY: bestHistY,
          historyArc: bestHist.arc,
        });
        return;
      }
    }

    if (this.hoverWasActive) {
      this.hoverWasActive = false;
      this.onHoverCallback(null);
    }
  }

  private readonly animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const nowPerf = performance.now();
    const nowMs = Date.now();
    const sec = nowPerf * 0.001;

    // 分摊消费拖拽期间缓存的待生成弧线（每帧最多 2 条，帧时间平顺无毛刺）
    if (this.pendingEvents.length > 0) {
      const budget = this.userInteracting ? 1 : 3;
      for (let k = 0; k < budget && this.pendingEvents.length > 0; k++) {
        const nextEv = this.pendingEvents.shift();
        if (nextEv) this.instantiateLiveArc(nextEv);
      }
    }

    if (this.focusAnim) {
      const t = Math.min(1, (nowPerf - this.focusAnim.startTime) / this.focusAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.tmpVecA.copy(this.focusAnim.startPos).normalize();
      this.tmpVecB.copy(this.focusAnim.endPos).normalize();
      const curDist = THREE.MathUtils.lerp(this.focusAnim.startPos.length(), this.focusAnim.endPos.length(), ease);
      this.tmpVecA.lerp(this.tmpVecB, ease).normalize().multiplyScalar(curDist);
      this.camera.position.copy(this.tmpVecA);
      if (t >= 1) this.focusAnim = null;
    }

    this.controls.autoRotate = this.autoRotate && !this.userInteracting && !this.focusAnim;
    this.controls.update();

    const camLen = this.camera.position.length();
    this.tmpCamDir.copy(this.camera.position).divideScalar(Math.max(0.0001, camLen));

    const surfDist = Math.max(0.18, camLen - EARTH_RADIUS);
    const arcScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.95), 0.13, 1.35);
    const markerScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.88), 0.15, 1.28);
    const beamScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.75), 0.24, 1.2);
    this.arcRadiusScaleUniform.value = arcScale;

    if (this.serverCoreMesh) {
      this.serverCoreMesh.scale.setScalar(markerScale * 0.88);
    }
    if (this.serverBeamMesh) {
      this.serverBeamMesh.scale.setScalar(beamScale);
    }

    for (let i = 0; i < this.serverRings.length; i++) {
      const r = this.serverRings[i];
      const p = (sec * 0.55 + r.phase) % 1;
      r.mesh.scale.setScalar((1 + p * 3.0) * markerScale * 0.82);
      r.mesh.material.opacity = (1 - p) * 0.62;
    }

    // 仅在屏幕坐标变化超过 0.15px 时才写入 DOM style.transform，减少无效样式脏标记
    if (this.serverLabelEl) {
      this.tmpTipPos.copy(this.serverDir).multiplyScalar(EARTH_RADIUS + 0.105 * beamScale);
      const proj = this.projectToScreenFast(this.tmpTipPos, this.serverDir);
      const rx = Math.round(proj.x * 5) * 0.2;
      const ry = Math.round(proj.y * 5) * 0.2;
      const vis = proj.visible ? '1' : '0.18';
      if (rx !== this.lastLabelX || ry !== this.lastLabelY) {
        this.lastLabelX = rx;
        this.lastLabelY = ry;
        this.serverLabelEl.style.transform = `translate3d(${rx.toFixed(1)}px, ${ry.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
      if (vis !== this.lastLabelVis) {
        this.lastLabelVis = vis;
        this.serverLabelEl.style.opacity = vis;
      }
    }

    for (let i = this.liveArcs.length - 1; i >= 0; i--) {
      const item = this.liveArcs[i];
      const ageSec = (nowMs - item.event.ts) / 1000;

      if (!item.event.persistent && ageSec >= 60) {
        this.disposeLiveArcAt(i);
        continue;
      }

      const opacity = item.event.persistent ? 0.92 : computeOneMinuteFade(ageSec).opacity;

      if (!item.fullyGrown) {
        if (ageSec >= 0.65) {
          item.tube.geometry.setDrawRange(0, item.totalIndices);
          item.fullyGrown = true;
        } else {
          const growT = Math.max(0.02, ageSec / 0.65);
          item.tube.geometry.setDrawRange(0, Math.floor(item.totalIndices * growT));
        }
      }
      item.tube.material.uniforms.uOpacity.value = opacity * 0.92;

      if (ageSec < 25 || item.event.persistent) {
        const pulseT = ageSec < 0.65 ? Math.max(0.02, ageSec / 0.65) : (ageSec * 0.52) % 1;
        item.pulse.visible = true;
        item.curve.getPoint(pulseT, item.pulse.position);
        item.pulse.material.opacity = opacity * (item.isThreat ? 0.95 : 0.85);
        item.pulse.scale.setScalar((item.isThreat ? 1.1 : 0.8) * markerScale);
      } else if (item.pulse.visible) {
        item.pulse.visible = false;
      }

      item.originDot.material.opacity = opacity;
      item.originDot.scale.setScalar(markerScale * 0.78);
      const ringPhase = (ageSec * (item.isThreat ? 1.3 : 0.8)) % 1;
      item.originRing.scale.setScalar((1 + ringPhase * (item.isThreat ? 2.3 : 1.5)) * markerScale * 0.72);
      item.originRing.material.opacity = opacity * (1 - ringPhase) * 0.56;
    }

    if (this.show24h) {
      for (let i = 0; i < this.historyArcs.length; i++) {
        const item = this.historyArcs[i];
        const t = (sec * 0.16 + item.phaseOffset) % 1;
        item.curve.getPoint(t, item.pulse.position);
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
