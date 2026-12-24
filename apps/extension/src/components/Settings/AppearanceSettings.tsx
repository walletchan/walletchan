import {
  Box,
  HStack,
  Text,
  VisuallyHidden,
  VStack,
} from "@chakra-ui/react";
import { CheckIcon } from "@chakra-ui/icons";
import { themeList, useTheme } from "@/theme";
import type { ThemeTokens } from "@/theme";
import {
  ListItem,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemMeta,
  ListItemTitle,
  ListSurface,
} from "@/components/ui";
import SoundsSettings from "./SoundsSettings";
import { SettingsScreenFrame } from "./SettingsScreenFrame";

interface AppearanceSettingsProps {
  onCancel: () => void;
}

const THEME_DISPLAY_NAMES: Record<ThemeTokens["id"], string> = {
  midnight: "Dark Mode",
  bauhaus: "Light Mode",
};

const THEME_DESCRIPTIONS: Record<ThemeTokens["id"], string> = {
  midnight: "Midnight theme",
  bauhaus: "Bauhaus theme",
};

function AppearanceSettings({ onCancel }: AppearanceSettingsProps) {
  const { themeId, setThemeId } = useTheme();

  const handleSelect = async (next: ThemeTokens) => {
    if (next.id === themeId) return;
    await setThemeId(next.id);
  };

  return (
    <SettingsScreenFrame title="Appearance" onBack={onCancel}>
      <VStack spacing={4} align="stretch">
        <ListSurface aria-label="Wallet themes">
          {themeList.map((theme) => {
            const isActive = theme.id === themeId;
            return (
              <ListItem
                key={theme.id}
                interactive
                isSelected={isActive}
                onClick={() => handleSelect(theme)}
                aria-pressed={isActive}
                py={3}
              >
                <ListItemMedia>
                  <Box
                    aria-hidden="true"
                    w="52px"
                    h="52px"
                    bg={theme.preview.bg}
                    border="1px solid"
                    borderColor="border.default"
                    borderRadius="md"
                    display="flex"
                    flexDirection="column"
                    justifyContent="space-between"
                    p={2}
                  >
                    <Text
                      fontSize="xs"
                      fontWeight="700"
                      color={theme.preview.fg}
                      lineHeight="1"
                    >
                      Aa
                    </Text>
                    <HStack spacing={1}>
                      {theme.preview.accents.map((swatch, index) => (
                        <Box
                          key={index}
                          w="8px"
                          h="8px"
                          bg={swatch}
                          borderRadius="full"
                        />
                      ))}
                    </HStack>
                  </Box>
                </ListItemMedia>
                <ListItemContent>
                  <ListItemTitle>{THEME_DISPLAY_NAMES[theme.id]}</ListItemTitle>
                  <ListItemDescription>
                    {THEME_DESCRIPTIONS[theme.id]}
                  </ListItemDescription>
                </ListItemContent>
                {isActive && (
                  <ListItemMeta color="accent.secondary" flex="0 0 auto">
                    <CheckIcon boxSize={4} aria-hidden="true" />
                    <VisuallyHidden>Active theme</VisuallyHidden>
                  </ListItemMeta>
                )}
              </ListItem>
            );
          })}
        </ListSurface>
        <SoundsSettings />
      </VStack>
    </SettingsScreenFrame>
  );
}

export default AppearanceSettings;
