import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { Box, Portal } from "@chakra-ui/react";

export function useCursorTooltip<T>(items: T[], enabled = true) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const popup = useRef<HTMLDivElement | null>(null);
  const cursor = useRef({ x: 0, y: 0 });
  const item = active === null ? undefined : items[active];

  // Move the overlay directly so pointer movement never re-renders the wallet list.
  function move(x: number, y: number) {
    cursor.current = { x, y };
    const el = popup.current;
    if (!el) return;
    const place = (at: number, size: number, viewport: number) => {
      const limit = viewport - size - 8;
      return Math.max(8, Math.min(limit, at + 16 <= limit ? at + 16 : at - size - 16));
    };
    el.style.transform = `translate3d(${place(x, el.offsetWidth, window.innerWidth)}px,${place(y, el.offsetHeight, window.innerHeight)}px,0)`;
  }

  useEffect(() => {
    if (!item) return;
    const close = () => setActive(null);
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", escape);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [item]);

  function bind(index: number, skipTab = false) {
    if (!enabled) return {};
    return {
      tabIndex: skipTab ? undefined : 0,
      "aria-describedby": active === index ? id : undefined,
      onPointerEnter: (e: PointerEvent) => {
        move(e.clientX, e.clientY);
        setActive(index);
      },
      onPointerMove: (e: PointerEvent) => move(e.clientX, e.clientY),
      onPointerLeave: () => setActive(null),
      onFocus: (e: FocusEvent) => {
        const rect = e.currentTarget.getBoundingClientRect();
        move(rect.left + rect.width / 2, rect.top + rect.height / 2);
        setActive(index);
      },
      onBlur: () => setActive(null),
    };
  }

  function renderTooltip(content: ReactNode, width = 310) {
    if (!item) return null;
    return (
      <Portal>
        <Box
          ref={(node) => {
            popup.current = node;
            if (node) move(cursor.current.x, cursor.current.y);
          }}
          id={id}
          role="tooltip"
          position="fixed"
          top={0}
          left={0}
          pointerEvents="none"
          zIndex="tooltip"
          w={`min(${width}px, calc(100vw - 16px))`}
          bg="surface.raised"
          color="fg.primary"
          borderWidth="1px"
          borderColor="border.default"
          borderRadius="xl"
          boxShadow="xl"
        >
          {content}
        </Box>
      </Portal>
    );
  }
  return { item, bind, renderTooltip, dismiss: () => setActive(null) };
}
