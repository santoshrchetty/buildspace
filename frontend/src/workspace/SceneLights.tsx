'use client';

import { useEditorStore } from '@/store';

export function SceneLights() {
  const lights = useEditorStore((s) => s.scene.lights);

  return (
    <>
      {lights.map((light) => {
        switch (light.type) {
          case 'ambient':
            return <ambientLight key={light.id} color={light.color} intensity={light.intensity} />;
          case 'directional':
            return (
              <directionalLight
                key={light.id}
                color={light.color}
                intensity={light.intensity}
                position={light.position ?? [5, 10, 5]}
              />
            );
          case 'point':
            return (
              <pointLight
                key={light.id}
                color={light.color}
                intensity={light.intensity}
                position={light.position ?? [0, 5, 0]}
              />
            );
          case 'spot':
            return (
              <spotLight
                key={light.id}
                color={light.color}
                intensity={light.intensity}
                position={light.position ?? [0, 5, 0]}
              />
            );
          default:
            return null;
        }
      })}
    </>
  );
}
