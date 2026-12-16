import { Box, Portal, type BoxProps } from "@chakra-ui/react";
import { useCallback, useEffect, type ReactNode } from "react";

interface FullScreenPickerLayerProps extends BoxProps {
  children: ReactNode;
}

/**
 * Portals a nested picker above the current app screen and makes the covered
 * application tree inert while the picker is active.
 */
export function FullScreenPickerLayer({
  children,
  ...rest
}: FullScreenPickerLayerProps) {
  const focusLayer = useCallback((layer: HTMLDivElement | null) => {
    layer?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const appRoot =
      document.getElementById("root") ??
      document.getElementById("preview-root");
    if (!appRoot) return;

    const wasInert = appRoot.hasAttribute("inert");
    appRoot.setAttribute("inert", "");

    return () => {
      if (!wasInert) appRoot.removeAttribute("inert");
    };
  }, []);

  return (
    <Portal>
      <Box
        ref={focusLayer}
        tabIndex={-1}
        position="fixed"
        inset={0}
        zIndex="modal"
        bg="surface.base"
        {...rest}
      >
        {children}
      </Box>
    </Portal>
  );
}
