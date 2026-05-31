import type { Scene } from '@/types';

/**
 * Generates a standalone HTML file with an embedded Three.js viewer
 * that displays the child's 3D creation with auto-rotate.
 * Parents can open this in any browser — no app needed.
 */
export function buildShareableHTML(scene: Scene): string {
  const objects = scene.objects.map(obj => ({
    type: obj.type,
    name: obj.name,
    position: obj.position,
    rotation: obj.rotation,
    scale: obj.scale,
    dimensions: (obj as any).dimensions,
    materialId: (obj as any).materialId,
    emoji: (obj as any).emoji,
    spriteSize: (obj as any).spriteSize,
  }));

  const sceneJSON = JSON.stringify(objects);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>🏡 My BuildSpace Creation</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { background: #87CEEB; font-family: -apple-system, sans-serif; overflow: hidden; }
  canvas { display: block; width: 100vw; height: 100vh; }
  .badge {
    position: fixed; top: 16px; left: 50%; transform: translateX(-50%);
    background: rgba(255,255,255,0.9); border-radius: 999px;
    padding: 8px 20px; font-size: 14px; font-weight: bold;
    color: #7c3aed; box-shadow: 0 4px 12px rgba(0,0,0,0.1);
  }
  .footer {
    position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%);
    background: rgba(0,0,0,0.5); border-radius: 999px;
    padding: 6px 16px; font-size: 11px; color: white;
  }
</style>
</head>
<body>
<div class="badge">🏡 My BuildSpace Creation ⭐</div>
<div class="footer">Made with BuildSpace • Drag to rotate</div>
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js"></script>
<script>
const sceneData = ${sceneJSON};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87CEEB);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(8, 6, 8);
camera.lookAt(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

const controls = new THREE.OrbitControls(camera, renderer.domElement);
controls.autoRotate = true;
controls.autoRotateSpeed = 1;
controls.enableDamping = true;

// Lights
scene.add(new THREE.AmbientLight(0xffffff, 0.6));
const dir = new THREE.DirectionalLight(0xffffff, 0.8);
dir.position.set(5, 10, 5);
scene.add(dir);

// Ground
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(15, 15),
  new THREE.MeshBasicMaterial({ color: 0x90EE90 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.05;
scene.add(ground);

// Build objects
sceneData.forEach(obj => {
  if (obj.emoji) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 128, 128);
    ctx.font = '96px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(obj.emoji, 64, 68);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(...obj.position);
    const size = obj.spriteSize || 1;
    sprite.scale.set(size, size, 1);
    scene.add(sprite);
    return;
  }
  let geo;
  const dim = obj.dimensions || {};
  switch(obj.type) {
    case 'box': geo = new THREE.BoxGeometry(dim.width||1, dim.height||1, dim.depth||1); break;
    case 'sphere': geo = new THREE.SphereGeometry(dim.radius||0.5, 32, 32); break;
    case 'cylinder': geo = new THREE.CylinderGeometry(dim.radius||0.5, dim.radius||0.5, dim.height||1, 32); break;
    default: geo = new THREE.BoxGeometry(1, 1, 1);
  }
  const color = obj.materialId || '#FFD54F';
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.8 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...obj.position);
  if (obj.rotation) mesh.rotation.set(...obj.rotation);
  if (obj.scale) mesh.scale.set(...obj.scale);
  scene.add(mesh);
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
}
animate();
</script>
</body>
</html>`;
}
