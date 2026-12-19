"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, ImagePlus } from "lucide-react";
import { Button, Segmented, TextField } from "@/app/components/aloft/ui";
import { HubSheet } from "../../components/hub";
import type { FocusTimerPosition, UserFocusBackgroundClient } from "@/lib/focus-background-types";
import { FocalPicker } from "./FocalPicker";
import styles from "./Backdrops.module.css";

const POSITIONS: FocusTimerPosition[] = ["auto", "left", "center", "right"];
const POSITION_LABELS: Record<FocusTimerPosition, string> = {
  auto: "Auto",
  left: "Left",
  center: "Centre",
  right: "Right",
};

export function broadcastBackdropChange(
  type: "BACKGROUND_UPDATED" | "BACKGROUND_DELETED",
  backgroundId: number
) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const channel = new BroadcastChannel("sylf-focus-background-sync");
    channel.postMessage({ type, backgroundId });
    channel.close();
  } catch {
    /* Existing polling and tab-focus synchronization remain available. */
  }
}

export function BackdropEditor({
  background,
  onClose,
  onSaved,
}: {
  background?: UserFocusBackgroundClient;
  onClose: () => void;
  onSaved: (id: number) => Promise<void>;
}) {
  const [name, setName] = useState(background?.name ?? "");
  const [focalX, setFocalX] = useState(background?.focalX ?? 0.5);
  const [focalY, setFocalY] = useState(background?.focalY ?? 0.5);
  const [position, setPosition] = useState<FocusTimerPosition>(
    background?.timerPosition ?? "auto"
  );
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dimensions, setDimensions] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [decoding, setDecoding] = useState(false);
  const generation = useRef(0);
  const pendingUrl = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      generation.current++;
      if (pendingUrl.current) URL.revokeObjectURL(pendingUrl.current);
    },
    []
  );
  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl]
  );

  const selectFile = (next: File) => {
    const request = ++generation.current;
    setError("");
    setFile(null);
    setPreviewUrl(null);
    setDimensions(null);
    setDecoding(false);
    if (pendingUrl.current) {
      URL.revokeObjectURL(pendingUrl.current);
      pendingUrl.current = null;
    }
    if (next.type === "image/gif" || next.name.toLowerCase().endsWith(".gif")) {
      setError("GIFs aren’t supported. Choose a static JPEG, PNG, or WebP.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type)) {
      setError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (next.size > 10 * 1024 * 1024) {
      setError("Your image must be 10 MB or smaller.");
      return;
    }
    const url = URL.createObjectURL(next);
    pendingUrl.current = url;
    setDecoding(true);
    const image = new Image();
    const fail = (message: string) => {
      URL.revokeObjectURL(url);
      if (request === generation.current) {
        pendingUrl.current = null;
        setDecoding(false);
        setError(message);
      }
    };
    image.onload = () => {
      if (request !== generation.current) {
        URL.revokeObjectURL(url);
        return;
      }
      const width = image.naturalWidth,
        height = image.naturalHeight;
      if (width < 1280 || height < 720) {
        fail(`This image is ${width}×${height}. Use at least 1280×720 pixels.`);
        return;
      }
      if (width > 7680 || height > 4320 || width * height > 35_000_000) {
        fail("Use an image up to 7680×4320 pixels and 35 megapixels.");
        return;
      }
      pendingUrl.current = null;
      setDecoding(false);
      setFile(next);
      setPreviewUrl(url);
      setDimensions({ width, height });
      if (!name.trim())
        setName(
          next.name
            .replace(/\.[^/.]+$/, "")
            .replace(/[_-]/g, " ")
            .slice(0, 60)
        );
      setFocalX(0.5);
      setFocalY(0.5);
    };
    image.onerror = () =>
      fail("This image couldn’t be opened. Please choose another file.");
    image.src = url;
  };
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || (!background && !file)) return;
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setError("Use a name between 2 and 60 characters.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const metadata = {
        name: trimmed,
        focalX,
        focalY,
        timerPosition: position,
      };
      let response: Response;
      if (background)
        response = await fetch(`/api/user/focus-backgrounds/${background.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(metadata),
        });
      else {
        const body = new FormData();
        body.append("file", file!);
        for (const [key, value] of Object.entries(metadata))
          body.append(key, String(value));
        response = await fetch("/api/user/focus-backgrounds", {
          method: "POST",
          body,
        });
      }
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Your backdrop couldn’t be saved.");
      const id = data.background?.id ?? background?.id;
      if (typeof id !== "number")
        throw new Error(
          "The upload response was incomplete. Please reload your library."
        );
      broadcastBackdropChange("BACKGROUND_UPDATED", id);
      await onSaved(id);
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Connection lost. Please try again."
      );
    } finally {
      setBusy(false);
    }
  };
  const imageUrl = background?.signedUrl ?? previewUrl;
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <HubSheet
      open
      onClose={close}
      title={background ? "Edit backdrop" : "Add a backdrop"}
      size="wide"
      footer={
        <>
          <Button onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="solid"
            icon={<Check />}
            disabled={busy || (!background && !file)}
            onClick={() => {
              void submit();
            }}
          >
            {busy ? "Saving…" : background ? "Save changes" : "Add to library"}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          void submit(event);
        }}
        className={styles.editorForm}
      >
        <input
          ref={fileInput}
          className={styles.hiddenFile}
          type="file"
          tabIndex={-1}
          accept="image/jpeg,image/png,image/webp"
          aria-label="Choose backdrop image"
          disabled={busy}
          onChange={(event) => {
            const next = event.target.files?.[0];
            if (next) selectFile(next);
            event.target.value = "";
          }}
        />
        {error && (
          <p className={styles.notice} role="alert">
            {error}
          </p>
        )}
        {!background && !imageUrl ? (
          <button
            type="button"
            className={styles.dropzone}
            disabled={busy || decoding}
            onClick={() => fileInput.current?.click()}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const next = event.dataTransfer.files[0];
              if (next && !busy) selectFile(next);
            }}
          >
            <ImagePlus size={32} strokeWidth={1.4} aria-hidden="true" />
            <strong>{decoding ? "Checking…" : "Choose image"}</strong>
            <small>JPG · PNG · WebP</small>
          </button>
        ) : (
          <>
            <FocalPicker
              url={imageUrl}
              alt="Backdrop artwork"
              focalX={focalX}
              focalY={focalY}
              position={position}
              disabled={busy}
              describedBy="focal-point-coordinates"
              onChange={(x, y) => {
                setFocalX(x);
                setFocalY(y);
              }}
            />
            <p id="focal-point-coordinates" className={styles.editorMeta}>
              <span>
                {dimensions?.width ?? background?.width}×{dimensions?.height ?? background?.height}
              </span>
              <span>
                {Math.round(focalX * 100)}% · {Math.round(focalY * 100)}%
              </span>
              {!background && (
                <button type="button" className={styles.linkButton} disabled={busy} onClick={() => fileInput.current?.click()}>
                  Change image
                </button>
              )}
            </p>
            <fieldset disabled={busy} className={styles.editorFields}>
              <TextField
                label="Backdrop name"
                value={name}
                onChange={setName}
                maxLength={60}
                required
                placeholder="Name"
              />
              <Segmented
                label="Timer position"
                value={position}
                options={POSITIONS.map((value) => ({ value, label: POSITION_LABELS[value] }))}
                onChange={setPosition}
              />
            </fieldset>
          </>
        )}
      </form>
    </HubSheet>
  );
}
