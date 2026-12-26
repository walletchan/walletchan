"use client";

import { TelegramIcon } from "./TelegramIcon";
import {
  Box,
  Container,
  Flex,
  HStack,
  Link,
  Button,
  IconButton,
  Drawer,
  DrawerBody,
  DrawerHeader,
  DrawerOverlay,
  DrawerContent,
  DrawerCloseButton,
  VStack,
  useDisclosure,
  Image,
} from "@chakra-ui/react";
import { keyframes } from "@emotion/react";
import { Menu } from "lucide-react";
import { LogoShapes } from "./ui/GeometricShape";
import { TELEGRAM_URL } from "../constants";
import { useVaultData } from "../contexts/VaultDataContext";
import { useSiteNav } from "../lib/useSiteNav";

const revolveBorder = keyframes`
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
`;

const navLinks = [
  { label: "Token", href: "#token" },
  { label: "OS", href: "/os" },
  { label: "Stake", href: "/stake" },
  { label: "Bridge", href: "/bridge" },
  { label: "Install", href: "#install" },
  { label: "Roadmap", href: "/roadmap" },
];

export function Navigation() {
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { vaultData } = useVaultData();
  const { href: resolveHref, homeHref, isOnPage } = useSiteNav();

  const isOnOs = isOnPage("/os");

  const renderLinks = (mobile: boolean) =>
    navLinks.map((link) =>
      link.label === "OS" ? (
        <Box
          key={link.label}
          position="relative"
          p="2px"
          overflow="hidden"
          borderRadius="4px"
        >
          {/* Revolving conic gradient border (static on /os) */}
          <Box
            position="absolute"
            inset={isOnOs ? "0" : "-50%"}
            bg={
              isOnOs
                ? "bauhaus.yellow"
                : "conic-gradient(from 0deg, #F0C020, #FFE066, #F5A800, #F0C020)"
            }
            animation={
              isOnOs
                ? undefined
                : `${revolveBorder} 2s linear infinite`
            }
          />
          <Link
            href={resolveHref(link.href)}
            fontWeight="bold"
            textTransform="uppercase"
            letterSpacing="wider"
            fontSize={mobile ? "2xl" : "sm"}
            color={mobile ? "white" : undefined}
            onClick={mobile ? onClose : undefined}
            position="relative"
            display="block"
            bg={mobile ? "bauhaus.black" : "bauhaus.background"}
            px={3}
            py={1}
            borderRadius="2px"
            _hover={{ color: mobile ? "bauhaus.yellow" : "bauhaus.red" }}
          >
            {link.label}
          </Link>
        </Box>
      ) : link.label === "Stake" ? (
        <Box key={link.label} position="relative">
          {vaultData && vaultData.totalApy > 0 && (
            <Box
              position="absolute"
              bottom={mobile ? undefined : "100%"}
              top={mobile ? "-12px" : undefined}
              left={mobile ? "0" : "50%"}
              mb={mobile ? undefined : "-2px"}
              bg="bauhaus.yellow"
              border="1.5px solid"
              borderColor="bauhaus.black"
              px={1.5}
              py={0}
              lineHeight="1.3"
              whiteSpace="nowrap"
            >
              <Box
                fontSize="8px"
                fontWeight="900"
                color="bauhaus.black"
                letterSpacing="wide"
              >
                {vaultData.totalApy.toFixed(1)}% APY
              </Box>
            </Box>
          )}
          <Link
            href={resolveHref(link.href)}
            fontWeight="bold"
            textTransform="uppercase"
            letterSpacing="wider"
            fontSize={mobile ? "2xl" : "sm"}
            color={mobile ? "white" : undefined}
            onClick={mobile ? onClose : undefined}
            _hover={{ color: mobile ? "bauhaus.yellow" : "bauhaus.red" }}
          >
            {link.label}
          </Link>
        </Box>
      ) : (
        <Link
          key={link.label}
          href={resolveHref(link.href)}
          fontWeight="bold"
          textTransform="uppercase"
          letterSpacing="wider"
          fontSize={mobile ? "2xl" : "sm"}
          color={mobile ? "white" : undefined}
          onClick={mobile ? onClose : undefined}
          _hover={{ color: mobile ? "bauhaus.yellow" : "bauhaus.red" }}
        >
          {link.label}
        </Link>
      )
    );

  return (
    <Box
      as="nav"
      bg="bauhaus.background"
      borderBottom="4px solid"
      borderColor="bauhaus.black"
    >
      <Container maxW="7xl" py={4}>
        <Flex justify="space-between" align="center">
          {/* Logo */}
          <Link href={homeHref} _hover={{ textDecoration: "none" }}>
            <HStack spacing={3}>
              <Image
                src="/images/walletchan-icon-nobg.png"
                alt="WalletChan"
                w="40px"
                h="40px"
              />
              <Box
                fontWeight="black"
                fontSize="xl"
                textTransform="uppercase"
                letterSpacing="tight"
              >
                WALLETCHAN
              </Box>
            </HStack>
          </Link>

          {/* Desktop Navigation */}
          <HStack spacing={8} display={{ base: "none", md: "flex" }}>
            {renderLinks(false)}
          </HStack>

          {/* CTA Button */}
          <HStack spacing={4}>
            <Button
              variant="primary"
              size="md"
              as="a"
              href={resolveHref("#install")}
              display={{ base: "none", md: "flex" }}
            >
              Install
            </Button>
            <IconButton
              as="a"
              href={TELEGRAM_URL}
              target="_blank"
              aria-label="Telegram"
              icon={<TelegramIcon size={18} />}
              variant="secondary"
              size="sm"
              minW="36px"
              h="36px"
              display={{ base: "none", md: "flex" }}
            />

            {/* Mobile Menu Button */}
            <IconButton
              aria-label="Open menu"
              icon={<Menu size={24} />}
              variant="ghost"
              display={{ base: "flex", md: "none" }}
              onClick={onOpen}
            />
          </HStack>
        </Flex>
      </Container>

      {/* Mobile Drawer */}
      <Drawer isOpen={isOpen} placement="right" onClose={onClose} size="full">
        <DrawerOverlay />
        <DrawerContent bg="bauhaus.black">
          <DrawerCloseButton color="white" size="lg" />
          <DrawerHeader>
            <HStack spacing={2}>
              <LogoShapes size="12px" />
              <Box
                color="white"
                fontWeight="black"
                textTransform="uppercase"
                ml={2}
              >
                WALLETCHAN
              </Box>
            </HStack>
          </DrawerHeader>
          <DrawerBody>
            <VStack spacing={8} align="flex-start" mt={8}>
              {renderLinks(true)}
            </VStack>
          </DrawerBody>
        </DrawerContent>
      </Drawer>
    </Box>
  );
}
