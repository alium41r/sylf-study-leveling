"use client";

import { useState, useEffect, useId, useMemo, useCallback } from "react";
import { AnimatePresence, motion } from "framer-motion";
import BackToSettings from "@/app/components/BackToSettings";
import { useAuth } from "@/app/components/AuthProvider";
import { backdropVariants, cornerToastVariants, modalDialogVariants } from "@/lib/motion";
import { HubState } from "../../components/MainHubLayout";
import hub from "../../components/MainHub.module.css";
import styles from "./StudioScreen.module.css";
import {
  Upload,
  Trash2,
  Edit3,
  RefreshCw,
  Check,
  X,
  ArrowUp,
  ArrowDown,
  AlertTriangle,
  FolderPlus,
  Maximize2,
  CheckCircle2,
  ImageIcon,
  Search,
  Crosshair,
  Info,
} from "lucide-react";
import {
  VALID_LAYOUT_KEYS,
  LAYOUT_KEY_REGISTRY,
  FocusTimerLayoutKey,
  isValidLayoutKey,
  FocusTimerPosition,
  VALID_TIMER_POSITIONS,
  TIMER_POSITION_REGISTRY,
  isValidTimerPosition,
  resolveEffectiveTimerPosition,
} from "@/lib/focus-background-types";

// ── Types ──────────────────────────────────────────────────────────

interface BackgroundItem {
  id: number;
  categoryId: number;
  name: string;
  storagePath: string;
  width: number;
  height: number;
  aspectRatio: number;
  focalX: number;
  focalY: number;
  timerPosition: FocusTimerPosition;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  publicUrl: string;
}

interface CategoryItem {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  layoutKey: FocusTimerLayoutKey;
  sortOrder: number;
  isActive: boolean;
  backgroundsCount: number;
  backgrounds: BackgroundItem[];
}

interface ImageTelemetry {
  width: number;
  height: number;
  aspectRatio: number;
  isRecommended16x9: boolean;
  isValidResolution: boolean;
  sizeBytes: number;
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

export default function StudioScreen() {
  const { user, isLoading: authLoading } = useAuth();

  // Data states
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Filters & selection
  const [selectedCategorySlug, setSelectedCategorySlug] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [filterActiveState, setFilterActiveState] = useState<"all" | "active" | "inactive">("all");

  // Modals
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [replacingBackground, setReplacingBackground] = useState<BackgroundItem | null>(null);
  const [editingBackground, setEditingBackground] = useState<BackgroundItem | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [deletingBgId, setDeletingBgId] = useState<number | null>(null);

  // Upload Form State
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadPreviewUrl, setUploadPreviewUrl] = useState<string | null>(null);
  const [uploadTelemetry, setUploadTelemetry] = useState<ImageTelemetry | null>(null);
  const [uploadName, setUploadName] = useState("");
  const [uploadCategoryId, setUploadCategoryId] = useState<number>(0);
  const [uploadFocalX, setUploadFocalX] = useState(0.5);
  const [uploadFocalY, setUploadFocalY] = useState(0.5);
  const [uploadTimerPosition, setUploadTimerPosition] = useState<FocusTimerPosition>("auto");
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Edit Background Form State
  const [editName, setEditName] = useState("");
  const [editTimerPosition, setEditTimerPosition] = useState<FocusTimerPosition>("auto");
  const [editFocalX, setEditFocalX] = useState(0.5);
  const [editFocalY, setEditFocalY] = useState(0.5);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Replace Form State
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replacePreviewUrl, setReplacePreviewUrl] = useState<string | null>(null);
  const [replaceTelemetry, setReplaceTelemetry] = useState<ImageTelemetry | null>(null);
  const [isReplacing, setIsReplacing] = useState(false);
  const [replaceError, setReplaceError] = useState<string | null>(null);

  // Category Form State
  const [categoryName, setCategoryName] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryLayoutKey, setCategoryLayoutKey] = useState<FocusTimerLayoutKey>("classic");
  const [categoryIsActive, setCategoryIsActive] = useState(true);
  const [isSavingCategory, setIsSavingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Auto-dismiss toast
  useEffect(() => {
    if (!successToast) return;
    const t = setTimeout(() => setSuccessToast(null), 4000);
    return () => clearTimeout(t);
  }, [successToast]);

  // Fetch Catalog
  const fetchCatalog = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/admin/focus-backgrounds");
      if (res.status === 401 || res.status === 403) {
        setError("Admin authorization required.");
        return;
      }
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to load background catalog.");
      }
      const data = await res.json();
      setCategories(data.categories || []);

      if (data.categories?.length > 0 && uploadCategoryId === 0) {
        setUploadCategoryId(data.categories[0].id);
      }
    } catch (err) {
      console.error("Fetch catalog error:", err);
      setError(errorMessage(err, "Failed to load background catalog."));
    } finally {
      setLoading(false);
    }
  }, [uploadCategoryId]);

  useEffect(() => {
    if (!authLoading && user) {
      // Deferred so the loading state the fetch sets is not set inside the effect body.
      queueMicrotask(fetchCatalog);
    }
  }, [authLoading, user, fetchCatalog]);

  // Telemetry extractor for local image files with leak-proof cleanup
  const analyzeImageFile = (file: File): Promise<ImageTelemetry> => {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new window.Image();

      const cleanup = () => {
        img.onload = null;
        img.onerror = null;
        URL.revokeObjectURL(url);
      };

      img.onload = () => {
        const width = img.naturalWidth;
        const height = img.naturalHeight;
        cleanup();

        const aspectRatio = Number((width / height).toFixed(4));
        const isRecommended16x9 = aspectRatio >= 1.65 && aspectRatio <= 1.85;
        const isValidResolution = width >= 1280 && height >= 720;
        resolve({
          width,
          height,
          aspectRatio,
          isRecommended16x9,
          isValidResolution,
          sizeBytes: file.size,
        });
      };

      img.onerror = () => {
        cleanup();
        reject(new Error("Unable to decode image file."));
      };

      img.src = url;
    });
  };

  // Handle file selection in Upload modal
  const handleUploadFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (uploadPreviewUrl) {
      URL.revokeObjectURL(uploadPreviewUrl);
    }

    setUploadFile(file);
    setUploadError(null);
    const objectUrl = URL.createObjectURL(file);
    setUploadPreviewUrl(objectUrl);

    // Default name if empty
    if (!uploadName) {
      const rawName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]+/g, " ");
      const formatted = rawName.charAt(0).toUpperCase() + rawName.slice(1);
      setUploadName(formatted);
    }

    try {
      const telemetry = await analyzeImageFile(file);
      setUploadTelemetry(telemetry);
    } catch (err) {
      setUploadError(errorMessage(err, "Failed to analyze image dimensions."));
    }
  };

  // Handle file selection in Replace modal
  const handleReplaceFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (replacePreviewUrl) {
      URL.revokeObjectURL(replacePreviewUrl);
    }

    setReplaceFile(file);
    setReplaceError(null);
    const objectUrl = URL.createObjectURL(file);
    setReplacePreviewUrl(objectUrl);

    try {
      const telemetry = await analyzeImageFile(file);
      setReplaceTelemetry(telemetry);
    } catch (err) {
      setReplaceError(errorMessage(err, "Failed to analyze replacement image."));
    }
  };

  // Focal Point Picker Handler
  const handleFocalClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setUploadFocalX(Number(Math.max(0, Math.min(1, x)).toFixed(2)));
    setUploadFocalY(Number(Math.max(0, Math.min(1, y)).toFixed(2)));
  };

  // Edit Focal Point Picker Handler
  const handleEditFocalClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setEditFocalX(Number(Math.max(0, Math.min(1, x)).toFixed(2)));
    setEditFocalY(Number(Math.max(0, Math.min(1, y)).toFixed(2)));
  };

  // Helper to render Timer Safe Zone overlay
  const renderSafeZoneOverlay = (position: FocusTimerPosition, focalX: number) => {
    const effective = resolveEffectiveTimerPosition(position, focalX);
    return (
      <div className={styles.safeZone} data-side={effective} aria-hidden="true">
        <span>Timer ({effective})</span>
        <small>{position === "auto" ? `Auto from focal ${focalX.toFixed(2)}` : `Pinned ${position}`}</small>
      </div>
    );
  };

  // Submit Upload
  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setUploadError("Please choose an image file.");
      return;
    }
    if (!uploadName.trim()) {
      setUploadError("Please provide a display name.");
      return;
    }
    if (!uploadCategoryId) {
      setUploadError("Please select a category.");
      return;
    }
    if (uploadTelemetry && !uploadTelemetry.isValidResolution) {
      setUploadError(`Resolution too low (${uploadTelemetry.width}×${uploadTelemetry.height}). Minimum desktop resolution is 1280×720.`);
      return;
    }

    try {
      setIsUploading(true);
      setUploadError(null);

      const formData = new FormData();
      formData.append("file", uploadFile);
      formData.append("name", uploadName.trim());
      formData.append("categoryId", String(uploadCategoryId));
      formData.append("focalX", String(uploadFocalX));
      formData.append("focalY", String(uploadFocalY));
      formData.append("timerPosition", uploadTimerPosition);

      const res = await fetch("/api/admin/focus-backgrounds/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Upload failed.");
      }

      setSuccessToast(`Uploaded "${uploadName}" successfully!`);
      setIsUploadModalOpen(false);
      resetUploadForm();
      await fetchCatalog();
    } catch (err) {
      console.error("Upload error:", err);
      setUploadError(errorMessage(err, "Upload failed."));
    } finally {
      setIsUploading(false);
    }
  };

  const resetUploadForm = () => {
    if (uploadPreviewUrl) {
      URL.revokeObjectURL(uploadPreviewUrl);
    }
    setUploadFile(null);
    setUploadPreviewUrl(null);
    setUploadTelemetry(null);
    setUploadName("");
    setUploadFocalX(0.5);
    setUploadFocalY(0.5);
    setUploadTimerPosition("auto");
    setUploadError(null);
  };

  // Open Edit Background Modal
  const openEditBackgroundModal = (bg: BackgroundItem) => {
    setEditingBackground(bg);
    setEditName(bg.name);
    setEditTimerPosition(bg.timerPosition || "auto");
    setEditFocalX(typeof bg.focalX === "number" ? bg.focalX : 0.5);
    setEditFocalY(typeof bg.focalY === "number" ? bg.focalY : 0.5);
    setEditError(null);
  };

  // Submit Edit Background
  const handleEditBackgroundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBackground) return;
    if (!editName.trim()) {
      setEditError("Display name is required.");
      return;
    }

    try {
      setIsSavingEdit(true);
      setEditError(null);

      const res = await fetch(`/api/admin/focus-backgrounds/${editingBackground.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: editName.trim(),
          timerPosition: editTimerPosition,
          focalX: editFocalX,
          focalY: editFocalY,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update background.");
      }

      setSuccessToast(`Updated "${editName}" settings!`);
      setEditingBackground(null);
      await fetchCatalog();
    } catch (err) {
      console.error("Edit error:", err);
      setEditError(errorMessage(err, "Failed to update background."));
    } finally {
      setIsSavingEdit(false);
    }
  };

  // Submit Replace
  const handleReplaceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replacingBackground || !replaceFile) return;

    try {
      setIsReplacing(true);
      setReplaceError(null);

      const formData = new FormData();
      formData.append("file", replaceFile);

      const res = await fetch(`/api/admin/focus-backgrounds/${replacingBackground.id}/replace`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Replace failed.");
      }

      setSuccessToast(`Replaced image for "${replacingBackground.name}"!`);
      if (replacePreviewUrl) {
        URL.revokeObjectURL(replacePreviewUrl);
      }
      setReplacingBackground(null);
      setReplaceFile(null);
      setReplacePreviewUrl(null);
      setReplaceTelemetry(null);
      await fetchCatalog();
    } catch (err) {
      console.error("Replace error:", err);
      setReplaceError(errorMessage(err, "Failed to replace image."));
    } finally {
      setIsReplacing(false);
    }
  };

  const handleCloseReplaceModal = () => {
    if (replacePreviewUrl) {
      URL.revokeObjectURL(replacePreviewUrl);
    }
    setReplacingBackground(null);
    setReplaceFile(null);
    setReplacePreviewUrl(null);
    setReplaceTelemetry(null);
    setReplaceError(null);
  };

  // Informational duplicate name detector for upload workflow
  const isDuplicateUploadName = useMemo(() => {
    if (!uploadName.trim() || !uploadCategoryId) return false;
    const cat = categories.find((c) => c.id === uploadCategoryId);
    return Boolean(
      cat?.backgrounds.some(
        (b) => b.name.trim().toLowerCase() === uploadName.trim().toLowerCase()
      )
    );
  }, [uploadName, uploadCategoryId, categories]);

  // Toggle Background Active State
  const handleToggleBackgroundActive = async (bg: BackgroundItem) => {
    try {
      const nextActive = !bg.isActive;
      // Optimistic update
      setCategories((prev) =>
        prev.map((c) => ({
          ...c,
          backgrounds: c.backgrounds.map((b) =>
            b.id === bg.id ? { ...b, isActive: nextActive } : b
          ),
        }))
      );

      const res = await fetch(`/api/admin/focus-backgrounds/${bg.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to toggle status.");
      }

      setSuccessToast(`${bg.name} is now ${nextActive ? "Active" : "Disabled"}.`);
    } catch (err) {
      console.error("Toggle error:", err);
      // Revert on error
      await fetchCatalog();
    }
  };

  // Delete Background
  const handleDeleteBackground = async (id: number) => {
    if (!confirm("Are you sure you want to delete this background? This removes the image file from storage.")) {
      return;
    }

    try {
      setDeletingBgId(id);
      const res = await fetch(`/api/admin/focus-backgrounds/${id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete background.");
      }
      setSuccessToast("Background deleted successfully.");
      await fetchCatalog();
    } catch (err) {
      alert(errorMessage(err, "Failed to delete."));
    } finally {
      setDeletingBgId(null);
    }
  };

  // Reorder Backgrounds (Move Up / Down)
  const handleReorder = async (categoryId: number, bgId: number, direction: "up" | "down") => {
    const category = categories.find((c) => c.id === categoryId);
    if (!category) return;

    const list = [...category.backgrounds];
    const index = list.findIndex((b) => b.id === bgId);
    if (index === -1) return;

    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    // Swap
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;

    // Optimistic update
    setCategories((prev) =>
      prev.map((c) => (c.id === categoryId ? { ...c, backgrounds: list } : c))
    );

    try {
      const orderedIds = list.map((b) => b.id);
      const res = await fetch("/api/admin/focus-backgrounds/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ categoryId, orderedIds }),
      });
      if (!res.ok) {
        await fetchCatalog();
      }
    } catch {
      await fetchCatalog();
    }
  };

  // Open Category Modal
  const openCategoryModal = (cat?: CategoryItem) => {
    if (cat) {
      setEditingCategory(cat);
      setCategoryName(cat.name);
      setCategorySlug(cat.slug);
      setCategoryDescription(cat.description || "");
      setCategoryLayoutKey(cat.layoutKey);
      setCategoryIsActive(cat.isActive);
    } else {
      setEditingCategory(null);
      setCategoryName("");
      setCategorySlug("");
      setCategoryDescription("");
      setCategoryLayoutKey("classic");
      setCategoryIsActive(true);
    }
    setCategoryError(null);
    setIsCategoryModalOpen(true);
  };

  // Save Category (Create or Edit)
  const handleCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryName.trim()) {
      setCategoryError("Category name is required.");
      return;
    }

    try {
      setIsSavingCategory(true);
      setCategoryError(null);

      const payload = {
        name: categoryName.trim(),
        slug: categorySlug.trim() || undefined,
        description: categoryDescription.trim() || null,
        layoutKey: categoryLayoutKey,
        isActive: categoryIsActive,
      };

      const url = editingCategory
        ? `/api/admin/focus-background-categories/${editingCategory.id}`
        : "/api/admin/focus-background-categories";
      const method = editingCategory ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save category.");
      }

      setSuccessToast(
        editingCategory ? `Updated "${categoryName}"` : `Created "${categoryName}" category!`
      );
      setIsCategoryModalOpen(false);
      await fetchCatalog();
    } catch (err) {
      setCategoryError(errorMessage(err, "Failed to save category."));
    } finally {
      setIsSavingCategory(false);
    }
  };

  // Delete Category
  const handleDeleteCategory = async (cat: CategoryItem) => {
    const msg = `Are you sure you want to delete category "${cat.name}"?\n\nWARNING: This will permanently delete ${cat.backgrounds.length} associated background images from Supabase Storage.`;
    if (!confirm(msg)) return;

    try {
      const res = await fetch(`/api/admin/focus-background-categories/${cat.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete category.");

      setSuccessToast(`Category "${cat.name}" and storage files removed.`);
      if (selectedCategorySlug === cat.slug) setSelectedCategorySlug("all");
      await fetchCatalog();
    } catch (err) {
      alert(errorMessage(err, "Delete failed."));
    }
  };

  // Filtered Backgrounds
  const displayedBackgrounds = useMemo(() => {
    let all: (BackgroundItem & { categoryName: string; categorySlug: string; layoutKey: FocusTimerLayoutKey })[] = [];

    categories.forEach((cat) => {
      if (selectedCategorySlug === "all" || selectedCategorySlug === cat.slug) {
        cat.backgrounds.forEach((bg) => {
          all.push({
            ...bg,
            categoryName: cat.name,
            categorySlug: cat.slug,
            layoutKey: cat.layoutKey,
          });
        });
      }
    });

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      all = all.filter(
        (bg) =>
          bg.name.toLowerCase().includes(q) ||
          bg.categoryName.toLowerCase().includes(q) ||
          bg.layoutKey.toLowerCase().includes(q)
      );
    }

    if (filterActiveState === "active") {
      all = all.filter((bg) => bg.isActive);
    } else if (filterActiveState === "inactive") {
      all = all.filter((bg) => !bg.isActive);
    }

    return all;
  }, [categories, selectedCategorySlug, searchQuery, filterActiveState]);

  // Aggregate Stats
  const stats = useMemo(() => {
    const totalCategories = categories.length;
    let totalBgs = 0;
    let activeBgs = 0;
    categories.forEach((c) => {
      totalBgs += c.backgrounds.length;
      activeBgs += c.backgrounds.filter((b) => b.isActive).length;
    });
    return { totalCategories, totalBgs, activeBgs };
  }, [categories]);

  // ── Access Control Guard ─────────────────────────────────────────
  // The API routes check the administrator again on every call; this only decides what to draw.
  if (authLoading && !user) {
    return (
      <Frame>
        <HubState loading title="Loading" />
      </Frame>
    );
  }
  if (!user || !user.isAdmin) {
    return (
      <Frame>
        <HubState title="Not available">This page is for administrators.</HubState>
      </Frame>
    );
  }

  const currentCategory = selectedCategorySlug === "all" ? null : categories.find((c) => c.slug === selectedCategorySlug) ?? null;
  const openUpload = () => {
    resetUploadForm();
    setIsUploadModalOpen(true);
  };
  const clearUploadFile = () => {
    if (uploadPreviewUrl) URL.revokeObjectURL(uploadPreviewUrl);
    setUploadFile(null);
    setUploadPreviewUrl(null);
    setUploadTelemetry(null);
  };

  return (
    <Frame
      action={
        <>
          <button type="button" className={hub.secondaryButton} onClick={() => openCategoryModal()}>
            <FolderPlus size={15} aria-hidden="true" />
            New category
          </button>
          <button type="button" className={hub.primaryButton} onClick={openUpload}>
            <Upload size={15} aria-hidden="true" />
            Upload
          </button>
        </>
      }
    >
      <AnimatePresence>
        {successToast && (
          <motion.div key="toast" role="status" className={styles.toast} variants={cornerToastVariants} initial="initial" animate="animate" exit="exit">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{successToast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {loading && categories.length === 0 ? (
        <HubState loading title="Loading" />
      ) : error && categories.length === 0 ? (
        <HubState title="Couldn’t load the catalog" onRetry={fetchCatalog}>
          {error}
        </HubState>
      ) : (
        <>
          <p className={styles.summary} aria-label="Catalog summary">
            <span><b>{stats.totalCategories}</b> categories</span>
            <span><b>{stats.totalBgs}</b> backgrounds</span>
            <span><b>{stats.activeBgs}</b> active</span>
          </p>

          <div className={styles.categories} role="group" aria-label="Category">
            <button type="button" aria-pressed={selectedCategorySlug === "all"} onClick={() => setSelectedCategorySlug("all")}>
              All <span className={styles.count}>{stats.totalBgs}</span>
            </button>
            {categories.map((cat) => (
              <button key={cat.id} type="button" aria-pressed={selectedCategorySlug === cat.slug} onClick={() => setSelectedCategorySlug(cat.slug)}>
                {cat.name} <span className={styles.count}>{cat.backgrounds.length}</span>
              </button>
            ))}
          </div>

          <div className={styles.toolbar}>
            <label className={styles.search}>
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search backgrounds"
                aria-label="Search backgrounds"
              />
              {searchQuery && (
                <button type="button" aria-label="Clear search" onClick={() => setSearchQuery("")}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>
            <div className={hub.segmented} role="group" aria-label="Status">
              <button type="button" aria-pressed={filterActiveState === "all"} onClick={() => setFilterActiveState("all")}>All</button>
              <button type="button" aria-pressed={filterActiveState === "active"} onClick={() => setFilterActiveState("active")}>Active</button>
              <button type="button" aria-pressed={filterActiveState === "inactive"} onClick={() => setFilterActiveState("inactive")}>Disabled</button>
            </div>
          </div>

          {currentCategory && (
            <div className={styles.categoryBar}>
              <span className={hub.pill} title="Timer layout">{currentCategory.layoutKey}</span>
              {!currentCategory.isActive && <span className={hub.pill}>Hidden from users</span>}
              <span className={styles.categoryActions}>
                <button type="button" className={hub.secondaryButton} onClick={() => openCategoryModal(currentCategory)}>
                  <Edit3 size={14} aria-hidden="true" />
                  Edit category
                </button>
                {currentCategory.slug !== "classic-sylf" && (
                  <button
                    type="button"
                    className={`${hub.secondaryButton} ${styles.danger}`}
                    onClick={() => handleDeleteCategory(currentCategory)}
                    aria-label={`Delete category ${currentCategory.name} and its files`}
                    title="Delete category and purge all its storage files"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                )}
              </span>
            </div>
          )}

          {displayedBackgrounds.length === 0 ? (
            <HubState title={searchQuery || filterActiveState !== "all" ? "No matches" : "No backgrounds yet"}>
              {searchQuery || filterActiveState !== "all" ? "Try another search or filter." : "Upload a 16:9 image to start the collection."}
            </HubState>
          ) : (
            <ul className={styles.grid}>
              {displayedBackgrounds.map((bg) => {
                const isDeleting = deletingBgId === bg.id;
                return (
                  <li key={bg.id} className={styles.card} data-inactive={bg.isActive ? undefined : "true"}>
                    <div className={styles.thumb}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={bg.publicUrl} alt={bg.name} loading="lazy" />
                      <span className={styles.size}>{bg.width}×{bg.height}</span>
                      <button type="button" className={styles.thumbButton} onClick={() => setLightboxUrl(bg.publicUrl)} aria-label={`View ${bg.name} full size`}>
                        <Maximize2 size={14} aria-hidden="true" />
                      </button>
                      <span className={styles.reorder}>
                        <button type="button" onClick={() => handleReorder(bg.categoryId, bg.id, "up")} aria-label={`Move ${bg.name} earlier`}>
                          <ArrowUp size={14} aria-hidden="true" />
                        </button>
                        <button type="button" onClick={() => handleReorder(bg.categoryId, bg.id, "down")} aria-label={`Move ${bg.name} later`}>
                          <ArrowDown size={14} aria-hidden="true" />
                        </button>
                      </span>
                    </div>
                    <div className={styles.body}>
                      <div className={styles.title}>
                        <h3 title={bg.name}>{bg.name}</h3>
                        <p>
                          {bg.categoryName} · {bg.layoutKey} · timer {bg.timerPosition || "auto"}
                        </p>
                      </div>
                      <div className={styles.actions}>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={bg.isActive}
                          className={styles.toggle}
                          onClick={() => handleToggleBackgroundActive(bg)}
                          aria-label={`${bg.name} is ${bg.isActive ? "active" : "disabled"}`}
                          title={bg.isActive ? "Active" : "Disabled"}
                        >
                          <span aria-hidden="true" />
                        </button>
                        <button type="button" className={styles.iconButton} onClick={() => openEditBackgroundModal(bg)} aria-label={`Edit ${bg.name}`} title="Edit details and timer placement">
                          <Edit3 size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={styles.iconButton}
                          onClick={() => {
                            setReplacingBackground(bg);
                            setReplaceFile(null);
                            setReplacePreviewUrl(null);
                            setReplaceTelemetry(null);
                            setReplaceError(null);
                          }}
                          aria-label={`Replace image for ${bg.name}`}
                          title="Replace image"
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`${styles.iconButton} ${styles.danger}`}
                          onClick={() => handleDeleteBackground(bg.id)}
                          disabled={isDeleting}
                          aria-label={`Delete ${bg.name}`}
                          title="Delete from catalog and storage"
                        >
                          <Trash2 size={15} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}

      {/* ─── Upload ─── */}
      <AnimatePresence>
        {isUploadModalOpen && (
          <Dialog key="upload" title="Upload background" wide onClose={() => setIsUploadModalOpen(false)}>
            {uploadError && <Notice>{uploadError}</Notice>}
            <form onSubmit={handleUploadSubmit} className={styles.form}>
              {!uploadPreviewUrl ? (
                <label className={styles.drop}>
                  <Upload size={22} aria-hidden="true" />
                  <strong>Choose an image</strong>
                  <span>PNG, JPEG or WebP · 16:9 · at least 1280×720 · up to 15 MB</span>
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleUploadFileChange} />
                </label>
              ) : (
                <div className={styles.previewBlock}>
                  <div className={styles.canvas}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={uploadPreviewUrl} alt="Preview" />
                    <div className={styles.safeFrame} aria-hidden="true" />
                    <div className={styles.focalTarget} onClick={handleFocalClick} title="Click to set the focal point">
                      <span className={styles.focalDot} style={{ left: `${uploadFocalX * 100}%`, top: `${uploadFocalY * 100}%` }}>
                        <Crosshair size={14} aria-hidden="true" />
                      </span>
                    </div>
                    {renderSafeZoneOverlay(uploadTimerPosition, uploadFocalX)}
                    <button type="button" className={styles.canvasClose} onClick={clearUploadFile} aria-label="Remove image">
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                  {uploadTelemetry && <Telemetry value={uploadTelemetry} />}
                  <p className={styles.hint}>
                    <Info size={13} aria-hidden="true" />
                    Click the image to set the focal point ({uploadFocalX.toFixed(2)}, {uploadFocalY.toFixed(2)}).
                  </p>
                </div>
              )}

              <Field label="Name">
                <input type="text" placeholder="Midnight Scholar Sanctum" value={uploadName} onChange={(e) => setUploadName(e.target.value)} required />
                {isDuplicateUploadName && (
                  <small className={styles.warn}>
                    <AlertTriangle size={12} aria-hidden="true" />
                    A background named “{uploadName.trim()}” already exists in this category.
                  </small>
                )}
              </Field>
              <Field label="Category">
                <select value={uploadCategoryId} onChange={(e) => setUploadCategoryId(parseInt(e.target.value, 10))} required>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.layoutKey})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Timer placement" note={TIMER_POSITION_REGISTRY[uploadTimerPosition]?.description}>
                <select
                  value={uploadTimerPosition}
                  onChange={(e) => {
                    if (isValidTimerPosition(e.target.value)) setUploadTimerPosition(e.target.value);
                  }}
                >
                  {VALID_TIMER_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {TIMER_POSITION_REGISTRY[pos].label}
                    </option>
                  ))}
                </select>
              </Field>

              <div className={styles.footer}>
                <button type="button" className={hub.secondaryButton} onClick={() => setIsUploadModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className={hub.primaryButton} disabled={isUploading || !uploadFile}>
                  {isUploading ? <RefreshCw size={14} className={styles.spin} aria-hidden="true" /> : <Upload size={14} aria-hidden="true" />}
                  {isUploading ? "Uploading" : "Save and publish"}
                </button>
              </div>
            </form>
          </Dialog>
        )}
      </AnimatePresence>

      {/* ─── Replace image ─── */}
      <AnimatePresence>
        {replacingBackground && (
          <Dialog key="replace" title="Replace image" subtitle={replacingBackground.name} onClose={handleCloseReplaceModal}>
            {replaceError && <Notice>{replaceError}</Notice>}
            <form onSubmit={handleReplaceSubmit} className={styles.form}>
              <div className={styles.pair}>
                <figure>
                  <div className={styles.frame}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={replacingBackground.publicUrl} alt="Current" />
                  </div>
                  <figcaption>Current</figcaption>
                </figure>
                <figure>
                  <div className={`${styles.frame} ${styles.frameEmpty}`}>
                    {replacePreviewUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={replacePreviewUrl} alt="New" />
                    ) : (
                      <ImageIcon size={20} aria-hidden="true" />
                    )}
                  </div>
                  <figcaption>New</figcaption>
                </figure>
              </div>
              <Field label="Image">
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleReplaceFileChange} required />
              </Field>
              {replaceTelemetry && <Telemetry value={replaceTelemetry} />}
              <div className={styles.footer}>
                <button type="button" className={hub.secondaryButton} onClick={handleCloseReplaceModal}>
                  Cancel
                </button>
                <button type="submit" className={hub.primaryButton} disabled={isReplacing || !replaceFile}>
                  <RefreshCw size={14} className={isReplacing ? styles.spin : undefined} aria-hidden="true" />
                  Replace
                </button>
              </div>
            </form>
          </Dialog>
        )}
      </AnimatePresence>

      {/* ─── Edit background ─── */}
      <AnimatePresence>
        {editingBackground && (
          <Dialog key="edit" title="Edit background" wide onClose={() => setEditingBackground(null)}>
            {editError && <Notice>{editError}</Notice>}
            <form onSubmit={handleEditBackgroundSubmit} className={styles.form}>
              <div className={styles.previewBlock}>
                <div className={styles.canvas}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={editingBackground.publicUrl} alt={editingBackground.name} />
                  <div className={styles.focalTarget} onClick={handleEditFocalClick} title="Click to set the focal point">
                    <span className={styles.focalDot} style={{ left: `${editFocalX * 100}%`, top: `${editFocalY * 100}%` }}>
                      <Crosshair size={14} aria-hidden="true" />
                    </span>
                  </div>
                  {renderSafeZoneOverlay(editTimerPosition, editFocalX)}
                </div>
                <p className={styles.hint}>
                  <Info size={13} aria-hidden="true" />
                  Click the image to set the focal point ({editFocalX.toFixed(2)}, {editFocalY.toFixed(2)}).
                  <span className={styles.hintEnd}>
                    {editingBackground.width}×{editingBackground.height} · {editingBackground.aspectRatio.toFixed(2)}:1
                  </span>
                </p>
              </div>
              <Field label="Name">
                <input type="text" value={editName} onChange={(e) => setEditName(e.target.value)} required />
              </Field>
              <Field label="Timer placement" note={TIMER_POSITION_REGISTRY[editTimerPosition]?.description}>
                <select
                  value={editTimerPosition}
                  onChange={(e) => {
                    if (isValidTimerPosition(e.target.value)) setEditTimerPosition(e.target.value);
                  }}
                >
                  {VALID_TIMER_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {TIMER_POSITION_REGISTRY[pos].label}
                    </option>
                  ))}
                </select>
              </Field>
              <div className={styles.footer}>
                <button type="button" className={hub.secondaryButton} onClick={() => setEditingBackground(null)}>
                  Cancel
                </button>
                <button type="submit" className={hub.primaryButton} disabled={isSavingEdit}>
                  {isSavingEdit ? <RefreshCw size={14} className={styles.spin} aria-hidden="true" /> : <Check size={14} aria-hidden="true" />}
                  {isSavingEdit ? "Saving" : "Save changes"}
                </button>
              </div>
            </form>
          </Dialog>
        )}
      </AnimatePresence>

      {/* ─── Category ─── */}
      <AnimatePresence>
        {isCategoryModalOpen && (
          <Dialog key="category" title={editingCategory ? `Edit ${editingCategory.name}` : "New category"} onClose={() => setIsCategoryModalOpen(false)}>
            {categoryError && <Notice>{categoryError}</Notice>}
            <form onSubmit={handleCategorySubmit} className={styles.form}>
              <Field label="Name">
                <input
                  type="text"
                  placeholder="Fantasy Sanctums"
                  value={categoryName}
                  onChange={(e) => {
                    setCategoryName(e.target.value);
                    if (!editingCategory) {
                      setCategorySlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""));
                    }
                  }}
                  required
                />
              </Field>
              <Field label="Slug" note="The folder in storage.">
                <input
                  type="text"
                  className={styles.mono}
                  placeholder="fantasy"
                  value={categorySlug}
                  onChange={(e) => setCategorySlug(e.target.value.toLowerCase().replace(/[^a-z0-9-_]+/g, "-"))}
                  required
                />
              </Field>
              <Field label="Timer layout" note={LAYOUT_KEY_REGISTRY[categoryLayoutKey]?.description}>
                <select
                  value={categoryLayoutKey}
                  onChange={(e) => {
                    if (isValidLayoutKey(e.target.value)) setCategoryLayoutKey(e.target.value);
                  }}
                >
                  {VALID_LAYOUT_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {LAYOUT_KEY_REGISTRY[key].label} ({key})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Description">
                <textarea rows={2} placeholder="A short summary of this collection" value={categoryDescription} onChange={(e) => setCategoryDescription(e.target.value)} />
              </Field>
              <label className={styles.check}>
                <input type="checkbox" checked={categoryIsActive} onChange={(e) => setCategoryIsActive(e.target.checked)} />
                <span>Visible to users</span>
              </label>
              <div className={styles.footer}>
                <button type="button" className={hub.secondaryButton} onClick={() => setIsCategoryModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className={hub.primaryButton} disabled={isSavingCategory}>
                  {isSavingCategory && <RefreshCw size={14} className={styles.spin} aria-hidden="true" />}
                  {editingCategory ? "Save changes" : "Create category"}
                </button>
              </div>
            </form>
          </Dialog>
        )}
      </AnimatePresence>

      {/* ─── Full size ─── */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div
            key="lightbox"
            className={`${styles.backdrop} ${styles.lightbox}`}
            variants={backdropVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            onClick={() => setLightboxUrl(null)}
          >
            <motion.div variants={modalDialogVariants} initial="initial" animate="animate" exit="exit" className={styles.lightboxImage} role="dialog" aria-modal="true" aria-label="Full size image">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={lightboxUrl} alt="Full size" />
              <button type="button" className={styles.canvasClose} onClick={() => setLightboxUrl(null)} aria-label="Close">
                <X size={16} aria-hidden="true" />
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Frame>
  );
}

/* ─── Presentation helpers ─────────────────────────────────────────── */

function Frame({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={hub.page}>
      <div className={hub.workspace}>
        <div className={hub.back}>
          <BackToSettings />
        </div>
        <header className={`${hub.header} ${styles.header}`}>
          <h1>Studio</h1>
          {action && <div className={styles.headerActions}>{action}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}

function Dialog({ title, subtitle, wide, onClose, children }: { title: string; subtitle?: string; wide?: boolean; onClose: () => void; children: React.ReactNode }) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div className={styles.backdrop} variants={backdropVariants} initial="initial" animate="animate" exit="exit">
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={`${styles.dialog} ${wide ? styles.dialogWide : ""}`}
        variants={modalDialogVariants}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        <div className={styles.dialogHead}>
          <div>
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className={styles.iconButton} onClick={onClose} aria-label="Close">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </motion.div>
    </motion.div>
  );
}

function Field({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <label className={styles.field}>
      <span>{label}</span>
      {children}
      {note && <small>{note}</small>}
    </label>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className={styles.notice} role="alert">
      <AlertTriangle size={14} aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Telemetry({ value }: { value: ImageTelemetry }) {
  return (
    <div className={styles.telemetry}>
      <span className={hub.pill}>{value.width}×{value.height}</span>
      <span className={`${hub.pill} ${styles.tone}`} data-ok={value.isRecommended16x9 ? "true" : "warn"}>
        {value.isRecommended16x9 ? <Check size={11} aria-hidden="true" /> : null}
        {value.isRecommended16x9 ? "16:9" : `${value.aspectRatio}:1`}
      </span>
      <span className={`${hub.pill} ${styles.tone}`} data-ok={value.isValidResolution ? "true" : "bad"}>
        {value.isValidResolution ? <Check size={11} aria-hidden="true" /> : <AlertTriangle size={11} aria-hidden="true" />}
        {value.isValidResolution ? "Resolution OK" : "Under 720p"}
      </span>
      <span className={hub.pill}>{(value.sizeBytes / 1024 / 1024).toFixed(2)} MB</span>
    </div>
  );
}
