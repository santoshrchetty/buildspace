'use client';

import { useRef, useMemo } from 'react';
import * as THREE from 'three';

interface Props {
  emoji: string;
  position: [number, number, number];
  size?: number;
  objectId: string;
  isSelected: boolean;
  onSelect: (evt?: { ctrlKey?: boolean; metaKey?: boolean }) => void;
}

export function EmojiSprite({ emoji, position, size = 1, objectId, isSelected, onSelect }: Props) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '96px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(emoji, 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    tex.needsUpdate = true;
    return tex;
  }, [emoji]);

  return (
    <sprite
      position={position}
      scale={[size, size, 1]}
      userData={{ objectId }}
      onClick={(e) => { e.stopPropagation(); onSelect({ ctrlKey: e.nativeEvent.ctrlKey, metaKey: e.nativeEvent.metaKey }); }}
    >
      <spriteMaterial
        map={texture}
        transparent
        opacity={isSelected ? 0.7 : 1}
      />
    </sprite>
  );
}
