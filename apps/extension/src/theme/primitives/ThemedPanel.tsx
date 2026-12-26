/**
 * ThemedPanel — larger sibling of ThemedCard.
 *
 * Same API as ThemedCard but with bigger default padding, intended for a
 * section that genuinely needs one enclosing surface. Prefer spacing,
 * headings, and dividers for the content inside it instead of nesting more
 * cards by default.
 *
 * Use ThemedPanel for sections that own multiple related rows. Let inner rows
 * share the panel edge and use separators.
 */

import { forwardRef } from "react";
import { ThemedCard, type ThemedCardProps } from "./ThemedCard";

export type ThemedPanelProps = ThemedCardProps;

export const ThemedPanel = forwardRef<HTMLDivElement, ThemedPanelProps>(
  function ThemedPanel(props, ref) {
    return <ThemedCard ref={ref} p={4} {...props} />;
  },
);
