"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useProfileModal } from "@/app/components/ProfileModalContext";

/** Opens the socials profile modal for `username` and moves to the Dashboard underneath; the modal lives above routes. */
export function OpenProfile({ username }: { username: string }) {
  const { openProfile } = useProfileModal();
  const router = useRouter();
  useEffect(() => {
    openProfile(username);
    router.replace("/dashboard");
  }, [openProfile, router, username]);
  return null;
}
