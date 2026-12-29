import * as THREE from 'three';
import {
  createBackplateGraphicTexture,
  createBrushedMetalTexture,
  createFanHubTexture,
  createPcbTextures,
  createSideBrandingTexture,
} from './proceduralTextures.ts';

export interface Gtx1650ModelHandle {
  root: THREE.Group;
  layers: {
    backplate: THREE.Group;
    pcb: THREE.Group;
    heatsink: THREE.Group;
    shroud: THREE.Group;
    fans: THREE.Group;
    ioBracket: THREE.Group;
  };
  fanPivots: [THREE.Group, THREE.Group];
  accentBarMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hh = h / 2;
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function buildAxialFan(
  radius: number,
  bladeMaterial: THREE.Material,
  hubMaterial: THREE.Material,
  hubRingMaterial: THREE.Material,
  geometriesToDispose: THREE.BufferGeometry[],
): THREE.Group {
  const fanGroup = new THREE.Group();
  const hubRadius = radius * 0.34;

  // Inner spinning hub drum
  const hubGeo = new THREE.CylinderGeometry(hubRadius, hubRadius * 1.03, 0.12, 32);
  hubGeo.rotateX(Math.PI / 2);
  geometriesToDispose.push(hubGeo);
  const hubMesh = new THREE.Mesh(hubGeo, hubRingMaterial);
  hubMesh.castShadow = true;
  hubMesh.receiveShadow = true;
  fanGroup.add(hubMesh);

  // Front brushed emblem cap
  const capGeo = new THREE.CircleGeometry(hubRadius * 0.96, 32);
  geometriesToDispose.push(capGeo);
  const capMesh = new THREE.Mesh(capGeo, hubMaterial);
  capMesh.position.z = 0.062;
  fanGroup.add(capMesh);

  // Curved airfoil-profile fan blade shape
  const bladeLen = radius - hubRadius - 0.03;
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -0.055);
  bladeShape.bezierCurveTo(bladeLen * 0.35, -0.095, bladeLen * 0.78, -0.04, bladeLen, 0.09);
  bladeShape.quadraticCurveTo(bladeLen + 0.025, 0.14, bladeLen - 0.04, 0.165);
  bladeShape.bezierCurveTo(bladeLen * 0.65, 0.11, bladeLen * 0.3, 0.085, 0, 0.075);
  bladeShape.closePath();

  const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 10,
  });
  bladeGeo.center();
  geometriesToDispose.push(bladeGeo);

  const bladeCount = 9;
  for (let i = 0; i < bladeCount; i++) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const arm = new THREE.Group();
    arm.rotation.z = angle;

    const blade = new THREE.Mesh(bladeGeo, bladeMaterial);
    // Offset radially and pitch for realistic axial airflow
    blade.position.set(hubRadius + bladeLen * 0.48, 0.02, -0.005);
    blade.rotation.x = 0.42;
    blade.rotation.y = -0.14;
    blade.castShadow = true;
    blade.receiveShadow = true;
    arm.add(blade);
    fanGroup.add(arm);
  }

  return fanGroup;
}

/**
 * Constructs a detailed, lightweight procedural 3D NVIDIA GeForce GTX 1650
 * dual-fan graphics card optimized for smooth real-time rendering on mid-range GPUs.
 * Coordinate convention:
 *   +X = card length (left = rear I/O bracket, right = far end)
 *   +Y = card height (bottom = PCIe edge connector, top = GEFORCE GTX edge)
 *   +Z = front fan shroud facing viewer
 */
export function buildGtx1650Model(maxAnisotropy: number): Gtx1650ModelHandle {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const root = new THREE.Group();

  // Proportional dimensions (roughly 215 x 112 x 38 mm scaled to world units)
  const cardLength = 4.4;
  const cardHeight = 2.02;
  const fanRadius = 0.78;
  const fanOffsetX = 1.02;

  // Procedural textures
  const brushedMetalTex = createBrushedMetalTexture('#20242b', maxAnisotropy);
  const pcbTex = createPcbTextures(maxAnisotropy);
  const fanHubTex = createFanHubTexture(maxAnisotropy);
  const sideBrandingTex = createSideBrandingTexture(maxAnisotropy);
  const backplateTex = createBackplateGraphicTexture(maxAnisotropy);
  textures.push(brushedMetalTex, pcbTex.map, pcbTex.roughnessMap, fanHubTex, sideBrandingTex, backplateTex);

  // Calibrated PBR Materials (varied roughness & metalness across adjacent parts)
  const shroudMat = new THREE.MeshPhysicalMaterial({
    color: 0x1c2026,
    metalness: 0.32,
    roughness: 0.44,
    clearcoat: 0.25,
    clearcoatRoughness: 0.36,
  });

  const trimAluMat = new THREE.MeshStandardMaterial({
    color: 0x6f7782,
    metalness: 0.9,
    roughness: 0.24,
  });

  const bezelDarkMat = new THREE.MeshStandardMaterial({
    color: 0x111419,
    metalness: 0.55,
    roughness: 0.32,
  });

  const finAluMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3ad,
    metalness: 0.92,
    roughness: 0.28,
  });

  const copperPipeMat = new THREE.MeshStandardMaterial({
    color: 0xc27d52,
    metalness: 0.94,
    roughness: 0.22,
  });

  const pcbMat = new THREE.MeshStandardMaterial({
    map: pcbTex.map,
    roughnessMap: pcbTex.roughnessMap,
    metalness: 0.08,
    roughness: 0.84,
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd4a947,
    metalness: 0.96,
    roughness: 0.18,
  });

  const backplateMat = new THREE.MeshStandardMaterial({
    map: backplateTex,
    color: 0xd0d4dc,
    metalness: 0.72,
    roughness: 0.38,
  });

  const steelBracketMat = new THREE.MeshStandardMaterial({
    color: 0x99a2ac,
    metalness: 0.92,
    roughness: 0.26,
  });

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    metalness: 0.22,
    roughness: 0.38,
  });

  const fanHubMat = new THREE.MeshStandardMaterial({
    map: fanHubTex,
    metalness: 0.82,
    roughness: 0.24,
  });

  const fanHubRingMat = new THREE.MeshStandardMaterial({
    color: 0x262b33,
    metalness: 0.78,
    roughness: 0.28,
  });

  const brandingMat = new THREE.MeshStandardMaterial({
    map: sideBrandingTex,
    metalness: 0.35,
    roughness: 0.36,
  });

  const accentBarMaterial = new THREE.MeshStandardMaterial({
    color: 0x76b900,
    emissive: 0x76b900,
    emissiveIntensity: 0.85,
    metalness: 0.2,
    roughness: 0.28,
  });

  const screwMat = new THREE.MeshStandardMaterial({
    color: 0x8f98a3,
    metalness: 0.9,
    roughness: 0.25,
  });

  const chipMat = new THREE.MeshStandardMaterial({
    color: 0x14171a,
    metalness: 0.15,
    roughness: 0.62,
  });

  const dieMat = new THREE.MeshStandardMaterial({
    color: 0x566470,
    metalness: 0.94,
    roughness: 0.12,
  });

  const portDarkMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d10,
    metalness: 0.3,
    roughness: 0.72,
  });

  materials.push(
    shroudMat,
    trimAluMat,
    bezelDarkMat,
    finAluMat,
    copperPipeMat,
    pcbMat,
    goldMat,
    backplateMat,
    steelBracketMat,
    bladeMat,
    fanHubMat,
    fanHubRingMat,
    brandingMat,
    accentBarMaterial,
    screwMat,
    chipMat,
    dieMat,
    portDarkMat,
  );

  // =========================================================
  // LAYER 1: BACKPLATE (z ~ -0.34)
  // =========================================================
  const backplateGroup = new THREE.Group();
  const bpGeo = new THREE.BoxGeometry(cardLength - 0.12, cardHeight - 0.1, 0.045);
  geometries.push(bpGeo);
  const bpMesh = new THREE.Mesh(bpGeo, [
    bezelDarkMat,
    bezelDarkMat,
    bezelDarkMat,
    bezelDarkMat,
    bezelDarkMat,
    backplateMat,
  ]);
  bpMesh.position.z = -0.34;
  bpMesh.castShadow = true;
  bpMesh.receiveShadow = true;
  backplateGroup.add(bpMesh);

  // Exposed GPU retention X-bracket recess on backplate
  const xBracketGroup = new THREE.Group();
  xBracketGroup.position.set(-0.32, 0.02, -0.368);
  const barGeo = new THREE.BoxGeometry(0.76, 0.12, 0.02);
  geometries.push(barGeo);
  const barA = new THREE.Mesh(barGeo, steelBracketMat);
  barA.rotation.z = Math.PI / 4;
  const barB = new THREE.Mesh(barGeo, steelBracketMat);
  barB.rotation.z = -Math.PI / 4;
  const centerCoreGeo = new THREE.BoxGeometry(0.26, 0.26, 0.022);
  geometries.push(centerCoreGeo);
  const centerCore = new THREE.Mesh(centerCoreGeo, bezelDarkMat);
  xBracketGroup.add(barA, barB, centerCore);
  backplateGroup.add(xBracketGroup);

  // Instanced backplate screws
  const screwGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.016, 12);
  screwGeo.rotateX(Math.PI / 2);
  geometries.push(screwGeo);
  const screwPositions: [number, number, number][] = [
    [-1.98, 0.8, -0.366],
    [-1.98, -0.8, -0.366],
    [0.0, 0.8, -0.366],
    [0.0, -0.8, -0.366],
    [1.98, 0.8, -0.366],
    [1.98, -0.8, -0.366],
    [-0.58, 0.28, -0.378],
    [-0.06, 0.28, -0.378],
    [-0.58, -0.24, -0.378],
    [-0.06, -0.24, -0.378],
  ];
  const screwInst = new THREE.InstancedMesh(screwGeo, screwMat, screwPositions.length);
  const dummy = new THREE.Object3D();
  screwPositions.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    screwInst.setMatrixAt(i, dummy.matrix);
  });
  screwInst.instanceMatrix.needsUpdate = true;
  screwInst.computeBoundingSphere();
  backplateGroup.add(screwInst);
  root.add(backplateGroup);

  // =========================================================
  // LAYER 2: PCB + SILICON + PCIe x16 GOLD FINGERS (z ~ -0.26)
  // =========================================================
  const pcbGroup = new THREE.Group();
  const pcbBodyGeo = new THREE.BoxGeometry(cardLength - 0.22, cardHeight - 0.14, 0.055);
  geometries.push(pcbBodyGeo);
  const pcbMesh = new THREE.Mesh(pcbBodyGeo, pcbMat);
  pcbMesh.position.set(-0.04, 0, -0.26);
  pcbMesh.castShadow = true;
  pcbMesh.receiveShadow = true;
  pcbGroup.add(pcbMesh);

  // PCIe x16 edge connector tab protruding below PCB
  const pcieTabGeo = new THREE.BoxGeometry(1.72, 0.22, 0.05);
  geometries.push(pcieTabGeo);
  const pcieTab = new THREE.Mesh(pcieTabGeo, pcbMat);
  pcieTab.position.set(-0.82, -cardHeight / 2 - 0.03, -0.26);
  pcbGroup.add(pcieTab);

  // Gold contact fingers along PCIe connector (instanced for minimal draw calls)
  const fingerGeo = new THREE.BoxGeometry(0.022, 0.15, 0.056);
  geometries.push(fingerGeo);
  const fingerCount = 34;
  const fingerInst = new THREE.InstancedMesh(fingerGeo, goldMat, fingerCount);
  for (let i = 0; i < fingerCount; i++) {
    // Leave authentic PCIe x1 key notch gap
    const gap = i >= 6 ? 0.1 : 0;
    const fx = -1.62 + i * 0.044 + gap;
    dummy.position.set(fx, -cardHeight / 2 - 0.06, -0.26);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    fingerInst.setMatrixAt(i, dummy.matrix);
  }
  fingerInst.instanceMatrix.needsUpdate = true;
  fingerInst.computeBoundingSphere();
  pcbGroup.add(fingerInst);

  // GPU TU117 silicon die & package substrate (visible during Exploded View!)
  const substrateGeo = new THREE.BoxGeometry(0.56, 0.56, 0.03);
  const dieGeo = new THREE.BoxGeometry(0.28, 0.34, 0.026);
  geometries.push(substrateGeo, dieGeo);
  const substrate = new THREE.Mesh(substrateGeo, bezelDarkMat);
  substrate.position.set(-0.32, 0.02, -0.215);
  const die = new THREE.Mesh(dieGeo, dieMat);
  die.position.set(-0.32, 0.02, -0.195);
  pcbGroup.add(substrate, die);

  // 4x GDDR5 memory IC chips surrounding TU117
  const vramGeo = new THREE.BoxGeometry(0.22, 0.18, 0.026);
  geometries.push(vramGeo);
  const vramCoords: [number, number][] = [
    [-0.78, 0.2],
    [-0.78, -0.16],
    [0.14, 0.2],
    [0.14, -0.16],
  ];
  vramCoords.forEach(([x, y]) => {
    const ic = new THREE.Mesh(vramGeo, chipMat);
    ic.position.set(x, y, -0.22);
    pcbGroup.add(ic);
  });

  // VRM power phase inductors (instanced)
  const chokeGeo = new THREE.BoxGeometry(0.16, 0.16, 0.09);
  geometries.push(chokeGeo);
  const chokeInst = new THREE.InstancedMesh(chokeGeo, chipMat, 6);
  for (let i = 0; i < 6; i++) {
    dummy.position.set(0.66, -0.5 + i * 0.22, -0.19);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chokeInst.setMatrixAt(i, dummy.matrix);
  }
  chokeInst.instanceMatrix.needsUpdate = true;
  chokeInst.computeBoundingSphere();
  pcbGroup.add(chokeInst);

  // Subtle top-right 6-pin PCIe auxiliary power header
  const pwrHeaderGeo = new THREE.BoxGeometry(0.46, 0.22, 0.22);
  geometries.push(pwrHeaderGeo);
  const pwrHeader = new THREE.Mesh(pwrHeaderGeo, bezelDarkMat);
  pwrHeader.position.set(1.38, cardHeight / 2 - 0.14, -0.15);
  pcbGroup.add(pwrHeader);

  root.add(pcbGroup);

  // =========================================================
  // LAYER 3: HEATSINK FIN STACK + COPPER HEATPIPES (z ~ -0.02)
  // =========================================================
  const heatsinkGroup = new THREE.Group();

  // Solid aluminum coldplate base
  const basePlateGeo = new THREE.BoxGeometry(1.18, 0.96, 0.12);
  geometries.push(basePlateGeo);
  const basePlate = new THREE.Mesh(basePlateGeo, trimAluMat);
  basePlate.position.set(-0.32, 0.02, -0.14);
  heatsinkGroup.add(basePlate);

  // 48 stamped aluminum heatsink fins via InstancedMesh
  const finCount = 48;
  const finGeo = new THREE.BoxGeometry(0.024, cardHeight - 0.28, 0.28);
  geometries.push(finGeo);
  const finInst = new THREE.InstancedMesh(finGeo, finAluMat, finCount);
  const span = cardLength - 0.56;
  for (let i = 0; i < finCount; i++) {
    const fx = -span / 2 + (i / (finCount - 1)) * span;
    dummy.position.set(fx, 0, -0.02);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    finInst.setMatrixAt(i, dummy.matrix);
  }
  finInst.instanceMatrix.needsUpdate = true;
  finInst.computeBoundingSphere();
  finInst.castShadow = true;
  finInst.receiveShadow = true;
  heatsinkGroup.add(finInst);

  // 2 sculpted copper heatpipes snaking cleanly along top/bottom of fin stack
  const pipeCurveA = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, 0.2, -0.12),
    new THREE.Vector3(-0.15, 0.62, -0.06),
    new THREE.Vector3(0.95, 0.66, 0.02),
    new THREE.Vector3(1.88, 0.52, -0.02),
  ]);
  const pipeCurveB = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, -0.16, -0.12),
    new THREE.Vector3(-0.12, -0.58, -0.06),
    new THREE.Vector3(0.98, -0.62, 0.02),
    new THREE.Vector3(1.9, -0.48, -0.02),
  ]);
  const pipeGeoA = new THREE.TubeGeometry(pipeCurveA, 32, 0.052, 12, false);
  const pipeGeoB = new THREE.TubeGeometry(pipeCurveB, 32, 0.052, 12, false);
  geometries.push(pipeGeoA, pipeGeoB);
  const pipeA = new THREE.Mesh(pipeGeoA, copperPipeMat);
  const pipeB = new THREE.Mesh(pipeGeoB, copperPipeMat);
  heatsinkGroup.add(pipeA, pipeB);

  root.add(heatsinkGroup);

  // =========================================================
  // LAYER 4: SCULPTED DUAL-FAN SHROUD (z ~ +0.16)
  // =========================================================
  const shroudGroup = new THREE.Group();

  // Outer shroud plate with TWO true circular holes for fans
  const shroudShape = createRoundedRectShape(cardLength, cardHeight, 0.14);
  const leftHole = new THREE.Path();
  leftHole.absarc(-fanOffsetX, 0, fanRadius + 0.04, 0, Math.PI * 2, true);
  const rightHole = new THREE.Path();
  rightHole.absarc(fanOffsetX, 0, fanRadius + 0.04, 0, Math.PI * 2, true);
  shroudShape.holes.push(leftHole, rightHole);

  const shroudFaceGeo = new THREE.ExtrudeGeometry(shroudShape, {
    depth: 0.16,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.028,
    bevelSegments: 3,
    curveSegments: 36,
  });
  shroudFaceGeo.translate(0, 0, 0.12);
  geometries.push(shroudFaceGeo);
  const shroudFace = new THREE.Mesh(shroudFaceGeo, shroudMat);
  shroudFace.castShadow = true;
  shroudFace.receiveShadow = true;
  shroudGroup.add(shroudFace);

  // Recessed dark anodized fan intake rings around both fan bays
  const ringGeo = new THREE.TorusGeometry(fanRadius + 0.055, 0.042, 16, 48);
  const trimRingGeo = new THREE.TorusGeometry(fanRadius + 0.095, 0.012, 12, 48);
  geometries.push(ringGeo, trimRingGeo);

  [-fanOffsetX, fanOffsetX].forEach((x) => {
    const ring = new THREE.Mesh(ringGeo, bezelDarkMat);
    ring.position.set(x, 0, 0.285);
    const trimRing = new THREE.Mesh(trimRingGeo, trimAluMat);
    trimRing.position.set(x, 0, 0.312);
    shroudGroup.add(ring, trimRing);
  });

  // Minimalist center aluminum divider accents
  const dividerGeo = new THREE.BoxGeometry(0.12, 1.56, 0.035);
  geometries.push(dividerGeo);
  const divider = new THREE.Mesh(dividerGeo, trimAluMat);
  divider.position.set(0, 0, 0.31);
  shroudGroup.add(divider);

  // Subtle corner beveled frame bars wrapping top/bottom edges toward heatsink
  const topWallGeo = new THREE.BoxGeometry(cardLength - 0.12, 0.08, 0.38);
  const sideEndWallGeo = new THREE.BoxGeometry(0.08, cardHeight - 0.16, 0.44);
  geometries.push(topWallGeo, sideEndWallGeo);

  const topWall = new THREE.Mesh(topWallGeo, bezelDarkMat);
  topWall.position.set(0, cardHeight / 2 - 0.02, -0.02);
  const bottomWall = new THREE.Mesh(topWallGeo, bezelDarkMat);
  bottomWall.position.set(0, -cardHeight / 2 + 0.02, -0.02);
  const rightCap = new THREE.Mesh(sideEndWallGeo, bezelDarkMat);
  rightCap.position.set(cardLength / 2 - 0.02, 0, -0.04);
  shroudGroup.add(topWall, bottomWall, rightCap);

  // Top edge GEFORCE GTX 1650 branding plate
  const brandPlateGeo = new THREE.PlaneGeometry(2.62, 0.36);
  geometries.push(brandPlateGeo);
  const brandPlate = new THREE.Mesh(brandPlateGeo, brandingMat);
  brandPlate.rotation.x = -Math.PI / 2;
  brandPlate.position.set(-0.28, cardHeight / 2 + 0.028, 0.08);
  shroudGroup.add(brandPlate);

  // Slim restrained NVIDIA-green status edge bar next to branding
  const ledGeo = new THREE.BoxGeometry(1.12, 0.022, 0.032);
  geometries.push(ledGeo);
  const ledBar = new THREE.Mesh(ledGeo, accentBarMaterial);
  ledBar.position.set(1.42, cardHeight / 2 + 0.024, 0.2);
  shroudGroup.add(ledBar);

  root.add(shroudGroup);

  // =========================================================
  // LAYER 5: DUAL ROTATING 9-BLADE AXIAL FANS (z ~ +0.18)
  // =========================================================
  const fansGroup = new THREE.Group();
  const leftFanPivot = buildAxialFan(fanRadius, bladeMat, fanHubMat, fanHubRingMat, geometries);
  leftFanPivot.position.set(-fanOffsetX, 0, 0.19);

  const rightFanPivot = buildAxialFan(fanRadius, bladeMat, fanHubMat, fanHubRingMat, geometries);
  rightFanPivot.position.set(fanOffsetX, 0, 0.19);
  rightFanPivot.rotation.z = 0.35; // slight phase offset for natural look

  fansGroup.add(leftFanPivot, rightFanPivot);
  root.add(fansGroup);

  // =========================================================
  // LAYER 6: REAR STAINLESS I/O BRACKET (x ~ -2.23)
  // =========================================================
  const ioBracketGroup = new THREE.Group();
  const ioPlateGeo = new THREE.BoxGeometry(0.055, cardHeight + 0.18, 0.72);
  geometries.push(ioPlateGeo);
  const ioPlate = new THREE.Mesh(ioPlateGeo, steelBracketMat);
  ioPlate.position.set(-cardLength / 2 - 0.03, -0.04, -0.05);
  ioPlate.castShadow = true;
  ioBracketGroup.add(ioPlate);

  // Mounting flange lip on top
  const flangeGeo = new THREE.BoxGeometry(0.28, 0.05, 0.72);
  geometries.push(flangeGeo);
  const flange = new THREE.Mesh(flangeGeo, steelBracketMat);
  flange.position.set(-cardLength / 2 - 0.16, cardHeight / 2 + 0.05, -0.05);
  ioBracketGroup.add(flange);

  // DisplayPort, HDMI, and DVI-D port bezels on rear face
  const dpGeo = new THREE.BoxGeometry(0.06, 0.32, 0.14);
  const dviGeo = new THREE.BoxGeometry(0.06, 0.56, 0.22);
  geometries.push(dpGeo, dviGeo);

  const dpPort = new THREE.Mesh(dpGeo, portDarkMat);
  dpPort.position.set(-cardLength / 2 - 0.045, 0.56, -0.2);
  const hdmiPort = new THREE.Mesh(dpGeo, portDarkMat);
  hdmiPort.position.set(-cardLength / 2 - 0.045, 0.14, -0.2);
  const dviPort = new THREE.Mesh(dviGeo, portDarkMat);
  dviPort.position.set(-cardLength / 2 - 0.045, -0.46, -0.18);
  ioBracketGroup.add(dpPort, hdmiPort, dviPort);

  root.add(ioBracketGroup);

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  };

  return {
    root,
    layers: {
      backplate: backplateGroup,
      pcb: pcbGroup,
      heatsink: heatsinkGroup,
      shroud: shroudGroup,
      fans: fansGroup,
      ioBracket: ioBracketGroup,
    },
    fanPivots: [leftFanPivot, rightFanPivot],
    accentBarMaterial,
    dispose,
  };
}
