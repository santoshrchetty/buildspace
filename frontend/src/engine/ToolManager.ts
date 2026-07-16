/**
 * ToolManager: Holds the active tool and dispatches ViewportEventContext to it.
 * Tools implement the Tool interface — pure imperative classes, no React.
 */

import type { ViewportEventContext } from './Viewport';

export interface Tool {
  readonly name: string;
  onMouseDown(ctx: ViewportEventContext): void;
  onMouseMove(ctx: ViewportEventContext): void;
  onMouseUp(ctx: ViewportEventContext): void;
  onKeyDown(ctx: ViewportEventContext): void;
  onKeyUp?(ctx: ViewportEventContext): void;
  onDeactivate(): void;
}

export class ToolManager {
  private tools: Map<string, Tool> = new Map();
  private _activeTool: Tool | null = null;

  get activeTool(): Tool | null {
    return this._activeTool;
  }

  public register(tool: Tool): void {
    this.tools.set(tool.name, tool);
  }

  public setActiveTool(name: string): void {
    if (this._activeTool?.name === name) return;
    this._activeTool?.onDeactivate();
    this._activeTool = this.tools.get(name) ?? null;
  }

  public handleMouseDown(ctx: ViewportEventContext): void {
    this._activeTool?.onMouseDown(ctx);
  }

  public handleMouseMove(ctx: ViewportEventContext): void {
    this._activeTool?.onMouseMove(ctx);
  }

  public handleMouseUp(ctx: ViewportEventContext): void {
    this._activeTool?.onMouseUp(ctx);
  }

  public handleKeyDown(ctx: ViewportEventContext): void {
    this._activeTool?.onKeyDown(ctx);
  }

  public handleKeyUp(ctx: ViewportEventContext): void {
    this._activeTool?.onKeyUp?.(ctx);
  }
}
