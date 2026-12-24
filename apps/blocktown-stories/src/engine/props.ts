import * as THREE from 'three';
import type { Prop } from '../../shared/types';
import { canvasTexture, card, cone, cyl, heartPath, mat, mesh, rbox, rand, sphere, starPath } from './kit';

const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

function paper(title: string, grade: boolean): THREE.Mesh {
  return card(0.82, 1.04, canvasTexture(330, 420, (g, w, h) => {
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#8a93ab';
    g.lineWidth = 8;
    g.beginPath(); g.roundRect(5, 5, w - 10, h - 10, 18); g.fill(); g.stroke();
    g.fillStyle = '#2b3350';
    g.textAlign = 'center';
    g.font = '900 46px Nunito, Arial';
    g.fillText(title, w / 2, 66, w - 40);
    g.strokeStyle = '#7d8bb5';
    g.lineWidth = 7;
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      for (let x = 36; x < w - 36 - rand(i) * 110; x += 16) g.lineTo(x, 106 + i * 33 + Math.sin(x * 0.19 + i) * 5);
      g.stroke();
    }
    if (grade) {
      g.fillStyle = '#e3192f';
      g.font = '900 270px Nunito, Arial';
      g.fillText('F', w / 2, 330);
      g.strokeStyle = '#e3192f';
      g.lineWidth = 16;
      g.beginPath(); g.ellipse(w / 2, 240, 135, 140, 0, 0, 7); g.stroke();
    }
  }));
}

function letter(): THREE.Mesh {
  return card(1.05, 0.74, canvasTexture(420, 300, (g, w, h) => {
    g.fillStyle = '#ffd3e2';
    g.strokeStyle = '#ff5a93';
    g.lineWidth = 12;
    g.beginPath(); g.roundRect(8, 8, w - 16, h - 16, 26); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(16, 24); g.lineTo(w / 2, 170); g.lineTo(w - 16, 24); g.stroke();
    g.fillStyle = '#ff1f66';
    heartPath(g, w / 2, 172, 52);
  }));
}

function calendar(month: string): THREE.Mesh {
  return card(1.25, 1.3, canvasTexture(384, 400, (g, w, h) => {
    g.fillStyle = '#fff';
    g.beginPath(); g.roundRect(6, 6, w - 12, h - 12, 30); g.fill();
    g.fillStyle = '#ee3146';
    g.beginPath(); g.roundRect(6, 6, w - 12, 108, [30, 30, 0, 0]); g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '900 64px Nunito, Arial';
    g.fillText(month, w / 2, 66, w - 40);
    g.font = '700 32px Nunito, Arial';
    for (let i = 0; i < 31; i++) {
      const x = 46 + (i % 7) * 49;
      const y = 152 + Math.floor(i / 7) * 50;
      if (i === 16) { g.fillStyle = '#ffd21f'; g.beginPath(); g.arc(x, y, 25, 0, 7); g.fill(); }
      g.fillStyle = '#2b3350';
      g.fillText(String(i + 1), x, y);
    }
  }));
}

export interface SceneProp {
  object: THREE.Object3D;
  /** 'hand' props are attached to the actor's right hand, 'float' props hover in front. */
  mode: 'hand' | 'float';
}

export function makeProp(kind: Prop, sceneText: string, sad: boolean): SceneProp | null {
  if (kind === 'none') return null;
  const t = sceneText.toLowerCase();
  if (kind === 'paper' || kind === 'homework') {
    const failed = /\bf\b|fail|zero on|wrong/.test(t) || (kind === 'homework' && sad);
    const title = kind === 'homework' ? 'HOMEWORK' : /rule/.test(t) ? 'RULES' : /list/.test(t) ? 'THE LIST' : /test|exam/.test(t) ? 'TEST' : 'NOTES';
    return { object: paper(title, failed), mode: 'float' };
  }
  if (kind === 'letter') return { object: letter(), mode: 'float' };
  if (kind === 'calendar') {
    const month = MONTHS.find((m) => t.includes(m.toLowerCase()) && m !== 'MAY') ?? MONTHS[new Date().getMonth()];
    return { object: calendar(month), mode: 'float' };
  }
  const g = new THREE.Group();
  if (kind === 'pen') {
    g.add(mesh(cyl(0.065, 0.065, 0.72), '#2f6bff', 0, 0.2, 0));
    g.add(mesh(cone(0.065, 0.17), '#ffd02e', 0, 0.64, 0));
    g.add(mesh(cyl(0.075, 0.075, 0.14), '#ffffff', 0, -0.2, 0));
    g.position.set(0, -0.05, 0.22);
    g.rotation.set(0.4, 0, -0.3);
  } else if (kind === 'phone') {
    g.add(mesh(rbox(0.4, 0.72, 0.09, 0.06), '#171a26'));
    const screen = card(0.33, 0.62, canvasTexture(128, 240, (c, w, h) => {
      const grad = c.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#36d1ff'); grad.addColorStop(1, '#a35cff');
      c.fillStyle = grad; c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff'; heartPath(c, 64, 110, 26);
      c.fillRect(20, 180, 88, 12);
    }), false);
    screen.position.z = 0.051;
    g.add(screen);
    g.position.set(0, -0.12, 0.26);
  } else {
    g.add(mesh(sphere(0.27), mat('#e8202f', { rough: 0.3 })));
    g.add(mesh(cyl(0.025, 0.025, 0.16, 6), '#6b4423', 0, 0.31, 0));
    const leaf = mesh(sphere(0.1, 8), '#38b84a', 0.11, 0.32, 0);
    leaf.scale.set(1.4, 0.4, 0.8);
    g.add(leaf);
    g.position.set(0, -0.25, 0.2);
  }
  return { object: g, mode: 'hand' };
}

export function wasteBin(): THREE.Group {
  const g = new THREE.Group();
  g.add(mesh(cyl(0.48, 0.38, 0.9, 16), '#5b6b8c', 0, 0.45, 0));
  g.add(mesh(cyl(0.52, 0.52, 0.1, 16), '#414d68', 0, 0.92, 0));
  g.add(mesh(cyl(0.4, 0.4, 0.02, 16), '#1d2233', 0, 0.98, 0));
  return g;
}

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

export function glowTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,200,0.95)');
    grad.addColorStop(0.4, 'rgba(160,255,120,0.45)');
    grad.addColorStop(1, 'rgba(120,255,120,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

export function sweatDrop(): THREE.Group {
  const g = new THREE.Group();
  const water = mat('#5cc8ff', { rough: 0.15, emissive: 0.35 });
  g.add(mesh(sphere(0.15, 12), water, 0, 0, 0, false));
  g.add(mesh(cone(0.135, 0.28, 12), water, 0, 0.19, 0, false));
  return g;
}
