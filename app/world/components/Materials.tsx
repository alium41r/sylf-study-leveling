"use client";

import { Gem, Mountain, Shovel, Trees } from "lucide-react";
import type { ResourceId } from "@/lib/world/blocks";
import type { Bag } from "@/lib/world/contracts";
import { RESOURCES } from "@/lib/world/ui/build";
import styles from "../world.module.css";

const ICONS = { earth: Shovel, timber: Trees, stone: Mountain, lumen: Gem };

export function ResourceIcon({ resource, size = 16 }: { resource: ResourceId; size?: number }) {
  const Icon = ICONS[resource];
  return <Icon size={size} aria-hidden="true" className={styles.resource} />;
}

export function Materials({ bag, label }: { bag: Bag; label: string }) {
  return (
    <ul className={styles.materials} aria-label={label}>
      {RESOURCES.map(({ id, label: name }) => (
        <li key={id} title={name}>
          <ResourceIcon resource={id} />
          <span className={styles.srOnly}>{name}: </span>
          {bag[id].toLocaleString("en-GB")}
        </li>
      ))}
    </ul>
  );
}
