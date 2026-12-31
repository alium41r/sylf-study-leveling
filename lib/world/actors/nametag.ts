/** Words drawn in the world: the tag over a friend's head, and the small hologram over the desk they study at. */
import * as THREE from "three";
import { clock, studySeconds, type CompanyStudy } from "../company/types";

export interface TagColours { ground: string; ink: string; quiet: string; accent: string; font: string; digits: string }

/** The interface's own colours and faces, as they are now. */
export function tagColours(): TagColours {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string, fallback: string): string => style.getPropertyValue(name).trim() || fallback;
  return {
    ground: read("--surface-1", "#fbf7ee"),
    ink: read("--text-primary", "#2a2620"),
    quiet: read("--text-secondary", "#6a6358"),
    accent: read("--accent-primary", "#3f8f7c"),
    font: read("--aloft-font-interface", "system-ui, sans-serif"),
    digits: read("--aloft-font-instrument", "ui-monospace, monospace"),
  };
}

const words = (study: CompanyStudy | null, now: number): string =>
  !study ? "" : study.phase === "break" ? "Break" : clock(studySeconds(study, now));

interface Board { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D; texture: THREE.CanvasTexture }
function board(width: number, height: number): Board {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { canvas, g: canvas.getContext("2d")!, texture };
}

/** A running dot, or two bars while paused. */
function mark(g: CanvasRenderingContext2D, x: number, y: number, r: number, paused: boolean): void {
  if (paused) {
    g.fillRect(x - r, y - r, r * 0.7, r * 2);
    g.fillRect(x + r * 0.3, y - r, r * 0.7, r * 2);
    return;
  }
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fill();
}

const WIDE = 512;
const HIGH = 160;

/** Name, and under it the time they have been studying. Always turned to the camera, and hidden by whatever is in front of it. */
export function createNametag(name: string) {
  const { canvas, g, texture } = board(WIDE, HIGH);
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 5;
  let shown = "";

  return {
    sprite,
    /** Cheap to call often: it only draws when the words or colours have changed. */
    write(study: CompanyStudy | null, now: number, colours: TagColours): void {
      const time = words(study, now);
      const key = `${time}|${study?.paused}|${colours.ground}|${colours.ink}|${colours.accent}`;
      if (key === shown) return;
      shown = key;
      g.clearRect(0, 0, WIDE, HIGH);
      let size = 50;
      const face = (): void => void (g.font = `600 ${size}px ${colours.font}`);
      face();
      while (size > 28 && g.measureText(name).width > WIDE - 80) {
        size -= 2;
        face();
      }
      const nameWide = Math.min(WIDE - 80, g.measureText(name).width);
      g.font = `600 56px ${colours.digits}`;
      const timeWide = time ? g.measureText(time).width + 44 : 0;
      const wide = Math.min(WIDE - 4, Math.max(nameWide, timeWide) + 56);
      const high = time ? HIGH - 4 : 78;
      const x = (WIDE - wide) / 2;
      const y = HIGH - high - 2;
      g.globalAlpha = 0.92;
      g.fillStyle = colours.ground;
      g.beginPath();
      g.roundRect(x, y, wide, high, 22);
      g.fill();
      g.globalAlpha = 1;
      if (time) {
        g.lineWidth = 4;
        g.strokeStyle = colours.accent;
        g.stroke();
      }
      g.textAlign = "center";
      g.textBaseline = "middle";
      face();
      g.fillStyle = time ? colours.quiet : colours.ink;
      g.fillText(name, WIDE / 2, y + 40, WIDE - 80);
      if (time) {
        g.font = `600 56px ${colours.digits}`;
        g.fillStyle = colours.ink;
        g.fillText(time, WIDE / 2 + 20, y + 108);
        g.fillStyle = colours.accent;
        mark(g, WIDE / 2 - timeWide / 2 + 12, y + 106, 12, !!study?.paused || study?.phase === "break");
      }
      texture.needsUpdate = true;
    },
    /** Grows a little with distance, so it can still be read across a hall. */
    fit(distance: number): void {
      const height = Math.min(1.1, 0.26 + Math.max(0, distance - 2.5) * 0.035);
      sprite.scale.set((height * WIDE) / HIGH, height, 1);
      material.opacity = Math.min(1, Math.max(0, (46 - distance) / 8));
      sprite.visible = material.opacity > 0.01;
    },
    dispose(): void {
      sprite.removeFromParent();
      material.dispose();
      texture.dispose();
      canvas.width = canvas.height = 0;
    },
  };
}

const PANE_W = 0.62;
const PANE_H = 0.36;

/** The timer hanging in light over a friend's desk. It reads the right way round from both sides of the table. */
export function createDeskLight() {
  const { canvas, g, texture } = board(384, 224);
  const pane = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
  const beam = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, vertexColors: true, toneMapped: false });
  const group = new THREE.Group();
  const front = new THREE.Mesh(new THREE.PlaneGeometry(PANE_W, PANE_H), pane);
  const back = new THREE.Mesh(front.geometry, pane);
  back.rotation.y = Math.PI;
  const cone = new THREE.CylinderGeometry(PANE_W * 0.42, 0.05, 0.2, 20, 1, true);
  // Bright at the desk, gone where the pane begins.
  const height = cone.getAttribute("position");
  const fade = new Float32Array(height.count * 4);
  for (let i = 0; i < height.count; i++) fade.set([1, 1, 1, height.getY(i) > 0 ? 0 : 1], i * 4);
  cone.setAttribute("color", new THREE.BufferAttribute(fade, 4));
  const light = new THREE.Mesh(cone, beam);
  light.scale.z = 0.35;
  light.position.y = 0.1;
  for (const face of [front, back]) face.position.y = 0.2 + PANE_H / 2;
  group.add(front, back, light);
  group.renderOrder = 4;
  let shown = "";
  let open = 0;

  return {
    group,
    write(study: CompanyStudy, now: number, colours: TagColours): void {
      const time = words(study, now);
      const key = `${time}|${study.paused}|${colours.accent}|${colours.ink}`;
      if (key === shown) return;
      shown = key;
      const { width: w, height: h } = canvas;
      g.clearRect(0, 0, w, h);
      g.fillStyle = colours.accent;
      g.globalAlpha = 0.2;
      g.fillRect(8, 8, w - 16, h - 16);
      g.globalAlpha = 0.12;
      for (let y = 10; y < h - 10; y += 8) g.fillRect(8, y, w - 16, 3);
      g.globalAlpha = 1;
      g.strokeStyle = colours.accent;
      g.lineWidth = 8;
      const arm = 38;
      for (const [x, y, dx, dy] of [[8, 8, 1, 1], [w - 8, 8, -1, 1], [8, h - 8, 1, -1], [w - 8, h - 8, -1, -1]]) {
        g.beginPath();
        g.moveTo(x + dx * arm, y);
        g.lineTo(x, y);
        g.lineTo(x, y + dy * arm);
        g.stroke();
      }
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `600 ${time.length > 5 ? 72 : 96}px ${colours.digits}`;
      g.shadowColor = colours.accent;
      g.shadowBlur = 22;
      g.fillStyle = "#ffffff";
      g.fillText(time, w / 2, h / 2 + 4, w - 50);
      g.shadowBlur = 0;
      beam.color.set(accentOf(g, colours.accent));
      texture.needsUpdate = true;
    },
    update(dt: number, still: boolean, now: number): void {
      open = still ? 1 : Math.min(1, open + dt * 2.5);
      const eased = 1 - (1 - open) ** 3;
      group.scale.set(1, Math.max(0.02, eased), 1);
      const float = still ? 0 : Math.sin(now / 1100) * 0.008;
      front.position.y = back.position.y = 0.2 + PANE_H / 2 + float;
    },
    dispose(): void {
      group.removeFromParent();
      front.geometry.dispose();
      cone.dispose();
      pane.dispose();
      beam.dispose();
      texture.dispose();
      canvas.width = canvas.height = 0;
    },
  };
}

/** Any CSS colour as three.js can read it, by way of the canvas that already understands it. */
function accentOf(g: CanvasRenderingContext2D, css: string): THREE.Color {
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  const before = g.getImageData(0, 0, 1, 1);
  g.fillStyle = css;
  g.fillRect(0, 0, 1, 1);
  const [r, green, b] = g.getImageData(0, 0, 1, 1).data;
  g.putImageData(before, 0, 0);
  g.restore();
  return new THREE.Color().setRGB(r / 255, green / 255, b / 255, THREE.SRGBColorSpace);
}
