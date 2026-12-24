import * as THREE from 'three';
import { canvasTexture, cone, mat, mesh, sphere, starPath } from './kit';

export function sparkleTexture(color: string): THREE.CanvasTexture {
  return canvasTexture(96, 96, (g) => {
    g.fillStyle = color;
    g.strokeStyle = '#ffffff';
    g.lineWidth = 7;
    starPath(g, 48, 50, 40);
    g.stroke();
    starPath(g, 48, 50, 40);
  });
}

export function sweatDrop(): THREE.Group {
  const g = new THREE.Group();
  const water = mat('#5cc8ff', { rough: 0.15, emissive: 0.35 });
  g.add(mesh(sphere(0.15, 12), water, 0, 0, 0, false));
  g.add(mesh(cone(0.135, 0.28, 12), water, 0, 0.19, 0, false));
  return g;
}
