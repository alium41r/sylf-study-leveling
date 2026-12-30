import React from "react";
import Link from "next/link";
import styles from "./AuthLayout.module.css";

/**
 * AuthHeader: Top navigation bar for auth pages.
 * Displays the Sylf wordmark and a quiet invitation to its study world.
 */
export function AuthHeader() {
  return (
    <header className={styles.header}>
      {/* Brand logo linking back to sign-in (or dashboard when authenticated) */}
      <Link href="/login" className={styles.brand} aria-label="Sylf Home">
        <svg
          className={styles.brandSparkle}
          width="18"
          height="18"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 0L9.8 6.2L16 8L9.8 9.8L8 16L6.2 9.8L0 8L6.2 6.2L8 0Z"
            fill="currentColor"
          />
        </svg>
        <span>
          sylf<span className={styles.brandDot}>.</span>
        </span>
      </Link>

      {/* Right tagline */}
      <div className={styles.tagline}>
        <svg
          className={styles.taglineSparkle}
          width="12"
          height="12"
          viewBox="0 0 16 16"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M8 0L9.8 6.2L16 8L9.8 9.8L8 16L6.2 9.8L0 8L6.2 6.2L8 0Z"
            fill="currentColor"
          />
        </svg>
        <span>A calmer place to study</span>
      </div>
    </header>
  );
}
export default AuthHeader;
