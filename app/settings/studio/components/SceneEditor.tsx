"use client";
// One scene: focal point, timer placement, name, live switch, order, replace and delete. Delete is confirmed inline,
// because a portal to <body> would sit behind the native <dialog> this lives in.
import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, ImageIcon, Monitor, RefreshCw, Smartphone, Trash2 } from "lucide-react";
import { Button, IconButton, Segmented, TextField } from "@/app/components/aloft/ui";
import {
  normalizeBackdropViewport,
  type FocusBackgroundViewport,
  type FocusTimerPosition,
} from "@/lib/focus-background-types";
import { HubSheet } from "../../components/hub";
import { FocalCanvas } from "./FocalCanvas";
import { PlacementPicker } from "./PlacementPicker";
import { Notice, Telemetry } from "./Telemetry";
import { analyzeImageFile, errorMessage, type BackgroundItem, type ImageTelemetry } from "./studio-types";
import styles from "./studio.module.css";

export interface SceneOps {
  toggleActive: (id: number, name: string, next: boolean) => Promise<void>;
  deleteBackground: (id: number) => Promise<string | null>;
  reorder: (categoryId: number, bgId: number, direction: "up" | "down") => Promise<void>;
  /** Re-read the catalog and toast after a save or replace. */
  saved: (message: string) => Promise<void>;
}

export function SceneEditor({
  bg,
  index,
  total,
  ops,
  onClose,
}: {
  bg: BackgroundItem | null;
  index: number;
  total: number;
  ops: SceneOps;
  onClose: () => void;
}) {
  return (
    <HubSheet open={bg !== null} onClose={onClose} title={bg?.name ?? "Scene"} size="wide">
      {bg && <EditorBody key={bg.id} bg={bg} index={index} total={total} ops={ops} onClose={onClose} />}
    </HubSheet>
  );
}

function EditorBody({ bg, index, total, ops, onClose }: { bg: BackgroundItem; index: number; total: number; ops: SceneOps; onClose: () => void }) {
  const [mode, setMode] = useState<"edit" | "replace">("edit");
  const [name, setName] = useState(bg.name);
  const [viewport, setViewport] = useState<FocusBackgroundViewport>(normalizeBackdropViewport(bg.viewport));
  const [position, setPosition] = useState<FocusTimerPosition>(bg.timerPosition || "auto");
  const [focalX, setFocalX] = useState(typeof bg.focalX === "number" ? bg.focalX : 0.5);
  const [focalY, setFocalY] = useState(typeof bg.focalY === "number" ? bg.focalY : 0.5);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Display name is required.");
    try {
      setSaving(true);
      setError(null);
      const res = await fetch(`/api/admin/focus-backgrounds/${bg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), timerPosition: position, focalX, focalY, viewport }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update background.");
      onClose();
      await ops.saved(`Updated "${name}" settings!`);
    } catch (err) {
      console.error("Edit error:", err);
      setError(errorMessage(err, "Failed to update background."));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    setError(null);
    const failure = await ops.deleteBackground(bg.id);
    setDeleting(false);
    if (failure) {
      setError(failure);
      setConfirming(false);
    } else {
      onClose();
    }
  };

  if (mode === "replace") {
    return <ReplaceBody bg={bg} ops={ops} onBack={() => setMode("edit")} onDone={onClose} />;
  }

  return (
    <form onSubmit={save} className={styles.form}>
      {error && <Notice>{error}</Notice>}
      <FocalCanvas src={bg.publicUrl} alt={bg.name} focalX={focalX} focalY={focalY} position={position} onFocal={(x, y) => { setFocalX(x); setFocalY(y); }} />
      <div className={styles.toolRow}>
        <button
          type="button"
          role="switch"
          aria-checked={bg.isActive}
          className={styles.liveSwitch}
          onClick={() => ops.toggleActive(bg.id, bg.name, !bg.isActive)}
        >
          {bg.isActive ? <Eye size={18} aria-hidden="true" /> : <EyeOff size={18} aria-hidden="true" />}
          <span>{bg.isActive ? "Active" : "Disabled"}</span>
        </button>
        <span className={styles.orderBtns}>
          <IconButton label={`Move ${bg.name} earlier`} icon={<ArrowLeft size={18} />} disabled={index <= 0} onClick={() => ops.reorder(bg.categoryId, bg.id, "up")} />
          <span className={styles.orderNum} aria-label={`Position ${index + 1} of ${total}`}>{index + 1}/{total}</span>
          <IconButton label={`Move ${bg.name} later`} icon={<ArrowRight size={18} />} disabled={index >= total - 1} onClick={() => ops.reorder(bg.categoryId, bg.id, "down")} />
        </span>
      </div>
      <TextField label="Name" value={name} onChange={setName} required />
      <Segmented<FocusBackgroundViewport>
        label="Viewport"
        value={viewport}
        options={[
          { value: "desktop", label: "Desktop", icon: <Monitor size={14} aria-hidden="true" /> },
          { value: "mobile", label: "Mobile", icon: <Smartphone size={14} aria-hidden="true" /> },
        ]}
        onChange={setViewport}
      />
      <PlacementPicker value={position} onChange={setPosition} />
      <div className={styles.footer}>
        <Button type="submit" variant="solid" disabled={saving} icon={saving ? <RefreshCw size={16} className={styles.spin} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}>
          {saving ? "Saving" : "Save"}
        </Button>
        <Button icon={<RefreshCw size={16} aria-hidden="true" />} onClick={() => setMode("replace")} aria-label={`Replace image for ${bg.name}`}>
          Replace
        </Button>
        {!confirming && (
          <IconButton label={`Delete ${bg.name}`} icon={<Trash2 size={18} />} className={styles.dangerBtn} onClick={() => setConfirming(true)} />
        )}
      </div>
      {confirming && (
        <div className={styles.confirm} role="alertdialog" aria-label="Confirm delete">
          <p>
            <Trash2 size={16} aria-hidden="true" />
            <span>Delete this background and its image file?</span>
          </p>
          <div className={styles.footer}>
            <Button onClick={() => setConfirming(false)} disabled={deleting}>Keep</Button>
            <Button variant="solid" className={styles.dangerSolid} disabled={deleting} onClick={remove} icon={<Trash2 size={16} aria-hidden="true" />}>
              {deleting ? "Deleting" : "Delete"}
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}

function ReplaceBody({ bg, ops, onBack, onDone }: { bg: BackgroundItem; ops: SceneOps; onBack: () => void; onDone: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ImageTelemetry | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setError(null);
    setPreviewUrl(URL.createObjectURL(picked));
    try {
      setTelemetry(await analyzeImageFile(picked, normalizeBackdropViewport(bg.viewport)));
    } catch (err) {
      setError(errorMessage(err, "Failed to analyze replacement image."));
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    try {
      setBusy(true);
      setError(null);
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/admin/focus-backgrounds/${bg.id}/replace`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Replace failed.");
      onDone();
      await ops.saved(`Replaced image for "${bg.name}"!`);
    } catch (err) {
      console.error("Replace error:", err);
      setError(errorMessage(err, "Failed to replace image."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.form}>
      {error && <Notice>{error}</Notice>}
      <div className={styles.pair}>
        <figure>
          <div className={styles.frame}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={bg.publicUrl} alt="Current" />
          </div>
        </figure>
        <figure>
          <div className={styles.frame} data-empty={previewUrl ? undefined : "true"}>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt="New" />
            ) : (
              <ImageIcon size={24} aria-hidden="true" />
            )}
          </div>
        </figure>
      </div>
      <label className={styles.drop}>
        <ImageIcon size={24} aria-hidden="true" />
        <strong>Choose image</strong>
        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} required aria-label="Replacement image" />
      </label>
      {telemetry && <Telemetry value={telemetry} />}
      <div className={styles.footer}>
        <Button onClick={onBack} icon={<ArrowLeft size={16} aria-hidden="true" />}>Back</Button>
        <Button type="submit" variant="solid" disabled={busy || !file} icon={<RefreshCw size={16} className={busy ? styles.spin : undefined} aria-hidden="true" />}>
          Replace
        </Button>
      </div>
    </form>
  );
}
