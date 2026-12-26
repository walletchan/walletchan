"use client";

import {
  Box,
  Button,
  Container,
  Flex,
  HStack,
  Image,
  Link,
  Text,
  VStack,
} from "@chakra-ui/react";
import { ChevronRight, ExternalLink, Github } from "lucide-react";
import {
  CHROME_STORE_URL,
  FIREFOX_STORE_URL,
  GITHUB_URL,
  TWITTER_URL,
} from "../constants";
import { XIcon } from "../components/ui/TweetCard";
import { palette } from "./design";
import { trackStoreClick } from "./storeClickAnalytics";
import { useInstallTarget } from "./useInstallTarget";

export function FinalCta() {
  const installTarget = useInstallTarget();

  return (
    <>
      <Box
        as="section"
        id="open-source"
        minH={{ md: "560px" }}
        py={{ base: 24, md: 32 }}
        borderTop="1px solid rgba(255,255,255,0.12)"
        scrollMarginTop="96px"
        display="flex"
        alignItems="center"
      >
        <Container maxW="5xl">
          <VStack spacing={0} textAlign="center">
            <Image
              src="/images/walletchan-icon-nobg.png"
              alt="WalletChan mascot"
              boxSize={{ base: "88px", md: "120px" }}
              objectFit="contain"
              mb={{ base: 5, md: 7 }}
            />
            <Text
              color={palette.white}
              fontSize={{ base: "40px", md: "68px" }}
              fontWeight="700"
              letterSpacing="0"
              lineHeight="1.02"
            >
              Install and get started now!
            </Text>
            <HStack mt={8} spacing={3} justify="center" flexWrap="wrap">
              <Button
                as="a"
                href={CHROME_STORE_URL}
                target="_blank"
                onClick={() =>
                  trackStoreClick({
                    href: CHROME_STORE_URL,
                    placement: "homepage_final_cta",
                    browser: installTarget.browser,
                  })
                }
                h="50px"
                px={7}
                borderRadius="10px"
                bg={palette.yellow}
                color={palette.ink}
                textTransform="none"
                letterSpacing="0"
                fontWeight="700"
                leftIcon={
                  <Image
                    src="/images/browsers/chrome.svg"
                    alt=""
                    boxSize="22px"
                  />
                }
                rightIcon={<ChevronRight size={18} />}
                _hover={{ bg: palette.amberSoft }}
              >
                Add to Chrome
              </Button>
              <Button
                as="a"
                href={FIREFOX_STORE_URL}
                target="_blank"
                h="50px"
                px={7}
                borderRadius="10px"
                bg={palette.ink2}
                color={palette.white}
                border="1px solid rgba(255,255,255,0.12)"
                textTransform="none"
                letterSpacing="0"
                fontWeight="600"
                leftIcon={
                  <Image
                    src="/images/browsers/firefox.svg"
                    alt=""
                    boxSize="22px"
                  />
                }
                _hover={{ bg: palette.ink3 }}
              >
                Add to Firefox
              </Button>
              <Button
                as="a"
                href={GITHUB_URL}
                target="_blank"
                h="50px"
                px={7}
                borderRadius="10px"
                bg="transparent"
                color={palette.white}
                border="1px solid rgba(255,255,255,0.12)"
                textTransform="none"
                letterSpacing="0"
                fontWeight="600"
                leftIcon={<Github size={22} />}
                _hover={{ bg: palette.ink2 }}
              >
                View GitHub
              </Button>
            </HStack>
          </VStack>
        </Container>
      </Box>
      <Box
        as="footer"
        py={6}
        borderTop="1px solid rgba(255,255,255,0.12)"
      >
        <Container maxW="7xl">
          <Flex
            direction={{ base: "column", md: "row" }}
            align={{ base: "flex-start", md: "flex-end" }}
            justify="space-between"
            gap={4}
            mb={6}
          >
            <Flex
              as="nav"
              aria-label="Developer packages"
              direction="column"
              align="flex-start"
              gap={2}
            >
              <Text color={palette.faint} fontSize="13px" fontWeight="500">
                Developer tools
              </Text>
              <HStack spacing={{ base: 5, sm: 8 }} flexWrap="wrap" justify="flex-start">
                {[
                  {
                    label: "@walletchan/rpc",
                    href: "https://www.npmjs.com/package/@walletchan/rpc",
                  },
                  {
                    label: "@walletchan/mcp",
                    href: "https://www.npmjs.com/package/@walletchan/mcp",
                  },
                ].map(({ label, href }) => (
                  <Link
                    key={href}
                    href={href}
                    target="_blank"
                    rel="noreferrer"
                    display="inline-flex"
                    alignItems="center"
                    gap={2}
                    minH="32px"
                    color={palette.muted}
                    fontFamily="mono"
                    fontSize="13px"
                    fontWeight="500"
                    transition="color 150ms ease"
                    _hover={{ color: palette.white, textDecoration: "none" }}
                    _focusVisible={{ outline: `2px solid ${palette.cyan}`, outlineOffset: "4px" }}
                  >
                    {label}
                    <ExternalLink size={14} aria-hidden="true" />
                  </Link>
                ))}
              </HStack>
            </Flex>
            <HStack spacing={5} minH="32px">
              <Link
                href={TWITTER_URL}
                target="_blank"
                rel="noreferrer"
                display="inline-flex"
                alignItems="center"
                gap={2}
                color={palette.muted}
                fontSize="14px"
                fontWeight="700"
                _hover={{ color: palette.white, textDecoration: "none" }}
              >
                <XIcon size={15} />
                @WalletChan_
              </Link>
              <Link
                href="/discord"
                target="_blank"
                rel="noreferrer"
                display="inline-flex"
                alignItems="center"
                gap={2}
                color={palette.muted}
                fontSize="14px"
                fontWeight="700"
                _hover={{ color: palette.white, textDecoration: "none" }}
              >
                <Image
                  src="/icons/discord-symbol-white.svg"
                  alt=""
                  w="18px"
                  h="14px"
                  opacity={0.72}
                />
                Discord
              </Link>
            </HStack>
          </Flex>
          <Text color={palette.muted} fontSize="13px">
            © {new Date().getFullYear()} WalletChan
          </Text>
        </Container>
      </Box>
    </>
  );
}
