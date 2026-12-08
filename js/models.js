// Original robots and buildings made from simple shapes. Forward is +Z.
// Each model's parts are merged into one mesh so large armies stay fast.
const lin = (hex) => new THREE.Color(hex).convertSRGBToLinear(); // colors are authored in sRGB

const Models = (() => {
  const TEAM = [0x2f7fd8, 0xcf432d], STEEL = 0x8b979f, DARK = 0x2c343a, ROCK = 0x6b6a63, LIGHT = 0xffe9a0, GLASS = 0x7fd8ff, YELLOW = 0xe8b53a;
  const shade = (hex, f) => new THREE.Color(hex).multiplyScalar(f).getHex();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58, metalness: 0.4 });
  const boxGeo = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 12).toNonIndexed();
  const coneGeo = new THREE.CylinderGeometry(0, 0.5, 1, 8).toNonIndexed();
  const dummy = new THREE.Object3D(), color = new THREE.Color();

  // part: [shape, color, sx, sy, sz, x, y, z, rotX, rotZ]
  function merge(parts) {
    const pos = [], nor = [], col = [];
    parts.forEach(([shape, hex, sx, sy, sz, x, y, z, rx = 0, rz = 0], i) => {
      dummy.position.set(x, y, z); dummy.scale.set(sx, sy, sz); dummy.rotation.set(rx, 0, rz); dummy.updateMatrix();
      const g = (shape === 'cyl' ? cylGeo : shape === 'cone' ? coneGeo : boxGeo).clone().applyMatrix4(dummy.matrix);
      pos.push(...g.attributes.position.array);
      nor.push(...g.attributes.normal.array);
      // A little variation from part to part keeps flat paint from looking like plastic.
      color.setHex(hex).offsetHSL(0, 0, ((i * 7) % 5 - 2) * 0.006).convertSRGBToLinear();
      for (let k = 0; k < g.attributes.position.count; k++) col.push(color.r, color.g, color.b);
    });
    return fromArrays(pos, nor, col);
  }
  function fromArrays(pos, nor, col) {
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  }
  const cache = {};
  function mesh(key, parts) {
    if (!cache[key]) cache[key] = merge(parts());
    const m = new THREE.Mesh(cache[key], material);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }
  const B = 'box', C = 'cyl', K = 'cone', Q = Math.PI / 2;
  const wheel = (x, z, r = 1.05) => [C, 0x1f252a, r, 1.5, r, x, 0.62, z, 0, Q];

  const bot = (t) => mesh('bot' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7), Tl = shade(T, 1.15);
    return [
      [B, DARK, 0.6, 0.25, 0.95, -0.55, 0.12, 0.1], [B, DARK, 0.6, 0.25, 0.95, 0.55, 0.12, 0.1],
      [B, STEEL, 0.32, 0.85, 0.4, -0.55, 0.6, 0], [B, STEEL, 0.32, 0.85, 0.4, 0.55, 0.6, 0],
      [B, Td, 0.42, 0.3, 0.5, -0.55, 0.95, 0.12], [B, Td, 0.42, 0.3, 0.5, 0.55, 0.95, 0.12],
      [B, DARK, 1.35, 0.35, 0.95, 0, 1.12, 0],
      [B, T, 1.7, 0.9, 1.2, 0, 1.72, 0], [B, Tl, 1.2, 0.45, 0.12, 0, 1.85, 0.62], [B, DARK, 1, 0.7, 0.5, 0, 1.75, -0.85],
      [B, DARK, 0.75, 0.45, 0.7, 0, 2.38, 0.1], [B, GLASS, 0.5, 0.12, 0.06, 0, 2.4, 0.46], [C, STEEL, 0.06, 0.8, 0.06, 0.3, 2.9, -0.1],
      [B, T, 0.5, 0.5, 0.7, -1, 2, 0], [B, T, 0.5, 0.5, 0.7, 1, 2, 0],
      [C, DARK, 0.3, 1.4, 0.3, 0.9, 1.55, 0.7, Q], [C, DARK, 0.3, 1.4, 0.3, -0.9, 1.55, 0.7, Q],
    ];
  });
  const rocket = (t) => mesh('rocket' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7);
    return [
      [B, DARK, 0.55, 0.25, 0.9, -0.5, 0.12, 0.1], [B, DARK, 0.55, 0.25, 0.9, 0.5, 0.12, 0.1],
      [B, STEEL, 0.35, 1.1, 0.5, -0.45, 0.6, 0], [B, STEEL, 0.35, 1.1, 0.5, 0.45, 0.6, 0], [B, Td, 1.2, 0.35, 0.9, 0, 1.3, 0],
      [B, T, 1.2, 1, 1, 0, 1.85, 0], [B, DARK, 0.6, 0.4, 0.6, 0, 2.55, 0.1], [B, GLASS, 0.4, 0.1, 0.06, 0, 2.55, 0.42],
      [B, DARK, 0.85, 0.85, 1.9, -0.75, 2.5, -0.1], [B, DARK, 0.85, 0.85, 1.9, 0.75, 2.5, -0.1],
      [C, STEEL, 0.25, 0.3, 0.25, -0.95, 2.5, 0.95, Q], [C, STEEL, 0.25, 0.3, 0.25, -0.55, 2.5, 0.95, Q],
      [C, STEEL, 0.25, 0.3, 0.25, 0.95, 2.5, 0.95, Q], [C, STEEL, 0.25, 0.3, 0.25, 0.55, 2.5, 0.95, Q],
      [K, 0xdadfe2, 0.22, 0.5, 0.22, -0.95, 2.5, 1.15, Q], [K, 0xdadfe2, 0.22, 0.5, 0.22, 0.95, 2.5, 1.15, Q],
    ];
  });
  const tank = (t) => mesh('tank' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.72), Tl = shade(T, 1.12);
    const parts = [
      [B, DARK, 1.4, 1.1, 6.6, -2.2, 0.7, 0], [B, DARK, 1.4, 1.1, 6.6, 2.2, 0.7, 0],
      [B, Td, 1.5, 0.2, 6.2, -2.2, 1.35, 0], [B, Td, 1.5, 0.2, 6.2, 2.2, 1.35, 0],
      [B, T, 3.4, 0.9, 5.8, 0, 1.55, 0], [B, Tl, 3.1, 0.5, 1.6, 0, 2.0, 2.75, -0.55], [B, DARK, 2.6, 0.3, 1.8, 0, 2.2, -1.9],
      [B, Tl, 2.5, 1, 2.9, 0, 2.7, -0.2], [B, DARK, 1.3, 0.8, 0.6, 0, 2.7, 1.3],
      [C, STEEL, 0.5, 4.4, 0.5, 0, 2.75, 3.4, Q], [C, DARK, 0.78, 0.55, 0.78, 0, 2.75, 5.5, Q],
      [C, DARK, 0.9, 0.4, 0.9, 0.6, 3.3, -0.7], [C, STEEL, 0.05, 2.4, 0.05, -0.95, 3.9, -1.3], [B, LIGHT, 0.3, 0.1, 0.25, -0.9, 3.3, 0.6],
    ];
    for (const z of [-2.6, -1.3, 0, 1.3, 2.6]) parts.push(wheel(-2.2, z), wheel(2.2, z));
    return parts;
  });
  const gunship = (t) => mesh('gunship' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7);
    return [
      [B, T, 1.3, 0.85, 2.8, 0, 0, 0], [B, Td, 1.1, 0.3, 2.2, 0, -0.5, -0.1], [K, STEEL, 0.9, 1.5, 0.9, 0, -0.05, 2.1, Q],
      [B, GLASS, 0.9, 0.4, 0.8, 0, 0.35, 0.9], [B, STEEL, 4.8, 0.18, 0.95, 0, 0.12, -0.2],
      [C, DARK, 1.6, 0.4, 1.6, -2.5, 0.2, -0.2], [C, DARK, 1.6, 0.4, 1.6, 2.5, 0.2, -0.2], [C, 0x131719, 1.2, 0.45, 1.2, -2.5, 0.2, -0.2], [C, 0x131719, 1.2, 0.45, 1.2, 2.5, 0.2, -0.2],
      [C, DARK, 0.25, 1.4, 0.25, -1.5, -0.3, 0.4, Q], [C, DARK, 0.25, 1.4, 0.25, 1.5, -0.3, 0.4, Q],
      [B, T, 0.2, 1, 0.9, 0, 0.75, -1.45], [B, STEEL, 1.6, 0.1, 0.6, 0, 0.3, -1.6],
    ];
  });
  const artillery = (t) => mesh('artillery' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.72);
    const parts = [
      [B, DARK, 1.1, 1, 4.8, -1.8, 0.55, 0], [B, DARK, 1.1, 1, 4.8, 1.8, 0.55, 0], [B, T, 2.7, 0.9, 4.2, 0, 1.35, 0.1],
      [B, Td, 2.2, 0.8, 1.6, 0, 2.2, -1.1], [B, STEEL, 1.5, 0.9, 1.4, 0, 2.6, 0.5], [B, DARK, 1.8, 0.7, 0.9, 0, 2.35, -2.3],
      [C, DARK, 1.1, 0.9, 1.1, 0, 2.8, 0.6], [C, STEEL, 0.75, 6.2, 0.75, 0, 4.1, 1.5, 1.0], [C, DARK, 1, 1.4, 1, 0, 3.35, 0.7, 1.0],
      [C, DARK, 0.95, 0.5, 0.95, 0, 6.35, 3.6, 1.0], [B, YELLOW, 0.8, 0.7, 0.8, 1.3, 1.95, -1.6],
    ];
    for (const z of [-1.6, 0, 1.6]) parts.push(wheel(-1.85, z, 0.95), wheel(1.85, z, 0.95));
    return parts;
  });
  const commander = (t) => mesh('commander' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7), Tl = shade(T, 1.15);
    return [
      [B, DARK, 1.5, 3.4, 1.7, -1.5, 1.8, 0], [B, DARK, 1.5, 3.4, 1.7, 1.5, 1.8, 0], [B, Td, 1.8, 0.9, 1.6, -1.5, 2.9, 0.2], [B, Td, 1.8, 0.9, 1.6, 1.5, 2.9, 0.2],
      [B, T, 2.2, 0.7, 2.8, -1.5, 0.35, 0.3], [B, T, 2.2, 0.7, 2.8, 1.5, 0.35, 0.3], [B, DARK, 3.6, 1, 2.2, 0, 3.9, 0],
      [B, T, 5, 3.2, 3.2, 0, 5.6, 0], [B, Tl, 3.6, 1.2, 0.2, 0, 6.2, 1.65], [B, DARK, 2.6, 2.2, 1.2, 0, 5.7, -2.1],
      [C, GLASS, 1.2, 2.4, 1.2, 0, 6.6, -2.2], [B, STEEL, 2.1, 1.6, 2.1, 0, 7.9, 0], [B, LIGHT, 1.5, 0.4, 0.2, 0, 8, 1.1],
      [B, Td, 1.3, 1.5, 1.8, -3.4, 6.4, 0], [B, Td, 1.3, 1.5, 1.8, 3.4, 6.4, 0],
      [B, STEEL, 1.4, 1.4, 3.6, -3.4, 5.0, 1.0], [C, DARK, 1.1, 2.4, 1.1, 3.4, 5.0, 2.4, Q], [C, LIGHT, 0.9, 0.5, 0.9, 3.4, 5.0, 3.7, Q],
      [C, STEEL, 0.1, 3, 0.1, -1.2, 9.6, -0.8],
    ];
  });
  const builder = (t) => mesh('builder' + t, () => {
    const T = TEAM[t];
    const parts = [
      [B, DARK, 0.75, 0.8, 2.5, -1, 0.4, 0], [B, DARK, 0.75, 0.8, 2.5, 1, 0.4, 0], [B, YELLOW, 1.6, 0.9, 2.1, 0, 1.15, 0],
      [B, T, 1.1, 0.8, 0.95, 0, 2, -0.4], [B, GLASS, 0.8, 0.3, 0.05, 0, 2.05, 0.1], [B, YELLOW, 0.3, 0.3, 2.3, 0.5, 2.3, 0.7, -0.4],
      [B, DARK, 0.35, 0.35, 0.5, 0.5, 2.75, 1.65], [B, LIGHT, 0.45, 0.45, 0.25, 0.5, 2.75, 2], [B, STEEL, 0.9, 0.35, 0.6, -0.3, 1.75, -0.9],
    ];
    for (const z of [-0.8, 0.8]) parts.push(wheel(-1, z, 0.8), wheel(1, z, 0.8));
    return parts;
  });
  const reclaimer = (t) => mesh('reclaimer' + t, () => {
    const T = TEAM[t];
    const parts = [
      [B, DARK, 0.75, 0.8, 2.5, -1, 0.4, 0], [B, DARK, 0.75, 0.8, 2.5, 1, 0.4, 0], [B, T, 1.6, 0.9, 2.1, 0, 1.15, 0],
      [C, 0x3fae6a, 1.5, 1.4, 1.5, 0, 2.2, -0.4], [B, GLASS, 0.8, 0.3, 0.05, 0, 1.9, 0.62], [C, DARK, 0.8, 1.7, 0.8, 0, 1.45, 1.5, Q],
      [C, 0x5ee08a, 1.3, 0.3, 1.3, 0, 1.45, 2.4, Q], [C, STEEL, 0.4, 0.3, 0.4, 0, 3.0, -0.4],
    ];
    for (const z of [-0.8, 0.8]) parts.push(wheel(-1, z, 0.8), wheel(1, z, 0.8));
    return parts;
  });

  const medic = (t) => mesh('medic' + t, () => {
    const T = TEAM[t], MINT = 0x7dffa8, WHITE = 0xe9eef0;
    const parts = [
      [B, DARK, 0.75, 0.8, 2.5, -1, 0.4, 0], [B, DARK, 0.75, 0.8, 2.5, 1, 0.4, 0], [B, WHITE, 1.7, 0.9, 2.2, 0, 1.15, 0], [B, T, 1.72, 0.22, 2.22, 0, 0.95, 0],
      [B, WHITE, 1.2, 0.9, 1.1, 0, 2.0, -0.3], [B, GLASS, 0.9, 0.3, 0.05, 0, 2.05, 0.28],
      [C, STEEL, 0.1, 1.4, 0.1, 0, 3.0, -0.3], [B, MINT, 1.6, 0.42, 0.42, 0, 3.9, -0.3], [B, MINT, 0.42, 1.6, 0.42, 0, 3.9, -0.3],
      [C, DARK, 0.6, 1.2, 0.6, 0, 1.5, 1.4, Q], [C, MINT, 1.0, 0.3, 1.0, 0, 1.5, 2.2, Q],
    ];
    for (const z of [-0.8, 0.8]) parts.push(wheel(-1, z, 0.8), wheel(1, z, 0.8));
    return parts;
  });
  const factory = (t) => mesh('factory' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.72), Tl = shade(T, 1.12);
    const parts = [
      [B, 0x666d70, 13.5, 0.7, 12.5, 0, 0.35, 0], [B, 0x7b8386, 12, 0.2, 11, 0, 0.8, 0.2],
      [B, T, 3, 6, 10, -4.5, 3.8, 0], [B, T, 3, 6, 10, 4.5, 3.8, 0], [B, Tl, 3.2, 0.5, 10.2, -4.5, 6.8, 0], [B, Tl, 3.2, 0.5, 10.2, 4.5, 6.8, 0],
      [B, DARK, 12.4, 1.6, 4.5, 0, 7.6, -2.8], [B, Td, 12, 0.5, 11, 0, 8.6, -0.5], [B, DARK, 6.2, 5, 1, 0, 3.3, -4.7],
      [B, 0x151a1d, 5.6, 4.4, 0.4, 0, 3.0, -5.15], [B, LIGHT, 5, 0.3, 0.3, 0, 6.2, -5.2],
      [B, YELLOW, 6.2, 0.35, 0.8, 0, 0.95, -5.6], [B, 0x1b1f22, 0.9, 0.36, 0.82, -2.3, 0.95, -5.6], [B, 0x1b1f22, 0.9, 0.36, 0.82, 0.5, 0.95, -5.6], [B, 0x1b1f22, 0.9, 0.36, 0.82, 2.6, 0.95, -5.6],
      [C, STEEL, 1.5, 5.5, 1.5, -4.4, 11.3, -3.4], [C, STEEL, 1.5, 5.5, 1.5, 4.4, 11.3, -3.4], [C, 0xc9ccce, 1.55, 0.7, 1.55, -4.4, 12.4, -3.4], [C, 0xb64a3a, 1.55, 0.7, 1.55, -4.4, 11.4, -3.4],
      [C, 0xc9ccce, 1.55, 0.7, 1.55, 4.4, 12.4, -3.4], [C, 0xb64a3a, 1.55, 0.7, 1.55, 4.4, 11.4, -3.4],
      [B, STEEL, 1.4, 0.7, 1.4, 1.5, 9.2, 2], [B, STEEL, 1.4, 0.7, 1.4, -1.5, 9.2, 3.2], [B, STEEL, 0.35, 1.2, 8.5, 0, 9.4, 0.5],
    ];
    for (const z of [-3.5, -1.2, 1.1, 3.4]) parts.push([B, 0x1d2327, 12.1, 0.2, 0.25, 0, 8.95, z]);
    return parts;
  });
  const mex = (t) => mesh('mex' + t, () => {
    const T = TEAM[t], Tl = shade(T, 1.15);
    return [
      [C, 0x666d70, 5, 0.7, 5, 0, 0.35, 0], [C, STEEL, 3.4, 0.5, 3.4, 0, 0.9, 0], [C, DARK, 2, 3.4, 2, 0, 2.7, 0], [C, Tl, 2.5, 0.7, 2.5, 0, 3.6, 0],
      [C, STEEL, 0.5, 1.8, 0.5, 0, 5.1, 0], [C, LIGHT, 0.9, 0.35, 0.9, 0, 6.1, 0],
      [B, T, 4.6, 0.9, 0.9, 0, 1.5, 0], [B, T, 0.9, 0.9, 4.6, 0, 1.5, 0], [C, DARK, 0.35, 2.2, 0.35, 1.4, 1.5, 1.4, 0.5, 0.5], [C, DARK, 0.35, 2.2, 0.35, -1.4, 1.5, -1.4, -0.5, -0.5],
    ];
  });
  const nano = (t) => mesh('nano' + t, () => {
    const T = TEAM[t];
    return [
      [C, 0x666d70, 2.6, 0.6, 2.6, 0, 0.3, 0], [C, STEEL, 1.1, 2.4, 1.1, 0, 1.7, 0], [B, T, 1.4, 1, 1.4, 0, 3.4, 0],
      [B, DARK, 0.5, 0.5, 2, 0, 3.7, 1.2], [C, 0x5ee08a, 0.55, 0.4, 0.55, 0, 3.7, 2.3, Q], [B, STEEL, 0.9, 0.9, 0.5, 0, 3.4, -0.9],
    ];
  });
  const turret = (t) => mesh('turret' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.72);
    return [
      [C, 0x666d70, 4, 0.8, 4, 0, 0.4, 0], [C, DARK, 3.4, 0.8, 3.4, 0, 1.2, 0], [C, STEEL, 1.9, 2, 1.9, 0, 2.2, 0],
      [B, T, 2.5, 1.3, 2.3, 0, 3.6, 0], [B, Td, 2.6, 0.3, 2.4, 0, 4.35, 0], [C, DARK, 0.7, 3, 0.7, 0, 3.6, 2.2, Q], [C, STEEL, 0.5, 0.8, 0.5, 0, 3.6, 3.9, Q],
      [B, GLASS, 0.9, 0.2, 0.1, 0, 3.9, 1.2],
    ];
  });
  // Nuclear silo: a blast pit with hazard-striped doors, two pylons and a warning light.
  const silo = (t) => mesh('silo' + t, () => {
    const T = TEAM[t];
    return [
      [C, 0x666d70, 7.6, 0.8, 7.6, 0, 0.4, 0], [C, DARK, 6.2, 1.6, 6.2, 0, 1.6, 0], [C, STEEL, 5.4, 0.35, 5.4, 0, 2.55, 0],
      [B, YELLOW, 2.1, 0.3, 4.3, -1.07, 2.8, 0], [B, YELLOW, 2.1, 0.3, 4.3, 1.07, 2.8, 0],
      [B, 0x1b1f22, 0.4, 0.32, 4.3, -1.6, 2.81, 0], [B, 0x1b1f22, 0.4, 0.32, 4.3, -0.4, 2.81, 0], [B, 0x1b1f22, 0.4, 0.32, 4.3, 0.8, 2.81, 0],
      [B, T, 1.5, 3, 1.5, 3.6, 1.9, 0], [B, T, 1.5, 3, 1.5, -3.6, 1.9, 0], [C, STEEL, 0.25, 3, 0.25, 3.6, 4.8, 0], [B, 0xff5040, 0.6, 0.35, 0.6, 3.6, 6.4, 0],
    ];
  });
  // ---------- Mission units ----------
  // Strider: a low body on four long spider legs, with twin guns.
  const strider = (t) => mesh('strider' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7);
    const p = [[B, T, 1.5, 0.7, 1.7, 0, 2.2, 0], [B, Td, 1.1, 0.4, 1.2, 0, 2.7, -0.1], [B, GLASS, 0.6, 0.14, 0.06, 0, 2.5, 0.86],
      [C, DARK, 0.22, 1.3, 0.22, 0.45, 2.25, 0.95, Q], [C, DARK, 0.22, 1.3, 0.22, -0.45, 2.25, 0.95, Q]];
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      p.push([B, STEEL, 0.22, 0.22, 1.6, sx * 1.2, 2.35, sz * 0.8, sz * 0.5, -sx * 0.5]);
      p.push([B, DARK, 0.2, 2.3, 0.2, sx * 1.9, 1.15, sz * 1.25, sz * 0.25, -sx * 0.18]);
    }
    return p;
  });
  // Flak: a squat walker carrying a twin-barrel gun pointed at the sky.
  const flak = (t) => mesh('flak' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7);
    return [
      [B, DARK, 0.6, 0.3, 1.1, -0.65, 0.15, 0.1], [B, DARK, 0.6, 0.3, 1.1, 0.65, 0.15, 0.1], [B, STEEL, 0.4, 1, 0.5, -0.65, 0.7, 0], [B, STEEL, 0.4, 1, 0.5, 0.65, 0.7, 0],
      [B, T, 1.9, 0.9, 1.6, 0, 1.6, 0], [B, YELLOW, 1.92, 0.18, 1.62, 0, 1.25, 0], [C, Td, 1.3, 0.6, 1.3, 0, 2.3, 0],
      [C, DARK, 0.3, 2.2, 0.3, 0.32, 3, 0.8, 0.9], [C, DARK, 0.3, 2.2, 0.3, -0.32, 3, 0.8, 0.9], [B, GLASS, 0.5, 0.15, 0.1, 0, 2.4, 0.66],
    ];
  });
  // Hover tank: a flat wedge on a skirt, with a fan glow underneath and a stubby cannon.
  const hover = (t) => mesh('hover' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7), Tl = shade(T, 1.15);
    return [
      [B, 0x1f252a, 4, 0.6, 4.6, 0, 0.5, 0], [B, 0x7fd8ff, 3.4, 0.1, 4, 0, 0.18, 0], [B, T, 3.6, 0.8, 4, 0, 1.15, -0.1], [B, Tl, 3.2, 0.4, 1.2, 0, 1.4, 1.9, -0.4],
      [B, Td, 2, 0.8, 1.9, 0, 1.9, -0.4], [C, STEEL, 0.4, 3, 0.4, 0, 2, 1.8, Q], [B, GLASS, 1, 0.2, 0.1, 0, 2, 0.56], [C, DARK, 1.1, 0.5, 1.1, -1.3, 1.6, -1.8], [C, DARK, 1.1, 0.5, 1.1, 1.3, 1.6, -1.8],
    ];
  });
  // Juggernaut: a giant armoured walker with a beam cannon on each arm.
  const juggernaut = (t) => mesh('juggernaut' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.65), Tl = shade(T, 1.15);
    return [
      [B, DARK, 2.4, 6, 3, -2.6, 3, 0], [B, DARK, 2.4, 6, 3, 2.6, 3, 0], [B, T, 3.2, 1.2, 4.4, -2.6, 0.6, 0.6], [B, T, 3.2, 1.2, 4.4, 2.6, 0.6, 0.6],
      [B, Td, 2.8, 1.6, 2.6, -2.6, 5, 0.3], [B, Td, 2.8, 1.6, 2.6, 2.6, 5, 0.3], [B, DARK, 6, 1.4, 4, 0, 6.6, 0],
      [B, T, 8, 4.6, 5.6, 0, 9.4, 0], [B, Tl, 6, 1.4, 0.3, 0, 10.4, 2.85], [B, DARK, 4.4, 3.2, 2, 0, 9.4, -3.4], [B, LIGHT, 3, 0.6, 0.3, 0, 11.2, 2.9],
      [B, STEEL, 3, 2, 3, 0, 12.6, 0.4], [B, 0xff5040, 2, 0.4, 0.3, 0, 12.7, 1.95],
      [B, Td, 2.4, 2.4, 3, -5.2, 10, 0], [B, Td, 2.4, 2.4, 3, 5.2, 10, 0], [C, DARK, 1.3, 4.2, 1.3, -5.2, 9, 3, Q], [C, DARK, 1.3, 4.2, 1.3, 5.2, 9, 3, Q],
      [C, 0xff6a40, 1, 0.5, 1, -5.2, 9, 5.2, Q], [C, 0xff6a40, 1, 0.5, 1, 5.2, 9, 5.2, Q], [C, STEEL, 0.15, 4, 0.15, 2, 14, -1.5],
    ];
  });
  const bunker = (t) => mesh('bunker' + t, () => {
    const T = TEAM[t];
    return [
      [C, 0x5d6366, 5.6, 1.2, 5.6, 0, 0.6, 0], [C, 0x6f7578, 4.6, 1.8, 4.6, 0, 1.9, 0], [B, T, 3, 1.2, 2.8, 0, 3.2, 0], [B, DARK, 3.2, 0.3, 3, 0, 3.9, 0],
      [C, DARK, 0.8, 3.2, 0.8, -0.5, 3, 2.4, Q], [C, DARK, 0.8, 3.2, 0.8, 0.5, 3, 2.4, Q], [B, GLASS, 1.2, 0.18, 0.1, 0, 3.4, 1.42],
    ];
  });
  const wall = (t) => mesh('wall' + t, () => {
    const T = TEAM[t];
    return [[B, 0x8a8f8f, 5.4, 4.2, 3, 0, 2.1, 0], [B, 0x6d7272, 5.5, 0.6, 3.3, 0, 0.3, 0], [B, T, 5.45, 0.5, 3.05, 0, 3.6, 0],
      [B, 0x9a9f9f, 1.2, 0.8, 3, -1.9, 4.6, 0], [B, 0x9a9f9f, 1.2, 0.8, 3, 1.9, 4.6, 0], [B, DARK, 0.8, 1.2, 0.1, 0, 2, 1.52]];
  });
  // Shield generator: a pylon ring around a glowing core. The dome itself is drawn by the game.
  const shield = (t) => mesh('shield' + t, () => {
    const T = TEAM[t];
    const p = [[C, 0x666d70, 8, 0.8, 8, 0, 0.4, 0], [C, DARK, 4.4, 2.2, 4.4, 0, 1.9, 0], [C, 0x9fe8ff, 2.4, 5, 2.4, 0, 5, 0], [C, STEEL, 3, 0.5, 3, 0, 7.6, 0], [C, T, 3.4, 0.8, 3.4, 0, 3.2, 0]];
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.4; p.push([B, STEEL, 0.7, 7, 0.7, Math.cos(a) * 3.2, 3.5, Math.sin(a) * 3.2], [B, 0x9fe8ff, 0.8, 0.6, 0.8, Math.cos(a) * 3.2, 7.2, Math.sin(a) * 3.2]); }
    return p;
  });
  // Long-range cannon: a huge barrel on a turntable.
  const cannon = (t) => mesh('cannon' + t, () => {
    const T = TEAM[t], Td = shade(T, 0.7);
    return [
      [C, 0x666d70, 8.4, 1, 8.4, 0, 0.5, 0], [C, DARK, 6.4, 2, 6.4, 0, 2, 0], [B, T, 4.6, 4, 5.4, 0, 5, -0.6], [B, Td, 4.8, 0.6, 5.6, 0, 7.2, -0.6],
      [C, STEEL, 1.4, 11, 1.4, 0, 8.2, 4.2, 1.15], [C, DARK, 1.9, 1.8, 1.9, 0, 6.4, 1.5, 1.15], [C, DARK, 1.8, 1.2, 1.8, 0, 10.4, 9, 1.15], [B, YELLOW, 1.4, 1, 1.4, 2.6, 4, -2.8],
    ];
  });
  const bridge = (len, width) => mesh('bridge' + len + '_' + width, () => [
    [B, 0x4b4744, width, 0.7, len, 0, 0.35, 0], [B, 0x2e2b29, 0.6, 1.4, len, -width / 2 + 0.3, 1, 0], [B, 0x2e2b29, 0.6, 1.4, len, width / 2 - 0.3, 1, 0],
    [B, 0x5a5550, width + 1.6, 1.2, 2, 0, 0.3, -len / 2], [B, 0x5a5550, width + 1.6, 1.2, 2, 0, 0.3, len / 2],
  ]);

  const walker = () => mesh('walker', () => {
    const p = [[B, TEAM[1], 18, 11, 11, 0, 21.5, 0], [B, DARK, 7, 5, 6, 0, 29.5, 1], [B, LIGHT, 4, 1, 0.4, 0, 30, 4.1]];
    for (const s of [-1, 1]) {
      p.push([B, DARK, 4, 16, 5, s * 7, 8, 0], [B, TEAM[1], 7, 2, 9, s * 7, 1, 1], [B, STEEL, 5, 5, 14, s * 12, 22, 3]);
    }
    return p;
  });

  // ---------- Terrain ----------
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 });
  const waterMat = new THREE.MeshStandardMaterial({ color: lin(0x2d7c94), roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.9 });
  const lavaMat = new THREE.MeshStandardMaterial({ color: lin(0x3a0a00), emissive: lin(0xff5a10), emissiveIntensity: 1.6, roughness: 0.7 });
  const iceMat = new THREE.MeshStandardMaterial({ color: lin(0xbfe3f2), roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.92 });
  const crustMat = new THREE.MeshStandardMaterial({ color: lin(0x1c1715), roughness: 1 });
  const snowMat = new THREE.MeshStandardMaterial({ color: lin(0xdfe8ee), roughness: 0.9 });
  // The look of rocks and trees changes with the mission: grassland, volcanic or snow.
  let theme = 'meadow';
  const ROCK_LOOK = { meadow: [ROCK, 0x56683d], volcanic: [0x3a3532, 0x5a2a1a], snow: [0x7a7f85, 0xf2f6f8] };
  const mudMat = new THREE.MeshStandardMaterial({ color: lin(0x6b5f48), roughness: 1 });
  const poolGeo = new THREE.CircleGeometry(1, 32);
  // A rough boulder: a subdivided solid pushed around, flat shaded, darker low down and mossy on top.
  function boulder(radius, tall, seed) {
    const g = new THREE.IcosahedronGeometry(radius, 1), p = g.attributes.position, col = [];
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const s = 1 + 0.26 * Math.sin(x * 3.1 + seed) * Math.cos(z * 2.7 + seed * 1.3) + 0.14 * Math.sin(y * 4.3 + seed * 0.7);
      p.setXYZ(i, x * s, y * s * tall, z * s);
      const h = Math.max(-1, Math.min(1, y / radius));
      const [base, top] = ROCK_LOOK[theme];
      c.setHex(base).multiplyScalar(0.5 + 0.35 * (h + 1) * 0.5);
      if (h > 0.45) c.lerp(new THREE.Color(top), (theme === 'snow' ? 1.6 : 0.35) * (h - 0.4));
      c.convertSRGBToLinear();
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const rockCache = {};
  function chunk(radius, tall, seed) {
    const key = theme + radius + '_' + tall + '_' + seed;
    if (!rockCache[key]) rockCache[key] = boulder(radius, tall, seed);
    const m = new THREE.Mesh(rockCache[key], stone);
    m.position.y = radius * 0.5 * tall;
    m.rotation.y = seed * 2.3;
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  // Snowy pines in the snow, burnt stumps in the volcanic canyon.
  const tree = (v) => theme === 'volcanic' ? mesh('deadtree' + v, () => [
    [C, 0x2a2420, 0.7, 4.5 + v, 0.7, 0, 2.2 + v / 2, 0], [C, 0x2a2420, 0.25, 2.2, 0.25, 0.6, 3.6, 0, 0, -0.8], [C, 0x2a2420, 0.2, 1.8, 0.2, -0.5, 4.2, 0.2, 0.3, 0.9],
    [C, 0xff6a20, 0.75, 0.15, 0.75, 0, 0.1, 0],
  ]) : mesh(theme + 'tree' + v, () => {
    const g = theme === 'snow' ? [[0x2c4a3a, 0xe8eef2, 0xf4f8fa], [0x2a4636, 0xdfe8ec, 0xf4f8fa], [0x31503f, 0xe4ecf0, 0xffffff]][v]
      : [[0x2b5a34, 0x336b3c, 0x3b7a45], [0x2f5d30, 0x3a6d37, 0x4a8040], [0x254f3a, 0x2e6046, 0x38714f]][v];
    return [
      [C, 0x5a4632, 0.7, 2.6, 0.7, 0, 1.3, 0], [K, g[0], 3.4, 2.8, 3.4, 0, 3.1, 0], [K, g[1], 2.7, 2.3, 2.7, 0, 4.7, 0], [K, g[2], 1.8, 1.9, 1.8, 0, 6.0, 0],
    ];
  });
  const ruin = () => mesh('ruin', () => [
    [B, 0x8d928f, 3.8, 3.2, 1.4, 0, 1.6, 0], [B, 0x777d7b, 1.4, 1.9, 1.5, -1.2, 4.1, 0], [B, 0x696f6d, 0.9, 1, 1.5, 1.3, 3.7, 0],
    [B, DARK, 1.1, 1.5, 1.55, 0.3, 1.2, 0], [B, 0x7d8381, 1.2, 0.6, 1, 2.6, 0.3, 1.1], [B, 0x6a706e, 0.9, 0.5, 0.9, -2.5, 0.25, 1.2],
    [C, 0x6a4a32, 0.08, 1.6, 0.08, -1.6, 4.6, 0], [C, 0x6a4a32, 0.08, 1.2, 0.08, -0.9, 4.4, 0.1],
  ]);
  function terrain(o) {
    if (o.kind === 'lava' || o.kind === 'ice') {
      const g = new THREE.Group();
      const rim = new THREE.Mesh(poolGeo, o.kind === 'lava' ? crustMat : snowMat);
      rim.rotation.x = -Q; rim.scale.setScalar(o.r + 1.8); rim.position.y = 0.04;
      const pool = new THREE.Mesh(poolGeo, o.kind === 'lava' ? lavaMat : iceMat);
      pool.rotation.x = -Q; pool.scale.setScalar(o.r + 0.4); pool.position.y = 0.1;
      pool.receiveShadow = true;
      g.add(rim, pool);
      return g;
    }
    if (o.kind === 'water') {
      const g = new THREE.Group();
      const mud = new THREE.Mesh(poolGeo, mudMat);
      mud.rotation.x = -Q; mud.scale.setScalar(o.r + 1.8); mud.position.y = 0.04;
      const pool = new THREE.Mesh(poolGeo, waterMat);
      pool.rotation.x = -Q; pool.scale.setScalar(o.r + 0.4); pool.position.y = 0.1;
      pool.receiveShadow = true;
      g.add(mud, pool);
      return g;
    }
    if (o.kind === 'tree') return tree(Math.abs(Math.floor(o.x * 7 + o.z * 3)) % 3);
    if (o.kind === 'ruin') return ruin();
    return chunk(o.r, o.kind === 'ridge' ? 1.9 : 1, o.x * 0.13 + o.z * 0.07);
  }

  return { bot, rocket, tank, gunship, artillery, commander, builder, reclaimer, medic, factory, mex, nano, silo, turret, walker, terrain, fromArrays,
    strider, flak, hover, juggernaut, bunker, wall, shield, cannon, bridge, lavaMat, setTheme(t) { theme = t; } };
})();
