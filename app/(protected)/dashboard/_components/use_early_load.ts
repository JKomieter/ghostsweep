import { useRef } from "react";

/** Long enough that moving the mouse across a list doesn't load every row it passes. */
const INTENT_MS = 90;

/** Handlers that call `load` once someone rests on something, tabs to it or touches it. */
export function useEarlyLoad() {
    const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const cancel = () => clearTimeout(timer.current);
    return (load: () => void) => ({
        onMouseEnter: () => {
            cancel();
            timer.current = setTimeout(load, INTENT_MS);
        },
        onMouseLeave: cancel,
        onFocus: load,
        onTouchStart: load,
    });
}
