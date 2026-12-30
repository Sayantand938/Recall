import { useCallback, useRef } from 'react';

/** Serializes async mutations through a single queue (dev-dna trap #24):
 *  an undo can never overtake the write it inverts, because every mutation
 *  runs only after the previous one settles. Callers await the returned
 *  promise and surface failures themselves; the stored tail absorbs
 *  rejections only to keep the queue alive for later mutations. */
export function useMutationQueue(): (mutation: () => Promise<void>) => Promise<void> {
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  const enqueue = useCallback((mutation: () => Promise<void>) => {
    const result = queueRef.current.then(mutation, mutation);
    queueRef.current = result.catch(() => {});
    return result;
  }, []);

  return enqueue;
}
