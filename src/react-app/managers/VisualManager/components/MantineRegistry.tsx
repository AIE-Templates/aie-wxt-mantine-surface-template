/**
 * @module VisualManager/components/MantineRegistry
 *
 * Assembles the full Mantine provider stack. This is THE single place where
 * the SurfaceEnv is translated into Mantine wiring — shadow surfaces and
 * document surfaces differ only here:
 *
 * - cssVariablesSelector / getRootElement → theme root inside the shadow
 * - Portal defaultProps target            → floating layers stay in-shadow
 * - theme.scale                            → rem compensation
 * - forceColorScheme                       → colorSchemeStrategy
 *
 * Internal component; application code renders ManagersRegistry instead.
 */

import { useLayoutEffect, useMemo, type PropsWithChildren } from 'react';
import {
  createTheme,
  DirectionContext,
  MantineProvider,
  mergeThemeOverrides,
  Modal,
  type ActionBar,
  type Affix,
  type Combobox,
  type Drawer,
  type FloatingWindow,
  type HoverCard,
  type MantineColorSchemeManager,
  type MantineThemeOverride,
  type Menu,
  type Popover,
  type Tooltip,
  type Tour,
} from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { useSurface } from '@/surface/context';
import type { SurfaceColorScheme } from '@/surface/defs';
import { appTheme } from '@/react-app/theme';
import { SURFACE_ROOT_CLASS, Z_INDEX } from '@/constants';
import type { VisualDirection } from '../defs';
import type { PrimaryPalette } from '../primaryColor';

// The extension owns persistence. Mantine's default manager uses the host's localStorage.
const noopColorSchemeManager: MantineColorSchemeManager = {
  get: (fallback) => fallback,
  set: () => {},
  clear: () => {},
  subscribe: () => {},
  unsubscribe: () => {},
};

export interface MantineRegistryProps extends PropsWithChildren {
  colorScheme: SurfaceColorScheme;
  direction: VisualDirection;
  palette: PrimaryPalette['theme'];
  onDirectionChange: (direction: VisualDirection) => void;
}

export default function MantineRegistry({
  colorScheme,
  direction,
  palette,
  onDirectionChange,
  children,
}: MantineRegistryProps) {
  const env = useSurface();
  const isShadow = env.kind === 'shadow';

  const theme = useMemo(() => {
    const overrides: MantineThemeOverride = {
      scale: env.scale,
      ...palette,
      components: {
        ...(isShadow
          ? {
              // lockScroll mutates the HOST page (react-remove-scroll sets
              // overflow:hidden + rewrites body padding + data attributes on
              // document.body) — never acceptable from an injected surface.
              // `centered` comes from appTheme; mergeThemeOverrides deep-merges defaultProps.
              Modal: Modal.extend({ defaultProps: { zIndex: Z_INDEX.modal, lockScroll: false } }),
              ModalRoot: Modal.Root.extend({ defaultProps: { zIndex: Z_INDEX.modal, lockScroll: false } }),
              // Type-only references keep unused floating components out of content scripts.
              Drawer: { defaultProps: { zIndex: Z_INDEX.modal, lockScroll: false } } satisfies Parameters<
                typeof Drawer.extend
              >[0],
              DrawerRoot: { defaultProps: { zIndex: Z_INDEX.modal, lockScroll: false } } satisfies Parameters<
                typeof Drawer.Root.extend
              >[0],
              Affix: { defaultProps: { zIndex: Z_INDEX.modal } } satisfies Parameters<typeof Affix.extend>[0],
              // ActionBar passes its own zIndex to Affix, overriding the Affix default.
              ActionBar: { defaultProps: { zIndex: Z_INDEX.modal } } satisfies Parameters<typeof ActionBar.extend>[0],
              // Tour's global arrow shortcuts and scrollIntoView would affect the host page.
              Tour: {
                defaultProps: { zIndex: Z_INDEX.modal, withKeyboardNavigation: false, withScrollIntoView: false },
              } satisfies Parameters<typeof Tour.extend>[0],
              TourRoot: {
                defaultProps: { zIndex: Z_INDEX.modal, withKeyboardNavigation: false },
              } satisfies Parameters<typeof Tour.Root.extend>[0],
              FloatingWindow: { defaultProps: { zIndex: Z_INDEX.popover } } satisfies Parameters<
                typeof FloatingWindow.extend
              >[0],
              // Floating overlays portal to the surface root as SIBLINGS of
              // the main UI — Mantine's default z-index (300) would leave
              // them buried under the panel that opened them. The 'fixed'
              // strategy makes coordinates viewport-based, immune to the
              // shadow-internal offsetParent chain and host page scrolling.
              // This must cover the WHOLE @mantine/core floating family — any
              // uncovered member's dropdown gets buried under the panel.
              Popover: {
                defaultProps: { zIndex: Z_INDEX.popover, floatingStrategy: 'fixed' },
              } satisfies Parameters<typeof Popover.extend>[0],
              Tooltip: {
                defaultProps: { zIndex: Z_INDEX.popover, floatingStrategy: 'fixed' },
              } satisfies Parameters<typeof Tooltip.extend>[0],
              // Cursor-following tooltip variant: accepts zIndex but NOT
              // floatingStrategy (its position is hook-computed, not Floating-UI).
              TooltipFloating: {
                defaultProps: { zIndex: Z_INDEX.popover },
              } satisfies Parameters<typeof Tooltip.Floating.extend>[0],
              Menu: {
                defaultProps: { zIndex: Z_INDEX.popover, floatingStrategy: 'fixed' },
              } satisfies Parameters<typeof Menu.extend>[0],
              HoverCard: {
                defaultProps: { zIndex: Z_INDEX.popover, floatingStrategy: 'fixed' },
              } satisfies Parameters<typeof HoverCard.extend>[0],
              // Extending Combobox covers Select/MultiSelect/Autocomplete/
              // TagsInput too: they render an inner <Combobox> via useProps,
              // and don't pass explicit zIndex/floatingStrategy, so these
              // theme defaults flow through.
              Combobox: {
                defaultProps: { zIndex: Z_INDEX.popover, floatingStrategy: 'fixed' },
              } satisfies Parameters<typeof Combobox.extend>[0],
            }
          : {}),
      },
    };
    const merged = mergeThemeOverrides(appTheme, createTheme(overrides));
    if (isShadow) {
      // Assign DOM nodes after deep-merging: Mantine's generic merge would
      // clone the element into a plain object if appTheme also set a target.
      const portal = merged.components?.Portal;
      merged.components = {
        ...merged.components,
        Portal: { ...portal, defaultProps: { ...portal?.defaultProps, target: env.portalTarget } },
      };
    }
    return merged;
  }, [env.portalTarget, env.scale, isShadow, palette]);

  // Mantine applies forceColorScheme updates in a passive effect. Match the
  // satellite roots during the commit so their CSS switches in the same paint.
  useLayoutEffect(() => {
    env.rootElement.setAttribute('data-mantine-color-scheme', colorScheme);
  }, [env.rootElement, colorScheme]);

  // Mantine's DirectionProvider writes document.documentElement. Scope both
  // CSS direction and the context to this surface instead, including portals.
  useLayoutEffect(() => {
    const root = env.rootElement;
    const previous = root.getAttribute('dir');
    root.setAttribute('dir', direction);
    return () => {
      if (previous === null) root.removeAttribute('dir');
      else root.setAttribute('dir', previous);
    };
  }, [env.rootElement, direction]);
  const directionContext = useMemo(
    () => ({
      dir: direction,
      setDirection: onDirectionChange,
      toggleDirection: () => onDirectionChange(direction === 'ltr' ? 'rtl' : 'ltr'),
    }),
    [direction, onDirectionChange]
  );

  return (
    <DirectionContext.Provider value={directionContext}>
      <MantineProvider
        theme={theme}
        defaultColorScheme={colorScheme}
        forceColorScheme={colorScheme}
        colorSchemeManager={noopColorSchemeManager}
        cssVariablesSelector={isShadow ? `.${SURFACE_ROOT_CLASS}` : ':root'}
        getRootElement={() => env.rootElement}
      >
        {/* Mantine's drag handler clears body.style.userSelect even after a simple click. */}
        <Notifications
          autoClose={5000}
          position="top-right"
          allowDragDismiss={isShadow ? false : undefined}
          zIndex={isShadow ? Z_INDEX.notification : undefined}
        />
        {/* ModalsProvider passes its own zIndex to Modal, overriding the theme default. */}
        <ModalsProvider modalProps={isShadow ? { zIndex: Z_INDEX.modal } : undefined}>{children}</ModalsProvider>
      </MantineProvider>
    </DirectionContext.Provider>
  );
}
