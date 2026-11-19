import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

interface FocusQuietContextValue {
  quietMode: boolean;
  setQuietMode: (value: boolean) => void;
  deferNotice: (message: string) => void;
  drainDeferred: () => string[];
  deferredCount: number;
}

const FocusQuietContext = createContext<FocusQuietContextValue>({
  quietMode: false,
  setQuietMode: () => undefined,
  deferNotice: () => undefined,
  drainDeferred: () => [],
  deferredCount: 0,
});

export function FocusQuietProvider({ children }: { children: ReactNode }) {
  const [quietMode, setQuietMode] = useState(false);
  const queueRef = useRef<string[]>([]);
  const [deferredCount, setDeferredCount] = useState(0);

  const deferNotice = useCallback((message: string) => {
    queueRef.current = [...queueRef.current.slice(-7), message];
    setDeferredCount(queueRef.current.length);
  }, []);

  const drainDeferred = useCallback(() => {
    const items = queueRef.current;
    queueRef.current = [];
    setDeferredCount(0);
    return items;
  }, []);

  return (
    <FocusQuietContext.Provider value={{ quietMode, setQuietMode, deferNotice, drainDeferred, deferredCount }}>
      {children}
    </FocusQuietContext.Provider>
  );
}

export const useFocusQuiet = () => useContext(FocusQuietContext);
