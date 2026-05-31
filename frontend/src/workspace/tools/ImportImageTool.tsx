'use client';

import { useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useEditorStore } from '@/store';

// Shared state for the reference image
export const refImage: {
  url: string | null;
  width: number;
  height: number;
  x: number;
  z: number;
  scale: number;
  opacity: number;
  visible: boolean;
} = { url: null, width: 1, height: 1, x: 0, z: 0, scale: 1, opacity: 0.5, visible: true };

// Force re-render
let imageListeners: (() => void)[] = [];
export function notifyImageChange() {
  imageListeners.forEach((fn) => fn());
}

export function useRefImage() {
  const [, setV] = useState(0);
  const mounted = useRef(false);
  if (!mounted.current) {
    mounted.current = true;
    const fn = () => setV((v) => v + 1);
    imageListeners.push(fn);
  }
}

export function ImportImageTool() {
  const fileRef = useRef<HTMLInputElement>(null);

  function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      // Scale so longest side = 10 meters
      const maxDim = Math.max(img.width, img.height);
      const scale = 10 / maxDim;
      refImage.url = url;
      refImage.width = img.width * scale;
      refImage.height = img.height * scale;
      refImage.scale = 1;
      refImage.opacity = 0.5;
      refImage.visible = true;
      refImage.x = 0;
      refImage.z = 0;
      notifyImageChange();
    };
    img.src = url;
  }

  return (
    <>
      <Html center position={[0, 4, 0]}>
        <div className="bg-white border border-gray-200 rounded-lg shadow-lg p-4 flex flex-col gap-3 min-w-[240px]">
          <div className="text-xs font-semibold text-gray-600 uppercase">Import Floor Plan Image</div>

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            onChange={handleFile}
            className="text-xs"
          />

          {refImage.url && (
            <>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400">Scale</span>
                <input
                  type="range"
                  min={0.1}
                  max={5}
                  step={0.1}
                  value={refImage.scale}
                  onChange={(e) => { refImage.scale = parseFloat(e.target.value); notifyImageChange(); }}
                  className="flex-1"
                />
                <span className="text-[10px] text-gray-500 w-8">{refImage.scale.toFixed(1)}x</span>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400">Opacity</span>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.05}
                  value={refImage.opacity}
                  onChange={(e) => { refImage.opacity = parseFloat(e.target.value); notifyImageChange(); }}
                  className="flex-1"
                />
                <span className="text-[10px] text-gray-500 w-8">{Math.round(refImage.opacity * 100)}%</span>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={() => { refImage.visible = !refImage.visible; notifyImageChange(); }}
                  className="flex-1 px-2 py-1 text-[11px] font-medium bg-gray-100 rounded hover:bg-gray-200"
                >
                  {refImage.visible ? 'Hide' : 'Show'}
                </button>
                <button
                  onClick={() => { refImage.url = null; notifyImageChange(); }}
                  className="flex-1 px-2 py-1 text-[11px] font-medium bg-red-50 text-red-600 rounded hover:bg-red-100"
                >
                  Remove
                </button>
              </div>
            </>
          )}
        </div>
      </Html>
    </>
  );
}
