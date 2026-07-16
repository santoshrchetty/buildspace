/**
 * Viewport: Converts raw DOM events into 3D context (NDC + Ray) before
 * dispatching to the ToolManager. Keeps tools free of canvas layout logic.
 *
 * Zero-allocation: reuses scratch Raycaster and Vector2 across all events.
 */

import * as THREE from 'three';
import { ToolManager } from './ToolManager';
import type { CameraRef } from './inference';

export interface ViewportEventContext {
  originalEvent: MouseEvent | KeyboardEvent;
  ndc: THREE.Vector2;
  ray: THREE.Ray;
  shiftKey: boolean;
}

export class Viewport {
  private ndcScratch = new THREE.Vector2();
  private raycasterScratch = new THREE.Raycaster();
  private onContextMenu = (e: Event): void => { e.preventDefault(); };

  constructor(
    private canvas: HTMLCanvasElement,
    private cameraRef: CameraRef,
    private toolManager: ToolManager
  ) {
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
  }

  private createContext(e: MouseEvent | KeyboardEvent): ViewportEventContext {
    const rect = this.canvas.getBoundingClientRect();
    this.ndcScratch.set(0, 0);

    if (e instanceof MouseEvent) {
      this.ndcScratch.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.ndcScratch.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }

    this.raycasterScratch.setFromCamera(this.ndcScratch, this.cameraRef.current as any);

    return {
      originalEvent: e,
      ndc: this.ndcScratch,
      ray: this.raycasterScratch.ray,
      shiftKey: e.shiftKey,
    };
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.toolManager.handleMouseDown(this.createContext(e));
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.toolManager.handleMouseMove(this.createContext(e));
  };

  private onPointerUp = (e: PointerEvent): void => {
    this.toolManager.handleMouseUp(this.createContext(e));
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    // Don't forward modifier combos (Ctrl+Z, etc.) to tools
    if (e.ctrlKey || e.metaKey) return;
    this.toolManager.handleKeyDown(this.createContext(e));
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    const tag = (e.target as HTMLElement)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.toolManager.handleKeyUp(this.createContext(e));
  };

  public dispose(): void {
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }
}
