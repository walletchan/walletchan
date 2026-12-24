import { useState } from "react";
import { Spacer, Spinner, Switch } from "@chakra-ui/react";
import {
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import { playInteractionSound } from "@/sounds/soundManager";
import { useSoundsEnabled } from "@/sounds/useSoundsEnabled";

export default function SoundsSettings() {
  const { enabled, setEnabled } = useSoundsEnabled();
  const [pending, setPending] = useState(false);

  const toggle = async () => {
    if (enabled === null || pending) return;
    const nextEnabled = !enabled;
    setPending(true);
    try {
      await setEnabled(nextEnabled);
      if (nextEnabled) {
        await playInteractionSound("unlockSuccess");
      }
    } finally {
      setPending(false);
    }
  };

  return (
    <ListSurface aria-label="Sound preference">
      <ListItem>
        <ListItemContent>
          <ListItemTitle>Interaction sounds</ListItemTitle>
          <ListItemDescription>
            Subtle cues for key interactions.
          </ListItemDescription>
        </ListItemContent>
        <Spacer />
        {enabled === null ? (
          <Spinner size="sm" />
        ) : (
          <Switch
            aria-label="Interaction sounds"
            isChecked={enabled}
            onChange={() => void toggle()}
            isDisabled={pending}
          />
        )}
      </ListItem>
    </ListSurface>
  );
}
