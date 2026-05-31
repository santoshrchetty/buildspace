// tools/base/Tool.ts
import { EngineAPI } from '@/core/engine/EngineAPI';

export type ToolCategory = 'selection' | 'drawing' | 'modeling' | 'transform' | 'measurement';

export interface ToolMetadata {
  id: string;
  name: string;
  description: string;
  icon: string;
  category: ToolCategory;
  shortcut?: string;
}

export abstract class Tool {
  abstract readonly metadata: ToolMetadata;
  
  protected engine: EngineAPI;
  protected active: boolean = false;

  constructor(engine: EngineAPI) {
    this.engine = engine;
  }

  // Lifecycle methods
  abstract onActivate(): void;
  abstract onDeactivate(): void;
  
  // Optional update loop
  onUpdate?(deltaTime: number): void;

  // Input handlers (optional)
  onPointerDown?(event: PointerEvent, worldPos: THREE.Vector3): void;
  onPointerMove?(event: PointerEvent, worldPos: THREE.Vector3): void;
  onPointerUp?(event: PointerEvent, worldPos: THREE.Vector3): void;
  onKeyDown?(event: KeyboardEvent): void;
  onKeyUp?(event: KeyboardEvent): void;
  onWheel?(event: WheelEvent): void;

  // State
  isActive(): boolean {
    return this.active;
  }

  activate(): void {
    this.active = true;
    this.onActivate();
  }

  deactivate(): void {
    this.active = false;
    this.onDeactivate();
  }

  // Helper to check if tool can be activated
  canActivate(): boolean {
    return true;
  }
}

// tools/base/ToolManager.ts
import { Tool } from './Tool';
import { EngineAPI } from '@/core/engine/EngineAPI';

export class ToolManager {
  private tools: Map<string, Tool> = new Map();
  private activeTool: Tool | null = null;
  private engine: EngineAPI;

  constructor(engine: EngineAPI) {
    this.engine = engine;
  }

  registerTool(tool: Tool): void {
    this.tools.set(tool.metadata.id, tool);
  }

  unregisterTool(toolId: string): void {
    if (this.activeTool?.metadata.id === toolId) {
      this.deactivateTool();
    }
    this.tools.delete(toolId);
  }

  activateTool(toolId: string): boolean {
    const tool = this.tools.get(toolId);
    if (!tool) {
      console.error(`Tool ${toolId} not found`);
      return false;
    }

    if (!tool.canActivate()) {
      console.warn(`Tool ${toolId} cannot be activated`);
      return false;
    }

    // Deactivate current tool
    if (this.activeTool) {
      this.activeTool.deactivate();
    }

    // Activate new tool
    tool.activate();
    this.activeTool = tool;
    
    return true;
  }

  deactivateTool(): void {
    if (this.activeTool) {
      this.activeTool.deactivate();
      this.activeTool = null;
    }
  }

  getActiveTool(): Tool | null {
    return this.activeTool;
  }

  getTool(toolId: string): Tool | undefined {
    return this.tools.get(toolId);
  }

  getAllTools(): Tool[] {
    return Array.from(this.tools.values());
  }

  update(deltaTime: number): void {
    if (this.activeTool?.onUpdate) {
      this.activeTool.onUpdate(deltaTime);
    }
  }

  // Input delegation
  handlePointerDown(event: PointerEvent, worldPos: THREE.Vector3): void {
    this.activeTool?.onPointerDown?.(event, worldPos);
  }

  handlePointerMove(event: PointerEvent, worldPos: THREE.Vector3): void {
    this.activeTool?.onPointerMove?.(event, worldPos);
  }

  handlePointerUp(event: PointerEvent, worldPos: THREE.Vector3): void {
    this.activeTool?.onPointerUp?.(event, worldPos);
  }

  handleKeyDown(event: KeyboardEvent): void {
    this.activeTool?.onKeyDown?.(event);
  }

  handleKeyUp(event: KeyboardEvent): void {
    this.activeTool?.onKeyUp?.(event);
  }

  handleWheel(event: WheelEvent): void {
    this.activeTool?.onWheel?.(event);
  }
}

// tools/transform/MoveTool.ts
import { Tool, ToolMetadata } from '../base/Tool';
import { EngineAPI } from '@/core/engine/EngineAPI';
import * as THREE from 'three';

export class MoveTool extends Tool {
  readonly metadata: ToolMetadata = {
    id: 'move',
    name: 'Move',
    description: 'Move selected objects',
    icon: 'move',
    category: 'transform',
    shortcut: 'G',
  };

  private isDragging = false;
  private dragStart: THREE.Vector3 | null = null;
  private initialPositions: Map<string, THREE.Vector3> = new Map();

  onActivate(): void {
    console.log('Move tool activated');
    // Set cursor, show gizmo, etc.
  }

  onDeactivate(): void {
    console.log('Move tool deactivated');
    this.isDragging = false;
    this.dragStart = null;
    this.initialPositions.clear();
  }

  onPointerDown(event: PointerEvent, worldPos: THREE.Vector3): void {
    const selected = this.engine.selection.getSelected();
    if (selected.length === 0) return;

    this.isDragging = true;
    this.dragStart = worldPos.clone();

    // Store initial positions
    this.initialPositions.clear();
    for (const id of selected) {
      const obj = this.engine.scene.getObject(id);
      if (obj) {
        this.initialPositions.set(id, new THREE.Vector3(...obj.position));
      }
    }
  }

  onPointerMove(event: PointerEvent, worldPos: THREE.Vector3): void {
    if (!this.isDragging || !this.dragStart) return;

    const delta = worldPos.clone().sub(this.dragStart);
    const selected = this.engine.selection.getSelected();

    for (const id of selected) {
      const initialPos = this.initialPositions.get(id);
      if (initialPos) {
        const newPos = initialPos.clone().add(delta);
        this.engine.scene.updateObject(id, {
          position: [newPos.x, newPos.y, newPos.z],
        });
      }
    }
  }

  onPointerUp(event: PointerEvent, worldPos: THREE.Vector3): void {
    if (this.isDragging) {
      this.isDragging = false;
      // Commit to history
      console.log('Move completed');
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      // Cancel move
      this.cancelMove();
    }
  }

  private cancelMove(): void {
    if (!this.isDragging) return;

    // Restore initial positions
    for (const [id, pos] of this.initialPositions) {
      this.engine.scene.updateObject(id, {
        position: [pos.x, pos.y, pos.z],
      });
    }

    this.isDragging = false;
    this.dragStart = null;
  }
}

// tools/drawing/RectangleTool.ts
import { Tool, ToolMetadata } from '../base/Tool';
import { EngineAPI } from '@/core/engine/EngineAPI';
import * as THREE from 'three';
import { v4 as uuid } from 'uuid';

export class RectangleTool extends Tool {
  readonly metadata: ToolMetadata = {
    id: 'rectangle',
    name: 'Rectangle',
    description: 'Draw rectangles',
    icon: 'square',
    category: 'drawing',
    shortcut: 'B',
  };

  private startPoint: THREE.Vector2 | null = null;
  private previewId: string | null = null;

  onActivate(): void {
    console.log('Rectangle tool activated');
  }

  onDeactivate(): void {
    this.cleanup();
  }

  onPointerDown(event: PointerEvent, worldPos: THREE.Vector3): void {
    if (!this.startPoint) {
      // First click - set start point
      this.startPoint = new THREE.Vector2(worldPos.x, worldPos.z);
    } else {
      // Second click - create rectangle
      this.createRectangle(worldPos);
      this.cleanup();
    }
  }

  onPointerMove(event: PointerEvent, worldPos: THREE.Vector3): void {
    if (!this.startPoint) return;

    // Update preview
    this.updatePreview(worldPos);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.cleanup();
    }
  }

  private updatePreview(worldPos: THREE.Vector3): void {
    if (!this.startPoint) return;

    const width = Math.abs(worldPos.x - this.startPoint.x);
    const depth = Math.abs(worldPos.z - this.startPoint.y);
    const centerX = (this.startPoint.x + worldPos.x) / 2;
    const centerZ = (this.startPoint.y + worldPos.z) / 2;

    if (this.previewId) {
      // Update existing preview
      this.engine.scene.updateObject(this.previewId, {
        position: [centerX, 0, centerZ],
        // Update dimensions
      });
    } else {
      // Create preview
      this.previewId = uuid();
      // Create preview object
    }
  }

  private createRectangle(worldPos: THREE.Vector3): void {
    if (!this.startPoint) return;

    const width = Math.abs(worldPos.x - this.startPoint.x);
    const depth = Math.abs(worldPos.z - this.startPoint.y);
    
    if (width < 0.05 || depth < 0.05) return;

    const centerX = (this.startPoint.x + worldPos.x) / 2;
    const centerZ = (this.startPoint.y + worldPos.z) / 2;

    // Create rectangle profile object
    const rectangle = {
      id: uuid(),
      type: 'profile' as const,
      shape: 'rectangle' as const,
      name: 'Rectangle',
      position: [centerX, 0, centerZ] as [number, number, number],
      rotation: [0, 0, 0] as [number, number, number],
      scale: [1, 1, 1] as [number, number, number],
      points: [
        [-width/2, -depth/2],
        [width/2, -depth/2],
        [width/2, depth/2],
        [-width/2, depth/2],
      ] as [number, number][],
      closed: true,
      extrudeHeight: 0,
      visible: true,
      locked: false,
    };

    this.engine.scene.addObject(rectangle);
  }

  private cleanup(): void {
    if (this.previewId) {
      this.engine.scene.removeObject(this.previewId);
      this.previewId = null;
    }
    this.startPoint = null;
  }
}

// hooks/useTool.ts
import { useEffect, useCallback } from 'react';
import { useEditorStore } from '@/state/store';

export function useTool() {
  const toolManager = useEditorStore(s => s.toolManager);
  const activeTool = useEditorStore(s => s.activeTool);

  const activateTool = useCallback((toolId: string) => {
    return toolManager?.activateTool(toolId) ?? false;
  }, [toolManager]);

  const deactivateTool = useCallback(() => {
    toolManager?.deactivateTool();
  }, [toolManager]);

  const getActiveTool = useCallback(() => {
    return toolManager?.getActiveTool() ?? null;
  }, [toolManager]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey) return; // Ignore shortcuts with modifiers

      const tools = toolManager?.getAllTools() ?? [];
      for (const tool of tools) {
        if (tool.metadata.shortcut === e.key.toUpperCase()) {
          e.preventDefault();
          activateTool(tool.metadata.id);
          break;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toolManager, activateTool]);

  return {
    activeTool,
    activateTool,
    deactivateTool,
    getActiveTool,
  };
}

// Example usage in UI:
/*
import { useTool } from '@/hooks/useTool';
import { useMode } from '@/modes/ModeContext';
import { ToolGuard } from '@/modes/guards/ToolGuard';

function Toolbar() {
  const { activateTool, activeTool } = useTool();
  const { config } = useMode();

  return (
    <div className="toolbar">
      <ToolGuard toolId="select">
        <IconButton
          icon="cursor"
          active={activeTool?.metadata.id === 'select'}
          onClick={() => activateTool('select')}
          tooltip="Select (V)"
        />
      </ToolGuard>

      <ToolGuard toolId="move">
        <IconButton
          icon="move"
          active={activeTool?.metadata.id === 'move'}
          onClick={() => activateTool('move')}
          tooltip="Move (G)"
        />
      </ToolGuard>

      <ToolGuard toolId="rectangle">
        <IconButton
          icon="square"
          active={activeTool?.metadata.id === 'rectangle'}
          onClick={() => activateTool('rectangle')}
          tooltip="Rectangle (B)"
        />
      </ToolGuard>
    </div>
  );
}
*/
