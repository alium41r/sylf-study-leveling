"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useSyncExternalStore } from "react";
import { itemOf } from "@/lib/world/market/catalog";
import { isPhoneAgent } from "@/lib/world/ui/device";
import { WORLD_GAME_PATH } from "@/lib/sylf-world";
import styles from "./WorldLock.module.css";

const never = () => () => {};
const onPhone = () =>
  isPhoneAgent(navigator.userAgent) ||
  Boolean(window.matchMedia?.("(pointer: coarse)")?.matches && !window.matchMedia("(any-pointer: fine)")?.matches);

/** Says where something is sold and what it costs, quietly. */
export function WorldLock({ sku, compact }: { sku: string; compact?: boolean }) {
  const phone = useSyncExternalStore(never, onPhone, () => false);
  const item = itemOf(sku);
  if (!item) return null;
  const price = `${item.price.toLocaleString()} Sylph${item.level > 1 ? `, from level ${item.level}` : ""}`;
  return (
    <p className={styles.lock} data-compact={compact ? "" : undefined}>
      <Lock size={14} aria-hidden="true" />
      <span>
        {phone ? "Sold in Sylf World, on a computer." : "In the Market."} {price}
      </span>
      {phone ? null : (
        <Link href={`${WORLD_GAME_PATH}?open=market&item=${encodeURIComponent(sku)}`} className={styles.link} aria-label={`See ${item.name} in the Market`}>
          See it
        </Link>
      )}
    </p>
  );
}
