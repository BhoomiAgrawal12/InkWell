import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, type Doc } from "./api";

export type SaveStatus = "saved" | "unsaved" | "saving" | "error" | "conflict";
type Patch = { title?: string; content?: string };

const DEBOUNCE_MS = 800;

/**
 * Debounced autosave. Only one request is in flight at a time; edits made while a
 * save is running are merged and sent right after. The server's version number
 * guards against overwriting someone else's newer changes (HTTP 409).
 */
export function useAutosave(doc: Doc, onSaved: (doc: Doc) => void) {
  const [status, setStatus] = useState<SaveStatus>("saved");
  const [error, setError] = useState<string | null>(null);
  const version = useRef(doc.version);
  const pending = useRef<Patch>({});
  const inFlight = useRef(false);
  const blocked = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (inFlight.current || blocked.current) return;
    const patch = pending.current;
    if (Object.keys(patch).length === 0) return;

    pending.current = {};
    inFlight.current = true;
    setStatus("saving");
    try {
      const saved = await api.updateDoc(doc.id, { ...patch, version: version.current });
      version.current = saved.version;
      setError(null);
      onSavedRef.current(saved);
    } catch (err) {
      pending.current = { ...patch, ...pending.current };
      const conflict = err instanceof ApiError && err.status === 409;
      blocked.current = conflict;
      setError((err as Error).message);
      setStatus(conflict ? "conflict" : "error");
      return;
    } finally {
      inFlight.current = false;
    }

    if (Object.keys(pending.current).length) void flush();
    else setStatus("saved");
  }, [doc.id]);

  const queue = useCallback(
    (patch: Patch) => {
      pending.current = { ...pending.current, ...patch };
      if (blocked.current) return;
      setStatus("unsaved");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), DEBOUNCE_MS);
    },
    [flush],
  );

  // Warn before closing the tab with unsaved edits; save on the way out of the page.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length || inFlight.current) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void flush();
    };
  }, [flush]);

  /** Adopt a state saved some other way (e.g. a restore) as the new baseline. */
  const adopt = useCallback((saved: Doc) => {
    clearTimeout(timer.current);
    pending.current = {};
    blocked.current = false;
    version.current = saved.version;
    setError(null);
    setStatus("saved");
    onSavedRef.current(saved);
  }, []);

  const hasUnsaved = useCallback(() => inFlight.current || Object.keys(pending.current).length > 0, []);
  const currentVersion = useCallback(() => version.current, []);

  return { status, error, queue, saveNow: flush, adopt, hasUnsaved, currentVersion };
}
