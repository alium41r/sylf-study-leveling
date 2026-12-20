"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/AuthProvider";
import StudyCalendar from "../../components/Calendar/StudyCalendar";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { CardGridSkeleton } from "@/app/components/ui/DeferredLoading";
import styles from "../Calendar.module.css";

export default function CalendarScreen() {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const loadingAuth = isLoading || !user;
  const deferred = useDeferredLoading(loadingAuth, {
    stickyReady: true,
    resetKey: user?.id ?? "guest",
  });

  useEffect(() => {
    if (!isLoading && !user) {
      router.push("/login");
    }
  }, [isLoading, user, router]);

  return (
    <div className={styles.calendarContainer}>
      <div className="w-full min-w-0 max-w-[1360px] mx-auto px-3 sm:px-6 lg:px-8 py-3 sm:py-5 pb-[calc(5rem+env(safe-area-inset-bottom,0px))] md:pb-12 relative z-10 animate-fade-in">
        {!deferred.showContent || !user ? (
          deferred.showSkeleton ? (
            <CardGridSkeleton
              cards={6}
              columnsClassName="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4"
              cardHeight={180}
              minHeight={640}
              slow={deferred.slow}
              onRetry={() => window.location.reload()}
              label="Loading Calendar..."
            />
          ) : (
            <div className="min-h-[640px]" aria-busy="true" />
          )
        ) : (
          <StudyCalendar />
        )}
      </div>
    </div>
  );
}
