import { Button, HStack, Image, Text } from "@chakra-ui/react";
import { AlertTriangle } from "lucide-react";

export function SwitchToBaseBanner({ onSwitch }: { onSwitch: () => void }) {
  return (
    <HStack
      justify="center"
      spacing={3}
      bg="bauhaus.red"
      border="3px solid"
      borderColor="bauhaus.black"
      px={4}
      py={3}
    >
      <AlertTriangle size={18} color="white" />
      <Text
        fontSize="sm"
        fontWeight="800"
        textTransform="uppercase"
        letterSpacing="wide"
        color="white"
      >
        Wrong Network
      </Text>
      <Button
        size="sm"
        bg="white"
        color="bauhaus.black"
        fontWeight="900"
        textTransform="uppercase"
        letterSpacing="wide"
        borderRadius={0}
        border="2px solid"
        borderColor="bauhaus.black"
        _hover={{ bg: "gray.100" }}
        onClick={onSwitch}
        leftIcon={
          <Image src="/images/base.svg" alt="Base" w="18px" h="18px" />
        }
      >
        Switch to Base
      </Button>
    </HStack>
  );
}
