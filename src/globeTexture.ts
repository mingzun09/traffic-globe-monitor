import * as THREE from 'three';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import countriesAtlas from 'world-atlas/countries-110m.json';

interface GeoRing {
  coords: Array<[number, number]>;
}

/**
 * 离线生成高清 4096x2048 战术风格地球漫反射贴图 + 高光遮罩，
 * 100% 离线打包，无需外网加载地球图片，经纬度精准对齐 Three.js SphereGeometry。
 */
export function createEarthTextures(): {
  colorMap: THREE.CanvasTexture;
  specularMap: THREE.CanvasTexture;
} {
  const width = 4096;
  const height = 2048;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d')!;

  const specCanvas = document.createElement('canvas');
  specCanvas.width = width;
  specCanvas.height = height;
  const sctx = specCanvas.getContext('2d')!;

  // 1. 深海背景渐变
  const oceanGrad = ctx.createLinearGradient(0, 0, 0, height);
  oceanGrad.addColorStop(0, '#040c18');
  oceanGrad.addColorStop(0.25, '#07172c');
  oceanGrad.addColorStop(0.5, '#091d36');
  oceanGrad.addColorStop(0.75, '#07172c');
  oceanGrad.addColorStop(1, '#040c18');
  ctx.fillStyle = oceanGrad;
  ctx.fillRect(0, 0, width, height);

  // 海洋高光底（海洋微反光，陆地稍后覆盖成哑光）
  sctx.fillStyle = '#25394f';
  sctx.fillRect(0, 0, width, height);

  // 2. 精密经纬网格（15° 间距）
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1.2;
  for (let lon = -180; lon <= 180; lon += 15) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -75; lat <= 75; lat += 15) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  // 赤道微亮线
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  // 3. 从 world-atlas 解析全球国家多边形
  const topology = countriesAtlas as unknown as Topology<{
    countries: GeometryCollection;
  }>;
  const geo = feature(topology, topology.objects.countries);

  const projectX = (lon: number) => ((lon + 180) / 360) * width;
  const projectY = (lat: number) => ((90 - lat) / 180) * height;

  const drawPolygonRings = (
    targetCtx: CanvasRenderingContext2D,
    rings: GeoRing[],
  ) => {
    targetCtx.beginPath();
    for (const ring of rings) {
      const coords = ring.coords;
      for (let i = 0; i < coords.length; i++) {
        const [lon, lat] = coords[i];
        const x = projectX(lon);
        const y = projectY(lat);
        if (i === 0) {
          targetCtx.moveTo(x, y);
        } else {
          const prevLon = coords[i - 1][0];
          // 防止跨越 ±180° 日界线拉出横穿全图的错线
          if (Math.abs(lon - prevLon) > 180) {
            targetCtx.moveTo(x, y);
          } else {
            targetCtx.lineTo(x, y);
          }
        }
      }
      targetCtx.closePath();
    }
  };

  // 先在独立图层绘制陆地内部纹理
  const landGrad = ctx.createLinearGradient(0, 0, 0, height);
  landGrad.addColorStop(0, '#102744');
  landGrad.addColorStop(0.5, '#133052');
  landGrad.addColorStop(1, '#0e233d');

  for (const feat of geo.features) {
    const geom = feat.geometry;
    if (!geom) continue;
    const polygons: Array<Array<Array<[number, number]>>> =
      geom.type === 'Polygon'
        ? [geom.coordinates as Array<Array<[number, number]>>]
        : geom.type === 'MultiPolygon'
          ? (geom.coordinates as Array<Array<Array<[number, number]>>>)
          : [];

    for (const poly of polygons) {
      const rings: GeoRing[] = poly.map((r) => ({ coords: r }));
      // 填充陆地
      drawPolygonRings(ctx, rings);
      ctx.fillStyle = landGrad;
      ctx.fill();

      // 发光海岸线与国界线
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 陆地哑光遮罩
      drawPolygonRings(sctx, rings);
      sctx.fillStyle = '#060a10';
      sctx.fill();
    }
  }

  // 4. 在陆地上叠加柔和科技点阵微纹理
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(125, 211, 252, 0.08)';
  const step = 16;
  for (let y = 8; y < height; y += step) {
    for (let x = 8; x < width; x += step) {
      ctx.fillRect(x, y, 2, 2);
    }
  }
  ctx.restore();

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const specularMap = new THREE.CanvasTexture(specCanvas);
  specularMap.anisotropy = 4;

  return { colorMap, specularMap };
}
