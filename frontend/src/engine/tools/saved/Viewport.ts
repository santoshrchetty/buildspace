/**
 * Viewport: Converts raw DOM events into 3D context (NDC + Ray) before
 * dispatching to the ToolManager. This keeps tools free of canvas layout logic.
 */

import * as THREE from 'three';
import { ToolManager } from '../tools/ToolManager';
import { CameraRef } from '../engine/CoreApp';

export interface ViewportEventContext {
  originalEvent: MouseEvent | KeyboardEvent;
  ndc: THREE.Vector2;
  ray: THREE.Ray;
  shiftKey: boolean;
}

export class Viewport {
  // Pre-allocated scratch — no allocations on mousemove
  private ndcScratch = new THREE.Vector2();
  private raycasterScratch = new THREE.Raycaster();
  private rectScratch: DOMRect | null = null;
  private onContextMenu = (e: Event): void => { e.preventDefault(); };

  constructor(
    private canvas: HTMLCanvasElement,
    private cameraRef: CameraRef,
    private toolManager: ToolManager
  ) {
    this.canvas.addEventListener('mousedown', this.onMouseDown);
    this.canvas.addEventListener('mousemove', this.onMouseMove);
    this.canvas.addEventListener('mouseup', this.onMouseUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private createContext(e: MouseEvent | KeyboardEvent): ViewportEventContext {
    this.rectScratch = this.canvas.getBoundingClientRect();

    const shiftKey = e.shiftKey;
    this.ndcScratch.set(0, 0);

    if (e instanceof MouseEvent) {
      const clientX = e.clientX - this.rectScratch.left;
      const clientY = e.clientY - this.rectScratch.top;
      this.ndcScratch.x = (clientX / this.rectScratch.width) * 2 - 1;
      this.ndcScratch.y = -(clientY / this.rectScratch.height) * 2 + 1;
    }

    this.raycasterScratch.setFromCamera(this.ndcScratch, this.cameraRef.current);

    return {
      originalEvent: e,
      ndc: this.ndcScratch,
      ray: this.raycasterScratch.ray,
      shiftKey,
    };
  }

  private onMouseDown = (e: MouseEvent): void => {
    this.toolManager.handleMouseDown(this.createContext(e));
  };

  private onMouseMove = (e: MouseEvent): void => {
    this.toolManager.handleMouseMove(this.createContext(e));
  };

  private onMouseUp = (e: MouseEvent): void => {
    this.toolManager.handleMouseUp(this.createContext(e));
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.toolManager.handleKeyDown(this.createContext(e));
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.toolManager.handleKeyUp(this.createContext(e));
  };

  public dispose(): void {
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mouseup', this.onMouseUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }
}
