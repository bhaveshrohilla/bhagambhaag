import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const FBX_PATHS = {
  run: 'namo3d/Running.fbx',
  slide: 'namo3d/Running Slide.fbx',
  jump: 'namo3d/Unarmed Jump Running.fbx'
};

const GAME_MODEL_SCALE = 0.43;

function isMobileDevice() {
  const isTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const isMobileUA = /Android|iPhone|iPad|iPod|Mobile|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent || ''
  );
  return isMobileUA || (isTouch && Math.min(window.innerWidth, window.innerHeight) <= 900);
}

class Namo3DController {
  constructor() {
    this.baseModel = null;
    this.clips = {
      run: null,
      slide: null,
      jump: null
    };
    this.ready = false;
    this.loadingPromise = null;

    this.previews = {};
    this.gameView = null;
    this.runPhase = 0;
    this._rayOrigin = new THREE.Vector3();
    this._rayTarget = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
  }

  loadFBX(loader, path) {
    return new Promise((resolve) => {
      loader.load(
        encodeURI(path),
        (fbx) => resolve(fbx),
        undefined,
        (err) => {
          console.warn(`Failed to load ${path}:`, err);
          resolve(null);
        }
      );
    });
  }

  stripHorizontalRootMotion(clip) {
    if (!clip) return null;
    const cloned = clip.clone();
    for (const track of cloned.tracks) {
      // Lock X and Z on root/hips position tracks so animations stay in-place
      if (track.name.endsWith('.position') && /hips/i.test(track.name)) {
        const vals = track.values;
        if (vals.length >= 3) {
          const x0 = vals[0];
          const z0 = vals[2];
          for (let i = 0; i < vals.length; i += 3) {
            vals[i] = x0;
            vals[i + 2] = z0;
          }
        }
      }
    }
    return cloned;
  }

  prepareMaterials(object) {
    object.traverse((child) => {
      if (!child.isMesh) return;
      child.frustumCulled = false;

      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.side = THREE.DoubleSide;
        if (mat.map) {
          mat.map.colorSpace = THREE.SRGBColorSpace;
          mat.map.needsUpdate = true;
        }
        if (typeof mat.shininess === 'number') {
          mat.shininess = Math.min(mat.shininess, 16);
        }
        if (mat.specular && mat.specular.isColor) {
          mat.specular.multiplyScalar(0.25);
        }

        const isGlasses = /material__2/i.test(mat.name || '');
        if (isGlasses) {
          mat.transparent = true;
          mat.opacity = Math.min(mat.opacity || 0.45, 0.5);
          mat.depthWrite = false;
        } else {
          // Force body/clothes/teeth opaque so the character never looks ghostly
          mat.transparent = false;
          mat.opacity = 1.0;
          mat.depthWrite = true;
          mat.blending = THREE.NormalBlending;
          mat.alphaTest = 0;
        }
        mat.needsUpdate = true;
      }
    });
  }

  preload() {
    if (this.loadingPromise) return this.loadingPromise;
    const loader = new FBXLoader();

    this.loadingPromise = Promise.all([
      this.loadFBX(loader, FBX_PATHS.run),
      this.loadFBX(loader, FBX_PATHS.slide),
      this.loadFBX(loader, FBX_PATHS.jump)
    ]).then(([runFbx, slideFbx, jumpFbx]) => {
      if (!runFbx) {
        this.ready = false;
        return false;
      }

      this.prepareMaterials(runFbx);
      this.baseModel = runFbx;

      this.clips.run = this.stripHorizontalRootMotion(runFbx.animations?.[0] || null);
      this.clips.slide = this.stripHorizontalRootMotion(slideFbx?.animations?.[0] || null);
      this.clips.jump = this.stripHorizontalRootMotion(jumpFbx?.animations?.[0] || null);

      this.ready = true;
      return true;
    });

    return this.loadingPromise;
  }

  createNormalizedModel() {
    const root = new THREE.Group();
    const model = cloneSkinned(this.baseModel);
    this.prepareMaterials(model);

    // Measure and normalize height to ~2.0 units with feet at y = 0
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const targetHeight = 2.0;
    const scale = size.y > 0.001 ? targetHeight / size.y : 1;
    model.scale.setScalar(scale);
    model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

    root.add(model);

    let mixer = null;
    const actions = {};
    if (this.clips.run || this.clips.slide || this.clips.jump) {
      mixer = new THREE.AnimationMixer(model);

      if (this.clips.run) {
        actions.run = mixer.clipAction(this.clips.run);
        actions.run.setLoop(THREE.LoopRepeat, Infinity);
        actions.run.play();
      }
      if (this.clips.slide) {
        actions.slide = mixer.clipAction(this.clips.slide);
        actions.slide.setLoop(THREE.LoopOnce, 1);
        actions.slide.clampWhenFinished = true;
      }
      if (this.clips.jump) {
        actions.jump = mixer.clipAction(this.clips.jump);
        actions.jump.setLoop(THREE.LoopOnce, 1);
        actions.jump.clampWhenFinished = true;
      }
    }

    return { root, model, mixer, actions };
  }

  addLights(scene) {
    const mobile = isMobileDevice();
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334466, mobile ? 1.9 : 1.75);
    scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff6e0, 1.9);
    dir.position.set(2.5, 4.5, 3.5);
    scene.add(dir);

    if (!mobile) {
      const rim = new THREE.DirectionalLight(0x63d8ff, 0.9);
      rim.position.set(-3, 2, -2);
      scene.add(rim);
    }
  }

  ensurePreview(key, canvas) {
    if (!this.ready || !canvas) return null;
    if (this.previews[key]) return this.previews[key];

    const mobile = isMobileDevice();
    const pixelRatio = mobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !mobile,
      powerPreference: mobile ? 'high-performance' : 'default'
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    this.addLights(scene);

    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 50);
    camera.position.set(0, 1.12, 4.15);
    camera.lookAt(0, 0.98, 0);

    const { root, mixer } = this.createNormalizedModel();
    root.rotation.y = 0.32;
    scene.add(root);

    const entry = {
      renderer,
      scene,
      camera,
      root,
      mixer,
      active: false,
      lastTime: performance.now(),
      rafId: null
    };
    this.previews[key] = entry;
    return entry;
  }

  setPreviewActive(key, canvas, active) {
    if (!this.ready) return;
    const entry = active ? this.ensurePreview(key, canvas) : this.previews[key];
    if (!entry) return;

    if (entry.active === active) return;
    entry.active = active;

    if (active) {
      entry.lastTime = performance.now();
      const tick = (now) => {
        if (!entry.active) return;
        const dt = Math.min(0.05, (now - entry.lastTime) / 1000);
        entry.lastTime = now;

        const rect = canvas.getBoundingClientRect();
        const w = Math.max(120, Math.floor(rect.width));
        const h = Math.max(120, Math.floor(rect.height));
        const pr = entry.renderer.getPixelRatio();
        const targetW = Math.floor(w * pr);
        const targetH = Math.floor(h * pr);
        if (canvas.width !== targetW || canvas.height !== targetH) {
          entry.renderer.setSize(w, h, false);
          entry.camera.aspect = w / h;
          entry.camera.updateProjectionMatrix();
        }

        if (entry.mixer) {
          entry.mixer.update(dt);
        } else {
          const t = now * 0.005;
          entry.root.position.y = Math.abs(Math.sin(t)) * 0.08;
          entry.root.rotation.z = Math.sin(t) * 0.04;
        }
        entry.root.rotation.y = 0.32 + Math.sin(now * 0.0014) * 0.22;
        entry.renderer.render(entry.scene, entry.camera);
        entry.rafId = requestAnimationFrame(tick);
      };
      entry.rafId = requestAnimationFrame(tick);
    } else if (entry.rafId) {
      cancelAnimationFrame(entry.rafId);
      entry.rafId = null;
    }
  }

  ensureGameView(canvas) {
    if (!this.ready || !canvas) return null;
    if (this.gameView) return this.gameView;

    const mobile = isMobileDevice();
    const pixelRatio = mobile ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: !mobile,
      powerPreference: mobile ? 'high-performance' : 'default',
      preserveDrawingBuffer: false
    });
    renderer.setPixelRatio(pixelRatio);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    this.addLights(scene);

    // True Subway Surfers-style wide-FOV chase camera right behind the runner
    const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 100);
    camera.position.set(0, 1.95, 3.65);
    camera.lookAt(0, 1.0, -3.5);

    const { root, mixer, actions } = this.createNormalizedModel();
    root.rotation.y = Math.PI;
    scene.add(root);

    this.gameView = {
      renderer,
      scene,
      camera,
      root,
      mixer,
      actions,
      animState: 'run'
    };
    return this.gameView;
  }

  switchGameAnimation(gv, nextState) {
    if (gv.animState === nextState) return;
    const prevAction = gv.actions[gv.animState] || gv.actions.run;
    const nextAction = gv.actions[nextState] || gv.actions.run;

    gv.animState = nextState;
    if (!nextAction || prevAction === nextAction) return;

    nextAction.enabled = true;
    nextAction.reset();
    nextAction.play();
    if (prevAction) {
      prevAction.crossFadeTo(nextAction, 0.12, false);
    }
  }

  screenToZ0(camera, ndcX, ndcY) {
    this._rayOrigin.copy(camera.position);
    this._rayTarget.set(ndcX, ndcY, 0.5).unproject(camera);
    this._rayDir.subVectors(this._rayTarget, this._rayOrigin).normalize();
    if (Math.abs(this._rayDir.z) < 1e-5) {
      return { x: 0, y: 0 };
    }
    const t = -this._rayOrigin.z / this._rayDir.z;
    return {
      x: this._rayOrigin.x + this._rayDir.x * t,
      y: this._rayOrigin.y + this._rayDir.y * t
    };
  }

  updateGame(canvas, dt, state) {
    const gv = this.ensureGameView(canvas);
    if (!gv) return;

    const w = state.w || window.innerWidth;
    const h = state.h || window.innerHeight;
    const pr = gv.renderer.getPixelRatio();
    const targetW = Math.floor(w * pr);
    const targetH = Math.floor(h * pr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      gv.renderer.setSize(w, h, false);
      gv.camera.aspect = w / h;
      gv.camera.updateProjectionMatrix();
    }

    let desiredState = 'run';
    if (state.isSliding && gv.actions.slide) {
      desiredState = 'slide';
    } else if (state.jumpPx > 2 && gv.actions.jump) {
      desiredState = 'jump';
    }
    this.switchGameAnimation(gv, desiredState);

    if (!state.paused) {
      if (gv.mixer) {
        const animSpeed = desiredState === 'run' ? 0.95 + state.speed * 0.45 : 1.05;
        gv.mixer.update(dt * animSpeed);
      } else {
        this.runPhase += dt * (11 + state.speed * 6);
      }
    }

    const ndcX = (state.x / w) * 2 - 1;
    const ndcY = 1 - ((state.y - state.jumpPx * 0.76) / h) * 2;

    // Drone-style 3D perspective angle shift on lane change, jump, and slide
    const targetCamX = ndcX * 1.1;
    const targetCamY = state.isSliding ? 1.45 : (state.jumpPx > 2 ? 2.25 : 1.95);
    const targetCamZ = state.isSliding ? 3.25 : (state.jumpPx > 2 ? 3.45 : 3.65);
    const camLerp = Math.min(1, dt * 8.5);
    gv.camera.position.x = THREE.MathUtils.lerp(gv.camera.position.x, targetCamX, camLerp);
    gv.camera.position.y = THREE.MathUtils.lerp(gv.camera.position.y, targetCamY, camLerp);
    gv.camera.position.z = THREE.MathUtils.lerp(gv.camera.position.z, targetCamZ, camLerp);
    gv.camera.lookAt(gv.camera.position.x * 0.4, state.isSliding ? 0.72 : 1.0, -3.5);
    gv.camera.updateMatrixWorld();

    const worldPos = this.screenToZ0(gv.camera, ndcX, ndcY);

    const bounceY = gv.mixer || state.jumpPx > 2 || state.isSliding ? 0 : Math.abs(Math.sin(this.runPhase)) * 0.12;
    const strideRoll = gv.mixer || state.isSliding ? 0 : Math.sin(this.runPhase) * 0.08;
    const strideYaw = gv.mixer || state.isSliding ? 0 : Math.sin(this.runPhase) * 0.12;
    const sprintLean = gv.mixer ? 0 : (state.isSliding ? -0.35 : 0.22);

    gv.root.position.set(worldPos.x, worldPos.y + bounceY, 0);
    gv.root.rotation.x = sprintLean;
    gv.root.rotation.y = Math.PI + (state.tilt || 0) * 0.32 + strideYaw;
    gv.root.rotation.z = -(state.tilt || 0) * 0.40 + strideRoll;

    // Keep slide compact so the runner visibly fits underneath SLIDE banners
    const slideFactor = state.isSliding ? (gv.actions.slide ? 0.85 : 0.58) : 1.0;
    const targetScaleY = GAME_MODEL_SCALE * slideFactor;
    const targetScaleXZ = state.isSliding && !gv.actions.slide ? GAME_MODEL_SCALE * 1.1 : GAME_MODEL_SCALE * (state.isSliding ? 0.9 : 1.0);
    gv.root.scale.set(targetScaleXZ, targetScaleY, targetScaleXZ);

    gv.renderer.render(gv.scene, gv.camera);
  }
}

window.Namo3D = new Namo3DController();
