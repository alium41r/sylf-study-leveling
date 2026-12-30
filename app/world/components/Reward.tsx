"use client";

import { X } from "lucide-react";
import { Marker } from "@/app/components/aloft/ui";
import type { WorldPaid } from "@/lib/world/contracts";
import { paidLines } from "./story";
import { Surface, Tool, useEscape } from "./kit";
import styles from "../story.module.css";

export interface Payment { title: string; paid: WorldPaid; id: number }

/** What a chapter, side quest or job has just paid. It waits to be put away, and never stops the world. */
export function Reward({ payment, onClose }: { payment: Payment; onClose: () => void }) {
  useEscape(true, onClose);
  const lines = paidLines(payment.paid);
  return (
    <div className={styles.rewardHost}>
      <Surface className={styles.reward} role="status" data-solid>
        <header>
          <h2><Marker />{payment.title}</h2>
          <Tool label="Close" side="left" icon={<X size={16} aria-hidden="true" />} onClick={onClose} />
        </header>
        <ul>
          {lines.map((line, i) => (
            <li key={line.label} style={{ animationDelay: `${120 + i * 90}ms` }}>
              <b data-instrument>{line.value}</b><span>{line.label}</span>
            </li>
          ))}
        </ul>
      </Surface>
    </div>
  );
}
