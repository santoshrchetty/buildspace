'use client';

import { useState, useEffect } from 'react';
import * as THREE from 'three';
import { useLoader } from '@react-three/fiber';
import { refImage, useRefImage } from '../tools/ImportImageTool';

export function ReferenceImage() {
  useRefImage();

  if (!refImage.url || !refImage.visible) return null;

  return <ImagePlane />;
}

function ImagePlane() {
  const [texture, setTexture] = useState<THREE.Texture | null>(null);

  useEffect(() => {
    if (!refImage.url) return;
    const loader = new THREE.TextureLoader();
    loader.load(refImage.url, (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      setTexture(tex);
    });
  }, [refImage.url]);

  if (!texture) return null;

  const w = refImage.width * refImage.scale;
  const h = refImage.height * refImage.scale;

  return (
    <mesh
      position={[refImage.x, 0.001, refImage.z]}
      rotation={[-Math.PI / 2, 0, 0]}
    >
      <planeGeometry args={[w, h]} />
      <meshBasicMaterial
        map={texture}
        transparent
        opacity={refImage.opacity}
        side={THREE.DoubleSide}
        depthWrite={false}
      />
    </mesh>
  );
}
