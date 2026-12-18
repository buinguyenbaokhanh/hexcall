import { useCallback, useEffect, useRef, useState } from "react";

export const staticMode = import.meta.env.VITE_STATIC_MODE === "true";
export const apiBase = import.meta.env.VITE_API_BASE
  || (staticMode ? `${import.meta.env.BASE_URL}data` : "/api");

// Older snapshots use sentence case. Preserve region and rank acronyms.
export const sampleLabel = (label = "") => label.replace(/\b[a-z]/g, (initial) => initial.toUpperCase());

const feedUrl = (path) => `${apiBase}/${path}${staticMode ? ".json" : ""}`;

async function get(url, signal) {
  const response = await fetch(url, { signal, cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

// Swap the manifest and ranked sample together. An unsuccessful refresh
// should leave every page on the last working sample, including its labels.
export function useStatsFeed(initialSlice) {
  const firstSlice = useRef(initialSlice);
  const [feed, setFeed] = useState({});
  const [busy, setBusy] = useState(true);
  const [failed, setFailed] = useState(false);
  const active = useRef(null);
  const refresh = useCallback(async (wanted) => {
    active.current?.abort();
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setBusy(true);
    setFailed(false);
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const manifest = await get(feedUrl("manifest"), signal);
      const slices = manifest.slices;
      const slice = slices.find((s) => s.id === wanted)
        || slices.find((s) => s.id === manifest.default_slice) || slices[0];
      const path = staticMode ? slice.id : `stats/${slice.id}`;
      const stats = await get(`${feedUrl(path)}?v=${slice.etag || manifest.generated_at || ""}`, signal);
      if (!stats?.comps || !Number.isFinite(stats.sample_size)
          || (stats.slice_id && stats.slice_id !== slice.id)
          || (manifest.patch && stats.patch && stats.patch !== manifest.patch)
          || (manifest.tft_set && stats.tft_set && stats.tft_set !== manifest.tft_set)) {
        throw new Error("Inconsistent ranked data");
      }
      // Trends may extend past the last patch with enough ranked matches.
      // A later window's deltas would misrepresent these rankings.
      const lastDay = stats.last_match_at && new Date(stats.last_match_at * 1000).toISOString().slice(0, 10);
      if (lastDay && stats.trend_window?.current?.at(-1) > lastDay) delete stats.place_change;
      if (active.current === controller) setFeed(prior => ({
        manifest, stats, sliceId: slice.id,
        // A rollover during a session can remove the selected regional sample.
        // Guide links disclose their own source inside the dialog.
        replaced: prior.sliceId === wanted && wanted !== slice.id
          ? prior.manifest?.slices.find(s => s.id === wanted)?.label : null,
      }));
    } catch {
      if (active.current === controller) setFailed(true);
    } finally {
      clearTimeout(timeout);
      if (active.current === controller) setBusy(false);
    }
  }, []);

  useEffect(() => {
    refresh(firstSlice.current);
    return () => { active.current?.abort(); active.current = null; };
  }, [refresh]);
  useEffect(() => {
    if (!feed.sliceId || busy) return;
    const timer = setInterval(() => refresh(feed.sliceId), 15 * 60 * 1000);
    return () => clearInterval(timer);
  }, [refresh, feed.sliceId, busy]);
  return { ...feed, busy, failed, refresh };
}

// Catalogue files are immutable for a build. A retry re-fetches just the
// failing catalogue without throwing away the player's draft or filters.
const empty = {};
export function useCatalog(name, version) {
  const [result, setResult] = useState({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!version) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    let current = true;
    get(`${feedUrl(name)}?v=${version}`, controller.signal)
      .then((data) => { if (current) setResult({ version, attempt, data }); })
      .catch(() => { if (current) setResult({ version, attempt, failed: true }); })
      .finally(() => clearTimeout(timeout));
    return () => { current = false; clearTimeout(timeout); controller.abort(); };
  }, [name, version, attempt]);
  const loading = version !== result.version || attempt !== result.attempt;
  return {
    data: loading ? empty : result.data || empty, loading,
    failed: !loading && result.failed, retry: () => setAttempt((n) => n + 1),
  };
}
