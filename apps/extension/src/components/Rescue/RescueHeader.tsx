import type { RefObject } from "react";
import { ArrowBackIcon, RepeatIcon } from "@chakra-ui/icons";
import { Box, Button, HStack, Heading, IconButton, Image } from "@chakra-ui/react";
import BrandWordmark from "../BrandWordmark";
import { RescueRpcSettings } from "./RescueRpcSettings";

const titles = ["Rescue funds", "Choose your accounts", "Choose assets", "Review rescue", "Rescue status"];

export function RescueHeader({ step, importing, busy, title, back, onHome, networks, refreshing, onRefresh }: {
  refreshing: boolean;
  onRefresh: () => void;
  step: number;
  importing: boolean;
  busy: boolean;
  title: RefObject<HTMLHeadingElement>;
  back: () => void;
  onHome: () => void;
  networks: number[];
}) {
  const backArrow = (
    <IconButton
      aria-label="Go back"
      icon={<ArrowBackIcon boxSize={5} />}
      variant="ghost"
      boxSize="44px"
      flexShrink={0}
      ml={-3}
      isDisabled={busy}
      onClick={back}
    />
  );
  return (
    <>
      <HStack as="header" justify="space-between" minH="40px">
        <HStack>
          {step === 0 && backArrow}
          <Button
            aria-label="WalletChan home"
            variant="ghost"
            px={2}
            ml={-2}
            gap={2}
            isDisabled={busy}
            onClick={onHome}
          >
            {step > 0 && <Image src="/walletchan-icon.png" alt="" boxSize="32px" />}
            <BrandWordmark />
          </Button>
        </HStack>
        {step > 0 && step < 4 && (
          <HStack spacing={1.5} aria-label={"Step " + step + " of 3"} role="group">
            {[1, 2, 3].map((i) => (
              <Box
                key={i}
                w="24px"
                h="4px"
                rounded="full"
                bg={i <= step ? "accent.highlight" : "border.default"}
              />
            ))}
          </HStack>
        )}
      </HStack>
      {step > 0 && (
        <HStack justify="space-between" flexWrap="wrap">
          <HStack minW={0}>
            {backArrow}
            <Heading ref={title} tabIndex={-1} as="h1" fontSize={{ base: "xl", sm: "2xl" }} outline="none">
              {importing && step === 1 ? "Import private key" : titles[step]}
            </Heading>
            {step === 2 && (
              <IconButton
                aria-label="Refresh assets"
                title="Refresh assets"
                icon={<RepeatIcon boxSize={4} />}
                variant="ghost"
                color="fg.secondary"
                boxSize="44px"
                isDisabled={busy}
                isLoading={refreshing}
                onClick={onRefresh}
              />
            )}
          </HStack>
          {step === 2 && <RescueRpcSettings networks={networks} disabled={busy} />}
        </HStack>
      )}
    </>
  );
}
