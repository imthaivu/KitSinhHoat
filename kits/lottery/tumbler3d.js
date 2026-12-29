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

  let renderer = null;
  let canvas = null;
  let envMap = null;
  let animFrameId = null;
  let lastTime = performance.now();
  const tumblers = [];

  // Shared geometries & texture cache
  const sharedGeo = {};
  const ballTextureCache = new Map();

  function getSharedGeometries() {
    if (sharedGeo.ball) return sharedGeo;
    sharedGeo.ball = new THREE.SphereGeometry(BALL_R, 28, 20);
    sharedGeo.chamberCyl = new THREE.CylinderGeometry(CHAMBER_R, CHAMBER_R, CHAMBER_H, 48, 1, true);
    sharedGeo.chamberDome = new THREE.SphereGeometry(CHAMBER_R, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2);
    sharedGeo.chamberBowl = new THREE.SphereGeometry(CHAMBER_R, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
    sharedGeo.flangeRing = new THREE.TorusGeometry(CHAMBER_R + 0.045, 0.05, 16, 48);
    sharedGeo.flangeLip = new THREE.CylinderGeometry(CHAMBER_R + 0.09, CHAMBER_R + 0.09, 0.05, 48, 1, true);
    sharedGeo.topTube = new THREE.CylinderGeometry(TOP_TUBE_R, TOP_TUBE_R, 1.48, 32, 1, true);
    sharedGeo.topCollar = new THREE.CylinderGeometry(0.37, 0.37, 0.06, 36);
    sharedGeo.topCup = new THREE.CylinderGeometry(0.275, 0.335, 0.38, 32, 1, true);
    sharedGeo.topCupRim = new THREE.TorusGeometry(0.275, 0.024, 12, 32);
    sharedGeo.sideTube = new THREE.CylinderGeometry(SIDE_TUBE_R, SIDE_TUBE_R, SIDE_TUBE_TOP - SIDE_TUBE_BOTTOM, 32, 1, true);
    sharedGeo.sideTubeRim = new THREE.TorusGeometry(SIDE_TUBE_R, 0.024, 12, 32);
    sharedGeo.sideCollar = new THREE.BoxGeometry(0.58, 0.06, 0.50);

    const elbowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(SIDE_TUBE_X, SIDE_TUBE_BOTTOM, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.02, SIDE_TUBE_BOTTOM - 0.25, 0),
      new THREE.Vector3(SIDE_TUBE_X + 0.18, -HALF_H + 0.03, 0),
      new THREE.Vector3(-CHAMBER_R + 0.04, -HALF_H - 0.02, 0),
    ]);
    sharedGeo.elbowCurve = elbowCurve;
    sharedGeo.sideElbow = new THREE.TubeGeometry(elbowCurve, 20, 0.195, 20, false);

    // Leg strut geometry
    sharedGeo.legStrut = new THREE.CylinderGeometry(0.038, 0.052, 1.15, 12);
    sharedGeo.legFoot = new THREE.CylinderGeometry(0.065, 0.075, 0.04, 16);
    return sharedGeo;
  }

  function createStudioEnvironment(glRenderer) {
    const pmrem = new THREE.PMREMGenerator(glRenderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x2a1418);

    // Studio softboxes for realistic glass specular highlights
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

    // Rich base gradient
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, shadeColor(hexColor, 18));
    grad.addColorStop(0.5, hexColor);
    grad.addColorStop(1, shadeColor(hexColor, -22));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Draw number medallions at front (u=0.25 -> x=128) and back (u=0.75 -> x=384)
    [w * 0.25, w * 0.75].forEach((cx) => {
      const cy = h * 0.5;
      const r = 56;

      // Subtle outer ring
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.fill();

      // White medallion
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      // Inner accent ring
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, 0, Math.PI * 2);
      ctx.strokeStyle = shadeColor(hexColor, -25);
      ctx.lineWidth = 3;
      ctx.stroke();

      // Crisp number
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

    // Top central exit tube
    const topTube = new THREE.Mesh(geo.topTube, mats.clearGlass);
    topTube.position.y = HALF_H + 0.72;
    topTube.renderOrder = 4;
    jarGroup.add(topTube);

    // Top collar & hook lip
    const collar = new THREE.Mesh(geo.topCollar, mats.rimGlass);
    collar.position.y = TOP_COLLAR_Y;
    collar.renderOrder = 5;
    jarGroup.add(collar);

    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.08), mats.rimGlass);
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

  function getSideTubeStackY(index, count) {
    const spacing = BALL_R * 2.01;
    const minY = SIDE_TUBE_BOTTOM + BALL_R + 0.02;
    return minY + index * spacing;
  }

  function getRestingChamberPos(index, count) {
    const angle = (index / Math.max(1, count)) * Math.PI * 2 + index * 0.7;
    const ringR = count <= 4 ? 0.28 : (index % 2 === 0 ? 0.24 : 0.52);
    const x = Math.cos(angle) * ringR;
    const z = Math.sin(angle) * ringR;
    const y = -HALF_H - Math.sqrt(Math.max(0.05, (CHAMBER_R - BALL_R) ** 2 - x * x - z * z)) + 0.08 + (index % 3) * 0.04;
    return new THREE.Vector3(x, y, z);
  }

  function createTumblerInstance(index, count, color, isInitial, winningDigit) {
    const scene = new THREE.Scene();
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(36, 202 / 338, 0.1, 50);
    camera.position.set(0.14, 0.96, 9.3);
    camera.lookAt(-0.14, 0.94, 0);

    // Studio lighting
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

    // Balls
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
          ? new THREE.Vector3(SIDE_TUBE_X, getSideTubeStackY(i, count), 0)
          : getRestingChamberPos(i, count));

      mesh.position.copy(pos);
      if (isWinner) {
        mesh.rotation.set(0, 0, 0);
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
        anim: null,
      });
    }

    return {
      index,
      slotEl: document.getElementById(`tumblerSlot${index}`),
      scene,
      camera,
      rootGroup,
      balls,
      count,
      color,
      spinning: false,
      targetTiltX: 0,
      targetTiltY: 0,
    };
  }

  function constrainToChamber(ball) {
    const p = ball.mesh.position;
    const v = ball.vel;
    const maxR = CHAMBER_R - BALL_R - 0.02;

    if (p.y > HALF_H) {
      // Top dome sphere centered at (0, HALF_H, 0)
      const rel = new THREE.Vector3(p.x, p.y - HALF_H, p.z);
      const dist = rel.length();
      if (dist > maxR && dist > 0.0001) {
        const n = rel.divideScalar(dist);
        p.set(n.x * maxR, HALF_H + n.y * maxR, n.z * maxR);
        const vn = v.dot(n);
        if (vn > 0) v.addScaledVector(n, -1.75 * vn);
      }
    } else if (p.y < -HALF_H) {
      // Bottom bowl sphere centered at (0, -HALF_H, 0)
      const rel = new THREE.Vector3(p.x, p.y + HALF_H, p.z);
      const dist = rel.length();
      if (dist > maxR && dist > 0.0001) {
        const n = rel.divideScalar(dist);
        p.set(n.x * maxR, -HALF_H + n.y * maxR, n.z * maxR);
        const vn = v.dot(n);
        if (vn > 0) v.addScaledVector(n, -1.65 * vn);
      }
    } else {
      // Cylinder wall
      const rXZ = Math.hypot(p.x, p.z);
      if (rXZ > maxR && rXZ > 0.0001) {
        const nx = p.x / rXZ;
        const nz = p.z / rXZ;
        p.x = nx * maxR;
        p.z = nz * maxR;
        const vn = v.x * nx + v.z * nz;
        if (vn > 0) {
          v.x -= 1.75 * vn * nx;
          v.z -= 1.75 * vn * nz;
        }
      }
    }
  }

  function resolveBallCollisions(chamberBalls) {
    const minDist = BALL_R * 2.02;
    const minDistSq = minDist * minDist;
    for (let i = 0; i < chamberBalls.length; i++) {
      for (let j = i + 1; j < chamberBalls.length; j++) {
        const a = chamberBalls[i];
        const b = chamberBalls[j];
        const dx = b.mesh.position.x - a.mesh.position.x;
        const dy = b.mesh.position.y - a.mesh.position.y;
        const dz = b.mesh.position.z - a.mesh.position.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq < minDistSq && dSq > 0.00001) {
          const d = Math.sqrt(dSq);
          const nx = dx / d;
          const ny = dy / d;
          const nz = dz / d;
          const overlap = (minDist - d) * 0.5;
          a.mesh.position.x -= nx * overlap;
          a.mesh.position.y -= ny * overlap;
          a.mesh.position.z -= nz * overlap;
          b.mesh.position.x += nx * overlap;
          b.mesh.position.y += ny * overlap;
          b.mesh.position.z += nz * overlap;

          const rvx = b.vel.x - a.vel.x;
          const rvy = b.vel.y - a.vel.y;
          const rvz = b.vel.z - a.vel.z;
          const velAlongNormal = rvx * nx + rvy * ny + rvz * nz;
          if (velAlongNormal < 0) {
            const jImp = -0.85 * velAlongNormal;
            a.vel.x -= jImp * nx;
            a.vel.y -= jImp * ny;
            a.vel.z -= jImp * nz;
            b.vel.x += jImp * nx;
            b.vel.y += jImp * ny;
            b.vel.z += jImp * nz;
          }
        }
      }
    }
  }

  function stepPhysics(dt, now) {
    tumblers.forEach((t) => {
      // Smooth hover tilt
      t.rootGroup.rotation.x += (t.targetTiltX - t.rootGroup.rotation.x) * 0.1;
      t.rootGroup.rotation.y += (t.targetTiltY - t.rootGroup.rotation.y) * 0.1;

      const chamberBalls = [];
      t.balls.forEach((b) => {
        if (b.anim) {
          const elapsed = now - b.anim.startTime;
          if (elapsed >= 0) {
            const progress = Math.min(1, elapsed / b.anim.duration);
            b.anim.update(progress, b);
            if (progress >= 1) {
              const onDone = b.anim.onDone;
              b.anim = null;
              if (onDone) onDone();
            }
          }
          return;
        }

        if (b.mode === 'chamber') {
          chamberBalls.push(b);
          if (t.spinning) {
            // Upward air-jet from bottom center + vortex swirl
            const p = b.mesh.position;
            const rXZ = Math.hypot(p.x, p.z);
            const centerBoost = Math.max(0, 1 - rXZ / (CHAMBER_R * 0.9));
            b.vel.y += (-5.5 + 14.5 * centerBoost + (Math.random() - 0.35) * 14) * dt;
            // Swirl
            b.vel.x += (-p.z * 5.2 + (Math.random() - 0.5) * 13) * dt;
            b.vel.z += (p.x * 5.2 + (Math.random() - 0.5) * 13) * dt;
            b.vel.multiplyScalar(0.988);

            // Clamp max speed
            if (b.vel.length() > 7.5) b.vel.setLength(7.5);

            b.mesh.position.addScaledVector(b.vel, dt);
            b.mesh.rotation.x += b.angVel.x * dt;
            b.mesh.rotation.y += b.angVel.y * dt;
            b.mesh.rotation.z += b.angVel.z * dt;
            constrainToChamber(b);
          } else {
            // Settle gently under gravity
            b.vel.y -= 14.0 * dt;
            b.vel.multiplyScalar(0.90);
            b.mesh.position.addScaledVector(b.vel, dt);
            b.mesh.rotation.x += b.angVel.x * dt * 0.3;
            b.mesh.rotation.y += b.angVel.y * dt * 0.3;
            b.angVel.multiplyScalar(0.92);
            constrainToChamber(b);
          }
        }
      });

      if (chamberBalls.length > 1) {
        resolveBallCollisions(chamberBalls);
        chamberBalls.forEach(constrainToChamber);
      }
    });
  }

  function renderFrame(now) {
    animFrameId = requestAnimationFrame(renderFrame);
    const dt = Math.min(0.033, Math.max(0.004, (now - lastTime) / 1000));
    lastTime = now;

    stepPhysics(dt, now);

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
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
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
        const geo = getSharedGeometries();
        const curve = geo.elbowCurve;
        const now = performance.now();
        let pending = 0;

        tumblers.forEach((t) => {
          t.balls.forEach((b, idx) => {
            if (b.mode !== 'side') return;
            pending++;
            const startY = b.mesh.position.y;
            const targetPos = getRestingChamberPos(idx, t.count);
            const delay = idx * 80;
            const duration = 680;

            b.anim = {
              startTime: now + delay,
              duration,
              update(p) {
                if (p < 0.35) {
                  // Drop down vertical side tube
                  const u = p / 0.35;
                  const ease = u * u;
                  b.mesh.position.set(SIDE_TUBE_X, startY + (SIDE_TUBE_BOTTOM - startY) * ease, 0);
                } else if (p < 0.72) {
                  // Follow 90-degree curved elbow into chamber
                  const u = (p - 0.35) / 0.37;
                  curve.getPoint(u, b.mesh.position);
                  b.mesh.rotation.z -= 0.14;
                } else {
                  // Settle into bottom bowl
                  const u = (p - 0.72) / 0.28;
                  const ease = 1 - Math.pow(1 - u, 2);
                  const entry = curve.getPoint(1);
                  b.mesh.position.lerpVectors(entry, targetPos, ease);
                }
              },
              onDone() {
                b.mode = 'chamber';
                b.vel.set((Math.random() - 0.5) * 1.5, 0.8, (Math.random() - 0.5) * 1.5);
                pending--;
                if (pending <= 0) resolve();
              },
            };
          });
        });

        if (pending === 0) resolve();
      });
    },

    startSpin() {
      tumblers.forEach((t) => {
        t.spinning = true;
        t.balls.forEach((b) => {
          b.mode = 'chamber';
          b.vel.set((Math.random() - 0.5) * 4, 3 + Math.random() * 4, (Math.random() - 0.5) * 4);
          b.angVel.set((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12);
        });
      });
    },

    stopSpin() {
      tumblers.forEach((t) => {
        t.spinning = false;
      });
    },

    revealNumber(index, num) {
      const t = tumblers[index];
      if (!t) return;
      const winBall = t.balls.find((b) => b.num === num);
      if (!winBall) return;

      const startPos = winBall.mesh.position.clone();
      const startQuat = winBall.mesh.quaternion.clone();
      const targetQuat = new THREE.Quaternion(); // Faces +Z cleanly
      const midPos = new THREE.Vector3(0, HALF_H + 0.15, 0);
      const endPos = new THREE.Vector3(0, CUP_REST_Y, 0);
      const now = performance.now();

      winBall.mode = 'cup';
      winBall.vel.set(0, 0, 0);
      winBall.angVel.set(0, 0, 0);

      winBall.anim = {
        startTime: now,
        duration: 750,
        update(p) {
          if (p < 0.45) {
            const u = 1 - Math.pow(1 - p / 0.45, 2);
            winBall.mesh.position.lerpVectors(startPos, midPos, u);
            THREE.Quaternion.slerp(startQuat, targetQuat, winBall.mesh.quaternion, u);
          } else {
            const u = 1 - Math.pow(1 - (p - 0.45) / 0.55, 2);
            winBall.mesh.position.lerpVectors(midPos, endPos, u);
            winBall.mesh.quaternion.copy(targetQuat);
          }
        },
        onDone() {
          winBall.mesh.position.copy(endPos);
          winBall.mesh.rotation.set(0, 0, 0);
        },
      };
    },

    dropCupBallsToChamber() {
      return new Promise((resolve) => {
        const now = performance.now();
        let pending = 0;

        tumblers.forEach((t) => {
          t.balls.forEach((b) => {
            if (b.mode !== 'cup') return;
            pending++;
            const startPos = b.mesh.position.clone();
            const endPos = new THREE.Vector3(
              (Math.random() - 0.5) * 0.35,
              -HALF_H - 0.35,
              (Math.random() - 0.5) * 0.35
            );
            b.anim = {
              startTime: now,
              duration: 420,
              update(p) {
                const ease = p * p;
                b.mesh.position.lerpVectors(startPos, endPos, ease);
              },
              onDone() {
                b.mode = 'chamber';
                b.vel.set((Math.random() - 0.5) * 1.2, -1.0, (Math.random() - 0.5) * 1.2);
                pending--;
                if (pending <= 0) resolve();
              },
            };
          });
        });

        if (pending === 0) resolve();
      });
    },
  };
})();
