/**
 * "Show me this record": a link with ?highlight=<key> (the assistant's record links use it) opens the list on the page
 * holding that record, scrolls to it and lights it up for 3 seconds. The record's element carries
 * data-record-key=<key>; the list calls useRecordHighlight with its items so the right page is shown first.
 */
import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';

export const HIGHLIGHT_PARAM = 'highlight';
const FLASH_MS = 3000;

/** a page link that highlights one record when it opens */
export const highlightLink = (path: string, key: string) => `${path}${path.includes('?') ? '&' : '?'}${HIGHLIGHT_PARAM}=${encodeURIComponent(key)}`;

/** the record a link asked to highlight, if any */
export function useHighlightTarget(): string | null {
  const [params] = useSearchParams();
  return params.get(HIGHLIGHT_PARAM);
}

/**
 * Bring the highlighted record into view and flash it.
 * - items / keyOf / pageSize / setPage: the list as shown (after filters), so the right page is opened;
 * - reveal: called when the record is filtered out (clear the search and filters), then the list is checked again.
 * A list without pages passes only items and keyOf.
 */
export function useRecordHighlight<T>(opts: {
  items: T[];
  keyOf: (item: T) => string;
  pageSize?: number;
  setPage?: (page: number) => void;
  reveal?: () => void;
}) {
  const target = useHighlightTarget();
  const [params, setParams] = useSearchParams();
  const revealed = useRef<string | null>(null);
  const flashed = useRef<string | null>(null);
  const { items, keyOf, pageSize, setPage, reveal } = opts;

  // the same link clicked again later flashes again
  useEffect(() => {
    if (!target) flashed.current = revealed.current = null;
  }, [target]);

  // 1. open the page of the list that holds it
  const index = target ? items.findIndex(i => keyOf(i) === target) : -1;
  useEffect(() => {
    if (!target || flashed.current === target) return;
    if (index < 0) {
      if (reveal && revealed.current !== target) {
        revealed.current = target;
        reveal();
      }
      return;
    }
    if (setPage && pageSize) setPage(Math.floor(index / pageSize) + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, index, pageSize]);

  // 2. once it is drawn: scroll to it, flash it, and drop the parameter so a reload doesn't flash again
  useEffect(() => {
    if (!target || index < 0 || flashed.current === target) return;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const find = () => {
      const el = document.querySelector<HTMLElement>(`[data-record-key="${CSS.escape(target)}"]`);
      if (!el) {
        if (tries++ < 40) timer = setTimeout(find, 75);
        return;
      }
      flashed.current = target;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.remove('record-flash');
      void el.offsetWidth; // restart the animation if it was already running
      el.classList.add('record-flash');
      setTimeout(() => el.classList.remove('record-flash'), FLASH_MS);
      const next = new URLSearchParams(params);
      next.delete(HIGHLIGHT_PARAM);
      setParams(next, { replace: true });
    };
    timer = setTimeout(find, 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, index]);
}
