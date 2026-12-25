import { createContext } from "preact";
import { useContext, useLayoutEffect, type Dispatch, type StateUpdater } from "preact/hooks";

// Several old sketch cards can have unfinished tools. Each owns just its own hold until closed or unmounted.
export const OpenTools = createContext<Dispatch<StateUpdater<number>> | null>(null);
export function useHistoryHold(open: boolean) {
  const count = useContext(OpenTools);
  useLayoutEffect(() => {
    if (!open || !count) return;
    count((n) => n + 1);
    return () => count((n) => n - 1);
  }, [open, count]);
}
