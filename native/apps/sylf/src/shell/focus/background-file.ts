import { Platform } from "react-native";

export interface StoredBackdropFile {
  uri: string;
  name: string;
  width?: number;
  height?: number;
}

export async function pickLocalBackdropFile(): Promise<StoredBackdropFile | null> {
  if (Platform.OS === "web") return null;
  return null;
}

export function clearLocalBackdropFile(): void {
  // No-op on non-web platforms.
}
