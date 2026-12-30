"use client";

import { useEffect, useRef, useState } from "react";
import type { WorldEngine } from "@/lib/world/contracts";
import { WEARABLES } from "@/lib/world/market/catalog";
import { useWorld } from "../useWorld";
import { Art } from "./Art";
import styles from "../story.module.css";

/*
 * The fitting room: a piece of clothing or a glider on the person's own avatar, or a thing on their pet, slowly turning.
 * The 3D code is fetched only when something is tried on, and the flat picture stands in until it has, or if it cannot.
 */

const PET_SLOTS = { scarf: "pet:scarf-pet", bell: "pet:bell", ribbon: "pet:ribbon-pet" } as const;

export function Fitting({ engine, sku }: { engine: WorldEngine; sku: string }) {
  const look = useWorld(engine, (s) => s.avatar);
  const wear = useWorld(engine, (s) => s.wear);
  const petWear = useWorld(engine, (s) => s.pet.wear);
  const still = useWorld(engine, (s) => !!s.settings.reducedMotion);
  const host = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    let gone = false;
    let stop = () => {};
    const fit = async () => {
      const forPet = sku.startsWith("pet:");
      const [THREE, actors] = await Promise.all([
        import("three"),
        forPet ? import("@/lib/world/actors/dragon") : import("@/lib/world/actors/avatar"),
      ]);
      const box = host.current;
      if (gone || !box) return;
      const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      const scene = new THREE.Scene();
      scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f99, 2.2));
      const sun = new THREE.DirectionalLight(0xffffff, 1.6);
      sun.position.set(-2, 4, -3);
      scene.add(sun);
      const turntable = new THREE.Group();
      scene.add(turntable);

      let step: (dt: number) => void;
      let dispose: () => void;
      let slot = "";
      if ("createDragon" in actors) {
        const pet = actors.createDragon();
        const on = [...petWear, sku];
        pet.setWear(Object.fromEntries(Object.entries(PET_SLOTS).map(([key, id]) => [key, on.includes(id) ? id : null])));
        const home = { x: 0, y: 0, z: 0 };
        step = (dt) => pet.update(dt, { target: home, targetVel: home, targetGliding: false, targetSitting: true, ground: () => 0, reducedMotion: still, mode: "sit", spot: home });
        dispose = pet.dispose;
        const stand = new THREE.Group();
        stand.add(pet.group);
        turntable.add(stand);
      } else {
        const avatar = actors.createAvatar(look);
        slot = WEARABLES.find((item) => item.id === sku)?.slot ?? "head";
        avatar.setWear({ ...wear, [slot]: sku });
        const gliding = slot === "glider";
        step = (dt) => avatar.update(dt, { speed: 0, vy: gliding ? -1 : 0, grounded: !gliding, turnRate: 0, accel: 0, gliding, sitting: false, landed: 0, gesture: null, reducedMotion: still });
        dispose = avatar.dispose;
        const stand = new THREE.Group();
        stand.add(avatar.group);
        turntable.add(stand);
      }
      // Let it settle into its pose (a glider takes a moment to open) before it is measured.
      for (let i = 0; i < 45; i++) step(1 / 30);
      // Measured by what can be seen, and stood on the turntable's own axis.
      const figure = turntable.children[0];
      const measure = () => {
        turntable.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        figure.traverseVisible((node) => {
          if (node instanceof THREE.Mesh && !(node instanceof THREE.InstancedMesh)) bounds.expandByObject(node);
        });
        return bounds;
      };
      const centre = measure().getCenter(new THREE.Vector3());
      figure.position.x -= centre.x;
      figure.position.z -= centre.z;
      // Seen from the front, a little to one side; what is worn on the back is seen from behind first.
      const bounds = measure();
      turntable.rotation.y = (slot === "back" ? Math.PI : 0) + 0.55;
      const size = bounds.getSize(new THREE.Vector3());
      const middle = (bounds.min.y + bounds.max.y) / 2;

      const width = box.clientWidth || 300;
      const height = box.clientHeight || 220;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height, false);
      const camera = new THREE.PerspectiveCamera(26, width / height, 0.1, 100);
      const tangent = Math.tan((13 * Math.PI) / 180);
      const across = Math.hypot(size.x, size.z) / 2;
      const distance = Math.max(size.y / 2 / tangent, across / (tangent * camera.aspect)) * 1.14 + across;
      camera.position.set(0, middle + distance * 0.18, -distance);
      camera.lookAt(0, middle, 0);
      box.appendChild(renderer.domElement);

      let frame = 0;
      let last = 0;
      const draw = (now: number) => {
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
        last = now;
        turntable.rotation.y += dt * 0.5;
        step(dt);
        renderer.render(scene, camera);
        frame = requestAnimationFrame(draw);
      };
      if (still) renderer.render(scene, camera);
      else frame = requestAnimationFrame(draw);
      setShown(true);
      stop = () => {
        cancelAnimationFrame(frame);
        dispose();
        renderer.domElement.remove();
        renderer.dispose();
        renderer.forceContextLoss();
      };
    };
    // Without 3D, the flat picture stays.
    fit().catch(() => {});
    return () => {
      gone = true;
      stop();
    };
  }, [sku, look, wear, petWear, still]);

  return (
    <span className={styles.fitting} data-shown={shown || undefined}>
      {shown ? null : <Art sku={sku} />}
      <span ref={host} aria-hidden="true" />
    </span>
  );
}
