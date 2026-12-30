"use client";
// Catalog data and its mutations. Request payloads, optimistic updates and rollbacks are unchanged from the old screen.
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/app/components/AuthProvider";
import { errorMessage, type CategoryItem } from "./studio-types";

export function useStudioCatalog() {
  const { user, isLoading: authLoading } = useAuth();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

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
    } catch (err) {
      console.error("Fetch catalog error:", err);
      setError(errorMessage(err, "Failed to load background catalog."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading) return;
    if (user?.isAdmin) {
      // Deferred so the loading state the fetch sets is not set inside the effect body.
      queueMicrotask(fetchCatalog);
    } else {
      queueMicrotask(() => setLoading(false));
    }
  }, [authLoading, user, fetchCatalog]);

  /** Optimistic flip; any failure reloads the catalog. */
  const toggleActive = useCallback(
    async (id: number, name: string, nextActive: boolean) => {
      try {
        setCategories((prev) =>
          prev.map((c) => ({ ...c, backgrounds: c.backgrounds.map((b) => (b.id === id ? { ...b, isActive: nextActive } : b)) })),
        );
        const res = await fetch(`/api/admin/focus-backgrounds/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ isActive: nextActive }),
        });
        if (!res.ok) {
          const data = await res.json();
          throw new Error(data.error || "Failed to toggle status.");
        }
        setToast(`${name} is now ${nextActive ? "Active" : "Disabled"}.`);
      } catch (err) {
        console.error("Toggle error:", err);
        await fetchCatalog();
      }
    },
    [fetchCatalog],
  );

  /** Resolves to an error message, or null on success. */
  const deleteBackground = useCallback(
    async (id: number): Promise<string | null> => {
      try {
        const res = await fetch(`/api/admin/focus-backgrounds/${id}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delete background.");
        setToast("Background deleted successfully.");
        await fetchCatalog();
        return null;
      } catch (err) {
        return errorMessage(err, "Failed to delete.");
      }
    },
    [fetchCatalog],
  );

  const reorder = useCallback(
    async (categoryId: number, bgId: number, direction: "up" | "down") => {
      const category = categories.find((c) => c.id === categoryId);
      if (!category) return;
      const list = [...category.backgrounds];
      const index = list.findIndex((b) => b.id === bgId);
      if (index === -1) return;
      const targetIndex = direction === "up" ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= list.length) return;
      const temp = list[index];
      list[index] = list[targetIndex];
      list[targetIndex] = temp;

      setCategories((prev) => prev.map((c) => (c.id === categoryId ? { ...c, backgrounds: list } : c)));
      try {
        const res = await fetch("/api/admin/focus-backgrounds/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ categoryId, orderedIds: list.map((b) => b.id) }),
        });
        if (!res.ok) await fetchCatalog();
      } catch {
        await fetchCatalog();
      }
    },
    [categories, fetchCatalog],
  );

  /** Resolves to an error message, or null on success. */
  const deleteCategory = useCallback(
    async (cat: CategoryItem): Promise<string | null> => {
      try {
        const res = await fetch(`/api/admin/focus-background-categories/${cat.id}`, { method: "DELETE" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Failed to delete category.");
        setToast(`Category "${cat.name}" and storage files removed.`);
        await fetchCatalog();
        return null;
      } catch (err) {
        return errorMessage(err, "Delete failed.");
      }
    },
    [fetchCatalog],
  );

  return { user, authLoading, categories, loading, error, toast, setToast, fetchCatalog, toggleActive, deleteBackground, reorder, deleteCategory };
}
