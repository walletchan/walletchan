import { EditIcon } from "@chakra-ui/icons";
import { HStack, Text } from "@chakra-ui/react";

export function ActivityNote({ note }: { note?: string }) {
  if (!note) return null;
  return (
    <HStack gridColumn="1" minW={0} spacing={1} mt={0.5}>
      <EditIcon boxSize="12px" color="accent.secondary" flexShrink={0} />
      <Text fontSize="xs" color="fg.secondary" isTruncated minW={0}>{note}</Text>
    </HStack>
  );
}
