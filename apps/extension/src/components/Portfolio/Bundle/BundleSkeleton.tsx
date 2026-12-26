import { BundleBody } from "./BundleBody";
import { Box, Flex, Grid, HStack, Skeleton, SkeletonCircle, usePrefersReducedMotion, VStack } from "@chakra-ui/react";
import { AppHeader, AppScreen, ListSurface, SkeletonRow } from "@/components/ui";
import { useTheme } from "@/theme";

type Stage = "bundles" | "tier" | "balances";

const labels = {
  bundles: "Loading bundles",
  tier: "Checking tier",
  balances: "Loading holdings",
};

// Each stage keeps the controls and data that have already resolved.
export function BundleSkeleton({ stage, hidden = false }: { stage: Stage; hidden?: boolean }) {
  const { themeId } = useTheme();
  const reduced = usePrefersReducedMotion();
  const colors = {
    startColor: themeId === "midnight" ? "surface.raisedHover" : "bg.muted",
    endColor: themeId === "midnight" ? "border.default" : "bg.emphasis",
  };
  const tone = { ...colors, animation: reduced ? "none" : undefined };

  return (
    <Box role="status" aria-label={labels[stage]} aria-busy="true">
      <VStack aria-hidden="true" align="stretch" spacing={4}>
        {stage === "bundles" && (
          <HStack>
            <HStack h="54px" flex={1} px={3} borderWidth="1px" borderColor="border.default" rounded="md">
              <Flex>
                {[0, 1, 2].map(i => (
                  <SkeletonCircle key={i} {...tone} ml={i ? "-10px" : 0} size="8"
                    border="2px solid" borderColor="surface.base" />
                ))}
              </Flex>
              <VStack align="start" spacing={1.5} flex={1}>
                <Skeleton {...tone} w="min(80%, 108px)" h="13px" />
                <Skeleton {...tone} w="min(60%, 76px)" h="10px" />
              </VStack>
              <Skeleton {...tone} boxSize="14px" />
            </HStack>
            <Skeleton {...tone} w="60px" h={10} rounded="md" />
          </HStack>
        )}
        {stage !== "balances" && (
          <Box px={1} pt={1} pb="6px">
            <Skeleton {...tone} w="112px" h="14px" />
            <HStack h="54px" spacing={3}>
              <Skeleton {...tone} w="164px" maxW="60%" h="30px" />
              <SkeletonCircle {...tone} size="4" />
              <SkeletonCircle {...tone} size="4" />
            </HStack>
            <Skeleton {...tone} w="146px" h="12px" mb={3} />
            <Skeleton {...tone} h="60px" rounded="md" />
          </Box>
        )}
        {!hidden && (
          <Box>
            <HStack h={10} px={1} spacing={3}>
              <Skeleton {...tone} w="138px" h="14px" mr="auto" />
              <SkeletonCircle {...tone} size="4" />
              <SkeletonCircle {...tone} size="4" />
            </HStack>
            <Grid h="clamp(184px, 40vw, 240px)" templateColumns="45fr 27fr 16fr 12fr"
              templateRows="1fr 1fr 1fr" gap="3px">
              <Skeleton {...tone} gridRow="span 3" rounded="md" />
              <Skeleton {...tone} gridRow="span 3" rounded="md" />
              <Skeleton {...tone} gridColumn="span 2" rounded="md" />
              <Skeleton {...tone} gridColumn="span 2" rounded="md" />
              <Skeleton {...tone} rounded="md" />
              <Skeleton {...tone} rounded="md" />
            </Grid>
          </Box>
        )}
        <HStack h={10}>
          <Skeleton {...tone} flex={1} h="full" rounded="md" />
          <Box flex={1}><Skeleton {...tone} mx="auto" w="55%" h="14px" /></Box>
        </HStack>
        <HStack justify="space-between" h="39px" px={3}>
          <Skeleton {...tone} w="100px" h="14px" />
          <SkeletonCircle {...tone} size="4" />
        </HStack>
        <ListSurface>
          {[0, 1, 2, 3].map(i => (
            <SkeletonRow key={i} density="compact" h="60px" skeletonColors={colors} />
          ))}
        </ListSurface>
      </VStack>
    </Box>
  );
}

export function BundleLoadingScreen() {
  return (
    <AppScreen>
      <AppHeader maxW="640px" mx="auto" title="Portfolio Bundle" pl="60px" />
      <BundleBody><BundleSkeleton stage="bundles" /></BundleBody>
    </AppScreen>
  );
}
