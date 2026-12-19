"use client";
// Create or edit a category; deleting one (and its files) is confirmed inline inside the sheet.
import { useState, type FormEvent } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { Button, TextField, Toggle } from "@/app/components/aloft/ui";
import { HubSheet } from "../../components/hub";
import { Notice } from "./Telemetry";
import { errorMessage, type CategoryItem } from "./studio-types";
import styles from "./studio.module.css";

/** `category` null = closed, "new" = create. */
export function CategorySheet({
  category,
  onClose,
  onSaved,
  onDelete,
}: {
  category: CategoryItem | "new" | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onDelete: (cat: CategoryItem) => Promise<string | null>;
}) {
  const editing = category && category !== "new" ? category : null;
  return (
    <HubSheet open={category !== null} onClose={onClose} title={editing ? editing.name : "New category"}>
      {category && <CategoryForm key={editing?.id ?? "new"} editing={editing} onClose={onClose} onSaved={onSaved} onDelete={onDelete} />}
    </HubSheet>
  );
}

function CategoryForm({
  editing,
  onClose,
  onSaved,
  onDelete,
}: {
  editing: CategoryItem | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
  onDelete: (cat: CategoryItem) => Promise<string | null>;
}) {
  const [name, setName] = useState(editing?.name ?? "");
  const [slug, setSlug] = useState(editing?.slug ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [isActive, setIsActive] = useState(editing?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("Category name is required.");
    try {
      setBusy(true);
      setError(null);
      const payload = {
        name: name.trim(),
        slug: slug.trim() || undefined,
        description: description.trim() || null,
        isActive,
      };
      const res = await fetch(editing ? `/api/admin/focus-background-categories/${editing.id}` : "/api/admin/focus-background-categories", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save category.");
      onClose();
      await onSaved(editing ? `Updated "${name}"` : `Created "${name}" category!`);
    } catch (err) {
      setError(errorMessage(err, "Failed to save category."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!editing) return;
    setBusy(true);
    const failure = await onDelete(editing);
    setBusy(false);
    if (failure) {
      setError(failure);
      setConfirming(false);
    } else {
      onClose();
    }
  };

  return (
    <form onSubmit={submit} className={styles.form}>
      {error && <Notice>{error}</Notice>}
      <TextField
        label="Name"
        value={name}
        required
        placeholder="Fantasy Sanctums"
        onChange={(value) => {
          setName(value);
          if (!editing) setSlug(value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
        }}
      />
      <TextField label="Folder" mono value={slug} required placeholder="fantasy" onChange={(value) => setSlug(value.toLowerCase().replace(/[^a-z0-9-_]+/g, "-"))} />
      <TextField label="Description" value={description} onChange={setDescription} />
      <div className={styles.toolRow}>
        <span>Visible to users</span>
        <Toggle label="Visible to users" value={isActive} onChange={setIsActive} />
      </div>
      <div className={styles.footer}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="solid" disabled={busy} icon={busy ? <RefreshCw size={16} className={styles.spin} aria-hidden="true" /> : undefined}>
          {editing ? "Save" : "Create"}
        </Button>
      </div>
      {editing && editing.slug !== "classic-sylf" && !confirming && (
        <Button className={styles.dangerBtn} icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirming(true)} aria-label={`Delete category ${editing.name} and its files`}>
          Delete category
        </Button>
      )}
      {editing && confirming && (
        <div className={styles.confirm} role="alertdialog" aria-label="Confirm delete category">
          <p>
            <Trash2 size={16} aria-hidden="true" />
            <span>Permanently deletes {editing.backgrounds.length} image{editing.backgrounds.length === 1 ? "" : "s"} from storage.</span>
          </p>
          <div className={styles.footer}>
            <Button onClick={() => setConfirming(false)} disabled={busy}>Keep</Button>
            <Button variant="solid" className={styles.dangerSolid} disabled={busy} onClick={remove} icon={<Trash2 size={16} aria-hidden="true" />}>
              Delete
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
