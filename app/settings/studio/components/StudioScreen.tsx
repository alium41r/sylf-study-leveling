"use client";
// Focus Timer background catalog (administrators only): a gallery of scenes. Tap a scene to edit it; the
// "Upload" tile adds one. The API routes check the administrator on every call; this only decides what to draw.
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, EyeOff, FolderPlus, ImageIcon, Plus, Settings2, SlidersHorizontal } from "lucide-react";
import { Button, ChipGroup, IconButton, Segmented, TextField } from "@/app/components/aloft/ui";
import { cornerToastVariants } from "@/lib/motion";
import { HubEmpty, HubPage, HubSheet, HubSkeleton, HubState } from "../../components/hub";
import { CategorySheet } from "./CategorySheet";
import { SceneEditor } from "./SceneEditor";
import { UploadSheet } from "./UploadSheet";
import type { BackgroundItem, CategoryItem } from "./studio-types";
import { useStudioCatalog } from "./useStudioCatalog";
import styles from "./studio.module.css";

type StatusFilter = "all" | "active" | "inactive";
type ViewportFilter = "all" | "desktop" | "mobile";

export default function StudioScreen() {
  const catalog = useStudioCatalog();
  const { user, authLoading, categories, loading, error, toast, setToast, fetchCatalog } = catalog;

  const [selected, setSelected] = useState("all");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [viewportFilter, setViewportFilter] = useState<ViewportFilter>("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [category, setCategory] = useState<CategoryItem | "new" | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);

  if (authLoading && !user) {
    return <HubPage title="Studio"><HubSkeleton variant="hero" /></HubPage>;
  }
  if (!user || !user.isAdmin) {
    return <HubPage title="Studio"><HubState title="Not available">This page is for administrators.</HubState></HubPage>;
  }

  const totalBgs = categories.reduce((sum, c) => sum + c.backgrounds.length, 0);
  // A deleted category falls back to "All".
  const currentCategory = categories.find((c) => c.slug === selected) ?? null;
  const q = query.trim().toLowerCase();

  const scenes = categories
    .filter((c) => !currentCategory || c.id === currentCategory.id)
    .flatMap((c) => c.backgrounds.map((bg) => ({ bg, categoryName: c.name })))
    .filter(({ bg, categoryName }) => !q || bg.name.toLowerCase().includes(q) || categoryName.toLowerCase().includes(q))
    .filter(({ bg }) => (status === "active" ? bg.isActive : status === "inactive" ? !bg.isActive : true))
    .filter(({ bg }) => (viewportFilter === "all" ? true : (bg.viewport ?? "desktop") === viewportFilter));

  const editingBg: BackgroundItem | null = editingId === null ? null : categories.flatMap((c) => c.backgrounds).find((b) => b.id === editingId) ?? null;
  const editingList = editingBg ? categories.find((c) => c.id === editingBg.categoryId)?.backgrounds ?? [] : [];
  const filtered = Boolean(q) || status !== "all" || viewportFilter !== "all";
  const defaultCategoryId = currentCategory?.id ?? categories[0]?.id ?? 0;

  const chips = [
    { value: "all", label: `All ${totalBgs}` },
    ...categories.map((c) => ({ value: c.slug, label: `${c.name} ${c.backgrounds.length}` })),
  ];

  const refreshWith = async (message: string) => {
    setToast(message);
    await fetchCatalog();
  };

  return (
    <HubPage
      title="Studio"
      action={
        <>
          <IconButton label={filtered ? "Filters on" : "Filter scenes"} icon={<SlidersHorizontal size={18} />} data-on={filtered ? "true" : undefined} onClick={() => setFilterOpen(true)} />
          <IconButton label="New category" icon={<FolderPlus size={18} />} onClick={() => setCategory("new")} />
        </>
      }
    >
      <AnimatePresence>
        {toast && (
          <motion.div key="toast" role="status" className={styles.toast} variants={cornerToastVariants} initial="initial" animate="animate" exit="exit">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{toast}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {loading && categories.length === 0 ? (
        <HubSkeleton variant="hero" />
      ) : error && categories.length === 0 ? (
        <HubState title="Couldn’t load the catalog" onRetry={fetchCatalog}>{error}</HubState>
      ) : (
        <>
          <div className={styles.rail}>
            <ChipGroup label="Category" value={currentCategory ? currentCategory.slug : "all"} options={chips} onChange={setSelected} />
            {currentCategory && (
              <IconButton label={`Edit category ${currentCategory.name}`} icon={<Settings2 size={18} />} onClick={() => setCategory(currentCategory)} />
            )}
          </div>

          {categories.length === 0 ? (
            <HubEmpty icon={<FolderPlus size={28} />} title="Add a category first" action={<Button variant="solid" icon={<FolderPlus size={16} aria-hidden="true" />} onClick={() => setCategory("new")}>New category</Button>} />
          ) : scenes.length === 0 && filtered ? (
            <HubEmpty icon={<ImageIcon size={28} />} title="No matches" />
          ) : (
            <ul className={styles.gallery}>
              <li>
                <button type="button" className={styles.uploadTile} onClick={() => setUploadOpen(true)} aria-label="Upload background">
                  <Plus size={28} aria-hidden="true" />
                  <span>Upload</span>
                </button>
              </li>
              {scenes.map(({ bg }) => (
                <li key={bg.id}>
                  <button type="button" className={styles.scene} data-inactive={bg.isActive ? undefined : "true"} onClick={() => setEditingId(bg.id)} aria-label={`Edit ${bg.name}${bg.isActive ? "" : ", disabled"}`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={bg.publicUrl} alt="" loading="lazy" />
                    {!bg.isActive && (
                      <span className={styles.off} aria-hidden="true">
                        <EyeOff size={16} />
                      </span>
                    )}
                    <span className={styles.sceneName}>{bg.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <HubSheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Filter">
        <div className={styles.form}>
          <TextField label="Search" type="search" value={query} onChange={setQuery} placeholder="Search backgrounds" />
          <Segmented
            label="Status"
            value={status}
            options={[
              { value: "all", label: "All" },
              { value: "active", label: "Active" },
              { value: "inactive", label: "Disabled" },
            ]}
            onChange={setStatus}
          />
          <Segmented
            label="Viewport"
            value={viewportFilter}
            options={[
              { value: "all", label: "All" },
              { value: "desktop", label: "Desktop" },
              { value: "mobile", label: "Mobile" },
            ]}
            onChange={setViewportFilter}
          />
        </div>
      </HubSheet>

      <UploadSheet
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        categories={categories}
        defaultCategoryId={defaultCategoryId}
        onDone={async (name) => {
          setUploadOpen(false);
          await refreshWith(`Uploaded "${name}" successfully!`);
        }}
      />

      <SceneEditor
        bg={editingBg}
        index={editingBg ? editingList.findIndex((b) => b.id === editingBg.id) : 0}
        total={editingList.length}
        onClose={() => setEditingId(null)}
        ops={{ toggleActive: catalog.toggleActive, deleteBackground: catalog.deleteBackground, reorder: catalog.reorder, saved: refreshWith }}
      />

      <CategorySheet
        category={category}
        onClose={() => setCategory(null)}
        onSaved={refreshWith}
        onDelete={async (cat) => {
          const failure = await catalog.deleteCategory(cat);
          if (!failure && selected === cat.slug) setSelected("all");
          return failure;
        }}
      />
    </HubPage>
  );
}
