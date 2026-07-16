'use client';

import React, { useState, useEffect } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { Home } from 'lucide-react';

import { useEditorStore } from '@/store';
import type { ViewPreset } from '@/types';

export function Gimbal() {
  const updateCamera = useEditorStore((s) => s.updateCamera);
  const currentView = useEditorStore((s) => s.scene.camera.view);

  // Hover states
  const [hoveredAxis, setHoveredAxis] = useState<string | null>(null);

  // Set page cursor pointer when hovering elements
  useEffect(() => {
    if (hoveredAxis) {
      document.body.style.cursor = 'pointer';
    } else {
      document.body.style.cursor = 'auto';
    }
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hoveredAxis]);

  const handleAxisClick = (view: ViewPreset) => {
    const isOrtho = view !== 'perspective';
    updateCamera({ view, mode: isOrtho ? 'orthographic' : 'perspective' });
  };

  // Holographic Tooltip Content based on hovered state
  const getTooltipContent = () => {
    if (hoveredAxis === 'x') return 'View: Right (+X)';
    if (hoveredAxis === '-x') return 'View: Left (-X)';
    if (hoveredAxis === 'y') return 'View: Front (+Y)';
    if (hoveredAxis === '-y') return 'View: Back (-Y)';
    if (hoveredAxis === 'z') return 'View: Top (+Z)';
    if (hoveredAxis === '-z') return 'View: Bottom (-Z)';
    if (hoveredAxis === 'center') return 'View: Isometric';
    return null;
  };

  // Dimensions
  const axisLength = 1.15;
  const posSphereRadius = 0.14;
  const negSphereRadius = 0.08;
  const cylinderRadius = 0.015;

  return (
    <group>
      {/* ── BACKGROUND DISC — improves contrast against any scene background ── */}
      <mesh rotation={[0, 0, 0]}>
        <circleGeometry args={[1.4, 32]} />
        <meshBasicMaterial color="#111111" transparent opacity={0.35} depthTest={false} />
      </mesh>

      {/* ── CENTRAL SPHERE (RESET TO ISOMETRIC) ── */}
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('isometric');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('center');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[0.22, 16, 16]} />
        <meshBasicMaterial
          color={hoveredAxis === 'center' ? '#ffffff' : '#27272a'}
          transparent
          opacity={hoveredAxis === 'center' ? 0.9 : 0.65}
        />
      </mesh>
      
      {/* Central Home Icon Label */}
      <Html position={[0, 0, 0]} center pointerEvents="none">
        <div className="w-5 h-5 flex items-center justify-center rounded-full bg-neutral-900/85 border border-white/20 shadow-md select-none">
          <Home size={10} className={hoveredAxis === 'center' ? 'text-white' : 'text-blue-400'} />
        </div>
      </Html>




      {/* ── COORDINATE AXES (CYLINDERS & SPHERES) ── */}

      {/* X AXIS (Red) */}
      {/* Positive X Cylinder */}
      <mesh position={[axisLength / 2, 0, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[cylinderRadius, cylinderRadius, axisLength, 8]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.8} />
      </mesh>
      {/* Negative X Cylinder (Thinner) */}
      <mesh position={[-axisLength / 2, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[cylinderRadius / 2, cylinderRadius / 2, axisLength, 8]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={0.3} />
      </mesh>
      {/* Positive X Sphere (+X: Right View) */}
      <mesh
        position={[axisLength, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('right');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('x');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[posSphereRadius, 16, 16]} />
        <meshBasicMaterial color="#ef4444" transparent opacity={hoveredAxis === 'x' ? 1.0 : 0.8} />
      </mesh>
      {/* Positive X Label */}
      <Html position={[axisLength, 0, 0]} center pointerEvents="none">
        <span className="text-[9px] font-bold text-white select-none">X</span>
      </Html>
      {/* Negative X Sphere (-X: Left View) */}
      <mesh
        position={[-axisLength, 0, 0]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('left');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('-x');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[negSphereRadius, 12, 12]} />
        <meshBasicMaterial color="#fca5a5" transparent opacity={hoveredAxis === '-x' ? 0.9 : 0.5} />
      </mesh>


      {/* Y AXIS (Green) */}
      {/* Positive Y Cylinder */}
      <mesh position={[0, axisLength / 2, 0]}>
        <cylinderGeometry args={[cylinderRadius, cylinderRadius, axisLength, 8]} />
        <meshBasicMaterial color="#22c55e" transparent opacity={0.8} />
      </mesh>
      {/* Negative Y Cylinder (Thinner) */}
      <mesh position={[0, -axisLength / 2, 0]}>
        <cylinderGeometry args={[cylinderRadius / 2, cylinderRadius / 2, axisLength, 8]} />
        <meshBasicMaterial color="#22c55e" transparent opacity={0.3} />
      </mesh>
      {/* Positive Y Sphere (+Y: Front View) — Y is depth in Z-up */}
      <mesh
        position={[0, axisLength, 0]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('front');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('y');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[posSphereRadius, 16, 16]} />
        <meshBasicMaterial color="#22c55e" transparent opacity={hoveredAxis === 'y' ? 1.0 : 0.8} />
      </mesh>
      {/* Positive Y Label */}
      <Html position={[0, axisLength, 0]} center pointerEvents="none">
        <span className="text-[9px] font-bold text-white select-none">Y</span>
      </Html>
      {/* Negative Y Sphere (-Y: Back View) */}
      <mesh
        position={[0, -axisLength, 0]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('back');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('-y');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[negSphereRadius, 12, 12]} />
        <meshBasicMaterial color="#86efac" transparent opacity={hoveredAxis === '-y' ? 0.9 : 0.5} />
      </mesh>


      {/* Z AXIS (Blue) */}
      {/* Positive Z Cylinder */}
      <mesh position={[0, 0, axisLength / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[cylinderRadius, cylinderRadius, axisLength, 8]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.8} />
      </mesh>
      {/* Negative Z Cylinder (Thinner) */}
      <mesh position={[0, 0, -axisLength / 2]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[cylinderRadius / 2, cylinderRadius / 2, axisLength, 8]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={0.3} />
      </mesh>
      {/* Positive Z Sphere (+Z: Top View) — Z is up */}
      <mesh
        position={[0, 0, axisLength]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('top');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('z');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[posSphereRadius, 16, 16]} />
        <meshBasicMaterial color="#3b82f6" transparent opacity={hoveredAxis === 'z' ? 1.0 : 0.8} />
      </mesh>
      {/* Positive Z Label */}
      <Html position={[0, 0, axisLength]} center pointerEvents="none">
        <span className="text-[9px] font-bold text-white select-none">Z</span>
      </Html>
      {/* Negative Z Sphere (-Z: Bottom View) */}
      <mesh
        position={[0, 0, -axisLength]}
        onClick={(e) => {
          e.stopPropagation();
          handleAxisClick('bottom');
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHoveredAxis('-z');
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHoveredAxis(null);
        }}
      >
        <sphereGeometry args={[negSphereRadius, 12, 12]} />
        <meshBasicMaterial color="#93c5fd" transparent opacity={hoveredAxis === '-z' ? 0.9 : 0.5} />
      </mesh>


      {/* ── FLOATING HOLOGRAPHIC TOOLTIP/STATUS ── */}
      {getTooltipContent() && (
        <Html position={[0, -1.6, 0]} center pointerEvents="none">
          <div className="bg-neutral-950/80 backdrop-blur-md text-white text-[9px] px-2 py-1 rounded-md border border-white/10 shadow-lg whitespace-nowrap text-center transition-all duration-150 font-mono tracking-tight">
            {getTooltipContent()}
          </div>
        </Html>
      )}
    </group>
  );
}
