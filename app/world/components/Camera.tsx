"use client";

import { useEffect, useState } from "react";
import { Camera as CameraIcon, Download } from "lucide-react";
import { Button } from "@/app/components/aloft/ui";
import { saveStoredPreference, sendServerPreference } from "@/lib/focus-background-preference";
import type { WorldEngine } from "@/lib/world/contracts";
import { Key, Sheet, Surface, useEscape } from "./kit";
import styles from "../story.module.css";

interface Picture { blob: Blob; url: string; name: string; file: string }

/** Keeps the picture as one of the person's own backgrounds and puts it behind the timer, as the settings page would. */
async function hang(picture: Picture): Promise<string | null> {
  const form = new FormData();
  form.append("file", new File([picture.blob], picture.file, { type: picture.blob.type }));
  form.append("name", picture.name);
  form.append("viewport", "desktop");
  try {
    const response = await fetch("/api/user/focus-backgrounds", { method: "POST", body: form });
    const answer = await response.json().catch(() => null);
    const id = answer?.background?.id;
    if (!response.ok || typeof id !== "number") return answer?.error ?? "The picture could not be kept. Try again.";
    saveStoredPreference({ source: "custom", categorySlug: "custom", backgroundId: id }, "desktop");
    const chosen = await sendServerPreference({ source: "custom", backgroundId: id, viewport: "desktop" });
    return chosen.success ? null : "The picture is kept, but could not be chosen. Pick it in the focus timer's backgrounds.";
  } catch {
    return "The picture could not be sent. Check the connection and try again.";
  }
}

/** The keeper's camera: nothing on screen but the view and the shutter, then what to do with the picture. */
export function Camera({ engine, onClose }: { engine: WorldEngine; onClose: () => void }) {
  const [picture, setPicture] = useState<Picture | null>(null);
  const [state, setState] = useState<"frame" | "taking" | "hanging" | "hung">("frame");
  const [trouble, setTrouble] = useState("");
  useEscape(!picture, onClose);

  const take = async () => {
    if (state !== "frame" || picture) return;
    setState("taking");
    setTrouble("");
    const blob = await engine.takePhoto().catch(() => null);
    setState("frame");
    if (!blob) return setTrouble("The picture did not come out. Try again.");
    const day = new Date().toLocaleDateString(undefined, { day: "numeric", month: "long" });
    const extension = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
    setPicture({ blob, url: URL.createObjectURL(blob), name: `Sylf World, ${day}`, file: `sylf-world.${extension}` });
  };

  useEffect(() => {
    if (picture) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.repeat || (event.key !== "Enter" && event.key.toLowerCase() !== "p")) return;
      // Enter on a button is that button's own.
      if (event.key === "Enter" && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      void take();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => () => {
    if (picture) URL.revokeObjectURL(picture.url);
  }, [picture]);

  if (!picture) {
    return (
      <div className={styles.viewfinder}>
        <i /><i /><i /><i />
        <Surface className={styles.shutter} role="group" aria-label="Camera">
          <Button variant="emphasis" disabled={state === "taking"} onClick={take} icon={<CameraIcon size={16} aria-hidden="true" />}>Take the picture</Button>
          <Button variant="ghost" onClick={onClose}>Put the camera away</Button>
          <span aria-hidden="true"><Key>Enter</Key></span>
          {trouble ? <p className={styles.error} role="alert">{trouble}</p> : null}
        </Surface>
      </div>
    );
  }

  return (
    <Sheet title="Your picture" wide onClose={onClose} className={styles.photoSheet}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local blob, which the image optimiser cannot read */}
      <img className={styles.photo} src={picture.url} alt="The picture you just took" />
      <p className={styles.done} role="status">{state === "hung" ? "It hangs behind your focus timer now." : ""}</p>
      {trouble ? <p className={styles.error} role="alert">{trouble}</p> : null}
      <div className={styles.photoActions}>
        <Button variant="ghost" onClick={onClose}>{state === "hung" ? "Done" : "Discard"}</Button>
        <a className={styles.download} href={picture.url} download={picture.file}><Download size={15} aria-hidden="true" />Download</a>
        {state === "hung" ? null : (
          <Button variant="emphasis" disabled={state === "hanging"} onClick={async () => {
            setState("hanging");
            setTrouble("");
            const failed = await hang(picture);
            setState(failed ? "frame" : "hung");
            if (failed) setTrouble(failed);
          }}>{state === "hanging" ? "Hanging it…" : "Hang it behind the timer"}</Button>
        )}
      </div>
    </Sheet>
  );
}
