import * as THREE from "three";

const TWO_PI = Math.PI * 2;

export class TrackGeometry {
  constructor({ straight = 22, radius = 11, laneWidth = 2.6 } = {}) {
    this.straight = straight;
    this.radius = radius;
    this.laneWidth = laneWidth;
    this.length = 2 * straight + 2 * Math.PI * radius;
  }

  pointAt(s, offset = 0) {
    const L = this.straight;
    const r = this.radius;
    const half = L / 2;
    const arc = Math.PI * r;
    const len = this.length;
    s = ((s % len) + len) % len;

    let x;
    let z;
    let tx;
    let tz;
    let nx;
    let nz;

    if (s < L) {
      x = -half + s;
      z = -r;
      tx = 1;
      tz = 0;
      nx = 0;
      nz = -1;
    } else if (s < L + arc) {
      const theta = -Math.PI / 2 + (s - L) / r;
      x = half + r * Math.cos(theta);
      z = r * Math.sin(theta);
      tx = -Math.sin(theta);
      tz = Math.cos(theta);
      nx = Math.cos(theta);
      nz = Math.sin(theta);
    } else if (s < L + arc + L) {
      x = half - (s - L - arc);
      z = r;
      tx = -1;
      tz = 0;
      nx = 0;
      nz = 1;
    } else {
      const theta = Math.PI / 2 + (s - L - arc - L) / r;
      x = -half + r * Math.cos(theta);
      z = r * Math.sin(theta);
      tx = -Math.sin(theta);
      tz = Math.cos(theta);
      nx = Math.cos(theta);
      nz = Math.sin(theta);
    }

    return {
      x: x + nx * offset,
      y: 0,
      z: z + nz * offset,
      tx,
      ty: 0,
      tz,
      nx,
      ny: 0,
      nz,
      s,
    };
  }

  project(x, z) {
    const L = this.straight;
    const r = this.radius;
    const half = L / 2;
    const arc = Math.PI * r;

    if (x >= -half && x <= half) {
      if (z <= 0) {
        return { s: x + half, offset: -z - r, tx: 1, tz: 0, nx: 0, nz: -1 };
      }
      return { s: L + arc + (half - x), offset: z - r, tx: -1, tz: 0, nx: 0, nz: 1 };
    }

    if (x > half) {
      const theta = Math.atan2(z, x - half);
      const u = theta + Math.PI / 2;
      return {
        s: L + u * r,
        offset: Math.hypot(x - half, z) - r,
        tx: -Math.sin(theta),
        tz: Math.cos(theta),
        nx: Math.cos(theta),
        nz: Math.sin(theta),
      };
    }

    let theta = Math.atan2(z, x + half);
    if (theta < Math.PI / 2) theta += TWO_PI;
    const u = theta - Math.PI / 2;
    return {
      s: L + arc + L + u * r,
      offset: Math.hypot(x + half, z) - r,
      tx: -Math.sin(theta),
      tz: Math.cos(theta),
      nx: Math.cos(theta),
      nz: Math.sin(theta),
    };
  }

  gateStations(count) {
    const n = Math.max(2, count);
    return Array.from({ length: n }, (_, i) => (i / n) * this.length);
  }

  bounds(pad = 4) {
    const half = this.straight / 2 + this.radius + this.laneWidth + pad;
    return { xmin: -half, xmax: half, zmin: -half, zmax: half };
  }
}

function stadiumShape(straight, radius) {
  const half = straight / 2;
  const shape = new THREE.Shape();
  shape.absarc(half, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-half, radius);
  shape.absarc(-half, 0, radius, Math.PI / 2, (3 * Math.PI) / 2, false);
  shape.lineTo(half, -radius);
  return shape;
}

function railCurve(track, offset, y = 0.05) {
  const pts = [];
  const steps = 280;
  for (let i = 0; i <= steps; i++) {
    const p = track.pointAt((i / steps) * track.length, offset);
    pts.push(new THREE.Vector3(p.x, y, p.z));
  }
  return new THREE.CatmullRomCurve3(pts, true);
}

export function createTrackMeshes(track) {
  const group = new THREE.Group();
  group.name = "track";

  const outer = stadiumShape(track.straight, track.radius + track.laneWidth);
  const inner = stadiumShape(track.straight, Math.max(1.2, track.radius - track.laneWidth));
  outer.holes.push(inner);

  const surface = new THREE.Mesh(
    new THREE.ExtrudeGeometry(outer, { depth: 0.16, bevelEnabled: false, steps: 1, curveSegments: 64 }),
    new THREE.MeshPhysicalMaterial({
      color: 0x1a2740,
      transparent: true,
      opacity: 0.38,
      roughness: 0.22,
      metalness: 0.18,
      transmission: 0.12,
      thickness: 0.4,
      emissive: 0x0a1524,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    }),
  );
  surface.rotation.x = -Math.PI / 2;
  surface.position.y = -0.02;
  group.add(surface);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xd7e7ff,
    emissive: 0x7fb7ff,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.4,
  });

  for (const offset of [-track.laneWidth, track.laneWidth]) {
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(railCurve(track, offset, 0.08), 280, 0.045, 8, true),
      railMat,
    );
    group.add(tube);
  }

  const lane = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(railCurve(track, 0, 0.09).getPoints(220)),
    new THREE.LineDashedMaterial({ color: 0xffd166, transparent: true, opacity: 0.35, dashSize: 0.55, gapSize: 0.4 }),
  );
  lane.computeLineDistances();
  group.add(lane);

  return group;
}

export function createGateMeshes(track, count, ledCanvases) {
  const group = new THREE.Group();
  group.name = "gates";
  const stations = track.gateStations(count);
  const posts = [];

  stations.forEach((s, i) => {
    const signW = 2.35;
    const signH = 1.12;
    const inner = track.pointAt(s, -track.laneWidth * 1.05);
    const outer = track.pointAt(s, track.laneWidth * 1.12);
    const signAt = track.pointAt(s, track.laneWidth + 0.28 + signW * 0.5);

    const barGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(inner.x, 0.02, inner.z),
      new THREE.Vector3(inner.x, 1.15, inner.z),
      new THREE.Vector3(outer.x, 1.15, outer.z),
      new THREE.Vector3(outer.x, 0.02, outer.z),
    ]);
    const bar = new THREE.Line(
      barGeo,
      new THREE.LineBasicMaterial({ color: 0x9ecbff, transparent: true, opacity: 0.7 }),
    );
    group.add(bar);

    const canvas = ledCanvases[i];
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    const led = new THREE.Mesh(
      new THREE.PlaneGeometry(signW, signH),
      new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, side: THREE.FrontSide }),
    );
    const xAxis = new THREE.Vector3(signAt.nx, 0, signAt.nz).normalize();
    const yAxis = new THREE.Vector3(0, 1, 0);
    const zAxis = new THREE.Vector3().crossVectors(xAxis, yAxis).normalize();
    led.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
    led.position.set(signAt.x, 0.82, signAt.z);
    const along = zAxis.clone().multiplyScalar(0.11);
    led.position.add(along);

    const ledBack = led.clone();
    ledBack.material = led.material;
    ledBack.rotateY(Math.PI);
    ledBack.position.set(signAt.x, 0.82, signAt.z).sub(along);

    led.userData.texture = tex;
    group.add(led);
    group.add(ledBack);
    posts.push({ bar, led, ledBack, texture: tex });
  });

  return { group, posts };
}
