"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { LampDesk, Pause, Play } from "lucide-react";
import Companion from "../landing/companion/Companion";
import type { CompanionReaction } from "../landing/companion/model";
import {
  IslandScenery,
  VoxelAtmosphere,
  VoxelPetals,
} from "./IslandScenery";
import { VOXEL_ISLAND_ANCHORS } from "./voxelIslandAnchors.generated";
import styles from "./StudyIsland.module.css";

export type IslandGreeting = string;

export type IslandAttention = "reading" | "curious" | "private";

const companionAnchorStyle = {
  left: `${(VOXEL_ISLAND_ANCHORS.companion.x * 100).toFixed(2)}%`,
  top: `${((VOXEL_ISLAND_ANCHORS.companion.y + 0.018) * 100).toFixed(2)}%`,
} as CSSProperties;

/** The scene owns ambience only; credentials never enter the illustration. */
export default function StudyIslandScene({
  attention = "reading",
  greeting,
}: {
  attention?: IslandAttention;
  greeting?: IslandGreeting;
}) {
  const sceneRef = useRef<HTMLElement>(null);
  const [lit, setLit] = useState(true);
  const [paused, setPaused] = useState(false);
  const [reaction, setReaction] = useState<CompanionReaction>();
  const greetingSequence = useRef(0);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let visible = true;
    const sync = () => {
      scene.dataset.active = String(visible && !document.hidden);
    };
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
          });
    observer?.observe(scene);
    document.addEventListener("visibilitychange", sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <aside
      ref={sceneRef}
      className={styles.scene}
      aria-label="Sylf’s floating study island"
      data-lit={lit}
      data-paused={paused}
    >
      {greeting && (
        <header className={styles.welcome}>
          <p>
            <span className={styles.quote} aria-hidden="true">
              “
            </span>
            {greeting}
            <span className={styles.quote} aria-hidden="true">
              ”
            </span>
          </p>
          <span className={styles.voxelDivider} aria-hidden="true">
            <i />
            <i className={styles.voxelDividerCenter} />
            <i />
          </span>
        </header>
      )}
      <div className={styles.world}>
        <div className={styles.aura} aria-hidden="true" />
        <VoxelAtmosphere />
        <div className={styles.islandAssembly}>
          <IslandScenery />
          <VoxelPetals />
          <button
            type="button"
            className={styles.companionButton}
            style={companionAnchorStyle}
            aria-label="Say hello to Sylf"
            onClick={() =>
              setReaction({ id: ++greetingSequence.current, type: "GREETING" })
            }
          >
            <span className={styles.companionShadow} aria-hidden="true" />
            <Companion
              state="READING"
              size="HERO"
              motion={paused ? "none" : "quiet"}
              reaction={reaction}
              className={styles.companion}
              preview={
                attention === "reading"
                  ? undefined
                  : {
                      expression:
                        attention === "private" ? "SLEEPY" : "CURIOUS",
                      action: "READING",
                      eyeExpression:
                        attention === "private" ? "SLEEPY" : "CURIOUS",
                    }
              }
            />
            <span className={styles.greetingHint}>
              Say hello <span aria-hidden="true">✦</span>
            </span>
          </button>
        </div>
      </div>
      <div className={styles.sceneFooter}>
        <span className={styles.location}>THE FLOATING SANCTUARY</span>
        <div className={styles.controls}>
          <button
            type="button"
            onClick={() => setLit(!lit)}
            aria-pressed={lit}
            aria-label="Lantern light"
            title={lit ? "Dim the lanterns" : "Light the lanterns"}
          >
            <LampDesk size={15} aria-hidden="true" />
            <span>{lit ? "Lights on" : "Lights dimmed"}</span>
          </button>
          <button
            type="button"
            className={styles.motionControl}
            onClick={() => setPaused(!paused)}
            aria-pressed={paused}
            aria-label="Pause scene animation"
            title={paused ? "Resume scene" : "Pause scene"}
          >
            {paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </aside>
  );
}
