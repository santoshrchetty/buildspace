'use client';

import { useRef, useEffect, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Grid, Line, Html } from '@react-three/drei';
import * as THREE from 'three';
import { useEditorStore } from '@/store';
import { EDITOR, TOOLS } from '@/constants';
import { useMode } from '@/modes';
import { SceneLights } from './SceneLights';
import { SceneObjects } from './SceneObjects';
import { ReferenceImage } from './objects/ReferenceImage';



import { CADEngine } from '@/engine/CADEngine';
import type { WindowRect } from '@/engine/SelectTool';
import type { ViewPreset } from '@/types';

// Which plane each view draws/grids on
export type DrawPlane = 'xz' | 'xy' | 'yz';

export const VIEW_DRAW_PLANE: Record<ViewPreset, DrawPlane> = {
  isometric:   'xz',
  perspective: 'xz',
  top:         'xz',
  bottom:      'xz',
  front:       'xy',
  back:        'xy',
  left:        'yz',
  right:       'yz',
};

// Grid rotation per draw plane
const GRID_ROTATION: Record<DrawPlane, [number, number, number]> = {
  xz: [0, 0, 0],             // horizontal ground plane (Drei Grid default)
  xy: [Math.PI / 2, 0, 0],  // vertical, facing Z
  yz: [0, 0, Math.PI / 2],  // vertical, facing X
};

const VIEW_POSITIONS: Record<ViewPreset, [number, number, number]> = {
  isometric: [10, 10, 10],
  top:    [0, 15, 0],
  bottom: [0, -15, 0],
  front:  [0, 0, 15],
  back:   [0, 0, -15],
  left:   [-15, 0, 0],
  right:  [15, 0, 0],
  perspective: [8, 8, 8],
};

function CameraController() {
  const controlsRef = useRef<any>(null);
  const view = useEditorStore((s) => s.scene.camera.view);
  const mode = useEditorStore((s) => s.scene.camera.mode);
  const activeTool = useEditorStore((s) => s.activeTool);
  const { currentMode } = useMode();
  const { camera } = useThree();
  const isPreschool = currentMode === 'preschool';

  useEffect(() => {
    if (isPreschool) {
      camera.position.set(8, 6, 8);
      camera.lookAt(0, 0, 0);
      if (controlsRef.current) {
        controlsRef.current.target.set(0, 0, 0);
        controlsRef.current.update();
      }
      return;
    }
    const pos = VIEW_POSITIONS[view];
    camera.position.set(pos[0], pos[1], pos[2]);
    camera.lookAt(0, 0, 0);
    if (controlsRef.current) {
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }
  }, [view, mode, camera, isPreschool]);

  const isPan = activeTool === TOOLS.PAN;
  const isOrbit = activeTool === TOOLS.ORBIT;
  const drawingTools = ['line', 'simpleline', 'wall', 'rectangle', 'circle', 'arc', 'polyline', 'pushpull', 'select', 'selectwindow', 'erase', 'trim', 'move'];
  const isDrawing = drawingTools.includes(activeTool);

  const mouseMode = isPan ? 'pan' : isOrbit ? 'orbit' : isDrawing ? 'draw' : 'default';

  return (
    <OrbitControls
      key={mouseMode}
      ref={controlsRef}
      makeDefault
      enableRotate={!isPreschool}
      enablePan={!isPreschool}
      enableZoom={!isPreschool}
      autoRotate={isPreschool}
      autoRotateSpeed={0.5}
      mouseButtons={isPan
        ? { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }
        : isOrbit
        ? { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }
        : isDrawing
        ? { LEFT: undefined as any, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }
        : { LEFT: undefined as any, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }
      }
      touches={isPan
        ? { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }
        : isOrbit
        ? { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }
        : { ONE: undefined as any, TWO: THREE.TOUCH.DOLLY_ROTATE }
      }
    />
  );
}

export function Workspace() {
  const { settings, camera: cam } = useEditorStore((s) => s.scene);
  const view = useEditorStore((s) => s.scene.camera.view);
  const { currentMode } = useMode();
  const isOrtho = cam.mode === 'orthographic';
  const isPreschool = currentMode === 'preschool';
  const [windowRect, setWindowRect] = useState<WindowRect | null>(null);

  const drawPlane = VIEW_DRAW_PLANE[view];
  const gridRotation = GRID_ROTATION[drawPlane];

  return (
    <div className="w-full h-full" style={{ backgroundColor: isPreschool ? '#87CEEB' : settings.backgroundColor }}>
      <Canvas orthographic={isOrtho} camera={
        isOrtho
          ? { position: isPreschool ? [8, 6, 8] as [number,number,number] : cam.position, zoom: isPreschool ? 60 : 50, near: -1000, far: 1000 }
          : { position: cam.position, fov: cam.fov, near: EDITOR.CAMERA_NEAR, far: EDITOR.CAMERA_FAR }
      }
        dpr={isPreschool ? 1 : [1, 2]}
        performance={{ min: isPreschool ? 1 : 0.5 }}
        frameloop="always"
        gl={{ preserveDrawingBuffer: true }}
      >
        <CameraController />
        {/* Preschool: sky + ground */}
        {isPreschool && (
          <>
            <color attach="background" args={['#87CEEB']} />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.05, 0]} receiveShadow>
              <planeGeometry args={[15, 15]} />
              <meshBasicMaterial color="#90EE90" />
            </mesh>
          </>
        )}
        {!isPreschool && settings.gridVisible && (
          <Grid
            args={[200, 200]}
            rotation={gridRotation}
            cellSize={1}
            cellThickness={0.4}
            cellColor="#c8c8c8"
            sectionSize={10}
            sectionThickness={1.2}
            sectionColor="#999999"
            fadeDistance={120}
            fadeStrength={1.5}
            infiniteGrid
          />
        )}
        <SceneLights />
        {!isPreschool && <AxisHelper />}
        {!isPreschool && settings.gridVisible && drawPlane === 'xz' && <GroundAxisLines />}
        <ReferenceImage />
        <SceneObjects />
        {!isPreschool && <CADEngine onWindowRect={setWindowRect} />}
      </Canvas>
      {windowRect && (
        <div
          style={{
            position: 'fixed',
            left: windowRect.x,
            top: windowRect.y,
            width: windowRect.w,
            height: windowRect.h,
            border: `1px ${windowRect.mode === 'crossing' ? 'dashed' : 'solid'} #007aff`,
            backgroundColor: windowRect.mode === 'crossing' ? 'rgba(0,122,255,0.06)' : 'rgba(0,122,255,0.10)',
            pointerEvents: 'none',
            zIndex: 9999,
          }}
        />
      )}
    </div>
  );
}

const AXIS_LENGTH = 5;

function GroundAxisLines() {
  const L = 100;
  return (
    <group position={[0, 0.001, 0]}>
      {/* X axis — Red */}
      <Line points={[[-L, 0, 0], [L, 0, 0]]} color="#ef4444" lineWidth={1.5} />
      {/* Z axis — Blue */}
      <Line points={[[0, 0, -L], [0, 0, L]]} color="#3b82f6" lineWidth={1.5} />
    </group>
  );
}



function AxisHelper() {
  return (
    <group>

      {/* Origin cross-hairs (short dashed lines on each axis) */}
      <Line points={[[-0.4, 0, 0], [-0.15, 0, 0]]} color="#ef4444" lineWidth={1} />
      <Line points={[[0, -0.4, 0], [0, -0.15, 0]]} color="#22c55e" lineWidth={1} />
      <Line points={[[0, 0, -0.4], [0, 0, -0.15]]} color="#3b82f6" lineWidth={1} />

      {/* X axis — Red */}
      <Line points={[[0, 0, 0], [AXIS_LENGTH, 0, 0]]} color="#ef4444" lineWidth={2} />
      <mesh position={[AXIS_LENGTH + 0.15, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <coneGeometry args={[0.06, 0.2, 8]} />
        <meshBasicMaterial color="#ef4444" />
      </mesh>
      <Html position={[AXIS_LENGTH + 0.5, 0, 0]} center>
        <span className="text-[11px] font-bold text-red-500 select-none">X</span>
      </Html>

      {/* Y axis — Green (up) */}
      <Line points={[[0, 0, 0], [0, AXIS_LENGTH, 0]]} color="#22c55e" lineWidth={2} />
      <mesh position={[0, AXIS_LENGTH + 0.15, 0]}>
        <coneGeometry args={[0.06, 0.2, 8]} />
        <meshBasicMaterial color="#22c55e" />
      </mesh>
      <Html position={[0, AXIS_LENGTH + 0.5, 0]} center>
        <span className="text-[11px] font-bold text-green-500 select-none">Y</span>
      </Html>

      {/* Z axis — Blue (depth) */}
      <Line points={[[0, 0, 0], [0, 0, AXIS_LENGTH]]} color="#3b82f6" lineWidth={2} />
      <mesh position={[0, 0, AXIS_LENGTH + 0.15]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.06, 0.2, 8]} />
        <meshBasicMaterial color="#3b82f6" />
      </mesh>
      <Html position={[0, 0, AXIS_LENGTH + 0.5]} center>
        <span className="text-[11px] font-bold text-blue-500 select-none">Z</span>
      </Html>
    </group>
  );
}
