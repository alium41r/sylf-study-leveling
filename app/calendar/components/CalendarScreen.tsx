"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/AuthProvider";
import { useSuperSimple } from "@/app/components/super-simple";
import StudyCalendar from "../../components/Calendar/StudyCalendar";
import { useDeferredLoading } from "@/app/hooks/useDeferredLoading";
import { CardGridSkeleton } from "@/app/components/ui/DeferredLoading";
import { Calendar } from "lucide-react";
import styles from "../Calendar.module.css";

export default function CalendarScreen() {
  const { user, isLoading } = useAuth();
  const { simple } = useSuperSimple();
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
      {/* Ambient Starlight Canvas Glow (Synchronized Dark / Light Mode) */}
      <div className={styles.topGlow} aria-hidden="true" />

      <div className="w-full min-w-0 max-w-[1600px] mx-auto px-3 sm:px-8 py-3 sm:py-6 pb-16 sm:pb-20 relative z-10 animate-fade-in">
        {/* Page Heading */}
        {simple ? (
          <h1 className="sr-only">Calendar</h1>
        ) : (
          <div className="flex flex-col justify-between items-start mb-3 sm:mb-6 gap-1 sm:gap-2 mt-0 sm:mt-2 w-full min-w-0">
            <h1 className={styles.title}>
              <Calendar className="w-5 h-5 sm:w-7 sm:h-7 text-accent-primary shrink-0" />
              <span>Calendar</span>
            </h1>
          </div>
        )}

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
