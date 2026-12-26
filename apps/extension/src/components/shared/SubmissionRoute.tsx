import { LockIcon, UnlockIcon } from "@chakra-ui/icons";
import { Badge, Text } from "@chakra-ui/react";
import { rescueRelayLabel, type RescueRelay } from "@/chrome/rescue/capabilities";

export function SubmissionRoute({ relay, label = rescueRelayLabel(relay) }: { relay: RescueRelay; label?: string }) {
  const isPublic = relay === "public";
  const Icon = isPublic ? UnlockIcon : LockIcon;
  return (
    <Badge
      variant={isPublic ? "subtle" : "success"}
      {...(isPublic && {
        bg: "surface.sunken", color: "fg.secondary", borderWidth: "1px", borderColor: "border.default",
      })}
      maxW="100%"
      display="inline-flex"
      alignItems="center"
      gap={1}
      flexShrink={0}
      rounded="full"
      px={2}
      sx={{ "@media (max-width: 339px)": { px: 1, gap: 0.5 } }}
      py={0.5}
      textTransform="none"
    >
      <Icon aria-hidden boxSize={3} flexShrink={0} />
      <Text as="span" isTruncated>{label}</Text>
    </Badge>
  );
}
