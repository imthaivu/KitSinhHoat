// 3D Glass Tumbler & Lottery Balls Engine (Three.js)
(function () {
  'use strict';

  // Tumbler geometry constants (matching reference blueprint proportions)
  const CHAMBER_R = 0.92;
  const CHAMBER_H = 1.45;
  const HALF_H = CHAMBER_H / 2; // 0.725
  const BALL_R = 0.20;
  const SIDE_TUBE_X = -1.32;
  const SIDE_TUBE_R = 0.225;
  const SIDE_TUBE_TOP = HALF_H + 3.00;
  const SIDE_TUBE_BOTTOM = -HALF_H + 0.40;
  const TOP_TUBE_R = 0.25;
  const TOP_COLLAR_Y = HALF_H + CHAMBER_R + 0.50; // ~2.145
  const CUP_REST_Y = TOP_COLLAR_Y + 0.205; // ~2.35
  const DOME_TOP_Y = HALF_H + CHAMBER_R; // ~1.645
  const TOP_TUBE_BOTTOM = HALF_H + Math.sqrt(CHAMBER_R * CHAMBER_R - TOP_TUBE_R * TOP_TUBE_R) - 0.04; // ~1.57
  const TOP_TUBE_TOP = TOP_COLLAR_Y + 0.02; // ~2.165
  const INLET_Y = DOME_TOP_Y - BALL_R - 0.02; // ~1.425

  // Physics constants
  const FIXED_DT = 1 / 120;
  const MAX_SUBSTEPS = 4;
  const SOLVER_ITERS = 4;
  const GRAVITY = -16.0;
  const MAX_SPEED = 8.2;
  const MAX_ANG_SPEED = 22.0;

  let renderer = null;
  let canvas = null;
  let envMap = null;
  let animFrameId = null;
  let lastTime = performance.now();
  let physicsAccumulator = 0;
  let simTime = 0;
  const tumblers = [];

  // Shared geometries & texture cache
  const sharedGeo = {};
  const ballTextureCache = new Map();

  // Reusable scratch math objects (zero per-frame GC allocation)
  const hasThree = typeof THREE !== 'undefined';
  const _v1 = hasThree ? new THREE.Vector3() : null;
  const _v2 = hasThree ? new THREE.Vector3() : null;
  const _axis = hasThree ? new THREE.Vector3() : null;
  const _q1 = hasThree ? new THREE.Quaternion() : null;
  const _identityQuat = hasThree ? new THREE.Quaternion() : null;
  const _zNeg = hasThree ? new THREE.Vector3(0, 0, -1) : null;

  function getSharedGeometries() {
    if (sharedGeo.ball) return sharedGeo;
    sharedGeo.ball = new THREE.SphereGeometry(BALL_R, 28, 20);
    sharedGeo.chamberCyl = new THREE.CylinderGeometry(CHAMBER_R, CHAMBER_R, CHAMBER_H, 48, 1, true);
    sharedGeo.chamberDome = new THREE.SphereGeometry(CHAMBER_R, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    sharedGeo.chamberBowl = new THREE.SphereGeometry(CHAMBER_R, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    sharedGeo.flangeRing = new THREE.TorusGeometry(CHAMBER_R + 0.045, 0.05, 16, 48);
    sharedGeo.flangeLip = new THREE.CylinderGeometry(CHAMBER_R + 0.09, CHAMBER_R + 0.09, 0.05, 48, 1, true);

    const topTubeLen = TOP_TUBE_TOP - TOP_TUBE_BOTTOM;
    sharedGeo.topTube = new THREE.CylinderGeometry(TOP_TUBE_R, TOP_TUBE_R, topTubeLen, 32, 1, true);
    sharedGeo.topCollar = new THREE.CylinderGeometry(0.37, 0.37, 0.06, 36);
    sharedGeo.topCup = new THREE.CylinderGeometry(0.275, 0.335, 0.38, 32, 1, true);
    sharedGeo.topCupRim = new THREE.TorusGeometry(0.275, 0.024, 12, 32);
    sharedGeo.sideTube = new THREE.CylinderGeometry(SIDE_TUBE_R, SIDE_TUBE_R, SIDE_TUBE_TOP - SIDE_TUBE_BOTTOM, 32, 1, true);
    sharedGeo.sideTubeRim = new THREE.TorusGeometry(SIDE_TUBE_R, 0.024, 12, 32);
    sharedGeo.sideCollar = new THREE.BoxGeometry(0.58, 0.06, 0.50);

    // Visual elbow stops cleanly at chamber wall; radius matches SIDE_TUBE_R (> BALL_R)
    const visualElbowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(SIDE_TUBE_X, SIDE_TUBE_BOTTOM, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.02, SIDE_TUBE_BOTTOM - 0.25, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.18, -HALF_H + 0.03, 0),
      new THREE.Vector3(-CHAMBER_R + 0.04, -HALF_H - 0.02, 0),
    ]);
    sharedGeo.sideElbow = new THREE.TubeGeometry(visualElbowCurve, 24, SIDE_TUBE_R, 20, false);

    // Logical ball feed path extends smoothly into the chamber interior (no wall snap)
    const feedCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(SIDE_TUBE_X, SIDE_TUBE_BOTTOM, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.02, SIDE_TUBE_BOTTOM - 0.25, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.18, -HALF_H + 0.03, 0),
      new THREE.Vector3(-CHAMBER_R + 0.04, -HALF_H - 0.02, 0),
      new THREE.Vector3(-CHAMBER_R + BALL_R + 0.06, -HALF_H - 0.05, 0),
    ]);
    sharedGeo.feedCurve = feedCurve;
    sharedGeo.feedCurveLen = feedCurve.getLength();
    sharedGeo.feedVertLen = SIDE_TUBE_TOP - SIDE_TUBE_BOTTOM;

    // Leg strut & hook geometries
    sharedGeo.legStrut = new THREE.CylinderGeometry(0.038, 0.052, 1.15, 12);
    sharedGeo.legFoot = new THREE.CylinderGeometry(0.065, 0.075, 0.04, 16);
    sharedGeo.topHook = new THREE.BoxGeometry(0.08, 0.16, 0.08);
    return sharedGeo;
  }

  function createStudioEnvironment(glRenderer) {
    const pmrem = new THREE.PMREMGenerator(glRenderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x2a1418);

    const panelMat1 = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const panelMat2 = new THREE.MeshBasicMaterial({ color: 0xffe8cc });
    const panelMat3 = new THREE.MeshBasicMaterial({ color: 0xd8ecff });

    const topPanel = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), panelMat1);
    topPanel.position.set(0, 9, 0);
    topPanel.rotation.x = Math.PI / 2;
    envScene.add(topPanel);

    const leftStrip = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 14), panelMat1);
    leftStrip.position.set(-8, 2, 4);
    leftStrip.lookAt(0, 0, 0);
    envScene.add(leftStrip);

    const rightStrip = new THREE.Mesh(new THREE.PlaneGeometry(3.5, 14), panelMat2);
    rightStrip.position.set(8, 2, 4);
    rightStrip.lookAt(0, 0, 0);
    envScene.add(rightStrip);

    const rimStrip = new THREE.Mesh(new THREE.PlaneGeometry(6, 10), panelMat3);
    rimStrip.position.set(0, 4, -9);
    rimStrip.lookAt(0, 0, 0);
    envScene.add(rimStrip);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  function createBallTexture(num, hexColor) {
    const key = `${num}_${hexColor}`;
    if (ballTextureCache.has(key)) return ballTextureCache.get(key);

    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, shadeColor(hexColor, 18));
    grad.addColorStop(0.5, hexColor);
    grad.addColorStop(1, shadeColor(hexColor, -22));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Number medallions at front (u=0.25 -> x=128) and back (u=0.75 -> x=384)
    [w * 0.25, w * 0.75].forEach((cx) => {
      const cy = h * 0.5;
      const r = 56;

      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
      ctx.strokeStyle = shadeColor(hexColor, -25);
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.fillStyle = '#181010';
      ctx.font = '700 66px "Be Vietnam Pro", Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(num), cx, cy + 3);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.anisotropy = 4;
    ballTextureCache.set(key, tex);
    return tex;
  }

  function shadeColor(hex, percent) {
    let col = hex.replace('#', '');
    if (col.length === 3) col = col.split('').map(ch => ch + ch).join('');
    const num = parseInt(col, 16);
    const r = Math.min(255, Math.max(0, (num >> 16) + percent));
    const g = Math.min(255, Math.max(0, ((num >> 8) & 0x00ff) + percent));
    const b = Math.min(255, Math.max(0, (num & 0x0000ff) + percent));
    return `rgb(${r},${g},${b})`;
  }

  function createGlassMaterials() {
    const clearGlass = new THREE.MeshPhysicalMaterial({
      color: 0xf4faff,
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.05,
      reflectivity: 0.95,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 2.3,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    const backGlass = new THREE.MeshPhysicalMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0.11,
      roughness: 0.08,
      metalness: 0.02,
      clearcoat: 0.8,
      envMapIntensity: 1.4,
      depthWrite: false,
      side: THREE.BackSide,
    });

    const rimGlass = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.50,
      roughness: 0.12,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 2.4,
    });

    const legMat = new THREE.MeshPhysicalMaterial({
      color: 0xdbe8f0,
      transparent: true,
      opacity: 0.68,
      roughness: 0.16,
      metalness: 0.25,
      clearcoat: 0.9,
      envMapIntensity: 2.0,
    });

    return { clearGlass, backGlass, rimGlass, legMat };
  }

  function buildJarMeshGroup(mats) {
    const geo = getSharedGeometries();
    const jarGroup = new THREE.Group();

    // Main chamber (back & front shells for realistic double-wall glass depth)
    [mats.backGlass, mats.clearGlass].forEach((mat, idx) => {
      const order = idx === 0 ? 1 : 4;
      const cyl = new THREE.Mesh(geo.chamberCyl, mat);
      cyl.renderOrder = order;
      jarGroup.add(cyl);

      const dome = new THREE.Mesh(geo.chamberDome, mat);
      dome.position.y = HALF_H;
      dome.renderOrder = order;
      jarGroup.add(dome);

      const bowl = new THREE.Mesh(geo.chamberBowl, mat);
      bowl.position.y = -HALF_H;
      bowl.renderOrder = order;
      jarGroup.add(bowl);
    });

    // Top & bottom structural flange rings
    [HALF_H, -HALF_H].forEach((yPos) => {
      const ring = new THREE.Mesh(geo.flangeRing, mats.rimGlass);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = yPos;
      ring.renderOrder = 5;
      jarGroup.add(ring);

      const lip = new THREE.Mesh(geo.flangeLip, mats.rimGlass);
      lip.position.y = yPos;
      lip.renderOrder = 5;
      jarGroup.add(lip);
    });

    // 4 angled legs
    const legAngles = [0.65, Math.PI - 0.65, Math.PI + 0.65, -0.65];
    legAngles.forEach((ang) => {
      const topPt = new THREE.Vector3(Math.cos(ang) * 0.86, -HALF_H - 0.03, Math.sin(ang) * 0.86);
      const botPt = new THREE.Vector3(Math.cos(ang) * 1.28, -HALF_H - 1.06, Math.sin(ang) * 1.28);
      const midPt = new THREE.Vector3().addVectors(topPt, botPt).multiplyScalar(0.5);

      const strut = new THREE.Mesh(geo.legStrut, mats.legMat);
      strut.position.copy(midPt);
      strut.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3().subVectors(topPt, botPt).normalize()
      );
      strut.renderOrder = 3;
      jarGroup.add(strut);

      const foot = new THREE.Mesh(geo.legFoot, mats.rimGlass);
      foot.position.copy(botPt);
      foot.renderOrder = 3;
      jarGroup.add(foot);
    });

    // Top central exit tube (starts cleanly at dome apex, never protrudes inside chamber)
    const topTube = new THREE.Mesh(geo.topTube, mats.clearGlass);
    topTube.position.y = (TOP_TUBE_TOP + TOP_TUBE_BOTTOM) / 2;
    topTube.renderOrder = 4;
    jarGroup.add(topTube);

    // Top collar & hook lip
    const collar = new THREE.Mesh(geo.topCollar, mats.rimGlass);
    collar.position.y = TOP_COLLAR_Y;
    collar.renderOrder = 5;
    jarGroup.add(collar);

    const hook = new THREE.Mesh(geo.topHook, mats.rimGlass);
    hook.position.set(-0.35, TOP_COLLAR_Y - 0.08, 0);
    hook.rotation.z = 0.25;
    hook.renderOrder = 5;
    jarGroup.add(hook);

    // Top frustum display cup
    const cup = new THREE.Mesh(geo.topCup, mats.clearGlass);
    cup.position.y = TOP_COLLAR_Y + 0.20;
    cup.renderOrder = 5;
    jarGroup.add(cup);

    const cupRim = new THREE.Mesh(geo.topCupRim, mats.rimGlass);
    cupRim.rotation.x = Math.PI / 2;
    cupRim.position.y = TOP_COLLAR_Y + 0.37;
    cupRim.renderOrder = 5;
    jarGroup.add(cupRim);

    // Side feed tube (left)
    const sideTube = new THREE.Mesh(geo.sideTube, mats.clearGlass);
    sideTube.position.set(SIDE_TUBE_X, (SIDE_TUBE_TOP + SIDE_TUBE_BOTTOM) / 2, 0);
    sideTube.renderOrder = 4;
    jarGroup.add(sideTube);

    const sideRim = new THREE.Mesh(geo.sideTubeRim, mats.rimGlass);
    sideRim.rotation.x = Math.PI / 2;
    sideRim.position.set(SIDE_TUBE_X, SIDE_TUBE_TOP, 0);
    sideRim.renderOrder = 5;
    jarGroup.add(sideRim);

    const sideCollar = new THREE.Mesh(geo.sideCollar, mats.rimGlass);
    sideCollar.position.set(SIDE_TUBE_X + 0.16, SIDE_TUBE_BOTTOM, 0);
    sideCollar.renderOrder = 5;
    jarGroup.add(sideCollar);

    const elbow = new THREE.Mesh(geo.sideElbow, mats.clearGlass);
    elbow.renderOrder = 4;
    jarGroup.add(elbow);

    return jarGroup;
  }

  function ensureRenderer() {
    if (renderer) return;
    canvas = document.createElement('canvas');
    canvas.className = 'tumblers-3d-canvas';
    renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    envMap = createStudioEnvironment(renderer);
  }

  function disposeTumbler(t) {
    if (t.mats) {
      Object.values(t.mats).forEach((m) => { if (m && m.dispose) m.dispose(); });
    }
    if (t.balls) {
      t.balls.forEach((b) => {
        if (b.mesh && b.mesh.material && b.mesh.material.dispose) {
          b.mesh.material.dispose();
        }
      });
    }
  }

  function getSideTubeStackY(index) {
    const spacing = BALL_R * 2.02;
    const minY = SIDE_TUBE_BOTTOM + BALL_R + 0.02;
    return minY + index * spacing;
  }

  function getRestingChamberPos(index, count) {
    const maxR = CHAMBER_R - BALL_R - 0.02;
    const angle = (index / Math.max(1, count)) * Math.PI * 2 + index * 0.7;
    const ringR = count <= 4 ? 0.28 : (index % 2 === 0 ? 0.24 : 0.48);
    const x = Math.cos(angle) * ringR;
    const z = Math.sin(angle) * ringR;
    const bowlY = -HALF_H - Math.sqrt(Math.max(0.04, maxR * maxR - x * x - z * z));
    const layer = Math.floor(index / 5) * (BALL_R * 1.65);
    return new THREE.Vector3(x, bowlY + layer, z);
  }

  function createTumblerInstance(index, count, color, isInitial, winningDigit) {
    const scene = new THREE.Scene();
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(36, 202 / 338, 0.1, 50);
    camera.position.set(0.14, 0.96, 9.3);
    camera.lookAt(-0.14, 0.94, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x6b2830, 0.85);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(4, 7, 6);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xffeedd, 0.75);
    fillLight.position.set(-5, 3, 4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xd8ecff, 0.9);
    rimLight.position.set(0, 5, -6);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const mats = createGlassMaterials();
    const jarGroup = buildJarMeshGroup(mats);
    rootGroup.add(jarGroup);

    const geo = getSharedGeometries();
    const balls = [];
    for (let i = 0; i < count; i++) {
      const tex = createBallTexture(i, color);
      const mat = new THREE.MeshPhysicalMaterial({
        map: tex,
        roughness: 0.16,
        metalness: 0.04,
        clearcoat: 1.0,
        clearcoatRoughness: 0.07,
        envMapIntensity: 1.25,
      });
      const mesh = new THREE.Mesh(geo.ball, mat);
      mesh.renderOrder = 2;

      const isWinner = winningDigit !== null && winningDigit !== undefined && winningDigit === i;
      const pos = isWinner
        ? new THREE.Vector3(0, CUP_REST_Y, 0)
        : (isInitial
          ? new THREE.Vector3(SIDE_TUBE_X, getSideTubeStackY(i), 0)
          : getRestingChamberPos(i, count));

      mesh.position.copy(pos);
      if (isWinner) {
        mesh.quaternion.copy(_identityQuat);
      } else {
        mesh.rotation.set(
          (Math.random() - 0.5) * 0.6,
          (Math.random() - 0.5) * 0.8,
          (Math.random() - 0.5) * 0.4
        );
      }

      rootGroup.add(mesh);
      balls.push({
        num: i,
        mesh,
        vel: new THREE.Vector3(),
        angVel: new THREE.Vector3(),
        mode: isWinner ? 'cup' : (isInitial ? 'side' : 'chamber'),
        // Smooth per-ball turbulence parameters
        noisePhaseX: Math.random() * Math.PI * 2,
        noisePhaseY: Math.random() * Math.PI * 2,
        noisePhaseZ: Math.random() * Math.PI * 2,
        noiseFreq: 2.8 + Math.random() * 2.2,
        // State objects for feed / reveal / drop phases
        feed: null,
        reveal: null,
        dropDone: null,
      });
    }

    return {
      index,
      slotEl: document.getElementById(`tumblerSlot${index}`),
      scene,
      camera,
      rootGroup,
      jarGroup,
      mats,
      balls,
      count,
      color,
      airPower: 0,
      targetAirPower: 0,
      targetTiltX: 0,
      targetTiltY: 0,
      shakePhase: Math.random() * Math.PI * 2,
    };
  }

  // Quaternion angular velocity integration in local space
  function integrateRotation(mesh, angVel, dt) {
    const speed = angVel.length();
    if (speed < 1e-5) return;
    _axis.copy(angVel).divideScalar(speed);
    _q1.setFromAxisAngle(_axis, speed * dt);
    mesh.quaternion.premultiply(_q1);
    mesh.quaternion.normalize();
  }

  // Sample position and unit tangent along vertical side tube + curved elbow
  function sampleFeedPath(s, outPos, outTan) {
    const geo = getSharedGeometries();
    const vertLen = geo.feedVertLen;
    if (s <= vertLen) {
      outPos.set(SIDE_TUBE_X, SIDE_TUBE_TOP - s, 0);
      outTan.set(0, -1, 0);
    } else {
      const u = Math.min(1, Math.max(0, (s - vertLen) / geo.feedCurveLen));
      geo.feedCurve.getPointAt(u, outPos);
      geo.feedCurve.getTangentAt(u, outTan);
    }
  }

  // Apply wall contact response with restitution cutoff & rolling friction torque
  function applyWallContact(ball, nx, ny, nz, dt, isResting) {
    const v = ball.vel;
    const w = ball.angVel;
    const vn = v.x * nx + v.y * ny + v.z * nz;

    let jn = 0;
    if (vn > 0) {
      const e = vn < 0.35 ? 0 : (isResting ? 0.25 : 0.62);
      jn = (1 + e) * vn;
      v.x -= jn * nx;
      v.y -= jn * ny;
      v.z -= jn * nz;
    }

    // Contact point relative to ball center is r = BALL_R * n
    // Surface velocity at contact: v_c = v + w x r
    const rx = BALL_R * nx;
    const ry = BALL_R * ny;
    const rz = BALL_R * nz;
    const vcx = v.x + (w.y * rz - w.z * ry);
    const vcy = v.y + (w.z * rx - w.x * rz);
    const vcz = v.z + (w.x * ry - w.y * rx);

    const vcn = vcx * nx + vcy * ny + vcz * nz;
    const vtx = vcx - vcn * nx;
    const vty = vcy - vcn * ny;
    const vtz = vcz - vcn * nz;
    const vtLen = Math.hypot(vtx, vty, vtz);

    if (vtLen > 1e-4) {
      const tx = vtx / vtLen;
      const ty = vty / vtLen;
      const tz = vtz / vtLen;

      const mu = isResting ? 0.48 : 0.22;
      const normalSupport = Math.max(jn, isResting ? 0.35 * dt : 0.12 * dt);
      const jt = Math.min(mu * normalSupport, (2 / 7) * vtLen);

      // Linear friction impulse J = -jt * t
      v.x -= jt * tx;
      v.y -= jt * ty;
      v.z -= jt * tz;

      // Angular impulse: dw = (5 / (2 * R)) * (n x (-jt * t))
      const factor = (2.5 / BALL_R) * jt;
      w.x -= factor * (ny * tz - nz * ty);
      w.y -= factor * (nz * tx - nx * tz);
      w.z -= factor * (nx * ty - ny * tx);
    }
  }

  function constrainToChamber(ball, dt, isResting) {
    const p = ball.mesh.position;
    const maxR = CHAMBER_R - BALL_R - 0.015;

    if (p.y > HALF_H) {
      const rx = p.x;
      const ry = p.y - HALF_H;
      const rz = p.z;
      const dist = Math.hypot(rx, ry, rz);
      if (dist > maxR && dist > 1e-5) {
        const nx = rx / dist;
        const ny = ry / dist;
        const nz = rz / dist;
        p.set(nx * maxR, HALF_H + ny * maxR, nz * maxR);
        applyWallContact(ball, nx, ny, nz, dt, isResting);
      }
    } else if (p.y < -HALF_H) {
      const rx = p.x;
      const ry = p.y + HALF_H;
      const rz = p.z;
      const dist = Math.hypot(rx, ry, rz);
      if (dist > maxR && dist > 1e-5) {
        const nx = rx / dist;
        const ny = ry / dist;
        const nz = rz / dist;
        p.set(nx * maxR, -HALF_H + ny * maxR, nz * maxR);
        applyWallContact(ball, nx, ny, nz, dt, isResting);
      }
    } else {
      const rXZ = Math.hypot(p.x, p.z);
      if (rXZ > maxR && rXZ > 1e-5) {
        const nx = p.x / rXZ;
        const nz = p.z / rXZ;
        p.x = nx * maxR;
        p.z = nz * maxR;
        applyWallContact(ball, nx, 0, nz, dt, isResting);
      }
    }
  }

  function resolveBallCollisions(chamberBalls, isResting, applyImpulse) {
    const minDist = BALL_R * 2.005;
    const minDistSq = minDist * minDist;

    for (let i = 0; i < chamberBalls.length; i++) {
      const a = chamberBalls[i];
      const pa = a.mesh.position;
      for (let j = i + 1; j < chamberBalls.length; j++) {
        const b = chamberBalls[j];
        const pb = b.mesh.position;
        const dx = pb.x - pa.x;
        const dy = pb.y - pa.y;
        const dz = pb.z - pa.z;
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq < minDistSq && dSq > 1e-8) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const overlap = (minDist - d) * 0.5;

          pa.x -= nx * overlap;
          pa.y -= ny * overlap;
          pa.z -= nz * overlap;
          pb.x += nx * overlap;
          pb.y += ny * overlap;
          pb.z += nz * overlap;

          if (!applyImpulse) continue;

          const rvx = b.vel.x - a.vel.x;
          const rvy = b.vel.y - a.vel.y;
          const rvz = b.vel.z - a.vel.z;
          const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;

          if (velAlongNormal < 0) {
            const e = -velAlongNormal < 0.30 ? 0 : (isResting ? 0.22 : 0.72);
            const jn = -(1 + e) * velAlongNormal * 0.5;

            a.vel.x -= jn * nx;
            a.vel.y -= jn * ny;
            a.vel.z -= jn * nz;
            b.vel.x += jn * nx;
            b.vel.y += jn * ny;
            b.vel.z += jn * nz;

            // Tangential friction & spin exchange between spheres
            const rx = BALL_R * nx;
            const ry = BALL_R * ny;
            const rz = BALL_R * nz;
            const wa = a.angVel;
            const wb = b.angVel;

            const vcx = (b.vel.x - (wb.y * rz - wb.z * ry)) - (a.vel.x + (wa.y * rz - wa.z * ry));
            const vcy = (b.vel.y - (wb.z * rx - wb.x * rz)) - (a.vel.y + (wa.z * rx - wa.x * rz));
            const vcz = (b.vel.z - (wb.x * ry - wb.y * rx)) - (a.vel.z + (wa.x * ry - wa.y * rx));

            const vcn = vcx * nx + vcy * ny + vcz * nz;
            const vtx = vcx - vcn * nx;
            const vty = vcy - vcn * ny;
            const vtz = vcz - vcn * nz;
            const vtLen = Math.hypot(vtx, vty, vtz);

            if (vtLen > 1e-4) {
              const tx = vtx / vtLen;
              const ty = vty / vtLen;
              const tz = vtz / vtLen;
              const mu = 0.22;
              const jt = Math.min(mu * jn, (1 / 7) * vtLen);

              a.vel.x += jt * tx;
              a.vel.y += jt * ty;
              a.vel.z += jt * tz;
              b.vel.x -= jt * tx;
              b.vel.y -= jt * ty;
              b.vel.z -= jt * tz;

              const factor = (2.5 / BALL_R) * jt;
              const dwx = factor * (ny * tz - nz * ty);
              const dwy = factor * (nz * tx - nx * tz);
              const dwz = factor * (nx * ty - ny * tx);
              wa.x += dwx; wa.y += dwy; wa.z += dwz;
              wb.x += dwx; wb.y += dwy; wb.z += dwz;
            }
          }
        }
      }
    }
  }

  function applyAerodynamicForces(b, airPower, dt) {
    const p = b.mesh.position;
    const maxR = CHAMBER_R - BALL_R;
    const rXZ = Math.hypot(p.x, p.z);
    const rNorm = Math.min(1, rXZ / maxR);
    const yNorm = Math.min(1, Math.max(0, (p.y + HALF_H + CHAMBER_R) / (CHAMBER_H + 2 * CHAMBER_R)));

    // 1. Central upward air jet (strongest near bottom center)
    const centerFactor = Math.exp(-rNorm * rNorm * 2.6);
    const heightFactor = 1.15 - 0.52 * yNorm;
    const lift = 39.0 * airPower * centerFactor * heightFactor;
    b.vel.y += lift * dt;

    // 2. Toroidal convection: inward suction at bottom bowl, outward spread at upper dome
    if (rXZ > 0.02) {
      const invR = 1 / rXZ;
      const radX = p.x * invR;
      const radZ = p.z * invR;

      if (yNorm < 0.36) {
        const intake = 10.5 * airPower * (1 - yNorm / 0.36);
        b.vel.x -= radX * intake * dt;
        b.vel.z -= radZ * intake * dt;
      } else if (yNorm > 0.60) {
        const outflow = 13.0 * airPower * ((yNorm - 0.60) / 0.40);
        b.vel.x += radX * outflow * dt;
        b.vel.z += radZ * outflow * dt;
      }

      // 3. Swirl vortex around Y axis
      const swirl = 8.0 * airPower * (0.35 + 0.65 * rNorm);
      b.vel.x += -radZ * swirl * dt;
      b.vel.z += radX * swirl * dt;
    }

    // 4. Smooth per-ball turbulent gusts (continuous sine waves, no white-noise jitter)
    const f = b.noiseFreq;
    const turb = 8.5 * airPower;
    b.vel.x += Math.sin(simTime * f + b.noisePhaseX) * turb * dt;
    b.vel.y += Math.sin(simTime * (f * 1.17) + b.noisePhaseY) * (turb * 0.85) * dt;
    b.vel.z += Math.cos(simTime * (f * 0.91) + b.noisePhaseZ) * turb * dt;

    // Gentle aerodynamic torque so airborne balls tumble naturally
    b.angVel.x += Math.cos(simTime * (f * 0.8) + b.noisePhaseZ) * 4.5 * airPower * dt;
    b.angVel.y += Math.sin(simTime * (f * 0.7) + b.noisePhaseX) * 4.5 * airPower * dt;
    b.angVel.z += Math.sin(simTime * (f * 0.9) + b.noisePhaseY) * 4.5 * airPower * dt;
  }

  function stepFeedingBalls(t, dt) {
    const geo = getSharedGeometries();
    const totalLen = geo.feedVertLen + geo.feedCurveLen;
    let prevFeedS = Infinity;
    let prevFeedV = Infinity;

    for (let i = 0; i < t.balls.length; i++) {
      const b = t.balls[i];
      if (b.mode !== 'feeding' || !b.feed) continue;

      const f = b.feed;
      if (f.delay > 0) {
        f.delay -= dt;
        prevFeedS = f.s;
        prevFeedV = 0;
        continue;
      }

      sampleFeedPath(f.s, _v1, _v2);
      // Gravity along path tangent + gentle feed push through the horizontal elbow
      const accel = Math.max(0, -GRAVITY * (-_v2.y)) + 4.2;
      f.v = Math.min(5.6, f.v + accel * dt);
      let nextS = f.s + f.v * dt;

      // Prevent following ball from overtaking or overlapping the ball ahead
      const maxS = prevFeedS - BALL_R * 2.02;
      if (nextS > maxS) {
        nextS = Math.max(f.s, maxS);
        f.v = Math.min(f.v, prevFeedV);
      }

      const ds = nextS - f.s;
      f.s = nextS;

      if (f.s >= totalLen) {
        // Transition seamlessly into real 3D chamber physics
        sampleFeedPath(totalLen, _v1, _v2);
        b.mesh.position.copy(_v1);
        b.vel.set(
          Math.max(1.2, _v2.x * f.v * 0.72),
          _v2.y * f.v * 0.5 - 0.3,
          (Math.random() - 0.5) * 0.75
        );
        b.angVel.set(0, 0, -f.v / BALL_R);
        b.mode = 'chamber';
        const onEntered = f.onEntered;
        b.feed = null;
        if (onEntered) onEntered();
      } else {
        sampleFeedPath(f.s, _v1, _v2);
        b.mesh.position.copy(_v1);
        // Accurate rolling rotation proportional to arc distance ds / BALL_R
        if (ds > 1e-5) {
          _axis.crossVectors(_v2, _zNeg);
          if (_axis.lengthSq() > 1e-5) {
            _axis.normalize();
            _q1.setFromAxisAngle(_axis, ds / BALL_R);
            b.mesh.quaternion.premultiply(_q1);
            b.mesh.quaternion.normalize();
          }
        }
        prevFeedS = f.s;
        prevFeedV = f.v;
      }
    }
  }

  function stepRevealBall(t, b, chamberBalls, dt) {
    const r = b.reveal;
    if (!r) return;

    if (r.delay > 0) {
      r.delay -= dt;
      // While waiting for stagger delay, keep behaving like a normal chamber ball
      chamberBalls.push(b);
      b.vel.y += GRAVITY * dt;
      if (t.airPower > 0.01) applyAerodynamicForces(b, t.airPower, dt);
      b.vel.multiplyScalar(Math.exp(-0.85 * dt));
      b.angVel.multiplyScalar(Math.exp(-0.6 * dt));
      if (b.vel.lengthSq() > MAX_SPEED * MAX_SPEED) b.vel.setLength(MAX_SPEED);
      b.mesh.position.addScaledVector(b.vel, dt);
      integrateRotation(b.mesh, b.angVel, dt);
      return;
    }

    r.elapsed += dt;
    const p = b.mesh.position;

    if (r.stage === 'capture') {
      // Suction pull toward top dome inlet while parting nearby balls
      _v1.set(0, INLET_Y, 0).sub(p);
      const dist = _v1.length();

      const stiffness = 42.0;
      const damping = 9.5;
      b.vel.x += (_v1.x * stiffness - b.vel.x * damping) * dt;
      b.vel.y += (_v1.y * stiffness - b.vel.y * damping) * dt;
      b.vel.z += (_v1.z * stiffness - b.vel.z * damping) * dt;
      p.addScaledVector(b.vel, dt);

      // Push other chamber balls gently out of the way so the winning ball doesn't clip through them
      const minDist = BALL_R * 2.02;
      for (let i = 0; i < chamberBalls.length; i++) {
        const other = chamberBalls[i];
        if (other === b) continue;
        _v2.subVectors(other.mesh.position, p);
        const d = _v2.length();
        if (d < minDist && d > 1e-4) {
          _v2.divideScalar(d);
          const push = minDist - d;
          other.mesh.position.addScaledVector(_v2, push);
          other.vel.addScaledVector(_v2, 2.2);
        }
      }

      // Gently start orienting number toward +Z
      b.mesh.quaternion.slerp(_identityQuat, 1 - Math.exp(-5.0 * dt));

      if (dist < 0.09 || r.elapsed > 0.55) {
        r.stage = 'ascent';
        r.stageTime = 0;
        r.startPos.copy(p);
        r.startQuat.copy(b.mesh.quaternion);
        b.vel.set(0, 0, 0);
        b.angVel.set(0, 0, 0);
        // Turn off this tumbler's fan now that the ball has entered the top tube
        t.targetAirPower = 0;
      }
    } else if (r.stage === 'ascent') {
      r.stageTime += dt;
      const duration = 0.46;
      const u = Math.min(1, r.stageTime / duration);
      // Smooth ease-out curve along the tube center
      const ease = 1 - Math.pow(1 - u, 2.4);
      const xEase = Math.min(1, u * 2.5);
      p.x = r.startPos.x * (1 - xEase);
      p.z = r.startPos.z * (1 - xEase);
      p.y = r.startPos.y + (CUP_REST_Y - r.startPos.y) * ease;

      b.mesh.quaternion.slerpQuaternions(r.startQuat, _identityQuat, ease);

      if (u >= 1) {
        r.stage = 'bounce';
        r.stageTime = 0;
        p.set(0, CUP_REST_Y, 0);
        b.mesh.quaternion.copy(_identityQuat);
      }
    } else if (r.stage === 'bounce') {
      r.stageTime += dt;
      const duration = 0.34;
      const tBounce = r.stageTime;
      // Elastic pop & settle onto cup seat
      const offset = 0.085 * Math.exp(-9.0 * tBounce) * Math.sin(19.0 * tBounce);
      p.set(0, CUP_REST_Y + Math.max(-0.015, offset), 0);
      b.mesh.quaternion.copy(_identityQuat);

      if (tBounce >= duration) {
        p.set(0, CUP_REST_Y, 0);
        b.mode = 'cup';
        const onDone = r.onDone;
        b.reveal = null;
        if (onDone) onDone();
      }
    }
  }

  function stepFixedPhysics(dt) {
    simTime += dt;

    tumblers.forEach((t) => {
      // Smooth fan airPower ramp
      if (t.airPower < t.targetAirPower) {
        t.airPower = Math.min(t.targetAirPower, t.airPower + 2.4 * dt);
      } else if (t.airPower > t.targetAirPower) {
        t.airPower = Math.max(t.targetAirPower, t.airPower - 1.35 * dt);
      }

      // Micro-vibration of the glass jar when fan is running
      if (t.airPower > 0.01) {
        const amp = t.airPower * 0.0075;
        t.jarGroup.position.x = Math.sin(simTime * 58 + t.shakePhase) * amp;
        t.jarGroup.position.y = Math.cos(simTime * 67 + t.shakePhase) * amp * 0.7;
      } else {
        t.jarGroup.position.set(0, 0, 0);
      }

      // 1. Update side-tube feeding balls
      stepFeedingBalls(t, dt);

      const isResting = t.airPower < 0.02;
      const chamberBalls = [];
      const revealingBalls = [];

      // 2. Integrate chamber & dropping balls
      for (let i = 0; i < t.balls.length; i++) {
        const b = t.balls[i];

        if (b.mode === 'dropping') {
          b.vel.y += GRAVITY * dt;
          b.mesh.position.y += b.vel.y * dt;
          b.mesh.position.x *= Math.exp(-12 * dt);
          b.mesh.position.z *= Math.exp(-12 * dt);
          integrateRotation(b.mesh, b.angVel, dt);

          // Once below dome apex, enter real chamber physics
          if (b.mesh.position.y <= INLET_Y) {
            b.mode = 'chamber';
            b.vel.x = (Math.random() - 0.5) * 0.65;
            b.vel.z = (Math.random() - 0.5) * 0.65;
            const onDone = b.dropDone;
            b.dropDone = null;
            if (onDone) onDone();
            chamberBalls.push(b);
          }
          continue;
        }

        if (b.mode === 'revealing') {
          revealingBalls.push(b);
          continue;
        }

        if (b.mode === 'chamber') {
          chamberBalls.push(b);

          // Gravity
          b.vel.y += GRAVITY * dt;

          // Aerodynamic air-jet & convection when fan is active
          if (t.airPower > 0.01) {
            applyAerodynamicForces(b, t.airPower, dt);
          }

          // FPS-independent drag
          const linDrag = isResting ? 1.85 : 0.85;
          const angDrag = isResting ? 2.6 : 0.65;
          b.vel.multiplyScalar(Math.exp(-linDrag * dt));
          b.angVel.multiplyScalar(Math.exp(-angDrag * dt));

          // Speed clamps
          if (b.vel.lengthSq() > MAX_SPEED * MAX_SPEED) {
            b.vel.setLength(MAX_SPEED);
          }
          if (b.angVel.lengthSq() > MAX_ANG_SPEED * MAX_ANG_SPEED) {
            b.angVel.setLength(MAX_ANG_SPEED);
          }

          // Micro-sleep damping when calm
          if (isResting) {
            if (b.vel.lengthSq() < 0.0025) b.vel.multiplyScalar(Math.exp(-14 * dt));
            if (b.angVel.lengthSq() < 0.01) b.angVel.multiplyScalar(Math.exp(-14 * dt));
          }

          b.mesh.position.addScaledVector(b.vel, dt);
          integrateRotation(b.mesh, b.angVel, dt);
        }
      }

      // 3. Update revealing balls (after chamberBalls list is populated)
      for (let i = 0; i < revealingBalls.length; i++) {
        stepRevealBall(t, revealingBalls[i], chamberBalls, dt);
      }

      // 4. Multi-iteration constraint & collision solver
      for (let iter = 0; iter < SOLVER_ITERS; iter++) {
        const applyImpulse = iter === 0;
        if (chamberBalls.length > 1) {
          resolveBallCollisions(chamberBalls, isResting, applyImpulse);
        }
        for (let i = 0; i < chamberBalls.length; i++) {
          constrainToChamber(chamberBalls[i], dt, isResting);
        }
      }
    });
  }

  function renderFrame(now) {
    animFrameId = requestAnimationFrame(renderFrame);
    const frameDt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    // Smooth FPS-independent hover tilt
    const tiltAlpha = 1 - Math.exp(-8.5 * frameDt);
    for (let i = 0; i < tumblers.length; i++) {
      const t = tumblers[i];
      t.rootGroup.rotation.x += (t.targetTiltX - t.rootGroup.rotation.x) * tiltAlpha;
      t.rootGroup.rotation.y += (t.targetTiltY - t.rootGroup.rotation.y) * tiltAlpha;
    }

    // Fixed-timestep physics loop
    physicsAccumulator += frameDt;
    let steps = 0;
    while (physicsAccumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      stepFixedPhysics(FIXED_DT);
      physicsAccumulator -= FIXED_DT;
      steps++;
    }
    if (steps === MAX_SUBSTEPS && physicsAccumulator > FIXED_DT) {
      physicsAccumulator = 0;
    }

    if (!renderer || tumblers.length === 0) return;

    const container = document.querySelector('.tumblers-container');
    if (!container) return;
    const cRect = container.getBoundingClientRect();
    if (cRect.width === 0 || cRect.height === 0) return;

    if (canvas.parentElement !== container) {
      container.insertBefore(canvas, container.firstChild);
    }

    const w = Math.round(cRect.width);
    const h = Math.round(cRect.height);
    const pr = renderer.getPixelRatio();
    if (canvas.width !== Math.round(w * pr) || canvas.height !== Math.round(h * pr)) {
      renderer.setSize(w, h, false);
    }

    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);

    tumblers.forEach((t) => {
      if (!t.slotEl) t.slotEl = document.getElementById(`tumblerSlot${t.index}`);
      if (!t.slotEl) return;
      const sRect = t.slotEl.getBoundingClientRect();
      if (sRect.width <= 0 || sRect.height <= 0) return;

      const left = sRect.left - cRect.left;
      const bottom = cRect.bottom - sRect.bottom;
      t.camera.aspect = sRect.width / sRect.height;
      t.camera.updateProjectionMatrix();

      renderer.setViewport(left, bottom, sRect.width, sRect.height);
      renderer.setScissor(left, bottom, sRect.width, sRect.height);
      renderer.render(t.scene, t.camera);
    });
  }

  function attachHoverEvents(slotEl, tumbler) {
    if (!slotEl) return;
    slotEl.addEventListener('pointermove', (e) => {
      const r = slotEl.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
      const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      tumbler.targetTiltY = nx * 0.28;
      tumbler.targetTiltX = ny * 0.14;
    });
    slotEl.addEventListener('pointerleave', () => {
      tumbler.targetTiltX = 0;
      tumbler.targetTiltY = 0;
    });
  }

  // Public API for app.js
  window.Tumbler3D = {
    rebuild(numTumblers, boSoPerTumbler, ballColors, isInitial, winningDigits) {
      if (typeof THREE === 'undefined') return;
      ensureRenderer();

      // Dispose previous tumbler materials to avoid WebGL memory leaks
      tumblers.forEach(disposeTumbler);
      tumblers.length = 0;

      for (let i = 0; i < numTumblers; i++) {
        const count = Math.max(2, Math.min(10, boSoPerTumbler[i] ?? 10));
        const color = ballColors[i] || '#ffffff';
        const winDigit = winningDigits ? winningDigits[i] : null;
        const inst = createTumblerInstance(i, count, color, isInitial, winDigit);
        attachHoverEvents(inst.slotEl, inst);
        tumblers.push(inst);
      }

      if (!animFrameId) {
        lastTime = performance.now();
        animFrameId = requestAnimationFrame(renderFrame);
      }
    },

    animateBallsIntoBottle() {
      return new Promise((resolve) => {
        if (tumblers.length === 0) return resolve();
        let pending = 0;

        tumblers.forEach((t) => {
          t.balls.forEach((b, idx) => {
            if (b.mode !== 'side') return;
            pending++;
            const startS = Math.max(0, SIDE_TUBE_TOP - b.mesh.position.y);
            b.mode = 'feeding';
            b.feed = {
              s: startS,
              v: 0,
              delay: idx * 0.035,
              onEntered() {
                pending--;
                if (pending <= 0) {
                  // Brief settle so the final ball splashes into the bowl before air-jet ramps up
                  setTimeout(resolve, 260);
                }
              },
            };
          });
        });

        if (pending === 0) resolve();
      });
    },

    startSpin() {
      tumblers.forEach((t) => {
        t.targetAirPower = 1.0;
        t.balls.forEach((b) => {
          if (b.mode === 'chamber') {
            // Subtle initial air puff from bottom (main lift comes smoothly from airPower ramp)
            b.vel.y += 1.2 + Math.random() * 1.4;
            b.vel.x += (Math.random() - 0.5) * 1.2;
            b.vel.z += (Math.random() - 0.5) * 1.2;
          }
        });
      });
    },

    stopSpin() {
      tumblers.forEach((t) => {
        t.targetAirPower = 0;
      });
    },

    revealNumber(index, num, delayMs = 0) {
      return new Promise((resolve) => {
        const t = tumblers[index];
        if (!t) return resolve();
        const winBall = t.balls.find((b) => b.num === num);
        if (!winBall) return resolve();

        // Keep gentle airflow active while capturing the winning ball; fan turns off once ball enters top tube
        t.targetAirPower = Math.max(t.airPower, 0.55);

        winBall.mode = 'revealing';
        winBall.reveal = {
          delay: delayMs / 1000,
          elapsed: 0,
          stage: 'capture',
          stageTime: 0,
          startPos: new THREE.Vector3(),
          startQuat: new THREE.Quaternion(),
          onDone: resolve,
        };
      });
    },

    revealNumbers(digits, staggerMs = 190) {
      const promises = digits.map((d, i) => this.revealNumber(i, d, i * staggerMs));
      return Promise.all(promises);
    },

    dropCupBallsToChamber() {
      return new Promise((resolve) => {
        let pending = 0;

        tumblers.forEach((t) => {
          t.balls.forEach((b) => {
            if (b.mode !== 'cup') return;
            pending++;
            b.mode = 'dropping';
            b.vel.set(0, -0.5, 0);
            b.angVel.set((Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4);
            b.dropDone = () => {
              pending--;
              if (pending <= 0) {
                setTimeout(resolve, 140);
              }
            };
          });
        });

        if (pending === 0) resolve();
      });
    },
  };
})();
