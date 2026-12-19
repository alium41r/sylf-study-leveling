"use client";

import { useAuth } from "@/app/components/AuthProvider";
import { useRouter } from "next/navigation";
import { useState } from "react";
import UserAvatar from "@/app/components/UserAvatar";
import { Button } from "@/app/components/aloft/ui";
import { HubPage } from "../components/hub";
import styles from "./logout.module.css";

export default function LogoutSettingsPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      router.push("/login");
    } catch {
      // A rejected Notes flush must keep the authenticated tab and recovery data alive.
      setIsLoggingOut(false);
    }
  };

  const handleCancel = () => {
    router.push("/settings");
  };

  return (
    <HubPage title="Log out" width="narrow">
      <div className={styles.wrap}>
        <div className={styles.card}>
          {user ? (
            <>
              <UserAvatar src={user.avatarUrl} name={user.name} username={user.username} size={72} />
              <div className={styles.who}>
                <p className={styles.name}>{user.name || user.username}</p>
                <p className={styles.handle}>@{user.username}</p>
              </div>
            </>
          ) : null}
          <h2 className={styles.question}>Log out?</h2>
          <div className={styles.actions}>
            <Button className={styles.danger} onClick={handleConfirmLogout} disabled={isLoggingOut}>
              {isLoggingOut ? "Signing out" : "Log out"}
            </Button>
            <Button variant="ghost" onClick={handleCancel} disabled={isLoggingOut}>
              Stay
            </Button>
          </div>
        </div>
      </div>
    </HubPage>
  );
}
