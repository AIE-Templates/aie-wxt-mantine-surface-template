/**
 * @module hooks/useExtStorage
 *
 * Reactive React binding for a WXT storage item. Read/write an
 * extension-storage value from any surface and have EVERY surface (popup,
 * sidepanel, options, in-page shadow UI) re-render live when it changes,
 * because `browser.storage.onChanged` fires across every extension context.
 *
 *   const note = storage.defineItem<string>('local:my:note', { fallback: '' });
 *   const [value, setValue] = useExtStorage(note);
 *
 * Why a custom store and not useState + useEffect: WXT's `getValue` is async
 * while `useSyncExternalStore` needs a SYNCHRONOUS snapshot. We bridge the gap
 * with a per-item snapshot cache — seeded by the first async read, kept fresh
 * by `watch`, and shared across all components observing the same item (so N
 * consumers trigger one read, not N). Until the first read resolves, the
 * snapshot is the item's `fallback`, or the `initial` value a caller already
 * read (e.g. hydrated before first paint).
 *
 * Writes are optimistic: `setValue` updates the snapshot synchronously, so a
 * controlled input re-renders with what was typed and keeps its caret. A watch
 * event only signals a change: it can be the echo of an earlier local write and
 * may arrive after a later one has settled, so the store reads the committed
 * value instead of trusting the event. While this context has writes in flight
 * events are ignored; one read follows once the last write settles.
 */

import { useCallback, useState, useSyncExternalStore } from 'react';

/**
 * Minimal shape of a WXT `storage.defineItem(...)` result that we depend on.
 *
 * `fallback` MUST be a stable reference (a primitive, or a module-level
 * constant for object/array values). It is the synchronous snapshot returned
 * before the first async read resolves; a fresh reference on every access would
 * trip `useSyncExternalStore`'s "getSnapshot should be cached" guard and risk a
 * re-render loop. WXT's `defineItem` fixes `fallback` at definition, so a real
 * storage item always satisfies this.
 */
export interface ReactiveStorageItem<T> {
  getValue: () => Promise<T>;
  setValue: (value: T) => Promise<void>;
  watch: (callback: () => void) => () => void;
  fallback: T;
}

interface SnapshotStore<T> {
  value: T;
  subscribe: (listener: () => void) => () => void;
  /** Seed the snapshot; ignored once anything is subscribed or being written. */
  seed: (value: T) => void;
  write: (value: T) => void;
}

const stores = new WeakMap<object, SnapshotStore<unknown>>();

function getStore<T>(item: ReactiveStorageItem<T>): SnapshotStore<T> {
  const existing = stores.get(item);
  if (existing) return existing as SnapshotStore<T>;
  const listeners = new Set<() => void>();
  let revision = 0;
  let pendingWrites = 0;
  let unwatch: (() => void) | undefined;
  const publish = (value: T) => {
    if (Object.is(store.value, value)) return;
    store.value = value;
    for (const listener of [...listeners]) listener();
  };
  const read = () => {
    const readRevision = ++revision;
    void item
      .getValue()
      .then((value) => {
        if (revision === readRevision && pendingWrites === 0) publish(value);
      })
      .catch((error) => {
        if (revision === readRevision) console.warn('[useExtStorage] failed to read value', error);
      });
  };
  const store: SnapshotStore<T> = {
    value: item.fallback,
    subscribe(listener) {
      listeners.add(listener);
      if (listeners.size === 1) {
        // Subscribe before reading; one watcher/read per item, shared by all
        // consumers. A newer read or final unsubscribe invalidates the read.
        unwatch = item.watch(() => {
          if (pendingWrites === 0) read();
        });
        read();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          revision++;
          unwatch?.();
          unwatch = undefined;
        }
      };
    },
    seed(value) {
      if (listeners.size === 0 && pendingWrites === 0) store.value = value;
    },
    write(value) {
      pendingWrites++;
      revision++; // a pending read must not overwrite the local value
      publish(value);
      item
        .setValue(value)
        .catch((error) => {
          console.warn('[useExtStorage] failed to persist value', error);
        })
        .finally(() => {
          // Storage applies writes in order, so once the last one settles a
          // read returns this value or a newer one from another surface (and
          // corrects the optimistic value if the write failed).
          if (--pendingWrites === 0 && listeners.size > 0) read();
        });
    },
  };
  stores.set(item, store as SnapshotStore<unknown>);
  return store;
}

export function useExtStorage<T>(item: ReactiveStorageItem<T>, initial?: T): readonly [T, (value: T) => void] {
  const store = getStore(item);
  // Before the first snapshot is taken, and only on this component's first render.
  useState(() => {
    if (initial !== undefined) store.seed(initial);
  });
  const getSnapshot = useCallback(() => store.value, [store]);
  const value = useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);

  const setValue = useCallback((next: T) => store.write(next), [store]);

  return [value, setValue] as const;
}
