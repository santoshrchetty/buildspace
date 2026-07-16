/**
 * CoreApp: Owns the Three.js Scene, dual Cameras, Renderer, and animation loop.
 * Supports seamless switching between Perspective and Orthographic projection.
 * OrbitControls left-click is disabled so drawing tools receive uncontested input.
 *
 * IMPORTANT: External modules (Viewport, LineTool, InferenceEngine) must receive
 * the `cameraRef` proxy object — NOT `app.camera` directly — so they always
 * resolve to the current active camera after view mode swaps.
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Units, UnitSystem } from '../math/Units';

export type ViewMode = 'perspective' | 'orthogonal';
export type StandardView = 'top' | 'front' | 'right' | 'left' | 'back' | 'bottom' | 'iso';

// Pre-allocated scratch vectors for zero-allocation updates
const _position = new THREE.Vector3();
const _target = new THREE.Vector3();
const _quat = new THREE.Quaternion();

/**
 * A camera proxy that always delegates to the active camera.
 * Pass this to Viewport/LineTool/InferenceEngine so they survive camera swaps.
 */
export interface CameraRef {
  get current(): THREE.PerspectiveCamera | THREE.OrthographicCamera;
}

export class CoreApp {
  readonly scene: THREE.Scene;
  readonly renderer: THREE.WebGLRenderer;
  readonly controls: OrbitControls;

  private perspCamera: THREE.PerspectiveCamera;
  private orthoCamera: THREE.OrthographicCamera;
  private _activeCamera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  private _viewMode: ViewMode = 'perspective';
  private orthoViewSize = 20;
  private readonly STANDARD_VIEW_DISTANCE = 100;

  private canvas: HTMLCanvasElement;
  private animationCallbacks: Array<() => void> = [];

  /**
   * Stable camera reference that survives view mode swaps.
   * External modules should use `app.cameraRef.current` or pass `app.cameraRef`
   * and access `.current` at call-time (not construction-time).
   */
  readonly cameraRef: CameraRef;

  readonly units: Units;

  /** Returns the currently active camera. Snapshot — may go stale after setViewMode. */
  get camera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this._activeCamera;
  }

  get viewMode(): ViewMode {
    return this._viewMode;
  }

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf5f5f5);
    this.units = new Units();

    const aspect = canvas.clientWidth / canvas.clientHeight;

    // Perspective camera
    this.perspCamera = new THREE.PerspectiveCamera(45, aspect, 0.1, 2000);
    this.perspCamera.position.set(15, 12, 15);
    this.perspCamera.lookAt(0, 0, 0);

    // Orthographic camera — frustum derived from viewSize and aspect
    const halfH = this.orthoViewSize / 2;
    const halfW = halfH * aspect;
    this.orthoCamera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 2000);
    this.orthoCamera.position.set(15, 12, 15);
    this.orthoCamera.lookAt(0, 0, 0);

    // Start in perspective
    this._activeCamera = this.perspCamera;

    // Stable proxy — external code holds this and calls .current at use-time
    const self = this;
    this.cameraRef = { get current() { return self._activeCamera; } };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight);

    this.controls = new OrbitControls(this._activeCamera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;

    // Free left-click for drawing tools; orbit on middle, pan on right
    this.controls.mouseButtons = {
      LEFT: -1 as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.PAN,
    };

    this.setupCADEnvironment();

    window.addEventListener('resize', this.onResize);
    this.onResize();
    this.tick();
  }

  /**
   * Hot-swap between perspective and orthographic projection.
   * Preserves position, rotation, orbit target, and zoom scale.
   */
  public setViewMode(mode: ViewMode): void {
    if (mode === this._viewMode) return;

    // Capture current state from active camera (zero-alloc via scratch)
    _position.copy(this._activeCamera.position);
    _quat.copy(this._activeCamera.quaternion);
    _target.copy(this.controls.target);

    if (mode === 'perspective') {
      // Sync ortho zoom state back: adjust perspective position distance
      // to match the visual scale the user had in ortho
      const effectiveSize = this.orthoViewSize / this.orthoCamera.zoom;
      const desiredDist = (effectiveSize / 2) / Math.tan((this.perspCamera.fov * Math.PI) / 360);

      // Scale position to match desired distance from target
      const currentDist = _position.distanceTo(_target);
      if (currentDist > 1e-6) {
        const scale = desiredDist / currentDist;
        _position.sub(_target).multiplyScalar(scale).add(_target);
      }

      this._activeCamera = this.perspCamera;
    } else {
      // Sync perspective distance → ortho view size
      const dist = _position.distanceTo(_target);
      this.orthoViewSize = dist * Math.tan((this.perspCamera.fov * Math.PI) / 360) * 2;
      this.orthoCamera.zoom = 1; // Reset zoom since viewSize encodes the scale
      this.updateOrthoFrustum();
      this._activeCamera = this.orthoCamera;
    }

    // Apply preserved spatial state to new active camera
    this._activeCamera.position.copy(_position);
    this._activeCamera.quaternion.copy(_quat);

    // Rebind OrbitControls to new camera
    (this.controls as unknown as { object: THREE.Camera }).object = this._activeCamera;
    this.controls.target.copy(_target);
    this.controls.update();

    this._viewMode = mode;
  }

  /**
   * Snap to a standard orthographic view preset.
   * Automatically switches to orthogonal mode and resets the orbit target to origin.
   * Uses a fixed large distance to avoid clipping into geometry.
   */
  public setStandardView(preset: StandardView): void {
    this.setViewMode('orthogonal');

    const dist = this.STANDARD_VIEW_DISTANCE;
    // Preserve current orbit target (point of interest)
    const t = this.controls.target;

    switch (preset) {
      case 'top':
        this._activeCamera.position.set(t.x, t.y + dist, t.z);
        this._activeCamera.up.set(0, 0, -1);
        break;
      case 'bottom':
        this._activeCamera.position.set(t.x, t.y - dist, t.z);
        this._activeCamera.up.set(0, 0, 1);
        break;
      case 'front':
        this._activeCamera.position.set(t.x, t.y, t.z + dist);
        this._activeCamera.up.set(0, 1, 0);
        break;
      case 'back':
        this._activeCamera.position.set(t.x, t.y, t.z - dist);
        this._activeCamera.up.set(0, 1, 0);
        break;
      case 'right':
        this._activeCamera.position.set(t.x + dist, t.y, t.z);
        this._activeCamera.up.set(0, 1, 0);
        break;
      case 'left':
        this._activeCamera.position.set(t.x - dist, t.y, t.z);
        this._activeCamera.up.set(0, 1, 0);
        break;
      case 'iso':
        this._activeCamera.position.set(t.x + dist, t.y + dist, t.z + dist);
        this._activeCamera.up.set(0, 1, 0);
        break;
    }

    this._activeCamera.lookAt(t);
    this.controls.update();
  }

  public onTick(cb: () => void): void {
    this.animationCallbacks.push(cb);
  }

  public onResize = (): void => {
    const width = this.canvas.parentElement?.clientWidth ?? window.innerWidth;
    const height = this.canvas.parentElement?.clientHeight ?? window.innerHeight;

    // Perspective
    this.perspCamera.aspect = width / height;
    this.perspCamera.updateProjectionMatrix();

    // Orthographic
    this.updateOrthoFrustum();

    this.renderer.setSize(width, height);
  };

  public dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.controls.dispose();
    this.renderer.dispose();
  }

  private updateOrthoFrustum(): void {
    const width = this.canvas.parentElement?.clientWidth ?? window.innerWidth;
    const height = this.canvas.parentElement?.clientHeight ?? window.innerHeight;
    const aspect = width / height;
    const halfH = this.orthoViewSize / 2;
    const halfW = halfH * aspect;
    this.orthoCamera.left = -halfW;
    this.orthoCamera.right = halfW;
    this.orthoCamera.top = halfH;
    this.orthoCamera.bottom = -halfH;
    this.orthoCamera.updateProjectionMatrix();
  }

  private setupCADEnvironment(): void {
    // Ground grid — both colors identical to suppress built-in center lines
    // (custom RGB axis lines below handle axis visualization)
    const grid = new THREE.GridHelper(100, 100, 0xdfdfdf, 0xdfdfdf);
    grid.position.y = -0.001;
    this.scene.add(grid);

    // SketchUp-style RGB axis lines
    const axisLen = 500;

    const xGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-axisLen, 0, 0), new THREE.Vector3(axisLen, 0, 0)]);
    this.scene.add(new THREE.Line(xGeo, new THREE.LineBasicMaterial({ color: 0xff3b30 })));

    const yGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -axisLen, 0), new THREE.Vector3(0, axisLen, 0)]);
    this.scene.add(new THREE.Line(yGeo, new THREE.LineBasicMaterial({ color: 0x34c759 })));

    const zGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, -axisLen), new THREE.Vector3(0, 0, axisLen)]);
    this.scene.add(new THREE.Line(zGeo, new THREE.LineBasicMaterial({ color: 0x007aff })));

    // Lighting
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.5);
    dirLight.position.set(20, 40, 20);
    this.scene.add(dirLight);
  }

  private tick = (): void => {
    requestAnimationFrame(this.tick);
    this.controls.update();
    for (let i = 0; i < this.animationCallbacks.length; i++) {
      this.animationCallbacks[i]();
    }
    this.renderer.render(this.scene, this._activeCamera);
  };
}
