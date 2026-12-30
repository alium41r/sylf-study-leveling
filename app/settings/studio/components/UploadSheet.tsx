"use client";
// New scene: pick an image, tap its focal point, choose where the timer sits. Same FormData fields as before.
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { AlertTriangle, Monitor, RefreshCw, Smartphone, Upload, X } from "lucide-react";
import { Button, Segmented, TextField } from "@/app/components/aloft/ui";
import type { FocusBackgroundViewport, FocusTimerPosition } from "@/lib/focus-background-types";
import { HubSheet } from "../../components/hub";
import { FocalCanvas } from "./FocalCanvas";
import { PlacementPicker } from "./PlacementPicker";
import { Notice, Telemetry } from "./Telemetry";
import { analyzeImageFile, errorMessage, type CategoryItem, type ImageTelemetry } from "./studio-types";
import styles from "./studio.module.css";

export function UploadSheet({
  open,
  onClose,
  categories,
  defaultCategoryId,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  categories: CategoryItem[];
  defaultCategoryId: number;
  onDone: (name: string) => void | Promise<void>;
}) {
  return (
    <HubSheet open={open} onClose={onClose} title="Upload" size="wide">
      <UploadForm categories={categories} defaultCategoryId={defaultCategoryId} onClose={onClose} onDone={onDone} />
    </HubSheet>
  );
}

function UploadForm({
  categories,
  defaultCategoryId,
  onClose,
  onDone,
}: {
  categories: CategoryItem[];
  defaultCategoryId: number;
  onClose: () => void;
  onDone: (name: string) => void | Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<ImageTelemetry | null>(null);
  const [name, setName] = useState("");
  const [viewport, setViewport] = useState<FocusBackgroundViewport>("desktop");
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [focalX, setFocalX] = useState(0.5);
  const [focalY, setFocalY] = useState(0.5);
  const [timerPosition, setTimerPosition] = useState<FocusTimerPosition>("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!previewUrl) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const duplicate = useMemo(() => {
    if (!name.trim() || !categoryId) return false;
    const cat = categories.find((c) => c.id === categoryId);
    return Boolean(cat?.backgrounds.some((b) => b.name.trim().toLowerCase() === name.trim().toLowerCase()));
  }, [name, categoryId, categories]);

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setError(null);
    setPreviewUrl(URL.createObjectURL(picked));
    if (!name) {
      const raw = picked.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");
      setName(raw.charAt(0).toUpperCase() + raw.slice(1));
    }
    try {
      setTelemetry(await analyzeImageFile(picked, viewport));
    } catch (err) {
      setError(errorMessage(err, "Failed to analyze image dimensions."));
    }
  };

  const handleViewportChange = async (next: FocusBackgroundViewport) => {
    setViewport(next);
    setError(null);
    if (file) {
      try {
        setTelemetry(await analyzeImageFile(file, next));
      } catch (err) {
        setError(errorMessage(err, "Failed to analyze image dimensions."));
      }
    }
  };

  const clearFile = () => {
    setFile(null);
    setPreviewUrl(null);
    setTelemetry(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return setError("Please choose an image file.");
    if (!name.trim()) return setError("Please provide a display name.");
    if (!categoryId) return setError("Please select a category.");
    if (telemetry && !telemetry.isValidResolution) {
      return setError(
        viewport === "mobile"
          ? `Resolution too low (${telemetry.width}×${telemetry.height}). Minimum mobile resolution is 720×1280.`
          : `Resolution too low (${telemetry.width}×${telemetry.height}). Minimum desktop resolution is 1280×720.`
      );
    }
    try {
      setBusy(true);
      setError(null);
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", name.trim());
      formData.append("viewport", viewport);
      formData.append("categoryId", String(categoryId));
      formData.append("focalX", String(focalX));
      formData.append("focalY", String(focalY));
      formData.append("timerPosition", timerPosition);
      const res = await fetch("/api/admin/focus-backgrounds/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed.");
      await onDone(name);
    } catch (err) {
      console.error("Upload error:", err);
      setError(errorMessage(err, "Upload failed."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className={styles.form}>
      {error && <Notice>{error}</Notice>}
      <Segmented<FocusBackgroundViewport>
        label="Viewport"
        value={viewport}
        options={[
          { value: "desktop", label: "Desktop", icon: <Monitor size={14} aria-hidden="true" /> },
          { value: "mobile", label: "Mobile", icon: <Smartphone size={14} aria-hidden="true" /> },
        ]}
        onChange={(next) => {
          void handleViewportChange(next);
        }}
      />
      {!previewUrl ? (
        <label className={styles.drop}>
          <Upload size={28} aria-hidden="true" />
          <strong>Choose image</strong>
          <small>{viewport === "mobile" ? "9:16 · 720×1280+ · 15 MB" : "16:9 · 1280×720+ · 15 MB"}</small>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={onFile} aria-label="Choose an image" />
        </label>
      ) : (
        <>
          <FocalCanvas src={previewUrl} alt="Preview" focalX={focalX} focalY={focalY} position={timerPosition} onFocal={(x, y) => { setFocalX(x); setFocalY(y); }}>
            <button type="button" className={styles.canvasClose} onClick={clearFile} aria-label="Remove image">
              <X size={16} aria-hidden="true" />
            </button>
          </FocalCanvas>
          {telemetry && <Telemetry value={telemetry} />}
        </>
      )}
      <TextField label="Name" value={name} onChange={setName} required placeholder="Midnight Scholar Sanctum" />
      {duplicate && (
        <p className={styles.warn}>
          <AlertTriangle size={14} aria-hidden="true" />
          <span>Name already in this category.</span>
        </p>
      )}
      <label className={styles.select}>
        <span>Category</span>
        <select value={categoryId} onChange={(e) => setCategoryId(parseInt(e.target.value, 10))} required>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>
      <PlacementPicker value={timerPosition} onChange={setTimerPosition} />
      <div className={styles.footer}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="solid" disabled={busy || !file} icon={busy ? <RefreshCw size={16} className={styles.spin} aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}>
          {busy ? "Uploading" : "Publish"}
        </Button>
      </div>
    </form>
  );
}
