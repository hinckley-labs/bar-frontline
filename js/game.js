// Draws the battle in sim.js and feeds it the player's controls.
(() => {
  const root = document.getElementById('game');
  const $ = (id) => document.getElementById(id);
  function fail(msg) { $('how').textContent = msg; $('play').hidden = true; }
  if (!window.THREE) return fail('The 3D library did not load. Check your connection and reload.');

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { return fail('This browser cannot show 3D graphics (WebGL is unavailable).'); }
  const phone = Input.touch;
  // Graphics quality. High: shadows, light flashes, clouds, full particles. Low: for phones and older laptops.
  let quality = phone ? 'low' : 'high', fx = 1;
  try { const q = localStorage.getItem('quality'); if (q === 'high' || q === 'low') quality = q; } catch (e) { /* storage blocked */ }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, phone ? 1.5 : 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.shadowMap.enabled = !phone;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  root.prepend(renderer.domElement);

  const scene = new THREE.Scene();
  const HAZE = lin(0xaebfca);
  scene.background = HAZE;
  scene.fog = new THREE.Fog(HAZE, 120, 430);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.5, 1000);
  const SUN_DIR = new THREE.Vector3(0.62, 0.5, 0.32).normalize();
  const TAU = Math.PI * 2, clamp01 = (v) => Math.max(0, Math.min(1, v));

  // Lighting: a low warm sun with soft shadows, blue sky fill, and reflections taken from the sky itself.
  scene.add(new THREE.HemisphereLight(lin(0xdbe8f5), lin(0x6d5f4a), 0.55));
  const sun = new THREE.DirectionalLight(lin(0xffe6c0), 2.6);
  sun.castShadow = !phone;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.5;
  Object.assign(sun.shadow.camera, { left: -62, right: 62, top: 62, bottom: -62, far: 220 });
  scene.add(sun, sun.target);

  // ---------- Sky ----------
  function skyDome() {
    const g = new THREE.SphereGeometry(800, 32, 20), p = g.attributes.position, col = [];
    const zenith = lin(0x3d77bb), mid = lin(0x8fb4d4), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / 800;
      if (h <= 0) c.copy(HAZE);
      else { const t = Math.pow(h, 0.5); c.copy(HAZE).lerp(mid, clamp01(t * 1.6)).lerp(zenith, clamp01(t * 1.3 - 0.4)); }
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    m.renderOrder = -2;
    return m;
  }
  function glowTexture(inner, outer) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, inner); grad.addColorStop(0.18, outer); grad.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.encoding = THREE.sRGBEncoding;
    return t;
  }
  const skyGroup = new THREE.Group(); // follows the camera so the sky never gets closer
  skyGroup.add(skyDome());
  const sunGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture('rgba(255,250,235,1)', 'rgba(255,225,170,.55)'),
    blending: THREE.AdditiveBlending, fog: false, depthWrite: false, transparent: true }));
  sunGlow.scale.setScalar(420);
  sunGlow.position.copy(SUN_DIR).multiplyScalar(700);
  skyGroup.add(sunGlow);
  scene.add(skyGroup);

  const clouds = [];
  {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 46; i++) {
      const x = 40 + Math.random() * 176, y = 40 + Math.random() * 48, r = 14 + Math.random() * 30;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    const mat = new THREE.MeshBasicMaterial({ map: tex, color: lin(0xfff4e6).multiplyScalar(1.3), transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    for (let i = 0; i < 12; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(260, 130), mat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = Math.random() * TAU;
      m.position.set((Math.random() - 0.5) * 1000, 260 + Math.random() * 90, (Math.random() - 0.5) * 1100);
      m.renderOrder = -1;
      scene.add(m);
      clouds.push(m);
    }
  }

  // Reflections for the metal parts come from a copy of the sky with a bright sun in it.
  {
    const envScene = new THREE.Scene();
    envScene.add(skyDome());
    const ball = new THREE.Mesh(new THREE.SphereGeometry(70, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8, 6.5) }));
    ball.position.copy(SUN_DIR).multiplyScalar(600);
    envScene.add(ball);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.03).texture;
    pm.dispose();
  }

  // ---------- Ground ----------
  const BOUNDS = Sim.BOUNDS;
  const hash = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    return hash(xi, zi) * (1 - u) * (1 - v) + hash(xi + 1, zi) * u * (1 - v) + hash(xi, zi + 1) * (1 - u) * v + hash(xi + 1, zi + 1) * u * v;
  }
  const fbm = (x, z) => vnoise(x, z) * 0.5 + vnoise(x * 2.1, z * 2.1) * 0.3 + vnoise(x * 4.3, z * 4.3) * 0.2;

  function detailTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    const img = g.createImageData(256, 256);
    for (let i = 0; i < 256 * 256; i++) {
      const v = 205 + Math.random() * 50;
      img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v * 0.97; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let i = 0; i < 900; i++) { // grass blades and pebbles
      g.fillStyle = Math.random() < 0.5 ? 'rgba(40,50,25,.22)' : 'rgba(255,250,220,.18)';
      g.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 3);
    }
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(75, 100);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  {
    const geo = new THREE.PlaneGeometry(600, 800, 150, 200);
    geo.rotateX(-Math.PI / 2);
    const gp = geo.attributes.position, col = [], c = new THREE.Color(), o = new THREE.Color();
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i), z = gp.getZ(i);
      const n = fbm(x * 0.018, z * 0.018), n2 = fbm(x * 0.07 + 40, z * 0.07 - 20);
      c.setHex(0x5f6e44).lerp(o.setHex(0x7d7c55), clamp01((n - 0.35) * 2.2));
      c.lerp(o.setHex(0x7a6a4e), clamp01((n2 - 0.55) * 4) * 0.8);
      const road = Math.abs(x - Math.sin(z * 0.025) * 6); // a worn track down the middle
      c.lerp(o.setHex(0x77716a), clamp01(1 - (road - 3) / 4) * (0.7 + 0.3 * n2));
      const pad = clamp01((Math.abs(z) - 166) / 10) * clamp01(1 - (Math.abs(x) - 58) / 10); // concrete around each base
      c.lerp(o.setHex(0x757a7c), pad * 0.85);
      c.lerp(o.setHex(0x434a38), clamp01((Math.abs(x) - BOUNDS.x) / 40) * 0.6);
      c.convertSRGBToLinear();
      col.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: detailTexture(), vertexColors: true, roughness: 0.96, metalness: 0 }));
    ground.receiveShadow = true;
    scene.add(ground);
  }

  // Distant mountains, hazy in the fog, to give the field some scale.
  {
    const pos = [], nor = [], col = [], c = new THREE.Color(), o2 = new THREE.Color();
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const peaks = [];
    for (let z = -520; z <= 520; z += 55) for (const side of [-1, 1]) peaks.push([side * (200 + rnd() * 80), z + rnd() * 30]);
    for (let x = -320; x <= 320; x += 60) for (const side of [-1, 1]) peaks.push([x + rnd() * 30, side * (380 + rnd() * 70)]);
    for (const [x, z] of peaks) {
      const r = 60 + rnd() * 55, h = 55 + rnd() * 90;
      const g = new THREE.ConeGeometry(r, h, 7, 1).toNonIndexed();
      g.rotateY(rnd() * TAU);
      g.translate(x, h / 2 - 3, z);
      const p = g.attributes.position, nn = g.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const f = (p.getY(i) + 3) / h;
        c.setHex(0x46503f).lerp(o2.setHex(0x6b6f6e), clamp01(f * 1.8)).lerp(o2.setHex(0x9aa3a8), clamp01(f * 2 - 0.8));
        if (f > 0.78) c.lerp(o2.setHex(0xe6ecef), clamp01((f - 0.78) * 6));
        c.convertSRGBToLinear();
        col.push(c.r, c.g, c.b);
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        nor.push(nn.getX(i), nn.getY(i), nn.getZ(i));
      }
    }
    const range = new THREE.Mesh(Models.fromArrays(pos, nor, col), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true }));
    scene.add(range);
  }
  for (const o of Sim.OBSTACLES) { const m = Models.terrain(o); m.position.x = o.x; m.position.z = o.z; scene.add(m); }
  const walker = Models.walker();
  walker.position.set(-40, 0, -260);
  scene.add(walker);
  const postGeo = new THREE.BoxGeometry(0.6, 2.4, 0.6);
  const postMats = [new THREE.MeshBasicMaterial({ color: lin(0x3aa0ff) }), new THREE.MeshBasicMaterial({ color: lin(0xff5a44) })];
  for (let z = -BOUNDS.z; z <= BOUNDS.z; z += 14) for (const x of [-BOUNDS.x - 1, BOUNDS.x + 1]) {
    const m = new THREE.Mesh(postGeo, postMats[z > 0 ? 0 : 1]);
    m.position.set(x, 1.2, z);
    scene.add(m);
  }

  // ---------- Particles and shots, drawn in bulk ----------
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  function bulk(count, geo, options) {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(options), count);
    m.frustumCulled = false;
    m.setColorAt(0, tint.setRGB(1, 1, 1));
    m.count = 0;
    scene.add(m);
    return m;
  }
  const cube = new THREE.BoxGeometry(1, 1, 1);
  // Lasers and tracers are thin streaks with an additive glow around them; shells are glowing ovals.
  const laserMesh = bulk(400, cube);
  const haloMesh = bulk(400, cube, { transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
  const shellMesh = bulk(200, new THREE.SphereGeometry(0.5, 10, 8));
  const sparkMesh = bulk(phone ? 250 : 600, cube);
  const smokeMesh = bulk(phone ? 150 : 360, new THREE.IcosahedronGeometry(1, 1), { transparent: true, opacity: 0.45, depthWrite: false });
  const sparks = [], smokes = [], scorches = [];
  function burst(x, y, z, color, count, power, size = 0.3, life = 0) {
    count = Math.ceil(count * fx);
    for (let i = 0; i < count && sparks.length < sparkMesh.instanceMatrix.count; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * power;
      sparks.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * power, vz: Math.sin(a) * s,
        life: life ? life * (0.7 + Math.random() * 0.6) : 0.25 + Math.random() * 0.45, color, size });
    }
  }
  // Fireballs, smoke and dust: big soft puffs that rise, swell and fade to grey.
  function puff(x, y, z, count, size, kind) {
    count = Math.ceil(count * fx);
    for (let i = 0; i < count && smokes.length < smokeMesh.instanceMatrix.count; i++) {
      const a = Math.random() * TAU;
      const s = Math.random() * (kind === 'fire' ? 5 : kind === 'dirt' ? 3.5 : kind === 'flash' || kind === 'trail' ? 0 : 2);
      const life = kind === 'fire' ? 0.5 + Math.random() * 0.4 : kind === 'dust' ? 0.8 + Math.random() * 0.5 : kind === 'flash' ? 0.09 + Math.random() * 0.07
        : kind === 'trail' ? 0.3 + Math.random() * 0.15 : kind === 'dirt' ? 0.9 + Math.random() * 0.4 : 1.8 + Math.random() * 1.4;
      const rise = kind === 'dirt' ? 5 + Math.random() * 4 : kind === 'flash' || kind === 'trail' ? 0 : 1 + Math.random() * (kind === 'fire' ? 4 : 2.2);
      smokes.push({ x: x + (Math.random() - 0.5) * size * 0.5, y, z: z + (Math.random() - 0.5) * size * 0.5, vx: Math.cos(a) * s,
        vy: rise, vz: Math.sin(a) * s, life, max: life, size: size * (kind === 'flash' ? 1 : 0.6 + Math.random() * 0.6), kind });
    }
  }
  const scorchGeo = new THREE.CircleGeometry(1, 20);
  const scorchMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  function scorch(x, z, r) {
    const m = new THREE.Mesh(scorchGeo, scorchMat);
    m.rotation.set(-Math.PI / 2, 0, Math.random() * TAU);
    m.position.set(x, 0.05, z);
    m.scale.setScalar(r);
    scene.add(m);
    scorches.push(m);
    if (scorches.length > (phone ? 14 : 36)) scene.remove(scorches.shift());
  }
  // Shock rings on the ground, a few brief point lights (computers only), and effects that fire a moment later.
  const shockGeo = new THREE.RingGeometry(0.82, 1, 40);
  const shocks = Array.from({ length: 10 }, () => {
    const m = new THREE.Mesh(shockGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    scene.add(m);
    return { m, life: 0, max: 0.4, r: 1 };
  });
  function shock(x, z, r, color = 0xffd9a0) {
    const q = shocks.find((k) => k.life <= 0);
    if (!q) return;
    q.life = q.max = 0.25 + r * 0.025; q.r = r;
    q.m.position.set(x, 0.25, z);
    q.m.material.color.copy(lin(color)).multiplyScalar(1.3);
    q.m.visible = true;
  }
  const lights = phone ? [] : [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa040, 0, 55, 1.6); scene.add(l); return l; });
  let lightAt = 0;
  function glow(x, y, z, power, color = 0xffa050) {
    if (!lights.length || quality === 'low') return;
    const l = lights[lightAt++ % lights.length];
    l.position.set(x, y, z);
    l.color.copy(lin(color));
    l.intensity = power;
  }
  const pending = [];
  function applyQuality(q) {
    quality = q; fx = q === 'high' ? 1 : 0.45;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, q === 'high' ? 2 : 1.25));
    const shadows = q === 'high';
    if (renderer.shadowMap.enabled !== shadows) {
      renderer.shadowMap.enabled = shadows;
      sun.castShadow = shadows;
      scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
    }
    for (const c of clouds) c.visible = shadows;
    if (q === 'low') for (const l of lights) l.intensity = 0;
    Sound.setLowPower(q === 'low');
    $('optQuality').value = q;
    resize();
    try { localStorage.setItem('quality', q); } catch (e) { /* storage blocked */ }
  }
  const later = (t, fn) => pending.push({ t, fn });

  // Glow brightens a color past white so it still reads after tone mapping.
  function put(mesh, i, x, y, z, ry, sx, sy, sz, color, glow = 1.6) {
    dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, tint.setHex(color).convertSRGBToLinear().multiplyScalar(glow));
  }
  function finish(mesh, n) {
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
  }

  // ---------- Battle ----------
  // A gold marker under the unit you are driving, and a landing ring for your own artillery.
  const flat = (geo, color) => {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: lin(color).multiplyScalar(1.4), side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    scene.add(m);
    return m;
  };
  const ring = flat(new THREE.RingGeometry(1.15, 1.45, 32), 0xffc94a);
  const aimRing = flat(new THREE.RingGeometry(0.88, 1, 32), 0x9fe8ff);
  // The gun you see in first person. It kicks back when you fire.
  scene.add(camera);
  const gunMat = new THREE.MeshStandardMaterial({ color: lin(0x39434a), roughness: 0.45, metalness: 0.75 });
  const gunTrim = new THREE.MeshStandardMaterial({ color: lin(0x2f7fd8), roughness: 0.5, metalness: 0.3 });
  const gun = new THREE.Group();
  const gunBody = new THREE.Mesh(cube, gunMat), gunStripe = new THREE.Mesh(cube, gunTrim);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 1, 12), gunMat);
  gunBody.scale.set(0.26, 0.22, 0.8); gunBody.position.set(0, 0, 0.45);
  gunStripe.scale.set(0.27, 0.04, 0.45); gunStripe.position.set(0, 0.12, 0.4);
  gunBarrel.rotation.x = Math.PI / 2; gunBarrel.scale.set(0.16, 2.2, 0.16); gunBarrel.position.set(0, 0, -0.6);
  gun.add(gunBody, gunStripe, gunBarrel);
  gun.position.set(0.62, -0.52, -1.0);
  gun.visible = false;
  camera.add(gun);
  // First-person eye height per unit, and how steeply the sight line falls so shots meet ground targets in range.
  const FP_EYE = { bot: 2.9, rocket: 3.5, tank: 4.4, gunship: 7.4, artillery: 4.4, commander: 9 };
  const fpTan = (kind) => THREE.MathUtils.clamp((FP_EYE[kind] - 1.4) / (Sim.TYPES[kind].range * 0.8), 0.05, 0.36);
  const GUN_WIDTH = { bot: 0.12, rocket: 0.2, tank: 0.24, gunship: 0.1, artillery: 0.2, commander: 0.32 };
  // How far each unit's body kicks back, and how much it tips, when it fires.
  const KICK = { bot: 0.4, rocket: 0.5, tank: 1.1, gunship: 0.6, artillery: 1.7, commander: 1.4, turret: 0.5 };
  const TILT = { bot: 0.12, rocket: 0.1, tank: 0.05, gunship: 0.12, artillery: 0.09, commander: 0.05, turret: 0.05 };
  const UNIT_INFO = {
    bot: ['Bot', 'quick and fragile'], rocket: ['Rocket bot', 'long range, splash'], tank: ['Tank', 'tough, heavy shells'],
    gunship: ['Gunship', 'flies over everything'], artillery: ['Artillery', 'very long range, lands where you aim'],
    commander: ['Commander', 'one-shot cannon; G or right click fires the D-Gun'],
  };
  const NAMES = { bot: 'Bot', rocket: 'Rocket bot', tank: 'Tank', gunship: 'Gunship', artillery: 'Artillery', commander: 'Commander', builder: 'Constructor',
    reclaimer: 'Reclaimer', medic: 'Medic', factory: 'Factory', mex: 'Metal extractor', turret: 'Turret', nano: 'Construction turret', silo: 'Nuke silo' };
  // Metal spots: where extractors can be built.
  const spotGeo = new THREE.CylinderGeometry(3.4, 3.4, 0.12, 6), oreGeo = new THREE.DodecahedronGeometry(0.55, 0);
  const spotMat = new THREE.MeshStandardMaterial({ color: lin(0x2c3236), roughness: 0.9 }), oreMat = new THREE.MeshStandardMaterial({ color: lin(0xdfe8ee), roughness: 0.25, metalness: 1 });
  for (const spot of Sim.SPOTS) {
    const pad = new THREE.Mesh(spotGeo, spotMat);
    pad.position.set(spot.x, 0.06, spot.z);
    scene.add(pad);
    for (const [dx, dz] of [[-1.4, 0.4], [1, 1.2], [0.5, -1.4], [-0.3, 1.7], [1.8, -0.3]]) {
      const ore = new THREE.Mesh(oreGeo, oreMat);
      ore.position.set(spot.x + dx, 0.35, spot.z + dz);
      scene.add(ore);
    }
  }
  const beamMesh = bulk(80, new THREE.BoxGeometry(1, 1, 1));
  // Short health bars over units that were just hit.
  const barBackMesh = bulk(160, cube), barFillMesh = bulk(160, cube);
  const BAR_Y = { bot: 3.3, rocket: 3.7, tank: 4.8, gunship: 8.4, artillery: 6.6, commander: 11, builder: 3.6, reclaimer: 3.8, medic: 5.2 };
  // Nuke warning rings (where it will land) and the aim ring for your own.
  const ringGeo = new THREE.RingGeometry(0.93, 1, 64);
  const nukeRings = [0, 1, 2].map(() => {
    const outer = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    const inner = new THREE.Mesh(ringGeo, outer.material);
    for (const m of [outer, inner]) { m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); }
    return { outer, inner };
  });
  const nukeAim = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: lin(0x6fc4ff).multiplyScalar(1.4), transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  nukeAim.rotation.x = -Math.PI / 2; nukeAim.visible = false; scene.add(nukeAim);
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  // Rings that warn where artillery is about to land.
  const markGeo = new THREE.RingGeometry(0.82, 1, 28);
  const markMat = new THREE.MeshBasicMaterial({ color: lin(0xff5a44).multiplyScalar(1.4), side: THREE.DoubleSide });
  const myMarkMat = new THREE.MeshBasicMaterial({ color: lin(0x9fe8ff).multiplyScalar(1.4), side: THREE.DoubleSide });
  const marks = Array.from({ length: 12 }, () => {
    const m = new THREE.Mesh(markGeo, markMat);
    m.rotation.x = -Math.PI / 2;
    m.visible = false;
    scene.add(m);
    return m;
  });
  let rubbles = [];
  const barBack = new THREE.MeshBasicMaterial({ color: lin(0x14191c) });
  const barGeo = new THREE.BoxGeometry(1, 0.6, 0.2);
  const rubbleMat = new THREE.MeshStandardMaterial({ color: lin(0x2b2e30), roughness: 1, metalness: 0.2 });
  const views = new Map(); // entity id -> {mesh, bar}
  const wreckViews = new Map();
  const recoil = new Map(); // unit or turret id -> kick, 1 right after firing
  let scoreTimer = 0, artAim = 35, fpKick = 0, smolder = 0, world, running = false, shake = 0, hurt = 0, toastTime = 0, mapTimer = 0, aimDist = 30;

  function toast(text) { if (!running) return; $('toast').textContent = text; toastTime = 3; }
  let announceTime = 0, hitTime = 0, lastTick = 0, whiteout = 0;
  function announce(text, sub = '') {
    if (!running) return;
    const el = $('announce');
    el.textContent = text;
    if (sub) { const s2 = document.createElement('small'); s2.textContent = sub; el.appendChild(s2); }
    el.classList.add('on');
    announceTime = 1.8;
  }
  function feed(text, points) {
    if (!running) return;
    const row = document.createElement('div');
    row.textContent = text + ' ';
    if (points) { const b = document.createElement('b'); b.textContent = '+' + points; row.appendChild(b); }
    const box = $('feed');
    box.prepend(row);
    while (box.children.length > 5) box.lastChild.remove();
    setTimeout(() => row.remove(), 5000);
  }

  function view(e) {
    let v = views.get(e.id);
    if (v) return v;
    const mesh = Models[e.kind || e.type](e.team);
    mesh.rotation.order = 'YXZ'; // so recoil can tilt a unit about its own sideways axis
    v = { mesh };
    if (e.kind) {
      const height = { factory: 13, mex: 7, nano: 6, turret: 6, silo: 8 }[e.kind], width = e.r * 1.8;
      v.bar = new THREE.Group();
      v.bar.position.set(e.x, height, e.z);
      const back = new THREE.Mesh(barGeo, barBack);
      back.scale.x = width + 0.3;
      v.fill = new THREE.Mesh(barGeo, postMats[e.team]);
      v.fill.position.z = 0.15;
      v.width = width;
      v.bar.add(back, v.fill);
      scene.add(v.bar);
    }
    scene.add(mesh);
    views.set(e.id, v);
    return v;
  }
  function clearViews() {
    for (const v of views.values()) { scene.remove(v.mesh); if (v.bar) scene.remove(v.bar); }
    views.clear();
    for (const m of wreckViews.values()) scene.remove(m);
    wreckViews.clear();
    for (const m of rubbles) scene.remove(m);
    rubbles = [];
    sparks.length = 0;
    smokes.length = 0;
    pending.length = 0;
    recoil.clear();
    for (const q of shocks) { q.life = 0; q.m.visible = false; }
    for (const l of lights) l.intensity = 0;
    for (const m of scorches) scene.remove(m);
    scorches.length = 0;
    for (const r of nukeRings) r.outer.visible = r.inner.visible = false;
  }

  // Difficulty is remembered on this device when the browser allows it.
  const MODE_TEXT = {
    easy: 'Red earns 25% less metal and fields a smaller army.',
    medium: 'Both sides play by the same economy rules.',
    hard: 'Red earns 5% more metal and fields a slightly bigger army.',
  };
  // Friendly fire: shots and blasts also hit your own side. Off by default; remembered on this device.
  let friendlyFire = true;
  try { friendlyFire = localStorage.getItem('friendlyFire') !== 'off'; } catch (e) { /* storage blocked */ }
  $('optFF').checked = friendlyFire;
  $('optFF').addEventListener('change', (e) => {
    friendlyFire = e.target.checked;
    try { localStorage.setItem('friendlyFire', friendlyFire ? 'on' : 'off'); } catch (err) { /* storage blocked */ }
  });
  let difficulty = 'medium';
  try { const saved = localStorage.getItem('difficulty'); if (MODE_TEXT[saved]) difficulty = saved; } catch (e) { /* storage blocked */ }
  for (const radio of document.querySelectorAll('input[name=mode]')) {
    radio.checked = radio.value === difficulty;
    radio.addEventListener('change', () => {
      difficulty = radio.value;
      $('modeText').textContent = MODE_TEXT[difficulty];
      try { localStorage.setItem('difficulty', difficulty); } catch (e) { /* storage blocked */ }
    });
  }
  $('modeText').textContent = MODE_TEXT[difficulty];

  function newBattle() {
    clearViews();
    world = Sim.create({ difficulty, friendlyFire });
    focus.set(world.player.x, 0, world.player.z);
    Input.reset();
    shake = hurt = 0;
    $('center').textContent = '';
    $('feed').textContent = '';
    $('nukeWarn').hidden = true;
    $('announce').classList.remove('on');
    whiteout = 0;
  }

  // What each unit's gun looks like when it fires: [flash size, fire puffs, smoke puffs, sparks].
  const MUZZLE_FX = { laser: [3.4, 2, 0, 14], bot: [1.1, 0, 0, 3], rocket: [1.7, 0, 2, 3], tank: [3.6, 2, 2, 10], gunship: [0.8, 0, 0, 2], artillery: [5, 3, 4, 12], commander: [5.5, 3, 0, 14], turret: [2.2, 0, 0, 5] };
  function muzzleFlash(e) {
    const [flash, fire, smoke, sparks] = MUZZLE_FX[e.kind];
    puff(e.x, e.y, e.z, 1, flash, 'flash');
    if (fire) puff(e.x, e.y, e.z, fire, flash * 0.5, 'fire');
    if (smoke) puff(e.x + Math.sin(e.heading) * 1.2, e.y, e.z + Math.cos(e.heading) * 1.2, smoke, flash * 0.6, 'smoke');
    burst(e.x, e.y, e.z, e.team ? 0xffa060 : 0x9fe0ff, sparks, 10, 0.2, 0.3);
    if (e.kind === 'artillery') puff(e.x - Math.sin(e.heading) * 4, 0.5, e.z - Math.cos(e.heading) * 4, 4, 3.2, 'dust');
    if (fire) glow(e.x, e.y + 1, e.z, 3.5, e.team ? 0xff8a40 : 0x70c0ff);
  }

  // One routine draws an explosion from a recipe, so tanks blow up bigger than bots.
  // Recipes: flash size, [fire puffs, size], [smoke puffs, size], [dirt puffs, size], sparks, [debris, size], spark speed, shock radius, scorch radius, light, shake.
  const BLAST = {
    bot:       { flash: 1.8, fire: [1, 1.5], smoke: [2, 1.9], sparks: 8, debris: [5, 0.3], power: 9, shock: 0, scorch: 0, light: 0, shake: 0 },
    rocket:    { flash: 2.6, fire: [3, 2.3], smoke: [4, 2.7], sparks: 14, debris: [10, 0.4], power: 11, shock: 4, scorch: 2, light: 5, shake: 0.15 },
    tank:      { flash: 4.6, fire: [6, 3.9], smoke: [10, 4.6], sparks: 30, debris: [22, 0.55], power: 15, shock: 9, scorch: 4.5, light: 9, shake: 0.7 },
    artillery: { flash: 4.6, fire: [6, 3.7], smoke: [10, 4.3], sparks: 30, debris: [20, 0.5], power: 15, shock: 9, scorch: 4, light: 9, shake: 0.7, after: [[0.35, 'rocket']] },
    gunship:   { flash: 3.6, fire: [5, 3.1], smoke: [8, 3.5], sparks: 22, debris: [18, 0.45], power: 9, shock: 0, scorch: 0, light: 6, shake: 0.2, air: true },
    commander: { flash: 11, fire: [16, 7], smoke: [26, 8.5], sparks: 90, debris: [50, 0.9], power: 22, shock: 22, scorch: 12, light: 20, shake: 1.6, after: [[0.25, 'tank'], [0.5, 'tank']] },
  };
  BLAST.builder = BLAST.reclaimer = BLAST.bot;
  const IMPACT = {
    rocket:    { flash: 2.2, fire: [2, 1.9], smoke: [2, 2.1], sparks: 10, debris: [4, 0.3], power: 10, shock: 3, scorch: 1.6, light: 3, shake: 0.1 },
    tank:      { flash: 3.2, fire: [3, 3.1], smoke: [4, 3.6], dirt: [3, 2.6], sparks: 16, debris: [10, 0.45], power: 13, shock: 5.5, scorch: 2.8, light: 6, shake: 0.25 },
    artillery: { flash: 5.2, fire: [5, 4.6], smoke: [8, 4.2], dirt: [8, 3.6], sparks: 24, debris: [18, 0.5], power: 15, shock: 10, scorch: 5, light: 10, shake: 0.6 },
    commander: { flash: 8.5, fire: [10, 6.2], smoke: [14, 7.2], dirt: [8, 5], sparks: 60, debris: [30, 0.8], power: 20, shock: 16, scorch: 8, light: 16, shake: 1 },
  };
  function detonate(b, x, z, y = 1.2) {
    const yy = b.air ? 6 : y;
    puff(x, yy, z, 1, b.flash, 'flash');
    puff(x, yy, z, b.fire[0], b.fire[1], 'fire');
    puff(x, yy + 0.6, z, b.smoke[0], b.smoke[1], 'smoke');
    if (b.dirt) puff(x, 0.6, z, b.dirt[0], b.dirt[1], 'dirt');
    burst(x, yy, z, 0xffb040, b.sparks, b.power, 0.3, 0.6);
    burst(x, yy, z, 0x2a2a2a, b.debris[0], b.power * 0.8, b.debris[1], 1.1);
    burst(x, yy, z, 0x5a4a38, b.debris[0] >> 1, b.power * 0.6, b.debris[1] * 0.8, 1);
    if (b.shock) shock(x, z, b.shock);
    if (b.scorch) scorch(x, z, b.scorch);
    if (b.light) glow(x, yy + 2, z, b.light);
    shake = Math.max(shake, b.shake * clamp01(1 - Math.hypot(x - focus.x, z - focus.z) / 90));
    for (const [delay, kind] of b.after || []) later(delay, () => blast(kind, x + (Math.random() - 0.5) * 5, z + (Math.random() - 0.5) * 5, 2 + Math.random() * 2));
    if (b.air) later(0.6, () => { // a gunship hits the ground
      puff(x, 0.8, z, 4, 3.3, 'fire'); puff(x, 1, z, 8, 3.7, 'smoke'); scorch(x, z, 3); shock(x, z, 5); glow(x, 2, z, 5);
    });
  }
  const blast = (kind, x, z, y) => detonate(BLAST[kind] || BLAST.bot, x, z, y);

  // What a shot does when it lands: lasers spit sparks, shells and rockets blow a hole in the ground.
  function impact(e) {
    const k = e.kind;
    if (k === 'bot' || k === 'turret' || k === 'gunship') {
      burst(e.x, 1.4, e.z, e.team ? 0xff9a6a : 0x9fe8ff, k === 'turret' ? 10 : k === 'gunship' ? 4 : 7, 9, 0.18, 0.3);
      puff(e.x, 1.4, e.z, 1, k === 'turret' ? 1.8 : 1.1, 'flash');
      return;
    }
    detonate(IMPACT[k] || IMPACT.rocket, e.x, e.z, 1.2);
  }

  const STREAKS = { 2: 'Double kill', 3: 'Triple kill', 5: 'Rampage', 8: 'Unstoppable', 12: 'Godlike', 20: 'Commander material' };
  function onKill(e) {
    const mult = Sim.SCORE.mult[world.difficulty] || 1;
    const value = e.what in Sim.SCORE.building ? Sim.SCORE.building[e.what] : (Sim.TYPES[e.what] || {}).cost || 0;
    feed(`Destroyed ${NAMES[e.what] || e.what}`, Math.round((value + (e.what === 'medic' ? Sim.SCORE.medic : 0)) * mult));
    if (e.what === 'commander') announce('Commander down', 'Enemy commander destroyed');
    else if (e.what === 'silo') announce('Silo destroyed', 'No more red nukes');
    else if (e.what === 'medic') announce('Medic down', `+${Sim.MEDIC_BOUNTY} metal`);
    else if (STREAKS[e.streak]) { announce(STREAKS[e.streak], `${e.streak} in a row`); Sound.play('streak'); }
  }
  function onNukeLaunch(e) {
    if (e.team === 1) {
      announce('Nuclear launch detected', 'Get out of the red ring');
      Sound.play('nuke-siren');
    } else announce('Nuke away', 'Stand clear of the blue ring');
    const silo = world.buildings.find((b) => b.kind === 'silo' && b.team === e.team);
    if (silo) { puff(silo.x, 3, silo.z, 10, 5, 'fire'); puff(silo.x, 4, silo.z, 18, 6, 'smoke'); shock(silo.x, silo.z, 12); }
  }
  function onNuke(e) {
    const d = Math.hypot(e.x - focus.x, e.z - focus.z);
    whiteout = Math.max(whiteout, clamp01(1.2 - d / 200));
    shake = Math.max(shake, 2.6 * clamp01(1 - d / 160));
    puff(e.x, 2, e.z, 30, 13, 'fire');
    puff(e.x, 1, e.z, 22, 6, 'dirt');
    puff(e.x, 4, e.z, 26, 10, 'smoke');
    shock(e.x, e.z, 46, 0xffe2b0);
    later(0.15, () => shock(e.x, e.z, 30, 0xff9a50));
    scorch(e.x, e.z, 22);
    glow(e.x, 12, e.z, 45, 0xffd7a0);
    burst(e.x, 3, e.z, 0xffc060, 120, 30, 0.6, 1.2);
    // The mushroom: a rising column, then a wide cap.
    for (let i = 1; i <= 6; i++) later(i * 0.18, () => puff(e.x, 4 + i * 5, e.z, 6, 7 + i, i < 3 ? 'fire' : 'smoke'));
    later(1.2, () => { for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; puff(e.x + Math.cos(a) * 10, 34, e.z + Math.sin(a) * 10, 1, 11, 'smoke'); } });
  }

  function buildingBlast(e) {
    if (e.what === 'factory') {
      for (let i = 0; i < 4; i++) later(i * 0.22, () => { const a = Math.random() * TAU, r = Math.random() * 5; blast('tank', e.x + Math.cos(a) * r, e.z + Math.sin(a) * r, 2 + Math.random() * 4); });
      later(0.9, () => { puff(e.x, 3, e.z, 16, 7.5, 'smoke'); shock(e.x, e.z, 18); scorch(e.x, e.z, 11); glow(e.x, 6, e.z, 14); });
      shake = Math.max(shake, 1.5 * clamp01(1 - Math.hypot(e.x - focus.x, e.z - focus.z) / 120));
    } else if (e.what === 'turret' || e.what === 'silo') { blast('tank', e.x, e.z, 2.5); if (e.what === 'silo') later(0.3, () => blast('artillery', e.x, e.z, 3)); }
    else blast('rocket', e.x, e.z, 2);
  }

  // ---------- Sound ----------
  const HIT_SOUND = { bot: 'hit-laser', turret: 'hit-laser', gunship: 'hit-laser', laser: 'hit-laser', rocket: 'hit-rocket', tank: 'hit-tank', artillery: 'hit-artillery', commander: 'hit-commander' };
  const BOOM_SOUND = { tank: 'boom-tank', artillery: 'boom-artillery', gunship: 'boom-gunship', commander: 'boom-commander', rocket: 'boom-rocket' };
  let energy = 0; // how much is going on; it drives how intense the music gets
  const medicSeen = [false, false];
  function playEvent(e) {
    switch (e.type) {
      case 'fire': Sound.play('fire-' + e.kind, e.x, e.z, { team: e.team, mine: e.mine }); energy += 0.015; break;
      case 'hit':
        Sound.play(HIT_SOUND[e.kind] || 'hit-rocket', e.x, e.z);
        energy += e.big ? 0.05 : 0.004;
        if (e.kind === 'artillery' || e.kind === 'commander') Sound.duck(0.4);
        break;
      case 'boom':
        Sound.play(BOOM_SOUND[e.what] || 'boom-bot', e.x, e.z);
        energy += 0.2;
        if (BOOM_SOUND[e.what] && e.what !== 'rocket') Sound.duck(0.35);
        break;
      case 'collapse': Sound.play(e.what === 'factory' ? 'boom-factory' : 'boom-small', e.x, e.z); energy += 0.8; Sound.duck(0.5); break;
      case 'hurt': Sound.play('hurt'); energy += 0.25; break;
      case 'died': Sound.play('died'); break;
      case 'takeover': Sound.play('switch'); break;
      case 'mex': Sound.play('mex', e.x, e.z); break;
      case 'heal': Sound.play('heal', e.x, e.z); break;
      case 'dodge': Sound.play('dodge', e.x, e.z, { mine: true }); break;
      case 'rally': Sound.play('rally'); energy += 1; break;
      case 'overtime': Sound.play('overtime'); break;
      case 'kill': Sound.play('kill'); energy += 0.1; break;
      case 'hitmark': { const now = performance.now(); if (now - lastTick > 70) { lastTick = now; Sound.play('hitmark'); } break; }
      case 'nukeReady': if (e.team === 0) Sound.play('nuke-ready'); break;
      case 'nukeLaunch': Sound.play('nuke-launch'); energy += 1.5; break;
      case 'nuke': Sound.play('nuke'); Sound.duck(0.9); energy += 3; break;
      case 'bounty':
        if (e.team === 0) { Sound.play('bounty'); toast(`Enemy medic destroyed! +${e.amount} metal`); }
        else toast('We lost a medic. Red gets a metal bounty.');
        break;
      case 'spawn':
        if (e.what === 'medic' && !medicSeen[e.team]) {
          medicSeen[e.team] = true;
          toast(e.team ? 'A red medic is healing their army. Hunt it down!' : 'Your medic is ready. Keep it alive.');
        }
        break;
      default:
    }
  }
  function refreshSound() {
    $('sound').textContent = Sound.prefs.music || Sound.prefs.sfx ? 'SOUND ON (M)' : 'SOUND OFF (M)';
    $('optMusic').checked = Sound.prefs.music;
    $('optSfx').checked = Sound.prefs.sfx;
  }
  const toggleMusic = () => { Sound.setMusic(!Sound.prefs.music); refreshSound(); toast(Sound.prefs.music ? 'Music on' : 'Music off'); };
  const toggleSfx = () => { Sound.setSfx(!Sound.prefs.sfx); refreshSound(); toast(Sound.prefs.sfx ? 'Sound effects on' : 'Sound effects off'); };
  $('sound').addEventListener('click', () => {
    const on = !(Sound.prefs.music || Sound.prefs.sfx);
    Sound.setMusic(on); Sound.setSfx(on); refreshSound(); Input.focus();
    toast(on ? 'Sound on' : 'Sound off. Press M or this button to turn it back on.');
  });
  $('optMusic').addEventListener('change', (e) => { Sound.setMusic(e.target.checked); refreshSound(); });
  $('optSfx').addEventListener('change', (e) => { Sound.setSfx(e.target.checked); refreshSound(); });
  document.addEventListener('click', (e) => { if (e.target.closest('button, label')) Sound.ui('click'); });
  refreshSound();

  function handleEvents(quiet = false) {
    const near = (e, r2 = 9000) => (e.x - focus.x) ** 2 + (e.z - focus.z) ** 2 < r2;
    for (const e of world.events) {
      if (!quiet) playEvent(e);
      if (e.type === 'fire') {
        recoil.set(e.id, 1);
        if (e.mine) fpKick = 1;
        if (near(e)) muzzleFlash(e);
      } else if (e.type === 'hit') { if (near(e)) impact(e); }
      else if (e.type === 'spawn' && near(e)) { burst(e.x, 1, e.z, e.team ? 0xff8a70 : 0x7ac4ff, 12, 6, 0.4); puff(e.x, 1, e.z, 2, 2, 'dust'); }
      else if (e.type === 'hurt') { hurt = 0.35; shake = Math.max(shake, 0.4); }
      else if (e.type === 'boom') { if (near(e, 14000)) blast(e.what, e.x, e.z); }
      else if (e.type === 'mex' && near(e)) burst(e.x, 4, e.z, e.team ? 0xff8a70 : 0x7ac4ff, 24, 8, 0.4);
      else if (e.type === 'overtime') toast('Overtime: buildings now take double damage');
      else if (e.type === 'kill') onKill(e);
      else if (e.type === 'hitmark') hitTime = 0.14;
      else if (e.type === 'nukeReady') { if (e.team === 0) toast(Input.touch ? 'Nuke ready. Tap NUKE to hit their biggest group.' : 'Nuke ready. Aim with the blue ring and press F.'); }
      else if (e.type === 'nukeLaunch') onNukeLaunch(e);
      else if (e.type === 'nuke') onNuke(e);
      else if (e.type === 'rally') {
        burst(e.x, 6, e.z, 0xffe08a, 80, 20, 0.9);
        toast(e.team ? 'The red commander has joined the fight!' : 'Our commander has joined the fight!');
      } else if (e.type === 'collapse') {
        if (near(e, 40000)) buildingBlast(e);
        const big = e.what !== 'mex' && e.what !== 'nano';
        if (big) {
          const rubble = new THREE.Mesh(Models[e.what](e.team).geometry, rubbleMat);
          rubble.position.set(e.x, -0.5, e.z);
          rubble.scale.y = 0.2;
          scene.add(rubble);
          rubbles.push(rubble);
        }
        const name = { factory: 'factory', mex: 'metal extractor', nano: 'construction turret', turret: 'turret', silo: 'nuke silo' }[e.what];
        toast(e.team ? `Enemy ${name} destroyed!` : `We lost a ${name}`);
      } else if (e.type === 'died') {
        burst(e.x, 1.5, e.z, 0x6fd0ff, 50, 14, 0.5);
        shake = 1;
      } else if (e.type === 'takeover') {
        burst(e.x, 3, e.z, 0xffc94a, 30, 8, 0.4);
        $('center').textContent = '';
        const [name, deskTrait] = UNIT_INFO[e.kind];
        const trait = e.kind === 'commander' && Input.touch ? 'one-shot cannon; tap D-GUN for its laser' : deskTrait;
        toast(`${e.swap ? 'Switched to' : 'You are now'} ${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}: ${trait}`);
        yaw = e.heading;
      }
    }
    world.events.length = 0;
  }

  // ---------- Controls ----------
  const ray = new THREE.Raycaster();
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.4);
  const aimPoint = new THREE.Vector3();
  const toward = (e) => Math.atan2(e.x - world.player.x, e.z - world.player.z);

  // First person: the view is the unit's own. Mouse or right thumb turns, movement follows where you face.
  let firstPerson = false, yaw = Math.PI;
  try { firstPerson = localStorage.getItem('view') === 'first'; } catch (e) { /* storage blocked */ }
  function setView(first) {
    firstPerson = first;
    document.body.classList.toggle('fp', first);
    $('view').textContent = first ? '3RD PERSON (V)' : '1ST PERSON (V)';
    if (!Input.touch) {
      $('hint').textContent = first ? 'WASD move · mouse looks (Q/E turn) · click fires · Space dodge · Tab switch · F nuke · V top view · Esc frees mouse, again to pause'
        : 'WASD move · mouse aims · click fires · Space dodge · Tab switch · F nuke · V first person · Esc pause';
    }
    if (world) yaw = world.player.heading;
    if (!first && document.pointerLockElement) document.exitPointerLock();
    Input.turn = 0;
    resize();
    try { localStorage.setItem('view', first ? 'first' : 'top'); } catch (e) { /* storage blocked */ }
  }
  function lockMouse() {
    if (!firstPerson || Input.touch || document.pointerLockElement) return;
    // Optional: some browsers refuse, and the arrow keys or Q and E still turn.
    try { const r = renderer.domElement.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* unavailable */ }
  }
  root.addEventListener('pointerdown', lockMouse);
  $('view').addEventListener('click', () => { setView(!firstPerson); lockMouse(); Input.focus(); });
  document.addEventListener('pointerlockchange', () => document.body.classList.toggle('locked', !!document.pointerLockElement));
  let switchDir = 0, nukeQueued = false;
  window.addEventListener('keydown', (e) => {
    // Esc or P on the pause screen resumes, wherever focus happens to be.
    if (!$('pause').hidden && !e.repeat && (e.code === 'Escape' || e.code === 'KeyP')) { e.preventDefault(); $('resume').click(); return; }
    if (!running || e.repeat || (e.target.closest && e.target.closest('input, select, textarea'))) return;
    if (e.code === 'KeyV') { setView(!firstPerson); if (firstPerson) lockMouse(); }
    else if (e.code === 'Digit1' && !firstPerson) { setView(true); lockMouse(); }
    else if (e.code === 'Digit3' && firstPerson) setView(false);
    else if (e.code === 'Tab') { e.preventDefault(); switchDir = e.shiftKey ? -1 : 1; }
    else if (e.code === 'KeyF') nukeQueued = true;
    else if (e.code === 'KeyG') Input.dgunQueued = true;
    else if (e.code === 'Escape' || e.code === 'KeyP') pause('Paused.');
    else if (e.code === 'KeyM') toggleMusic();
    else if (e.code === 'KeyN') toggleSfx();
  });
  // Tab must not wander off to other page elements while playing.
  window.addEventListener('keydown', (e) => { if (running && e.code === 'Tab') e.preventDefault(); }, true);
  $('swap').addEventListener('pointerdown', (e) => { e.preventDefault(); if (running) switchDir = 1; });
  $('nukeBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (running) nukeQueued = true; });
  $('dgunBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); if (running) Input.dgunQueued = true; });
  // Where your nuke would land: under the cursor, ahead of you in first person, or their biggest group on a phone.
  const hitPoint = new THREE.Vector3();
  function nukeTarget(p) {
    if (Input.touch) return world.nukeTarget() || { x: p.x + Math.sin(p.heading) * 50, z: p.z + Math.cos(p.heading) * 50 };
    if (firstPerson) return { x: p.x + Math.sin(yaw) * 60, z: p.z + Math.cos(yaw) * 60 };
    ray.setFromCamera(Input.mouse, camera);
    return ray.ray.intersectPlane(groundPlane, hitPoint) ? { x: hitPoint.x, z: hitPoint.z } : null;
  }

  function readFirstPerson(input, p, t, dt) {
    yaw -= Input.turn;
    Input.turn = 0;
    yaw += Input.readTurnKeys() * 2.4 * dt;
    // Screen-relative stick or WASD becomes movement relative to where you face.
    const forward = -input.my, right = input.mx, sin = Math.sin(yaw), cos = Math.cos(yaw);
    input.mx = sin * forward - cos * right;
    input.my = cos * forward + sin * right;
    input.fire = Input.touch ? Input.touchFire : Input.mouseDown;
    input.heading = yaw;
    if (t.lob) { // artillery: look up and down to throw farther or nearer
      artAim = THREE.MathUtils.clamp(artAim - Input.pitch * 0.12, t.minRange, t.range);
      Input.pitch = 0;
      aimDist = input.aimDist = artAim;
      return input;
    }
    Input.pitch = 0;
    // Aim assist for whatever is close to the crosshair, which also sets artillery distance.
    const near = world.nearest(0, p, t.range + 2);
    aimDist = t.range * 0.7;
    if (near) {
      const off = Math.abs(Math.atan2(Math.sin(toward(near) - yaw), Math.cos(toward(near) - yaw)));
      if (off < 0.25) {
        aimDist = Math.hypot(near.x - p.x, near.z - p.z);
        if (Input.touch && off < 0.14) input.heading = toward(near);
      }
    }
    input.aimDist = aimDist;
    return input;
  }

  function readControls(dt) {
    const move = Input.readMove(), p = world.player, t = Sim.TYPES[p.kind];
    const input = { mx: move.x, my: move.y, fire: false, dash: Input.dashQueued, switchDir, dgun: Input.dgunQueued,
      nuke: nukeQueued && world.teams[0].nukeReady && p.alive ? nukeTarget(p) : null };
    Input.dashQueued = false;
    Input.dgunQueued = false;
    switchDir = 0;
    nukeQueued = false;
    const distTo = (e) => Math.hypot(e.x - p.x, e.z - p.z);
    if (firstPerson) return readFirstPerson(input, p, t, dt);
    if (Input.touch) {
      input.fire = Input.touchFire;
      const { x, y } = Input.aim;
      const push = Math.hypot(x, y);
      if (push > 0.3) {
        let a = Math.atan2(x, y);
        aimDist = t.range * push; // artillery: drag farther to throw farther
        const near = world.nearest(0, p, t.range); // gentle snap when you point close to a target
        if (near && Math.abs(Math.atan2(Math.sin(toward(near) - a), Math.cos(toward(near) - a))) < 0.22) {
          a = toward(near);
          if (!t.lob) aimDist = distTo(near);
        }
        input.heading = a;
      } else if (input.fire) {
        const near = world.nearest(0, p, t.range + 2);
        input.heading = near ? toward(near) : move.x || move.y ? Math.atan2(move.x, move.y) : Math.PI;
        aimDist = near ? distTo(near) : t.range * 0.7;
      } else if (move.x || move.y) input.heading = Math.atan2(move.x, move.y);
    } else {
      input.fire = Input.mouseDown;
      ray.setFromCamera(Input.mouse, camera);
      if (ray.ray.intersectPlane(aimPlane, aimPoint)) { input.heading = toward(aimPoint); aimDist = distTo(aimPoint); }
    }
    input.aimDist = aimDist;
    return input;
  }

  // ---------- Drawing ----------
  const focus = new THREE.Vector3(0, 0, 55);
  let zoom = 1;
  function resize() {
    const w = root.clientWidth, h = root.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.fov = document.body.classList.contains('fp') ? 70 : 55;
    camera.updateProjectionMatrix();
    zoom = camera.aspect < 1 ? Math.min(1.5, 1 / Math.sqrt(camera.aspect)) : 1; // pull back on tall phones
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(dt, time) {
    const p = world.player;
    for (let i = pending.length - 1; i >= 0; i--) {
      pending[i].t -= dt;
      if (pending[i].t <= 0) { const fn = pending[i].fn; pending.splice(i, 1); fn(); }
    }
    for (const q of shocks) {
      if (q.life <= 0) continue;
      q.life -= dt;
      const f = clamp01(1 - q.life / q.max);
      q.m.scale.setScalar(q.r * (0.2 + f * 0.8));
      q.m.material.opacity = q.life > 0 ? (1 - f) * 0.7 : 0;
      if (q.life <= 0) q.m.visible = false;
    }
    for (const l of lights) l.intensity *= Math.exp(-9 * dt);
    for (const [id, v] of recoil) { const k = v * Math.exp(-10 * dt); if (k < 0.01) recoil.delete(id); else recoil.set(id, k); }
    fpKick *= Math.exp(-12 * dt);
    let beams = 0;
    for (const u of world.units) {
      const m = view(u).mesh;
      const y = u.air ? 6 + Math.sin(time * 3 + u.id) * 0.4 : u.type === 'bot' || u.type === 'rocket' ? Math.abs(Math.sin(time * 9 + u.id)) * 0.2 : 0;
      m.position.set(u.x, y, u.z);
      m.rotation.y = u.heading;
      const rc = recoil.get(u.id) || 0; // kick back and tip up a little after each shot
      if (rc > 0.01) {
        m.position.x -= Math.sin(u.heading) * KICK[u.type] * rc;
        m.position.z -= Math.cos(u.heading) * KICK[u.type] * rc;
        m.rotation.x = -TILT[u.type] * rc;
      } else m.rotation.x = 0;
      // A beam shows a worker building (yellow) or reclaiming (green).
      if (u.working && beams < 80) {
        const dx = u.working.x - u.x, dz = u.working.z - u.z, len = Math.hypot(dx, dz);
        const width = 0.18 + Math.abs(Math.sin(time * 14 + u.id)) * 0.16;
        put(beamMesh, beams++, u.x + dx / 2, 1.8, u.z + dz / 2, Math.atan2(dx, dz), width, width, len, u.type === 'builder' ? 0xffd45a : u.type === 'medic' ? 0x7dffa8 : 0x5ee08a);
      }
    }

    // Dust behind heavy vehicles, and smoke rising from fresh wrecks.
    for (const u of world.units) {
      if ((u.type === 'tank' || u.type === 'artillery') && Math.random() < dt * 4 && (u.vx || u.vz) && (u.x - focus.x) ** 2 + (u.z - focus.z) ** 2 < 6400) {
        puff(u.x - Math.sin(u.heading) * 3, 0.4, u.z - Math.cos(u.heading) * 3, 1, 1.2, 'dust');
      }
    }
    smolder -= dt;
    if (smolder <= 0) {
      smolder = 0.12;
      for (const k of world.wrecks) if (k.age < 28 && (k.x - focus.x) ** 2 + (k.z - focus.z) ** 2 < 6000 && Math.random() < 0.45) puff(k.x, 1, k.z, 1, 1.5, 'smoke');
    }

    const wreckIds = new Set();
    for (const k of world.wrecks) {
      wreckIds.add(k.id);
      if (wreckViews.has(k.id)) continue;
      const hulk = new THREE.Mesh(Models[k.what](k.team).geometry, rubbleMat);
      hulk.position.set(k.x, k.what === 'gunship' ? 0.3 : -0.3, k.z);
      hulk.rotation.set(0.12, k.heading, 0.18);
      hulk.scale.y = 0.55;
      scene.add(hulk);
      wreckViews.set(k.id, hulk);
    }
    for (const [id, m] of wreckViews) if (!wreckIds.has(id)) { scene.remove(m); wreckViews.delete(id); }
    for (const b of world.buildings) {
      if (b.hp <= 0) continue;
      const v = view(b);
      v.mesh.position.set(b.x, 0, b.z);
      v.mesh.rotation.y = b.kind === 'turret' ? b.heading : b.kind === 'nano' && b.working
        ? Math.atan2(b.working.x - b.x, b.working.z - b.z) : b.team ? 0 : Math.PI;
      // Construction turrets spray green at the factory they are helping.
      if (b.kind === 'nano' && b.working && beams < 80) {
        const dx = b.working.x - b.x, dz = b.working.z - b.z, len = Math.hypot(dx, dz);
        const width = 0.12 + Math.abs(Math.sin(time * 11 + b.id)) * 0.14;
        put(beamMesh, beams++, b.x + dx / 2, 3.8, b.z + dz / 2, Math.atan2(dx, dz), width, width, len, 0x5ee08a);
      }
      v.mesh.scale.y = 0.15 + 0.85 * b.progress; // extractors rise as they are built
      if (b.kind === 'turret') {
        const rc = recoil.get(b.id) || 0;
        v.mesh.position.set(b.x - Math.sin(b.heading) * KICK.turret * rc, 0, b.z - Math.cos(b.heading) * KICK.turret * rc);
        v.mesh.rotation.x = -TILT.turret * rc;
      }
      const f = Math.max(0.001, b.hp / b.max);
      v.fill.scale.x = v.width * f;
      v.fill.position.x = (-v.width * (1 - f)) / 2;
      v.bar.visible = f < 1 || (b.team === 1 && b.kind !== 'mex' && b.kind !== 'nano');
    }
    finish(beamMesh, beams);

    // Health bars over units hit in the last 2.5 seconds.
    let nb = 0;
    camera.getWorldDirection(hitPoint);
    const barRy = Math.atan2(hitPoint.x, hitPoint.z), bx = Math.cos(barRy), bz = -Math.sin(barRy);
    for (const u of world.units) {
      if (nb >= 160 || u.controlled || !u.hitAt || world.time - u.hitAt > 2.5 || u.hp >= u.max) continue;
      const f = clamp01(u.hp / u.max), w2 = u.r * 1.6 + 0.6, y = (BAR_Y[u.type] || 4) + (u.air ? 0 : 0);
      put(barBackMesh, nb, u.x, y, u.z, barRy, w2 + 0.15, 0.32, 0.12, 0x0c1114, 1);
      const off = -(1 - f) * w2 / 2;
      put(barFillMesh, nb, u.x + bx * off, y, u.z + bz * off, barRy, w2 * f, 0.22, 0.16, u.team ? (f < 0.35 ? 0xffd040 : 0xff5a44) : 0x3aa0ff, 1.3);
      nb++;
    }
    finish(barBackMesh, nb);
    finish(barFillMesh, nb);

    const live = new Set([...world.units, ...world.buildings.filter((b) => b.hp > 0)].map((e) => e.id));
    for (const [id, v] of views) {
      if (live.has(id)) continue;
      scene.remove(v.mesh);
      if (v.bar) scene.remove(v.bar);
      views.delete(id);
    }

    // Your unit is drawn like any other; it blinks while briefly shielded after a switch.
    // Artillery in first person uses an elevated chase view instead, so you can see where the shell lands.
    const t = Sim.TYPES[p.kind];
    const chase = firstPerson && p.alive && !!t.lob;
    if (p.alive) {
      const mine = view(p.unit);
      mine.mesh.visible = (!firstPerson || chase) && !(p.shield > 0 && Math.sin(time * 25) > 0.6);
      if (p.dashTime > 0 && running) burst(p.x, 0.5, p.z, 0x9fe8ff, 2, 2);
    }
    ring.visible = p.alive && (!firstPerson || chase);
    ring.position.set(p.x, 0.1, p.z);
    ring.scale.setScalar(p.r * 1.15);
    aimRing.visible = p.alive && !!t.lob;
    if (aimRing.visible) {
      const d = THREE.MathUtils.clamp(aimDist, t.minRange, t.range);
      aimRing.position.set(p.x + Math.sin(p.heading) * d, 0.2, p.z + Math.cos(p.heading) * d);
      aimRing.scale.setScalar(t.splash);
    }
    gun.visible = firstPerson && p.alive && !chase;
    gunBarrel.scale.x = gunBarrel.scale.z = (GUN_WIDTH[p.kind] || 0.14) * 0.7;
    gun.position.z = -1.0 + fpKick * 0.35;
    gun.rotation.x = fpKick * 0.1;

    let nl = 0, nh = 0, ns = 0, n = 0, mark = 0;
    const sinY = Math.sin(yaw), cosY = Math.cos(yaw);
    const fpShots = firstPerson && !chase && p.alive;
    const eyeY = FP_EYE[p.kind] || 3, tanY = fpTan(p.kind);
    const trail = (x, y, z, size, chance = 50) => {
      if (Math.random() < dt * chance && (x - focus.x) ** 2 + (z - focus.z) ** 2 < 9000) puff(x, y, z, 1, size, 'trail');
    };
    for (const s of world.shots) {
      if (nl >= 400 || nh >= 400 || ns >= 200) break;
      const blue = s.team === 0;
      if (s.lob) {
        const f = s.age / s.dur;
        const y = s.y0 + Math.sin(f * Math.PI) * 20 - f * (s.y0 - 0.6);
        put(shellMesh, ns++, s.x, y, s.z, 0, 1.2, 1.2, 1.2, blue ? 0xcdeeff : 0xffc070, 2.4);
        put(haloMesh, nh++, s.x, y, s.z, 0, 3, 3, 3, blue ? 0x2a9bff : 0xff7a20, 1);
        trail(s.x, y, s.z, 1.4);
        if (mark < marks.length && (s.team === 1 || s.mine)) {
          const m = marks[mark++];
          m.visible = true;
          m.material = s.team ? markMat : myMarkMat;
          m.position.set(s.tx, 0.2, s.tz);
          m.scale.setScalar(s.splash * (1.25 - 0.25 * f));
        }
        continue;
      }
      // Shots start at the barrel and settle toward the height of the targets.
      const d = Math.hypot(s.x - s.ox, s.z - s.oz);
      let x = s.x, y = s.y0 + (1.4 - s.y0) * clamp01(d / (s.range * 0.6)), z = s.z;
      if (fpShots && s.mine) { // follow the crosshair sight line, leaving from the gun at the lower right
        if (d < 2.6) continue;
        const k = clamp01(1 - (d - 2.7) / 14);
        y = eyeY - d * tanY - 0.52 * k;
        x += cosY * 0.62 * k;
        z -= sinY * 0.62 * k;
      }
      const ry = Math.atan2(s.vx, s.vz), sn = Math.sin(ry), cs = Math.cos(ry);
      const streak = (w, len, core, halo, hw, hl, glowK = 2.2) => {
        put(laserMesh, nl++, x, y, z, ry, w, w, len, core, glowK);
        put(haloMesh, nh++, x, y, z, ry, hw, hw, hl, halo, 1);
      };
      if (s.kind === 'rocket') { // a missile with a flame and a smoke trail
        put(shellMesh, ns++, x, y, z, ry, 0.5, 0.5, 1.9, 0xdadcd8, 1);
        put(haloMesh, nh++, x - sn * 1.1, y, z - cs * 1.1, ry, 0.9, 0.9, 1.8, 0xff8a30, 1.6);
        trail(x - sn * 1.3, y, z - cs * 1.3, 0.9);
      } else if (s.kind === 'tank') { // a big glowing shell
        put(shellMesh, ns++, x, y, z, ry, 0.9, 0.9, 3.2, blue ? 0xa8ecff : 0xffc060, 2.6);
        put(haloMesh, nh++, x, y, z, ry, 2.4, 2.4, 4.6, blue ? 0x2a9bff : 0xff7a20, 1);
        trail(x - sn * 1.8, y, z - cs * 1.8, 1.1);
      } else if (s.kind === 'commander') { // a ball of energy
        put(shellMesh, ns++, x, y, z, ry, 2.8, 2.8, 3.4, 0xfff2c0, 3);
        put(haloMesh, nh++, x, y, z, ry, 6.5, 6.5, 8, 0xffb030, 1.2);
        trail(x - sn * 2, y, z - cs * 2, 2.6, 70);
      } else if (s.kind === 'laser') { // the commander's piercing beam: long, bright and wide
        streak(0.34, 15, blue ? 0xe4f9ff : 0xffe4d8, blue ? 0x2a9bff : 0xff2a10, 1.7, 17, 3);
      } else if (s.kind === 'turret') streak(0.22, 4.2, blue ? 0xb8f4ff : 0xffd8c0, blue ? 0x2a9bff : 0xff3a1a, 0.9, 5.5);
      else if (s.kind === 'gunship') streak(0.1, 1.7, blue ? 0xd8f2ff : 0xfff0b0, blue ? 0x58b4ff : 0xff9a20, 0.35, 2.4, 2);
      else streak(0.12, 2.8, blue ? 0xb8f4ff : 0xffd8c0, blue ? 0x2a9bff : 0xff3a1a, 0.55, 3.8); // bot laser
    }
    for (let i = mark; i < marks.length; i++) marks[i].visible = false;
    // Nukes: a missile that climbs out of sight and screams back down onto a pulsing warning ring.
    world.nukes.forEach((q, i) => {
      const f = q.age / q.dur, y = 3 + Math.sin(f * Math.PI) * 140;
      if (ns < 200 && nh < 400) {
        // A slim warhead with a small hot glow; it is hidden for its last moment so it never sits on the ground.
        if (f < 0.97) {
          put(shellMesh, ns++, q.x, y, q.z, 0, 1, 3, 1, q.team ? 0xffb070 : 0xb8e4ff, 2.2);
          put(haloMesh, nh++, q.x, y, q.z, 0, 2.2, 3.4, 2.2, q.team ? 0xff6a20 : 0x3aa0ff, 0.9);
        }
        trail(q.x, y - 3, q.z, 3, 90);
      }
      const r = nukeRings[i];
      if (!r) return;
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(time * (6 + f * 14)));
      r.outer.material.color.copy(lin(q.team ? 0xff3a20 : 0x3aa0ff)).multiplyScalar(1.5);
      r.outer.material.opacity = pulse;
      r.outer.visible = r.inner.visible = true;
      r.outer.position.set(q.tx, 0.3, q.tz); r.outer.scale.setScalar(Sim.NUKE.radius);
      r.inner.position.set(q.tx, 0.32, q.tz); r.inner.scale.setScalar(Sim.NUKE.kill * (1 - f) + 1);
    });
    for (let i = world.nukes.length; i < nukeRings.length; i++) nukeRings[i].outer.visible = nukeRings[i].inner.visible = false;
    // Your own nuke, when ready: a blue ring shows where it would land.
    const showAim = running && world.teams[0].nukeReady && p.alive && !Input.touch;
    nukeAim.visible = showAim;
    if (showAim) {
      const at = nukeTarget(p);
      if (at) { nukeAim.position.set(at.x, 0.35, at.z); nukeAim.scale.setScalar(Sim.NUKE.radius); nukeAim.material.opacity = 0.5 + 0.3 * Math.sin(time * 5); }
      else nukeAim.visible = false;
    }
    finish(laserMesh, nl);
    finish(haloMesh, nh);
    finish(shellMesh, ns);

    n = 0;
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i];
      s.vy -= 18 * dt;
      s.x += s.vx * dt; s.y = Math.max(0.1, s.y + s.vy * dt); s.z += s.vz * dt;
      if ((s.life -= dt) <= 0) { sparks.splice(i, 1); continue; }
      put(sparkMesh, n++, s.x, s.y, s.z, s.life * 9, s.size, s.size, s.size, s.color);
    }
    finish(sparkMesh, n);

    n = 0;
    for (let i = smokes.length - 1; i >= 0; i--) {
      const q = smokes[i];
      q.life -= dt;
      if (q.life <= 0) { smokes.splice(i, 1); continue; }
      const f = 1 - q.life / q.max, drag = Math.exp(-1.6 * dt);
      q.vx *= drag; q.vz *= drag; q.vy *= q.kind === 'fire' ? drag : 0.98;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      const grow = q.size * (q.kind === 'flash' ? 0.5 + f * 1.2 : q.kind === 'trail' ? 0.6 + f * 0.8 : 0.4 + f * 1.25) * Math.min(1, q.life * (q.kind === 'flash' ? 20 : 2.5));
      let r, g, b;
      if (q.kind === 'dirt') q.vy -= 14 * dt;
      if (q.kind === 'fire') { const t = clamp01(f * 1.5); r = 3 - 2.8 * t; g = 1.5 - 1.4 * t; b = 0.4 - 0.35 * t; }
      else if (q.kind === 'flash') { const t = 1 - f; r = 5 * t; g = 4 * t; b = 2.2 * t; }
      else if (q.kind === 'trail') { const t = 1 - f; r = 0.2 + 1.7 * t; g = 0.18 + 0.8 * t; b = 0.16 + 0.15 * t; }
      else if (q.kind === 'dirt') { r = 0.3; g = 0.22; b = 0.14; }
      else if (q.kind === 'dust') { r = 0.34; g = 0.28; b = 0.2; }
      else { const t = 0.2 - f * 0.1; r = t; g = t * 0.97; b = t * 0.93; }
      dummy.position.set(q.x, q.y, q.z); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(grow); dummy.updateMatrix();
      smokeMesh.setMatrixAt(n, dummy.matrix);
      smokeMesh.setColorAt(n, tint.setRGB(r, g, b));
      n++;
    }
    finish(smokeMesh, n);

    const k = 1 - Math.exp(-8 * dt);
    focus.x += (p.x - focus.x) * k;
    focus.z += (p.z - focus.z) * k;
    shake = Math.max(0, shake - dt * 2.5);
    const jx = (Math.random() - 0.5) * shake, jy = (Math.random() - 0.5) * shake;
    const attract = !running && !$('start').hidden;
    if (attract) { // the start screen: a slow orbit over the battle
      const a = time * 0.035;
      camera.position.set(Math.sin(a) * 95 + jx, 46 + jy, Math.cos(a) * 95);
      camera.lookAt(0, 0, Math.cos(a) * 12);
    } else if (chase) { // elevated view behind the artillery, looking at the spot where the shell will land
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      camera.position.set(p.x - sin * 17 + jx, 22 + jy, p.z - cos * 17);
      camera.lookAt(p.x + sin * aimDist, 0, p.z + cos * aimDist);
    } else if (firstPerson && p.alive) {
      const eye = FP_EYE[p.kind], sin = Math.sin(yaw), cos = Math.cos(yaw);
      camera.position.set(p.x + jx * 0.4, eye + jy * 0.4, p.z);
      camera.lookAt(p.x + sin * 20, eye - 20 * fpTan(p.kind), p.z + cos * 20);
    } else {
      camera.position.set(focus.x * 0.85 + jx, 22 * zoom + jy, focus.z + 24 * zoom);
      camera.lookAt(focus.x * 0.85 + jx, 0, focus.z - 11);
    }
    camera.updateMatrixWorld();
    sun.position.set(focus.x + SUN_DIR.x * 80, SUN_DIR.y * 80, focus.z + SUN_DIR.z * 80);
    skyGroup.position.copy(camera.position);
    for (const c of clouds) { c.position.x += dt * 3; if (c.position.x > 520) c.position.x = -520; }
    sun.target.position.set(focus.x, 0, focus.z);
  }

  // ---------- HUD ----------
  const map = $('map').getContext('2d');
  function drawMap() {
    const W = 60, H = 180, X = (x) => ((x + BOUNDS.x) / (BOUNDS.x * 2)) * (W - 8) + 4, Z = (z) => ((z + BOUNDS.z) / (BOUNDS.z * 2)) * (H - 8) + 4;
    map.clearRect(0, 0, W, H);
    const colors = ['#3aa0ff', '#ff5a44'];
    map.fillStyle = '#e8f1f5';
    map.fillStyle = 'rgba(80,150,180,.7)';
    for (const o of Sim.OBSTACLES) if (o.kind === 'water') map.fillRect(X(o.x) - 4, Z(o.z) - 3, 8, 6);
    map.fillStyle = 'rgba(160,160,150,.6)';
    for (const o of Sim.OBSTACLES) if (o.kind !== 'water') map.fillRect(X(o.x) - 1, Z(o.z) - 1, 2, 2);
    map.fillStyle = '#e8f1f5';
    for (const spot of world.spots) if (!spot.mex) map.fillRect(X(spot.x) - 1.5, Z(spot.z) - 1.5, 3, 3);
    for (const b of world.buildings) {
      if (b.hp <= 0) continue;
      map.fillStyle = colors[b.team];
      const s = b.kind === 'factory' ? 7 : 4;
      map.fillRect(X(b.x) - s / 2, Z(b.z) - s / 2, s, s);
    }
    for (const u of world.units) {
      if (u.type === 'medic') { map.fillStyle = '#7dffa8'; map.fillRect(X(u.x) - 2, Z(u.z) - 2, 4, 4); map.strokeStyle = colors[u.team]; map.lineWidth = 1; map.strokeRect(X(u.x) - 2.5, Z(u.z) - 2.5, 5, 5); continue; }
      map.fillStyle = colors[u.team];
      map.fillRect(X(u.x) - 1, Z(u.z) - 1, 2, 2);
    }
    map.strokeStyle = '#ffc94a';
    map.lineWidth = 2;
    map.beginPath();
    const mx = X(world.player.x), mz = Z(world.player.z), h = world.player.heading;
    map.arc(mx, mz, 4, 0, Math.PI * 2);
    map.moveTo(mx, mz);
    map.lineTo(mx + Math.sin(h) * 10, mz + Math.cos(h) * 10);
    map.stroke();
  }
  function hud(dt) {
    const p = world.player;
    $('unit').textContent = p.alive ? `${UNIT_INFO[p.kind][0]} ${Math.ceil(p.hp)} / ${p.max}` : 'No unit';
    $('hp').style.width = (p.hp / p.max) * 100 + '%';
    $('hp').style.background = p.hp < p.max * 0.35 ? '#ff5a44' : '#3aa0ff';
    $('load').style.width = (1 - p.reload / Sim.TYPES[p.kind].cool) * 100 + '%';
    $('cool').style.width = (1 - p.dashCool / Sim.PLAYER.dodgeCool) * 100 + '%';
    $('enemy').textContent = `Enemy: ${world.count(1, 'factory')} factories · ${world.homeMex(1)} base mex`;
    $('ours').textContent = `Yours: ${world.count(0, 'factory')} factories · ${world.homeMex(0)} base mex`;
    for (const [team, name] of [[0, 'blue'], [1, 'red']]) {
      const T = world.teams[team];
      $(name + 'Bar').style.height = Math.min(100, (T.income / 45) * 100) + '%';
      $(name + 'Rate').textContent = `+${Math.round(T.income)}/s`;
      $(name + 'Mex').textContent = `${world.count(team, 'mex')} mex`;
      $(name + 'Power').textContent = `${Math.round(T.power)}/s`;
      $(name + 'Army').textContent = `${world.armySize(team)}/${world.armyLimit(team)}`;
    }
    const bonus = Math.round((world.teams[1].bonus - 1) * 100);
    $('bonus').textContent = bonus ? `Red ${bonus > 0 ? '+' : ''}${bonus}%` : '';
    // Say which side of the economy is holding production back.
    const mine = world.teams[0];
    const flow = mine.metal < 5 && mine.spend < mine.power * 0.9 ? ['Need mex', '#ff8a70']
      : mine.full ? ['Army full', '#a9d3ff']
      : mine.metal > 200 ? ['Need build', '#ffc94a'] : ['Balanced', '#7ff0a8'];
    $('flow').textContent = flow[0];
    $('flow').style.color = flow[1];
    $('stock').textContent = `Stored ${Math.floor(world.teams[0].metal)}`;
    const reclaimed = Math.round(world.teams[0].reclaimed);
    $('reclaim').textContent = reclaimed > 0 ? `Reclaim +${reclaimed}/s` : '';
    if (!p.alive && !world.over) $('center').textContent = p.wait > 0 ? 'Unit destroyed. Switching to a nearby unit…' : 'Waiting for your factories to build a unit…';
    toastTime -= dt;
    if (toastTime <= 0) $('toast').textContent = '';
    announceTime -= dt;
    if (announceTime <= 0) $('announce').classList.remove('on');
    // Hit marker: at the crosshair in first person, at the cursor otherwise.
    hitTime = Math.max(0, hitTime - dt);
    const hm = $('hitmark');
    hm.style.opacity = hitTime > 0 && !Input.touch ? 1 : 0;
    if (hitTime > 0 && !firstPerson) { hm.style.left = ((Input.mouse.x + 1) / 2) * 100 + '%'; hm.style.top = ((1 - Input.mouse.y) / 2) * 100 + '%'; }
    else if (firstPerson) { hm.style.left = '50%'; hm.style.top = '50%'; }
    whiteout = Math.max(0, whiteout - dt * 0.8);
    $('whiteout').style.opacity = whiteout;
    // Abilities and their recharge.
    const T0 = world.teams[0];
    const setAb = (id, f, ready) => { const el = $(id); el.querySelector('.fill').style.width = clamp01(f) * 100 + '%'; el.classList.toggle('ready', !!ready); };
    setAb('abDodge', 1 - p.dashCool / Sim.PLAYER.dodgeCool, p.dashCool === 0);
    setAb('abSwitch', 1 - (p.swap || 0) / Sim.PLAYER.swapCool, !p.swap);
    setAb('abNuke', T0.nuke, T0.nukeReady);
    $('abNuke').querySelector('.name').textContent = T0.nukeReady ? 'Nuke ready' : world.buildings.some((b) => b.kind === 'silo' && b.team === 0 && b.hp > 0) ? `Nuke ${Math.floor(T0.nuke * 100)}%` : 'Silo lost';
    const isCmd = p.alive && p.kind === 'commander';
    $('abDgun').hidden = !isCmd;
    if (isCmd) setAb('abDgun', 1 - p.dgun / Sim.TYPES.commander.laser.cool, p.dgun <= 0);
    $('nukeBtn').hidden = !(Input.touch && T0.nukeReady && p.alive);
    $('dgunBtn').hidden = !(Input.touch && isCmd);
    document.body.classList.toggle('both', !$('nukeBtn').hidden && !$('dgunBtn').hidden);
    if (Input.touch) { $('miniBlue').textContent = `+${Math.round(world.teams[0].income)}`; $('miniRed').textContent = `+${Math.round(world.teams[1].income)}`; }
    // Red nuke countdown.
    const incoming = world.nukes.find((q) => q.team === 1);
    $('nukeWarn').hidden = !incoming || !running;
    if (incoming) $('nukeWarn').textContent = `Nuclear launch detected · ${Math.max(0, incoming.dur - incoming.age).toFixed(1)}s`;
    scoreTimer -= dt;
    if (scoreTimer <= 0) { scoreTimer = 0.25; $('scoreLine').textContent = `Score ${world.score().total.toLocaleString()} · Kills ${world.kills}`; }
    hurt = Math.max(0, hurt - dt);
    $('flash').style.opacity = hurt * 2.4;
    if ((mapTimer -= dt) <= 0) { drawMap(); mapTimer = 0.15; }
  }

  // ---------- Leaderboard ----------
  let boardFilter = '';
  const RESULT = { win: 'Win', loss: 'Loss' };
  function fmtTime(t) { return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; }
  function renderBoard(table, note, diff) {
    const rows = Board.top(diff, 10);
    table.textContent = '';
    const head = table.insertRow();
    for (const [h, cls] of [['#', 'rank'], ['Callsign', ''], ['Score', 'num'], ['Mode', ''], ['Result', '']]) {
      const th = document.createElement('th'); th.textContent = h; if (cls) th.className = cls; head.appendChild(th);
    }
    rows.forEach((r, i) => {
      const tr = table.insertRow();
      if (Board.shared && r.id === Board.me) tr.className = 'me';
      const cells = [[String(i + 1), 'rank'], [r.callsign, 'name'], [r.score.toLocaleString(), 'num'], [r.difficulty[0].toUpperCase() + r.difficulty.slice(1), ''], [`${RESULT[r.result]} ${fmtTime(r.time)}`, r.result]];
      for (const [v, cls] of cells) { const td = tr.insertCell(); td.textContent = v; if (cls) td.className = cls; }
    });
    const st = Board.status;
    note.textContent = !rows.length && st !== 'loading' ? 'No scores yet. Finish a battle and post yours.'
      : st === 'loading' ? 'Loading the shared leaderboard…'
      : st === 'slow' ? 'The shared leaderboard is not answering yet.'
      : st === 'error' ? 'Could not load the shared leaderboard. Showing this device\'s runs.'
      : st === 'local' ? 'Showing the best runs on this device.'
      : 'Everyone\'s best run. Yours is highlighted.';
  }
  function renderBoards() {
    renderBoard($('startBoard'), $('startBoardNote'), '');
    renderBoard($('endBoard'), $('endBoardNote'), boardFilter);
  }
  Board.onChange(renderBoards);
  for (const chip of document.querySelectorAll('.chip')) {
    chip.addEventListener('click', () => {
      boardFilter = chip.dataset.diff;
      for (const c of document.querySelectorAll('.chip')) c.setAttribute('aria-pressed', String(c === chip));
      renderBoards();
    });
  }

  let lastResult = null;
  function endBattle() {
    running = false;
    if (document.pointerLockElement) document.exitPointerLock();
    Input.reset();
    const won = world.over === 'win';
    Sound.stopMusic();
    Sound.jingle(won);
    const sc = world.score(), S = world.stats;
    lastResult = { score: sc.total, difficulty: world.difficulty, result: won ? 'win' : 'loss', time: world.time, kills: world.kills };
    $('endEyebrow').textContent = `${world.difficulty}${world.friendlyFire ? ' · friendly fire' : ''} · ${fmtTime(world.time)}`;
    $('endTitle').textContent = won ? 'Victory' : 'Defeat';
    $('endTitle').className = won ? 'win' : 'loss';
    $('endText').textContent = won ? 'Their factories and extractors are rubble.' : 'Your base has fallen. The red army holds the field.';
    // Score breakdown.
    const parts = $('scoreParts');
    parts.textContent = '';
    for (const [k, v] of [['Destroyed', sc.parts.destroyed], ['Medics killed', sc.parts.medics], ['Best streak', sc.parts.streak], ['Victory', sc.parts.victory], ['Speed bonus', sc.parts.speed]]) {
      if (!v) continue;
      const a = document.createElement('div'); a.textContent = k;
      const b = document.createElement('div'); b.className = 'v'; b.textContent = v.toLocaleString();
      parts.append(a, b);
    }
    const m1 = document.createElement('div'); m1.textContent = `${world.difficulty[0].toUpperCase() + world.difficulty.slice(1)} multiplier`;
    const m2 = document.createElement('div'); m2.className = 'v'; m2.textContent = `×${sc.mult}`;
    parts.append(m1, m2);
    // Count the total up for a little drama.
    const total = $('scoreTotal'), t0 = performance.now();
    (function tick(now) {
      const f = clamp01((now - t0) / 1200);
      total.textContent = Math.round(sc.total * (1 - Math.pow(1 - f, 3))).toLocaleString();
      if (f < 1) requestAnimationFrame(tick);
    })(t0);
    const grid = $('statGrid');
    grid.textContent = '';
    for (const [k, v] of [['Kills', world.kills], ['Accuracy', `${Math.round(sc.accuracy * 100)}%`], ['Best streak', S.bestStreak],
      ['Buildings', S.buildings], ['Medics', S.medics], ['Nuke kills', S.nukeKills], ['Damage', Math.round(S.damage).toLocaleString()], ['Units lost', world.deaths], ['Time', fmtTime(world.time)]]) {
      const box = document.createElement('div'); box.className = 'stat';
      const a = document.createElement('div'); a.className = 'v'; a.textContent = v;
      const b = document.createElement('div'); b.className = 'k'; b.textContent = k;
      box.append(a, b); grid.appendChild(box);
    }
    $('callsign').value = Board.lastCallsign();
    $('postBtn').disabled = false;
    $('postNote').textContent = 'Post to put this run on the leaderboard.';
    boardFilter = '';
    for (const c of document.querySelectorAll('.chip')) c.setAttribute('aria-pressed', String(c.dataset.diff === ''));
    renderBoards();
    $('center').textContent = '';
    $('nukeWarn').hidden = true;
    setTimeout(() => { $('end').hidden = false; $('callsign').focus(); }, 1500);
  }
  $('postForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!lastResult) return;
    const callsign = Board.cleanCallsign($('callsign').value);
    Board.rememberCallsign(callsign);
    $('postBtn').disabled = true;
    $('postNote').textContent = 'Posting…';
    const r = await Board.submit({ ...lastResult, callsign });
    const rank = Board.top('', 50).findIndex((x) => Board.shared ? x.id === Board.me : x.score === lastResult.score) + 1;
    $('postNote').textContent = r.shared
      ? (r.improved ? `Posted${rank ? `: you're #${rank}` : ''}.` : `Saved. Your best of ${r.best.toLocaleString()} still stands.`)
      : r.reason === 'readonly' ? 'Saved on this device. Posting to the shared board needs contributor access to this page.'
      : r.reason === 'offline' ? 'Saved on this device. Open it signed in on claude.ai to post to the shared board.'
      : 'Could not reach the shared board, so it was saved on this device.';
    renderBoards();
  });

  function start() {
    document.body.classList.remove('menu');
    $('start').hidden = true;
    $('end').hidden = true;
    $('pause').hidden = true;
    Sound.init();
    newBattle();
    energy = 0;
    medicSeen[0] = medicSeen[1] = false;
    Sound.startMusic();
    running = true;
    toast(friendlyFire ? 'Friendly fire is on. Watch your aim.' : 'Hold the metal. Destroy their factories.');
    Input.focus();
  }
  function toStartScreen() {
    document.body.classList.add('menu');
    running = false;
    Sound.stopMusic();
    $('pause').hidden = true;
    $('end').hidden = true;
    $('start').hidden = false;
    newBattle();
  }
  $('quit').addEventListener('click', toStartScreen);
  $('pauseBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); pause('Paused.'); });
  $('ecoMini').addEventListener('pointerdown', (e) => { e.preventDefault(); document.body.classList.toggle('ecoOpen'); });
  // The pause menu holds the settings that used to crowd the screen on phones.
  function refreshPauseMenu() {
    $('pSound').textContent = `Sound: ${Sound.prefs.music || Sound.prefs.sfx ? 'on' : 'off'}`;
    $('pView').textContent = `View: ${firstPerson ? 'first person' : 'top'}`;
  }
  $('pSound').addEventListener('click', () => { const on = !(Sound.prefs.music || Sound.prefs.sfx); Sound.setMusic(on); Sound.setSfx(on); refreshSound(); refreshPauseMenu(); });
  $('pView').addEventListener('click', () => { setView(!firstPerson); refreshPauseMenu(); });
  $('optQuality').addEventListener('change', (e) => applyQuality(e.target.value));
  $('play').addEventListener('click', start);
  $('again').addEventListener('click', start);
  $('change').addEventListener('click', toStartScreen);

  // Pause when the player clicks away, so the battle does not run on without them.
  function pause(why = 'The game lost keyboard focus.') {
    if (!running || world.over) return;
    running = false;
    Sound.pause();
    $('pauseText').textContent = why;
    refreshPauseMenu();
    $('audioDiag').textContent = Sound.diag();
    $('pause').hidden = false;
    $('resume').focus();
  }
  window.addEventListener('blur', () => { if (!Input.touch) pause(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) pause('Paused while the page was hidden.'); });
  $('resume').addEventListener('click', () => {
    $('pause').hidden = true;
    Input.reset();
    running = true;
    Sound.resume();
    Input.focus();
  });

  const IDLE = { mx: 0, my: 0 };
  let last = performance.now(), time = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now; time += dt;
    if (running) {
      world.step(dt, readControls(dt));
      handleEvents();
      // Music gets more intense as the fighting heats up; sounds are placed around whoever is watching.
      energy *= Math.exp(-dt / 5);
      Sound.setIntensity(Math.max(0, Math.min(1, 0.25 + energy / 6)));
      const me = world.player;
      if (firstPerson && me.alive) Sound.setListener(me.x, me.z, yaw); else Sound.setListener(focus.x, focus.z, Math.PI);
      if (world.over) endBattle();
    } else if (!$('start').hidden) { // start screen: the armies fight on their own behind the menu
      if (world.over) newBattle();
      world.step(dt, IDLE);
      handleEvents(true);
    }
    Sound.tick(dt);
    if (running && Sound.blocked && toastTime <= 0) toast('Your device paused the sound. Tap or press any key to bring it back.');
    draw(dt, time);
    hud(dt);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  newBattle();
  document.body.classList.add('menu');
  setView(firstPerson);
  applyQuality(quality);
  renderBoards();
  Board.connect();
  requestAnimationFrame(frame);

  // Handle for testing from the browser console.
  window.__game = { get world() { return world; }, Input, renderer, Sound };
})();
