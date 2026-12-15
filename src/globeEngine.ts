import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createEarthTextures } from './globeTexture';
import {
  applyDeterministicIpSpread,
  classify24hTier,
  computeOneMinuteFade,
  ipSubnetKey,
  resolveArcVisualStyle,
  type Aggregate24hArc,
  type ServerNode,
  type ThreatLevel,
  type TrafficDirection,
  type TrafficEvent,
} from './types';

const EARTH_RADIUS = 1.0;
const MAX_LIVE_ARCS = 96;
const MAX_DOT_INSTANCES = 200;
const MAX_RING_INSTANCES = 110;
const MAX_PULSE_INSTANCES = 210;

const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

function smoothstep01(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** 构造贴合弧线切线的细长彗尾流光几何体（尾尖 y=-0.048 渐细，头部 y=+0.008 圆润） */
function createCometStreakGeometry(): THREE.LatheGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.0001, -0.048),
    new THREE.Vector2(0.0007, -0.036),
    new THREE.Vector2(0.0016, -0.022),
    new THREE.Vector2(0.0025, -0.009),
    new THREE.Vector2(0.0031, -0.001),
    new THREE.Vector2(0.0029, 0.003),
    new THREE.Vector2(0.0018, 0.0065),
    new THREE.Vector2(0.0001, 0.0085),
  ];
  return new THREE.LatheGeometry(profile, 12);
}

const COMET_VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vUv = uv;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(1.0);
    #endif
    vec4 mvPos = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      mvPos = instanceMatrix * mvPos;
    #endif
    mvPos = modelViewMatrix * mvPos;
    vViewPos = -mvPos.xyz;
    #ifdef USE_INSTANCING
      vNormalView = normalize(normalMatrix * mat3(instanceMatrix[0].xyz, instanceMatrix[1].xyz, instanceMatrix[2].xyz) * normal);
    #else
      vNormalView = normalize(normalMatrix * normal);
    #endif
    gl_Position = projectionMatrix * mvPos;
  }
`;

const COMET_FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    float tail = smoothstep(0.0, 0.85, vUv.y);
    float tailGlow = pow(tail, 2.2);
    float noseSoft = 1.0 - smoothstep(0.92, 1.0, vUv.y) * 0.22;
    vec3 viewDir = normalize(vViewPos);
    float center = pow(max(abs(dot(normalize(vNormalView), viewDir)), 0.0), 0.72);
    float headHot = smoothstep(0.68, 0.96, vUv.y) * center;
    vec3 col = mix(vColor, mix(vColor, vec3(0.94, 0.98, 1.0), 0.36), headHot);
    float alpha = tailGlow * noseSoft * (0.34 + 0.66 * center) * 0.94;
    gl_FragColor = vec4(col * alpha, alpha);
  }
`;

const HALO_FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying vec3 vColor;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  void main() {
    vec3 viewDir = normalize(vViewPos);
    float rim = max(dot(normalize(vNormalView), viewDir), 0.0);
    float glow = pow(rim, 3.2) * 0.62;
    gl_FragColor = vec4(vColor * glow, glow);
  }
`;

function createCometStreakMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: COMET_VERTEX_SHADER,
    fragmentShader: COMET_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

function createPacketHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: COMET_VERTEX_SHADER,
    fragmentShader: HALO_FRAGMENT_SHADER,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
}

export function latLonToVector3(lat: number, lon: number, radius: number, out = new THREE.Vector3()): THREE.Vector3 {
  const phi = (lon + 180) * (Math.PI / 180);
  const theta = (90 - lat) * (Math.PI / 180);
  return out.set(
    -radius * Math.cos(phi) * Math.sin(theta),
    radius * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
  );
}

function buildArcCurve(
  startLat: number,
  startLon: number,
  endLat: number,
  endLon: number,
  altitudeBoost = 0,
): THREE.CatmullRomCurve3 {
  const start = latLonToVector3(startLat, startLon, EARTH_RADIUS);
  const end = latLonToVector3(endLat, endLon, EARTH_RADIUS);
  const startN = start.clone().normalize();
  const endN = end.clone().normalize();
  const dot = THREE.MathUtils.clamp(startN.dot(endN), -1, 1);
  const angle = Math.acos(dot);

  const altitude = Math.max(0.036, Math.sin(Math.min(angle, Math.PI) * 0.5) * 0.35 + 0.024) + altitudeBoost;
  const segments = 22;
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
  direction: TrafficDirection;
  color: THREE.Color;
  pulseColor: THREE.Color;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  totalIndices: number;
  fullyGrown: boolean;
  originPos: THREE.Vector3;
  originDir: THREE.Vector3;
  originQuat: THREE.Quaternion;
  isThreat: boolean;
}

interface History24hArcRecord {
  arc: Aggregate24hArc;
  color: THREE.Color;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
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

export interface InspectedArcTarget {
  id: string;
  ip: string;
  lat: number;
  lon: number;
  city: string;
  country: string;
  direction: TrafficDirection;
  bytes: number;
  threatLevel: ThreatLevel;
}

interface PinnedArcRecord {
  target: InspectedArcTarget;
  color: THREE.Color;
  curve: THREE.CatmullRomCurve3;
  tube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  haloTube: THREE.Mesh<THREE.TubeGeometry, THREE.ShaderMaterial>;
  pinMesh: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>;
  coreMesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  rings: Array<{ mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; phase: number }>;
  originPos: THREE.Vector3;
  originDir: THREE.Vector3;
  isThreat: boolean;
}

export type DirectionFilter = 'all' | 'inbound' | 'outbound';

export class GlobeEngine {
  private readonly container: HTMLElement;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;

  private readonly liveGroup = new THREE.Group();
  private readonly history24hGroup = new THREE.Group();
  private readonly pinnedGroup = new THREE.Group();
  private readonly serverGroup = new THREE.Group();

  // GPU InstancedMesh 批渲染全部源点、波纹环、柔光彗尾光梭与羽化微光晕（压缩 600+ Draw Call 至 4 个）
  private readonly dotInstanced: THREE.InstancedMesh;
  private readonly ringInstanced: THREE.InstancedMesh;
  private readonly pulseInstanced: THREE.InstancedMesh;
  private readonly pulseGlowInstanced: THREE.InstancedMesh;

  private readonly liveArcs: LiveArcRecord[] = [];
  private readonly historyArcs: History24hArcRecord[] = [];
  private readonly pendingEvents: TrafficEvent[] = [];
  private pinnedArc: PinnedArcRecord | null = null;

  private readonly arcRadiusScaleUniform = { value: 1.0 };

  // 预分配临时对象，保证 requestAnimationFrame 每帧 0 堆对象分配
  private readonly tmpCamDir = new THREE.Vector3();
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpTipPos = new THREE.Vector3();
  private readonly tmpPulsePos = new THREE.Vector3();
  private readonly tmpTangent = new THREE.Vector3();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpPulseQuat = new THREE.Quaternion();
  private readonly tmpIdentityQuat = new THREE.Quaternion();
  private readonly tmpColor = new THREE.Color();
  private readonly tmpProj: ProjectedScreenPoint = { x: 0, y: 0, visible: false };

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
  private directionFilter: DirectionFilter = 'all';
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

    // 不透明帧缓冲 + 合理像素比上限（1.5），在 4K / 高刷屏保持满帧流畅
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(this.viewW, this.viewH);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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

    // 初始化 3 个 GPU InstancedMesh 并预分配 instanceColor 缓冲区，杜绝首次入流着色器重编译卡顿
    const white = new THREE.Color(0xffffff);
    this.dotInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0085, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, depthWrite: false }),
      MAX_DOT_INSTANCES,
    );
    this.dotInstanced.frustumCulled = false;
    this.dotInstanced.setColorAt(0, white);
    this.dotInstanced.count = 0;

    this.ringInstanced = new THREE.InstancedMesh(
      new THREE.RingGeometry(0.012, 0.0195, 20),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      MAX_RING_INSTANCES,
    );
    this.ringInstanced.frustumCulled = false;
    this.ringInstanced.setColorAt(0, white);
    this.ringInstanced.count = 0;

    this.pulseInstanced = new THREE.InstancedMesh(
      createCometStreakGeometry(),
      createCometStreakMaterial(),
      MAX_PULSE_INSTANCES,
    );
    this.pulseInstanced.frustumCulled = false;
    this.pulseInstanced.setColorAt(0, white);
    this.pulseInstanced.count = 0;

    this.pulseGlowInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0086, 12, 10),
      createPacketHaloMaterial(),
      MAX_PULSE_INSTANCES,
    );
    this.pulseGlowInstanced.frustumCulled = false;
    this.pulseGlowInstanced.setColorAt(0, white);
    this.pulseGlowInstanced.count = 0;

    this.setupLights();
    this.setupStars();
    this.setupEarthAndAtmosphere();

    this.scene.add(this.serverGroup);
    this.scene.add(this.history24hGroup);
    this.scene.add(this.liveGroup);
    this.scene.add(this.pinnedGroup);
    this.scene.add(this.dotInstanced);
    this.scene.add(this.ringInstanced);
    this.scene.add(this.pulseInstanced);
    this.scene.add(this.pulseGlowInstanced);
    this.history24hGroup.visible = this.show24h;

    this.rebuildServerMarker();
    this.bindEvents();
    this.animate();
  }

  public isInteracting(): boolean {
    return this.userInteracting || performance.now() - this.interactionEndAt < 140;
  }

  public setDirectionFilter(filter: DirectionFilter): void {
    this.directionFilter = filter;
    for (let i = 0; i < this.liveArcs.length; i++) {
      const item = this.liveArcs[i];
      item.tube.visible = filter === 'all' || item.direction === filter;
    }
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
    const starCount = 900;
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
      opacity: 0.3,
      depthWrite: false,
    });
    this.scene.add(new THREE.Points(geo, mat));
  }

  private setupEarthAndAtmosphere(): void {
    const { colorMap, specularMap } = createEarthTextures();
    const earthGeo = new THREE.SphereGeometry(EARTH_RADIUS, 72, 48);
    const earthMat = new THREE.MeshPhongMaterial({
      map: colorMap,
      specularMap,
      specular: new THREE.Color(0x163554),
      shininess: 14,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.scene.add(earthMesh);

    const atmosGeo = new THREE.SphereGeometry(EARTH_RADIUS * 1.066, 48, 36);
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
          gl_FragColor = vec4(0.22, 0.54, 0.92, 0.45) * intensity;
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
    if (this.pinnedArc) {
      const curTarget = this.pinnedArc.target;
      this.inspectArc(curTarget, false);
    }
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
      new THREE.SphereGeometry(0.012, 12, 12),
      new THREE.MeshBasicMaterial({ color: 0xe2f1ff }),
    );
    coreMesh.position.copy(this.serverPos).addScaledVector(this.serverDir, 0.004);
    this.serverGroup.add(coreMesh);
    this.serverCoreMesh = coreMesh;

    const beamHeight = 0.095;
    const beamGeo = new THREE.CylinderGeometry(0.0014, 0.0038, beamHeight, 8);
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
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.016, 0.0205, 24), ringMat);
      ring.position.copy(this.serverPos).addScaledVector(this.serverDir, 0.005);
      ring.quaternion.copy(orient);
      this.serverGroup.add(ring);
      this.serverRings.push({ mesh: ring, phase: i * 0.5 });
    }
  }

  public addLiveEvent(event: TrafficEvent): void {
    // 统一走帧预算队列（每帧最多实例化 1-2 条），消除突发入流导致的单帧耗时尖峰
    this.pendingEvents.push(event);
    if (this.pendingEvents.length > 48) {
      this.pendingEvents.shift();
    }
  }

  private instantiateLiveArc(event: TrafficEvent): void {
    if (this.liveArcs.length >= MAX_LIVE_ARCS) {
      this.disposeLiveArcAt(0);
    }

    const style = resolveArcVisualStyle(event);
    // 接收数据（inbound）：Client IP -> Server；发送数据（outbound）：Server -> Client IP（略微抬升弧顶避免双向重叠）
    const curve =
      style.direction === 'outbound'
        ? buildArcCurve(this.serverNode.lat, this.serverNode.lon, event.lat, event.lon, 0.028)
        : buildArcCurve(event.lat, event.lon, this.serverNode.lat, this.serverNode.lon, 0);

    const tubeGeo = new THREE.TubeGeometry(curve, 22, style.arcRadius, 4, false);
    const totalIndices = tubeGeo.index ? tubeGeo.index.count : 0;
    tubeGeo.setDrawRange(0, 0);

    const tubeMat = createArcTubeMaterial(style.colorInt, style.arcRadius, 0.9, this.arcRadiusScaleUniform);
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    tube.visible = this.directionFilter === 'all' || style.direction === this.directionFilter;
    this.liveGroup.add(tube);

    const originPos = latLonToVector3(event.lat, event.lon, EARTH_RADIUS + 0.005);
    const originDir = originPos.clone().normalize();
    const originQuat = createOrientQuaternion(originPos);

    this.liveArcs.push({
      event,
      direction: style.direction,
      color: new THREE.Color(style.colorInt),
      pulseColor: new THREE.Color(style.pulseColorInt),
      curve,
      tube,
      totalIndices,
      fullyGrown: false,
      originPos,
      originDir,
      originQuat,
      isThreat: style.tierKey === 'threat',
    });
  }

  public set24hArcs(arcs: Aggregate24hArc[]): void {
    for (const item of this.historyArcs) {
      this.history24hGroup.remove(item.tube);
      item.tube.geometry.dispose();
      item.tube.material.dispose();
    }
    this.historyArcs.length = 0;

    arcs.forEach((arc, idx) => {
      const tier = classify24hTier(arc.totalBytes, arc.threatCount, arc.maxThreatLevel);
      const curve = buildArcCurve(arc.lat, arc.lon, this.serverNode.lat, this.serverNode.lon, 0.01);
      const histRadius = tier.arcRadius * 0.72;
      const tubeGeo = new THREE.TubeGeometry(curve, 22, histRadius, 4, false);
      const tubeMat = createArcTubeMaterial(tier.colorInt, histRadius, 0.28, this.arcRadiusScaleUniform);
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      this.history24hGroup.add(tube);

      const originPos = latLonToVector3(arc.lat, arc.lon, EARTH_RADIUS + 0.004);
      const originDir = originPos.clone().normalize();

      this.historyArcs.push({
        arc,
        color: new THREE.Color(tier.colorInt),
        curve,
        tube,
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
      duration: 800,
    };
  }

  public focusServer(): void {
    this.focusLatLon(this.serverNode.lat, this.serverNode.lon, 2.75);
  }

  /** 将镜头平滑居中到源 IP 与服务器弧线中点，确保整条高亮弧线完整落在视野中央 */
  public focusArcMidpoint(lat: number, lon: number): void {
    const startDir = latLonToVector3(lat, lon, 1.0).normalize();
    const endDir = latLonToVector3(this.serverNode.lat, this.serverNode.lon, 1.0).normalize();
    const dot = THREE.MathUtils.clamp(startDir.dot(endDir), -1, 1);
    const angle = Math.acos(dot);
    const midDir = startDir.clone().add(endDir);
    if (midDir.lengthSq() < 0.0004) {
      midDir.copy(startDir);
    } else {
      midDir.normalize();
    }
    const dist = THREE.MathUtils.clamp(1.88 + angle * 0.78, 1.98, 3.35);
    this.focusAnim = {
      startPos: this.camera.position.clone(),
      endPos: midDir.multiplyScalar(dist),
      startTime: performance.now(),
      duration: 780,
    };
  }

  /** 单独高亮聚焦某条威胁/高流量/事件记录的专属 3D 弧线，其余背景弧线柔和压暗 */
  public inspectArc(target: InspectedArcTarget, animateCamera = true): void {
    this.clearInspection();

    const style = resolveArcVisualStyle({
      id: target.id,
      ts: Date.now(),
      ip: target.ip,
      lat: target.lat,
      lon: target.lon,
      city: target.city,
      country: target.country,
      bytes: target.bytes,
      direction: target.direction,
      method: 'GET',
      path: '/',
      status: 200,
      ua: '',
      threatLevel: target.threatLevel,
    });

    const isOutbound = style.direction === 'outbound';
    const curve = isOutbound
      ? buildArcCurve(this.serverNode.lat, this.serverNode.lon, target.lat, target.lon, 0.042)
      : buildArcCurve(target.lat, target.lon, this.serverNode.lat, this.serverNode.lon, 0.02);

    const coreRadius = Math.max(0.0044, style.arcRadius * 1.16);
    const tubeGeo = new THREE.TubeGeometry(curve, 36, coreRadius, 6, false);
    const tubeMat = createArcTubeMaterial(style.colorInt, coreRadius, 0.98, this.arcRadiusScaleUniform);
    const tube = new THREE.Mesh(tubeGeo, tubeMat);
    this.pinnedGroup.add(tube);

    const haloRadius = coreRadius * 2.25;
    const haloGeo = new THREE.TubeGeometry(curve, 36, haloRadius, 6, false);
    const haloMat = createArcTubeMaterial(style.colorInt, haloRadius, 0.22, this.arcRadiusScaleUniform);
    haloMat.blending = THREE.AdditiveBlending;
    const haloTube = new THREE.Mesh(haloGeo, haloMat);
    this.pinnedGroup.add(haloTube);

    const originPos = latLonToVector3(target.lat, target.lon, EARTH_RADIUS + 0.004);
    const originDir = originPos.clone().normalize();
    const originQuat = createOrientQuaternion(originPos);

    const pinH = 0.068;
    const pinGeo = new THREE.CylinderGeometry(0.0012, 0.0032, pinH, 8);
    pinGeo.translate(0, pinH * 0.5, 0);
    const pinMat = new THREE.MeshBasicMaterial({
      color: style.colorInt,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const pinMesh = new THREE.Mesh(pinGeo, pinMat);
    pinMesh.position.copy(originPos);
    pinMesh.quaternion.setFromUnitVectors(AXIS_Y, originDir);
    this.pinnedGroup.add(pinMesh);

    const coreMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.011, 12, 10),
      new THREE.MeshBasicMaterial({ color: style.pulseColorInt }),
    );
    coreMesh.position.copy(originPos).addScaledVector(originDir, 0.003);
    this.pinnedGroup.add(coreMesh);

    const rings: PinnedArcRecord['rings'] = [];
    for (let i = 0; i < 2; i++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: style.colorInt,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.014, 0.019, 24), rMat);
      rMesh.position.copy(originPos).addScaledVector(originDir, 0.004);
      rMesh.quaternion.copy(originQuat);
      this.pinnedGroup.add(rMesh);
      rings.push({ mesh: rMesh, phase: i * 0.5 });
    }

    this.pinnedArc = {
      target,
      color: new THREE.Color(style.colorInt),
      curve,
      tube,
      haloTube,
      pinMesh,
      coreMesh,
      rings,
      originPos,
      originDir,
      isThreat: style.tierKey === 'threat',
    };

    if (animateCamera) {
      this.focusArcMidpoint(target.lat, target.lon);
    }
  }

  public clearInspection(): void {
    if (!this.pinnedArc) return;
    const p = this.pinnedArc;
    this.pinnedGroup.remove(p.tube, p.haloTube, p.pinMesh, p.coreMesh);
    p.tube.geometry.dispose();
    p.tube.material.dispose();
    p.haloTube.geometry.dispose();
    p.haloTube.material.dispose();
    p.pinMesh.geometry.dispose();
    p.pinMesh.material.dispose();
    p.coreMesh.geometry.dispose();
    p.coreMesh.material.dispose();
    for (const r of p.rings) {
      this.pinnedGroup.remove(r.mesh);
      r.mesh.geometry.dispose();
      r.mesh.material.dispose();
    }
    this.pinnedArc = null;
  }

  public focusInspectedArc(): void {
    if (this.pinnedArc) {
      this.focusArcMidpoint(this.pinnedArc.target.lat, this.pinnedArc.target.lon);
    }
  }

  /** 当服务端 geo_update 或公开 IP 情报接口返回更精准城市坐标时，实时迁移活跃弧线与高亮聚焦弧线的落点 */
  public relocateIp(
    ip: string,
    baseLat: number,
    baseLon: number,
    city: string,
    country: string,
    prefix?: string,
    refocusPinned = true,
  ): void {
    const matchIp = (candIp: string): boolean => {
      if (candIp === ip) return true;
      if (prefix && ipSubnetKey(candIp) === prefix) return true;
      return false;
    };

    for (let i = 0; i < this.liveArcs.length; i++) {
      const item = this.liveArcs[i];
      if (!matchIp(item.event.ip)) continue;
      const spread = applyDeterministicIpSpread(item.event.ip, baseLat, baseLon, 0.03, 0.13);
      const moved = Math.abs(spread.lat - item.event.lat) + Math.abs(spread.lon - item.event.lon);
      item.event.city = city || item.event.city;
      item.event.country = country || item.event.country;
      if (moved < 0.04) continue;

      item.event.lat = spread.lat;
      item.event.lon = spread.lon;
      const newCurve =
        item.direction === 'outbound'
          ? buildArcCurve(this.serverNode.lat, this.serverNode.lon, spread.lat, spread.lon, 0.028)
          : buildArcCurve(spread.lat, spread.lon, this.serverNode.lat, this.serverNode.lon, 0);
      const style = resolveArcVisualStyle(item.event);
      const newGeo = new THREE.TubeGeometry(newCurve, 22, style.arcRadius, 4, false);
      const newTotal = newGeo.index ? newGeo.index.count : 0;
      if (!item.fullyGrown) {
        newGeo.setDrawRange(0, newTotal);
        item.fullyGrown = true;
      }
      const oldGeo = item.tube.geometry;
      item.tube.geometry = newGeo;
      oldGeo.dispose();
      item.curve = newCurve;
      item.totalIndices = newTotal;
      latLonToVector3(spread.lat, spread.lon, EARTH_RADIUS + 0.005, item.originPos);
      item.originDir.copy(item.originPos).normalize();
      item.originQuat.copy(createOrientQuaternion(item.originPos));
    }

    for (let i = 0; i < this.pendingEvents.length; i++) {
      const ev = this.pendingEvents[i];
      if (!matchIp(ev.ip)) continue;
      const spread = applyDeterministicIpSpread(ev.ip, baseLat, baseLon, 0.03, 0.13);
      ev.lat = spread.lat;
      ev.lon = spread.lon;
      if (city) ev.city = city;
      if (country) ev.country = country;
    }

    if (this.pinnedArc && matchIp(this.pinnedArc.target.ip)) {
      const cur = this.pinnedArc.target;
      const spread = applyDeterministicIpSpread(cur.ip, baseLat, baseLon, 0.025, 0.11);
      const moved = Math.abs(spread.lat - cur.lat) + Math.abs(spread.lon - cur.lon);
      if (moved >= 0.08) {
        this.inspectArc(
          {
            ...cur,
            lat: spread.lat,
            lon: spread.lon,
            city: city || cur.city,
            country: country || cur.country,
          },
          refocusPinned,
        );
      }
    }
  }

  public getLiveArcCount(): number {
    if (this.directionFilter === 'all') {
      return this.liveArcs.length + this.pendingEvents.length;
    }
    let cnt = 0;
    for (let i = 0; i < this.liveArcs.length; i++) {
      if (this.liveArcs[i].direction === this.directionFilter) cnt++;
    }
    return cnt;
  }

  private disposeLiveArcAt(index: number): void {
    const item = this.liveArcs[index];
    this.liveGroup.remove(item.tube);
    item.tube.geometry.dispose();
    item.tube.material.dispose();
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
    if (!this.pointerDirty && nowMs - this.lastHoverCheckMs < 75) return;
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
      if (!item.tube.visible) continue;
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

    // 拖拽期间每帧 0 几何构建（松手后每帧 2 条平滑补齐），拖拽绝对零毛刺
    if (!this.userInteracting && this.pendingEvents.length > 0) {
      for (let k = 0; k < 2 && this.pendingEvents.length > 0; k++) {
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

    this.controls.autoRotate = this.autoRotate && !this.userInteracting && !this.focusAnim && !this.pinnedArc;
    this.controls.update();

    const camLen = this.camera.position.length();
    this.tmpCamDir.copy(this.camera.position).divideScalar(Math.max(0.0001, camLen));

    const surfDist = Math.max(0.18, camLen - EARTH_RADIUS);
    const arcScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.95), 0.13, 1.35);
    const markerScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.88), 0.15, 1.28);
    const beamScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.75), 0.24, 1.2);
    const packetBaseScale = THREE.MathUtils.clamp(Math.pow(surfDist / 2.0, 0.82), 0.22, 1.22);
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

    if (this.serverLabelEl) {
      this.tmpTipPos.copy(this.serverDir).multiplyScalar(EARTH_RADIUS + 0.105 * beamScale);
      const proj = this.projectToScreenFast(this.tmpTipPos, this.serverDir);
      const rx = Math.round(proj.x * 4) * 0.25;
      const ry = Math.round(proj.y * 4) * 0.25;
      const vis = proj.visible ? '1' : '0.18';
      if (rx !== this.lastLabelX || ry !== this.lastLabelY) {
        this.lastLabelX = rx;
        this.lastLabelY = ry;
        this.serverLabelEl.style.transform = `translate3d(${rx.toFixed(2)}px, ${ry.toFixed(2)}px, 0) translate(-50%, -100%)`;
      }
      if (vis !== this.lastLabelVis) {
        this.lastLabelVis = vis;
        this.serverLabelEl.style.opacity = vis;
      }
    }

    // 批量更新 InstancedMesh（源点、波纹环、贴合切线的柔光彗尾光梭与羽化光晕）
    let dotIdx = 0;
    let ringIdx = 0;
    let pulseIdx = 0;

    const hasPinned = this.pinnedArc !== null;
    const bgTubeDim = hasPinned ? 0.24 : 1.0;
    const bgElemDim = hasPinned ? 0.3 : 1.0;

    // 优先渲染当前选中高亮弧线的双流光彗尾与端点信标
    if (this.pinnedArc) {
      const pin = this.pinnedArc;
      pin.coreMesh.scale.setScalar(markerScale * 0.88);
      pin.pinMesh.scale.setScalar(beamScale);
      for (let i = 0; i < pin.rings.length; i++) {
        const r = pin.rings[i];
        const ph = (sec * (pin.isThreat ? 0.95 : 0.68) + r.phase) % 1;
        r.mesh.scale.setScalar((1 + ph * 3.2) * markerScale * 0.88);
        r.mesh.material.opacity = (1 - ph) * 0.82;
      }
      const speed = pin.isThreat ? 0.56 : 0.42;
      for (let k = 0; k < 2 && pulseIdx < MAX_PULSE_INSTANCES; k++) {
        const pt = (sec * speed + k * 0.5) % 1;
        const env = smoothstep01(0.0, 0.09, pt) * smoothstep01(1.0, 0.88, pt);
        pin.curve.getPoint(pt, this.tmpPulsePos);
        pin.curve.getTangent(pt, this.tmpTangent);
        this.tmpPulseQuat.setFromUnitVectors(AXIS_Y, this.tmpTangent);

        const s = packetBaseScale * 1.18 * (0.7 + 0.3 * env);
        this.tmpScale.set(s, s * 1.12, s);
        this.tmpMat4.compose(this.tmpPulsePos, this.tmpPulseQuat, this.tmpScale);
        this.pulseInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
        this.tmpColor.copy(pin.color).multiplyScalar(0.96 * env);
        this.pulseInstanced.setColorAt(pulseIdx, this.tmpColor);

        this.tmpScale.setScalar(packetBaseScale * 1.12 * env);
        this.tmpMat4.compose(this.tmpPulsePos, this.tmpIdentityQuat, this.tmpScale);
        this.pulseGlowInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
        this.pulseGlowInstanced.setColorAt(pulseIdx, this.tmpColor);
        pulseIdx++;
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
      item.tube.material.uniforms.uOpacity.value = opacity * 0.9 * bgTubeDim;

      if (!item.tube.visible) continue;

      // 1. 贴合弧线切线的柔光彗尾光梭 + 羽化微光核（inbound: IP->Server, outbound: Server->IP）
      if ((ageSec < 26 || item.event.persistent) && pulseIdx < MAX_PULSE_INSTANCES) {
        const pulseT = ageSec < 0.65 ? Math.max(0.02, ageSec / 0.65) : (ageSec * 0.46) % 1;
        const env = ageSec < 0.65 ? smoothstep01(0.0, 0.14, pulseT) : smoothstep01(0.0, 0.1, pulseT) * smoothstep01(1.0, 0.88, pulseT);
        item.curve.getPoint(pulseT, this.tmpPulsePos);
        item.curve.getTangent(pulseT, this.tmpTangent);
        this.tmpPulseQuat.setFromUnitVectors(AXIS_Y, this.tmpTangent);

        const pScale = (item.isThreat ? 1.04 : 0.86) * packetBaseScale * (0.68 + 0.32 * env);
        this.tmpScale.set(pScale, pScale * (item.isThreat ? 1.08 : 0.94), pScale);
        this.tmpMat4.compose(this.tmpPulsePos, this.tmpPulseQuat, this.tmpScale);
        this.pulseInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
        this.tmpColor.copy(item.color).multiplyScalar(opacity * env * bgElemDim);
        this.pulseInstanced.setColorAt(pulseIdx, this.tmpColor);

        this.tmpScale.setScalar((item.isThreat ? 0.96 : 0.78) * packetBaseScale * env);
        this.tmpMat4.compose(this.tmpPulsePos, this.tmpIdentityQuat, this.tmpScale);
        this.pulseGlowInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
        this.pulseGlowInstanced.setColorAt(pulseIdx, this.tmpColor);
        pulseIdx++;
      }

      // 2. 来源/目标客户端城市光点
      if (dotIdx < MAX_DOT_INSTANCES) {
        const dScale = markerScale * (0.42 + 0.38 * opacity);
        this.tmpScale.setScalar(dScale);
        this.tmpMat4.compose(item.originPos, this.tmpIdentityQuat, this.tmpScale);
        this.dotInstanced.setMatrixAt(dotIdx, this.tmpMat4);
        this.tmpColor.copy(item.color).multiplyScalar((0.35 + 0.65 * opacity) * bgElemDim);
        this.dotInstanced.setColorAt(dotIdx, this.tmpColor);
        dotIdx++;
      }

      // 3. 扩散波纹环
      if (ringIdx < MAX_RING_INSTANCES && opacity > 0.14) {
        const ringPhase = (ageSec * (item.isThreat ? 1.25 : 0.78)) % 1;
        const rScale = (1 + ringPhase * (item.isThreat ? 2.2 : 1.45)) * markerScale * 0.7;
        this.tmpScale.setScalar(rScale);
        this.tmpMat4.compose(item.originPos, item.originQuat, this.tmpScale);
        this.ringInstanced.setMatrixAt(ringIdx, this.tmpMat4);
        this.tmpColor.copy(item.color).multiplyScalar(opacity * (1 - ringPhase) * 0.82 * bgElemDim);
        this.ringInstanced.setColorAt(ringIdx, this.tmpColor);
        ringIdx++;
      }
    }

    // 叠加 24h 历史源点与流光到同一批 InstancedMesh（0 额外 Draw Call！）
    if (this.show24h) {
      for (let i = 0; i < this.historyArcs.length; i++) {
        const item = this.historyArcs[i];
        item.tube.material.uniforms.uOpacity.value = 0.28 * bgTubeDim;
        if (pulseIdx < MAX_PULSE_INSTANCES) {
          const t = (sec * 0.16 + item.phaseOffset) % 1;
          const env = smoothstep01(0.0, 0.1, t) * smoothstep01(1.0, 0.88, t);
          item.curve.getPoint(t, this.tmpPulsePos);
          item.curve.getTangent(t, this.tmpTangent);
          this.tmpPulseQuat.setFromUnitVectors(AXIS_Y, this.tmpTangent);
          const hs = packetBaseScale * 0.62 * (0.7 + 0.3 * env);
          this.tmpScale.set(hs, hs * 0.85, hs);
          this.tmpMat4.compose(this.tmpPulsePos, this.tmpPulseQuat, this.tmpScale);
          this.pulseInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
          this.tmpColor.copy(item.color).multiplyScalar(0.58 * env * bgElemDim);
          this.pulseInstanced.setColorAt(pulseIdx, this.tmpColor);

          this.tmpScale.setScalar(packetBaseScale * 0.54 * env);
          this.tmpMat4.compose(this.tmpPulsePos, this.tmpIdentityQuat, this.tmpScale);
          this.pulseGlowInstanced.setMatrixAt(pulseIdx, this.tmpMat4);
          this.pulseGlowInstanced.setColorAt(pulseIdx, this.tmpColor);
          pulseIdx++;
        }
        if (dotIdx < MAX_DOT_INSTANCES) {
          this.tmpScale.setScalar(markerScale * 0.62);
          this.tmpMat4.compose(item.originPos, this.tmpIdentityQuat, this.tmpScale);
          this.dotInstanced.setMatrixAt(dotIdx, this.tmpMat4);
          this.tmpColor.copy(item.color).multiplyScalar(0.7 * bgElemDim);
          this.dotInstanced.setColorAt(dotIdx, this.tmpColor);
          dotIdx++;
        }
      }
    }

    this.dotInstanced.count = dotIdx;
    this.dotInstanced.instanceMatrix.needsUpdate = true;
    if (this.dotInstanced.instanceColor) this.dotInstanced.instanceColor.needsUpdate = true;

    this.ringInstanced.count = ringIdx;
    this.ringInstanced.instanceMatrix.needsUpdate = true;
    if (this.ringInstanced.instanceColor) this.ringInstanced.instanceColor.needsUpdate = true;

    this.pulseInstanced.count = pulseIdx;
    this.pulseInstanced.instanceMatrix.needsUpdate = true;
    if (this.pulseInstanced.instanceColor) this.pulseInstanced.instanceColor.needsUpdate = true;

    this.pulseGlowInstanced.count = pulseIdx;
    this.pulseGlowInstanced.instanceMatrix.needsUpdate = true;
    if (this.pulseGlowInstanced.instanceColor) this.pulseGlowInstanced.instanceColor.needsUpdate = true;

    this.updateHover(nowMs);
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.clearInspection();
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerleave', this.handlePointerLeave);
    this.dotInstanced.geometry.dispose();
    (this.dotInstanced.material as THREE.Material).dispose();
    this.ringInstanced.geometry.dispose();
    (this.ringInstanced.material as THREE.Material).dispose();
    this.pulseInstanced.geometry.dispose();
    (this.pulseInstanced.material as THREE.Material).dispose();
    this.pulseGlowInstanced.geometry.dispose();
    (this.pulseGlowInstanced.material as THREE.Material).dispose();
    this.controls.dispose();
    this.renderer.dispose();
  }
}
