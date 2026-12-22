/**
 * @module VisualManager/registry
 *
 * Orchestrator of the visual subsystem: binds the visual preferences to their
 * WXT storage items (useExtStorage persists them and keeps every surface in
 * sync) and derives the Mantine theme inputs from them.
 */

import { useCallback, useMemo, type PropsWithChildren } from 'react';
import { useSurface } from '@/surface/context';
import { getSystemColorScheme, useSurfaceColorScheme } from '@/surface/use-color-scheme';
import { useExtStorage } from '@/react-app/hooks/useExtStorage';
import MantineRegistry from './components/MantineRegistry';
import VisualContextProvider from './context';
import type { VisualPrimaryColor } from './defs';
import type { VisualPersistentState } from './persistent-util';
import { paletteFor, resolvePrimaryColor } from './primaryColor';
import { visualColorSchemeStorage, visualDirectionStorage, visualPrimaryColorStorage } from './storages';

export interface VisualManagerRegistryProps extends PropsWithChildren {
  persistentState: VisualPersistentState;
}

const VisualManagerRegistry = ({ persistentState, children }: VisualManagerRegistryProps) => {
  // Seeded with the hydrated values, then live: a change made in any surface
  // (popup, sidepanel, in-page UI) reaches this one through the storage item.
  const [colorScheme, setColorScheme] = useExtStorage(visualColorSchemeStorage, persistentState.colorScheme);
  const [direction, setDirection] = useExtStorage(visualDirectionStorage, persistentState.direction);
  const [primaryColor, savePrimaryColor] = useExtStorage(visualPrimaryColorStorage, persistentState.primaryColor);
  const env = useSurface();
  const activeColorScheme = useSurfaceColorScheme(colorScheme, env.colorSchemeStrategy);
  const palette = useMemo(() => resolvePrimaryColor(primaryColor), [primaryColor]);

  const toggleColorScheme = useCallback(() => {
    const saved = colorScheme === 'auto' ? getSystemColorScheme() : colorScheme;
    setColorScheme(saved === 'dark' ? 'light' : 'dark');
  }, [colorScheme, setColorScheme]);

  const toggleDirection = useCallback(
    () => setDirection(direction === 'ltr' ? 'rtl' : 'ltr'),
    [direction, setDirection]
  );

  const setPrimaryColor = useCallback(
    (next: VisualPrimaryColor) => {
      // E.g. a HEX value that is still being typed: keep the current choice.
      if (paletteFor(next)) savePrimaryColor(next);
      else console.warn('[VisualManager] ignoring invalid primaryColor', next);
    },
    [savePrimaryColor]
  );

  return (
    <MantineRegistry
      colorScheme={activeColorScheme}
      direction={direction}
      palette={palette.theme}
      onDirectionChange={setDirection}
    >
      <VisualContextProvider
        colorScheme={colorScheme}
        activeColorScheme={activeColorScheme}
        direction={direction}
        primaryColor={palette.preference}
        setColorScheme={setColorScheme}
        toggleColorScheme={toggleColorScheme}
        setDirection={setDirection}
        toggleDirection={toggleDirection}
        setPrimaryColor={setPrimaryColor}
      >
        {children}
      </VisualContextProvider>
    </MantineRegistry>
  );
};

export default VisualManagerRegistry;
