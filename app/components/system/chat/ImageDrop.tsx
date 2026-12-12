"use client";
// Dropping images anywhere on Sylvie's chat attaches them, the same as the composer's + button. Files dropped while she
// cannot take them (loading, replying, history open) are refused quietly, so the browser never opens them in place of Sylf.
import { useCallback, useRef, useState, type DragEvent } from "react";
import { ImagePlus } from "lucide-react";
import styles from "./Chat.module.css";

const carriesFiles = (event: DragEvent) => Array.from(event.dataTransfer.types).includes("Files");

export function useImageDrop(onFiles: ((files: File[]) => void) | undefined, enabled: boolean) {
  const [dragging, setDragging] = useState(false);
  // dragenter and dragleave fire for every child crossed; count them so the overlay stays until the pointer really leaves.
  const depth = useRef(0);
  const reset = useCallback(() => { depth.current = 0; setDragging(false); }, []);
  const dropProps = {
    onDragEnter: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      depth.current += 1;
      if (onFiles && enabled) setDragging(true);
    },
    onDragOver: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = onFiles && enabled ? "copy" : "none";
    },
    onDragLeave: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setDragging(false);
    },
    onDrop: (event: DragEvent) => {
      if (!carriesFiles(event)) return;
      reset();
      // A drop on the composer is already taken by its own handler; add the files once.
      if (event.defaultPrevented) return;
      event.preventDefault();
      const files = Array.from(event.dataTransfer.files);
      if (onFiles && enabled && files.length) onFiles(files);
    },
  };
  return { dropProps, dragging };
}

export function ImageDropOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return <div className={styles.dropOverlay} aria-hidden="true"><ImagePlus size={28} /><span>Drop to attach</span></div>;
}
