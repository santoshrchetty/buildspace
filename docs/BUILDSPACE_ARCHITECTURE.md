# Buildspace - Production Architecture

## 1. Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        UI Layer                              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐      │
│  │  Preschool   │  │    School    │  │   Student    │      │
│  │     Mode     │  │     Mode     │  │     Mode     │      │
│  └──────────────┘  └──────────────┘  └──────────────┘      │
│         │                  │                  │              │
│         └──────────────────┴──────────────────┘              │
│                            │                                 │
├────────────────────────────┼─────────────────────────────────┤
│                    Mode Context Layer                        │
│              (Feature Flags + UI Configuration)              │
├────────────────────────────┼─────────────────────────────────┤
│                    Feature Modules                           │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │
│  │   Draw   │ │  Modify  │ │ Material │ │  Export  │       │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘       │
├──────────────────────────────────────────────────────────────┤
│                    Tool System                               │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │
│  │  Select  │ │   Move   │ │  Rotate  │ │ PushPull │       │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘       │
├──────────────────────────────────────────────────────────────┤
│                    Core Engine API                           │
│  ┌────────────────────────────────────────────────┐         │
│  │  Scene Manager │ Object Manager │ CSG Engine   │         │
│  │  Camera System │ Grid/Snap      │ Undo/Redo    │         │
│  └────────────────────────────────────────────────┘         │
├──────────────────────────────────────────────────────────────┤
│                    Storage Abstraction                       │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐       │
│  │ IndexedDB│ │   File   │ │  Cloud   │ │  Memory  │       │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘       │
└──────────────────────────────────────────────────────────────┘
```

## 2. Core Principles

### 2.1 Separation of Concerns
- **Engine Layer**: Pure 3D logic, no UI dependencies
- **Tool Layer**: Interacts with engine via API, mode-agnostic
- **Feature Layer**: Groups related tools and functionality
- **UI Layer**: Mode-specific rendering, consumes engine state

### 2.2 Mode-Based Architecture
- Modes control UI complexity, NOT engine capabilities
- Feature flags determine tool availability per mode
- Single engine instance serves all modes

### 2.3 Platform Agnostic
- Web, PWA, Desktop (Tauri) from single codebase
- Storage abstraction handles platform differences
- Conditional imports for platform-specific features

## 3. Folder Structure

```
buildspace/
├── src/
│   ├── core/                          # Core 3D Engine (UI-independent)
│   │   ├── engine/
│   │   │   ├── SceneManager.ts        # Scene state management
│   │   │   ├── ObjectManager.ts       # Object CRUD operations
│   │   │   ├── CameraController.ts    # Camera manipulation
│   │   │   ├── GridSystem.ts          # Grid and snapping
│   │   │   ├── SelectionManager.ts    # Selection state
│   │   │   └── HistoryManager.ts      # Undo/redo stack
│   │   ├── geometry/
│   │   │   ├── csg/
│   │   │   │   ├── bvhCsg.ts          # CSG operations
│   │   │   │   ├── edgeOps.ts         # Fillet/chamfer
│   │   │   │   └── boolean.ts         # Union/subtract/intersect
│   │   │   ├── primitives/
│   │   │   │   ├── Box.ts
│   │   │   │   ├── Cylinder.ts
│   │   │   │   └── Sphere.ts
│   │   │   └── profiles/
│   │   │       ├── Profile2D.ts
│   │   │       └── Extrude.ts
│   │   ├── materials/
│   │   │   ├── MaterialManager.ts
│   │   │   └── MaterialLibrary.ts
│   │   ├── export/
│   │   │   ├── ExportManager.ts
│   │   │   ├── formats/
│   │   │   │   ├── GLTFExporter.ts
│   │   │   │   ├── OBJExporter.ts
│   │   │   │   └── STLExporter.ts
│   │   │   └── ProjectSerializer.ts
│   │   └── types/
│   │       ├── scene.types.ts
│   │       ├── object.types.ts
│   │       └── engine.types.ts
│   │
│   ├── tools/                         # Tool System (Mode-agnostic)
│   │   ├── base/
│   │   │   ├── Tool.ts                # Base tool interface
│   │   │   └── ToolManager.ts         # Tool lifecycle
│   │   ├── selection/
│   │   │   └── SelectTool.ts
│   │   ├── transform/
│   │   │   ├── MoveTool.ts
│   │   │   ├── RotateTool.ts
│   │   │   └── ScaleTool.ts
│   │   ├── drawing/
│   │   │   ├── RectangleTool.ts
│   │   │   ├── CircleTool.ts
│   │   │   ├── PolylineTool.ts
│   │   │   └── WallTool.ts
│   │   ├── modeling/
│   │   │   ├── PushPullTool.ts
│   │   │   ├── ExtrudeTool.ts
│   │   │   ├── FilletTool.ts
│   │   │   └── ChamferTool.ts
│   │   └── measurement/
│   │       └── MeasureTool.ts
│   │
│   ├── features/                      # Feature Modules
│   │   ├── draw/
│   │   │   ├── DrawFeature.ts         # Feature registration
│   │   │   ├── DrawToolbar.tsx        # Feature UI
│   │   │   └── drawTools.ts           # Tool exports
│   │   ├── modify/
│   │   │   ├── ModifyFeature.ts
│   │   │   ├── ModifyToolbar.tsx
│   │   │   └── modifyTools.ts
│   │   ├── materials/
│   │   │   ├── MaterialFeature.ts
│   │   │   ├── MaterialPanel.tsx
│   │   │   └── MaterialPicker.tsx
│   │   ├── export/
│   │   │   ├── ExportFeature.ts
│   │   │   └── ExportDialog.tsx
│   │   └── base/
│   │       └── Feature.ts             # Base feature interface
│   │
│   ├── modes/                         # Mode System
│   │   ├── types.ts                   # Mode definitions
│   │   ├── ModeContext.tsx            # React context
│   │   ├── ModeProvider.tsx           # Context provider
│   │   ├── useModeConfig.ts           # Mode configuration hook
│   │   ├── configs/
│   │   │   ├── preschool.config.ts    # Preschool mode config
│   │   │   ├── school.config.ts       # School mode config
│   │   │   ├── student.config.ts      # Student mode config
│   │   │   └── pro.config.ts          # Pro mode config
│   │   └── guards/
│   │       └── FeatureGuard.tsx       # Feature availability guard
│   │
│   ├── storage/                       # Storage Abstraction
│   │   ├── StorageAdapter.ts          # Base adapter interface
│   │   ├── adapters/
│   │   │   ├── IndexedDBAdapter.ts    # Browser storage
│   │   │   ├── FileSystemAdapter.ts   # Desktop storage
│   │   │   ├── MemoryAdapter.ts       # In-memory (testing)
│   │   │   └── CloudAdapter.ts        # Future cloud storage
│   │   ├── ProjectStorage.ts          # Project save/load
│   │   ├── AssetStorage.ts            # Asset management
│   │   └── StorageManager.ts          # Adapter selection
│   │
│   ├── state/                         # State Management
│   │   ├── store.ts                   # Zustand store
│   │   ├── slices/
│   │   │   ├── sceneSlice.ts
│   │   │   ├── toolSlice.ts
│   │   │   ├── uiSlice.ts
│   │   │   └── modeSlice.ts
│   │   └── middleware/
│   │       ├── persistence.ts
│   │       └── history.ts
│   │
│   ├── ui/                            # UI Components
│   │   ├── layouts/
│   │   │   ├── AppLayout.tsx
│   │   │   ├── PreschoolLayout.tsx
│   │   │   ├── SchoolLayout.tsx
│   │   │   ├── StudentLayout.tsx
│   │   │   └── ProLayout.tsx
│   │   ├── toolbars/
│   │   │   ├── MainToolbar.tsx
│   │   │   ├── ContextToolbar.tsx
│   │   │   └── ModeToolbar.tsx
│   │   ├── panels/
│   │   │   ├── PropertiesPanel.tsx
│   │   │   ├── LayersPanel.tsx
│   │   │   ├── MaterialsPanel.tsx
│   │   │   └── HelpPanel.tsx
│   │   ├── viewport/
│   │   │   ├── Viewport.tsx
│   │   │   ├── ViewportControls.tsx
│   │   │   └── ViewportOverlay.tsx
│   │   ├── dialogs/
│   │   │   ├── SaveDialog.tsx
│   │   │   ├── LoadDialog.tsx
│   │   │   ├── ExportDialog.tsx
│   │   │   └── SettingsDialog.tsx
│   │   └── common/
│   │       ├── Button.tsx
│   │       ├── IconButton.tsx
│   │       ├── Tooltip.tsx
│   │       └── Card.tsx
│   │
│   ├── services/                      # Services Layer
│   │   ├── analytics/
│   │   │   └── AnalyticsService.ts    # Usage tracking
│   │   ├── auth/
│   │   │   └── AuthService.ts         # Future authentication
│   │   ├── licensing/
│   │   │   └── LicenseService.ts      # License validation
│   │   └── platform/
│   │       ├── PlatformDetector.ts
│   │       └── PlatformBridge.ts      # Tauri/Electron bridge
│   │
│   ├── renderer/                      # Three.js Rendering
│   │   ├── SceneRenderer.tsx          # Main renderer component
│   │   ├── objects/
│   │   │   ├── CSGMesh.tsx
│   │   │   ├── ProfileMesh.tsx
│   │   │   ├── PrimitiveMesh.tsx
│   │   │   └── WallMesh.tsx
│   │   ├── helpers/
│   │   │   ├── GridHelper.tsx
│   │   │   ├── AxisHelper.tsx
│   │   │   └── SelectionBox.tsx
│   │   └── effects/
│   │       ├── OutlineEffect.tsx
│   │       └── ShadowEffect.tsx
│   │
│   ├── utils/                         # Utilities
│   │   ├── math/
│   │   │   ├── vector.ts
│   │   │   ├── matrix.ts
│   │   │   └── geometry.ts
│   │   ├── performance/
│   │   │   ├── PerformanceMonitor.ts
│   │   │   ├── GeometryOptimizer.ts
│   │   │   └── MemoryManager.ts
│   │   ├── validation/
│   │   │   └── validators.ts
│   │   └── constants.ts
│   │
│   ├── hooks/                         # React Hooks
│   │   ├── useEngine.ts               # Engine access hook
│   │   ├── useTool.ts                 # Tool management hook
│   │   ├── useMode.ts                 # Mode access hook
│   │   ├── useStorage.ts              # Storage operations hook
│   │   └── usePerformance.ts          # Performance monitoring
│   │
│   ├── App.tsx                        # Root component
│   ├── main.tsx                       # Entry point
│   └── vite-env.d.ts
│
├── src-tauri/                         # Tauri Desktop App
│   ├── src/
│   │   ├── main.rs
│   │   ├── commands/
│   │   │   ├── file.rs                # File system commands
│   │   │   ├── window.rs              # Window management
│   │   │   └── system.rs              # System info
│   │   └── lib.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
│
├── public/                            # Static Assets
│   ├── icons/
│   ├── models/
│   └── textures/
│
├── docs/                              # Documentation
│   ├── ARCHITECTURE.md
│   ├── API.md
│   ├── MODES.md
│   └── DEPLOYMENT.md
│
├── tests/                             # Tests
│   ├── unit/
│   ├── integration/
│   └── e2e/
│
├── scripts/                           # Build Scripts
│   ├── build-web.sh
│   ├── build-pwa.sh
│   └── build-desktop.sh
│
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.js
└── README.md
```

## 4. Key Implementation Files

### 4.1 Core Engine API

The engine provides a clean API that tools and features consume:

```typescript
// core/engine/EngineAPI.ts
export interface EngineAPI {
  // Scene operations
  scene: {
    addObject(obj: ObjectType): void;
    removeObject(id: string): void;
    updateObject(id: string, updates: Partial<ObjectType>): void;
    getObject(id: string): ObjectType | undefined;
    getAllObjects(): ObjectType[];
    clear(): void;
  };

  // Selection
  selection: {
    select(ids: string[]): void;
    deselect(): void;
    getSelected(): string[];
    isSelected(id: string): boolean;
  };

  // Camera
  camera: {
    setView(view: ViewPreset): void;
    fitToView(objectIds?: string[]): void;
    getPosition(): Vector3;
    setPosition(pos: Vector3): void;
  };

  // History
  history: {
    undo(): void;
    redo(): void;
    canUndo(): boolean;
    canRedo(): boolean;
    clear(): void;
  };

  // CSG Operations
  csg: {
    union(ids: string[]): CSGObject;
    subtract(base: string, cutter: string): CSGObject;
    intersect(ids: string[]): CSGObject;
  };

  // Export
  export: {
    toGLTF(): Promise<Blob>;
    toOBJ(): Promise<Blob>;
    toSTL(): Promise<Blob>;
    toProject(): Promise<ProjectData>;
  };
}
```

### 4.2 Tool Base Class

All tools extend this base:

```typescript
// tools/base/Tool.ts
export abstract class Tool {
  abstract id: string;
  abstract name: string;
  abstract icon: string;
  abstract category: ToolCategory;

  protected engine: EngineAPI;
  protected enabled: boolean = false;

  constructor(engine: EngineAPI) {
    this.engine = engine;
  }

  // Lifecycle
  abstract onActivate(): void;
  abstract onDeactivate(): void;
  abstract onUpdate(delta: number): void;

  // Input handling
  onPointerDown?(event: PointerEvent): void;
  onPointerMove?(event: PointerEvent): void;
  onPointerUp?(event: PointerEvent): void;
  onKeyDown?(event: KeyboardEvent): void;
  onKeyUp?(event: KeyboardEvent): void;

  // State
  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }
}
```

### 4.3 Mode Configuration

Each mode defines its capabilities:

```typescript
// modes/types.ts
export type ModeType = 'preschool' | 'school' | 'student' | 'pro';

export interface ModeConfig {
  id: ModeType;
  name: string;
  description: string;
  
  // Feature availability
  features: {
    draw: boolean;
    modify: boolean;
    materials: boolean;
    export: boolean;
    advanced: boolean;
  };

  // Tool availability
  tools: {
    [toolId: string]: boolean;
  };

  // UI configuration
  ui: {
    showGrid: boolean;
    showAxis: boolean;
    showDimensions: boolean;
    showProperties: boolean;
    showLayers: boolean;
    simplifiedControls: boolean;
    guidedMode: boolean;
  };

  // Performance settings
  performance: {
    maxObjects: number;
    maxVertices: number;
    shadowQuality: 'none' | 'low' | 'medium' | 'high';
    antialiasing: boolean;
  };
}
```

### 4.4 Storage Abstraction

Platform-agnostic storage:

```typescript
// storage/StorageAdapter.ts
export interface StorageAdapter {
  // Project operations
  saveProject(project: ProjectData): Promise<void>;
  loadProject(id: string): Promise<ProjectData>;
  listProjects(): Promise<ProjectMetadata[]>;
  deleteProject(id: string): Promise<void>;

  // Asset operations
  saveAsset(asset: AssetData): Promise<string>;
  loadAsset(id: string): Promise<AssetData>;
  deleteAsset(id: string): Promise<void>;

  // Capabilities
  supportsOffline(): boolean;
  supportsCloud(): boolean;
  getStorageInfo(): Promise<StorageInfo>;
}
```

## 5. Performance Optimization

### 5.1 Geometry Optimization
- **LOD System**: Multiple detail levels based on camera distance
- **Instancing**: Reuse geometry for repeated objects
- **Frustum Culling**: Only render visible objects
- **Occlusion Culling**: Skip objects behind others

### 5.2 Memory Management
- **Object Pooling**: Reuse Three.js objects
- **Texture Atlasing**: Combine textures to reduce draw calls
- **Geometry Disposal**: Clean up unused geometries
- **Lazy Loading**: Load assets on demand

### 5.3 Rendering Optimization
- **Deferred Rendering**: For complex scenes
- **Shadow Map Optimization**: Reduce shadow resolution on low-end devices
- **Post-processing**: Disable on low-end hardware
- **Adaptive Quality**: Automatically reduce quality if FPS drops

### 5.4 School Device Targets
- **Minimum**: Intel HD 4000, 4GB RAM, 1366x768
- **Recommended**: Intel HD 620, 8GB RAM, 1920x1080
- **Target FPS**: 30fps minimum, 60fps ideal

## 6. Deployment Strategy

### 6.1 Web Version
```bash
npm run build:web
# Output: dist/ → Deploy to CDN/hosting
```

### 6.2 PWA Version
```bash
npm run build:pwa
# Output: dist/ with service worker
# Installable from browser
```

### 6.3 Desktop Version (Tauri)
```bash
npm run build:desktop
# Output: src-tauri/target/release/
# Platform-specific installers (.exe, .dmg, .deb)
```

### 6.4 Distribution Channels
- **Web**: buildspace.app
- **PWA**: Install from web
- **Desktop**: 
  - Windows: Microsoft Store, direct download
  - macOS: App Store, direct download
  - Linux: Snap Store, AppImage

## 7. Migration Path from RoomCraft

### Phase 1: Core Refactoring (Week 1-2)
1. Extract engine logic from UI components
2. Create EngineAPI interface
3. Refactor tools to use EngineAPI
4. Implement storage abstraction

### Phase 2: Mode System (Week 3)
1. Create mode configurations
2. Implement ModeContext
3. Add feature guards
4. Create mode-specific layouts

### Phase 3: Desktop Support (Week 4)
1. Set up Tauri project
2. Implement file system adapter
3. Add platform bridge
4. Test desktop builds

### Phase 4: Optimization (Week 5-6)
1. Implement LOD system
2. Add geometry batching
3. Optimize for low-end devices
4. Performance testing

### Phase 5: Polish & Launch (Week 7-8)
1. UI/UX refinement per mode
2. Documentation
3. Testing on school devices
4. Beta launch

## 8. Technology Stack

### Core
- **React 19** - UI framework
- **TypeScript 5** - Type safety
- **Three.js** - 3D rendering
- **React Three Fiber** - React + Three.js integration
- **Zustand** - State management

### Desktop
- **Tauri 2** - Desktop wrapper (Rust-based, smaller than Electron)
- **Alternative**: Electron (if Tauri limitations found)

### Storage
- **IndexedDB** - Browser storage
- **Tauri FS API** - Desktop file system
- **Future**: Supabase for cloud sync

### Build & Deploy
- **Vite** - Build tool
- **Vitest** - Testing
- **GitHub Actions** - CI/CD
- **Vercel/Netlify** - Web hosting

## 9. Success Metrics

### Performance
- Load time < 3s on 4G
- 30+ FPS on Intel HD 4000
- Memory usage < 500MB

### User Experience
- Tool switch < 100ms
- Save/load < 1s
- Undo/redo instant

### Scalability
- Support 1000+ objects per scene
- 10MB+ project files
- Offline-first architecture

## 10. Next Steps

1. Review this architecture with team
2. Set up new project structure
3. Begin Phase 1 migration
4. Establish testing strategy
5. Create deployment pipeline
