# Migration Plan: Reference Architecture Integration

## Current State

The existing codebase uses **React Three Fiber (R3F) + Zustand** with tools as `.tsx` components.
The reference files use **imperative Three.js** with a clean ownership model:

```
CoreApp (scene, cameras, loop)
  → Viewport (DOM → NDC + Ray)
    → ToolManager (dispatch)
      → LineTool (resolve → constrain → commit)
        → TopologyGraph (B-Rep data)
        → InferenceEngine (screen-space snap)
        → GeometryRenderer (pooled GPU buffers)
```

## Key Advantages of Reference Architecture

1. **Zero-allocation hot path** — no GC pressure at 60fps
2. **TopologyGraph as single source of truth** — auto face detection on loop closure
3. **Camera-aware plane resolution** — elevated/vertical/fallback planes in one function
4. **Inference direction memory** — parallel constraint from midpoint snap
5. **Pooled buffer rendering** — dirty-flag sync, expandable typed arrays
6. **CameraRef proxy** — survives perspective↔ortho swaps

## Migration Strategy

**NOT a rewrite.** We keep Next.js/R3F for the UI shell (toolbar, panels, etc.) but replace
the geometry engine and tool internals. The R3F `<Canvas>` stays — we inject imperative
Three.js objects into it.

---

## Phase 1: Core Engine (no UI changes)

### Step 1.1 — TopologyGraph
- Copy `saved/TopologyGraph.ts` → `src/engine/TopologyGraph.ts`
- This is pure data, zero dependencies — drops in cleanly
- Replaces the current `ProfileObject.points3d` array-of-arrays pattern
- Auto face detection replaces `faceFinder/` module

### Step 1.2 — GeometryRenderer
- Copy `saved/GeometryRenderer.ts` → `src/engine/GeometryRenderer.ts`
- Adapt constructor to accept the R3F scene ref instead of raw `THREE.Scene`
- Hook `sync()` into the R3F `useFrame` loop (or `CoreApp.onTick`)
- Replaces per-object `<mesh>` / `<Line>` JSX for committed geometry

### Step 1.3 — AxisConstraint
- Copy `saved/AxisConstraint.ts` → `src/engine/AxisConstraint.ts`
- Delete `src/engine/tools/lineToolEngine.ts` (superseded)
- Delete old `AXIS_DIR` / `constrainToWorldAxis` / `inferWorldAxis`
- Single function, zero-alloc, supports inferred parallel — strictly better

### Step 1.4 — InferenceEngine
- Copy `saved/InferenceEngine.ts` → `src/engine/InferenceEngine.ts`
- Wire to TopologyGraph (reads vertices/edges for snap candidates)
- Replaces `src/engine/snapping/` (6 files) + `src/engine/snapManager.ts`
- Screen-space pixel radius = zoom-independent snap

---

## Phase 2: Viewport & Tool Dispatch

### Step 2.1 — Viewport bridge
- Create `src/engine/Viewport.ts` (from saved reference)
- In R3F: use `useThree()` to get canvas + camera, construct Viewport once
- Viewport captures pointer/key events and produces `ViewportEventContext`
- This replaces per-tool `onPointerDown` / `onPointerMove` mesh handlers

### Step 2.2 — ToolManager
- Create `src/engine/ToolManager.ts`
- Interface: `Tool { onMouseDown, onMouseMove, onMouseUp, onKeyDown, onDeactivate }`
- Zustand `activeTool` string drives `toolManager.setActiveTool(name)`
- `ToolHandler.tsx` becomes a one-liner that syncs Zustand → ToolManager

### Step 2.3 — CoreApp (optional)
- If we want dual camera support (perspective↔ortho hot-swap), adopt CoreApp
- Otherwise, keep R3F's camera management and just expose `cameraRef` proxy
- Minimal version: `const cameraRef = { get current() { return camera } }` from `useThree()`

---

## Phase 3: Tool Migration

### Step 3.1 — LineTool (reference implementation)
- Copy `saved/LineTool.ts` → `src/engine/tools/LineTool.ts`
- Wire: `graph`, `inference`, `geoRenderer`, `cameraRef`
- Remove `SimpleLineTool.tsx` and `LineTool.tsx` (current R3F tools)
- Add thin R3F component that just renders VCB overlay via `<Html>`

### Step 3.2 — Migrate other tools incrementally
- Each tool becomes a class implementing `Tool` interface
- Priority order (by complexity / user impact):
  1. RectangleTool (two-click → 4 edges + auto face)
  2. CircleTool (center + radius → N edges + face)
  3. ArcTool (3-point arc → edge segments)
  4. MoveTool (translate vertices/edges)
  5. ExtrudeTool (push face along normal → new edges/faces)
  6. TrimTool (split edge at intersection)

---

## Phase 4: Cleanup

### Step 4.1 — Remove dead code
- `src/engine/snapping/` (replaced by InferenceEngine)
- `src/engine/snapManager.ts`
- `src/engine/tools/lineToolEngine.ts`
- `src/utils/plane.ts` (old convention, replaced by TopologyGraph world coords)
- `src/hooks/useSnap.ts`, `src/hooks/useSnapPoint.ts`
- `src/engine/inferenceLines.ts` (UV-based, replaced by screen-space inference)

### Step 4.2 — Fix convention inconsistencies
- Remove all "World Y = Three.js Z" comments/logic
- AxisHelper in Workspace.tsx: Y=green=up (Three.js +Y), Z=blue=depth (Three.js +Z)
- VIEW_POSITIONS: top=[0,15,0], front=[0,0,15]
- All code uses Three.js native: X=right, Y=up, Z=depth

### Step 4.3 — Update tests
- TopologyGraph is pure — unit test face detection, triangulation
- AxisConstraint is pure — unit test axis snap, parallel inference
- InferenceEngine needs mock camera — integration test with known vertices
- LineTool integration test: simulate pointer events → verify graph state

---

## Architecture After Migration

```
Next.js App (UI shell)
├── Toolbar, Panels, etc. (React + Zustand for UI state)
├── R3F <Canvas>
│   ├── CameraController (OrbitControls)
│   ├── Grid, Lights, Axis helper (declarative R3F)
│   ├── <VCBOverlay /> (Html overlay for typed input display)
│   └── useFrame → geoRenderer.sync()
│
└── Imperative Engine (injected into R3F scene)
    ├── CoreApp or minimal cameraRef proxy
    ├── Viewport (DOM events → ViewportEventContext)
    ├── ToolManager → active Tool
    ├── TopologyGraph (B-Rep source of truth)
    ├── InferenceEngine (screen-space snap)
    ├── AxisConstraint (zero-alloc)
    └── GeometryRenderer (pooled buffers, dirty sync)
```

## Key Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Keep R3F? | Yes, for UI overlays + camera | Avoids rewriting toolbar/panels |
| Geometry rendering | Imperative (GeometryRenderer) | 10x faster than per-object JSX |
| State management | TopologyGraph (not Zustand) | B-Rep is the truth; Zustand for UI only |
| Snap system | InferenceEngine (screen-space) | Zoom-independent, zero-alloc |
| Tool architecture | Class-based, imperative | No React lifecycle overhead in hot path |
| Coordinate convention | Three.js native (Y=up) | No translation layer |

## Immediate Next Step

**Start with Step 1.1 + 1.3**: Drop in TopologyGraph and AxisConstraint.
These have zero dependencies on the rest of the system and can be tested immediately.
Then wire LineTool to them as a proof that the full pipeline works end-to-end.
