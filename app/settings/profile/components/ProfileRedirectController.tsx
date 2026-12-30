"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/components/AuthProvider";
import { OpenProfile } from "@/app/profile/[username]/OpenProfile";

/** /settings/profile: photo, banner and bio are edited in the profile popup, so this opens it over the Dashboard. */
export function ProfileRedirectController() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const username = user?.username;

  useEffect(() => {
    if (!isLoading && !username) router.replace("/dashboard");
  }, [isLoading, username, router]);

  return (
    <>
      {username ? <OpenProfile username={username} /> : null}
      <div className="p-12 text-center text-text-muted font-sans">Opening your profile...</div>
    </>
  );
}

export default ProfileRedirectController;
