import type { ReactNode } from "react";
import { Box, Flex } from "@chakra-ui/react";
import { ChevronRightIcon } from "@chakra-ui/icons";
import {
  ListItem,
  ListItemActions,
  ListItemContent,
  ListItemDescription,
  ListItemMedia,
  ListItemTitle,
} from "@/components/ui";
import { isDarkThemeId, useTheme } from "@/theme";

export interface SettingsRowProps {
  title: string;
  subtitle?: string;
  icon: ReactNode;
  iconBg: string;
  iconColor?: string;
  /** Optional dark-theme resting glyph color for intentionally accented rows. */
  iconDarkColor?: string;
  /** Midnight-only glyph accent used while the interactive row is hovered. */
  iconHoverColor?: string;
  showChevron?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  badge?: ReactNode;
}

export function SettingsRow({
  title,
  subtitle,
  icon,
  iconBg,
  iconColor = "fg.inverse",
  iconDarkColor,
  iconHoverColor = iconBg,
  showChevron = false,
  onClick,
  disabled = false,
  badge,
}: SettingsRowProps) {
  const { themeId } = useTheme();
  const isDarkTheme = isDarkThemeId(themeId);

  const content = (
    <>
      <ListItemMedia>
        <Box
          as="span"
          boxSize="40px"
          display="inline-flex"
          alignItems="center"
          justifyContent="center"
          flexShrink={0}
          bg={isDarkTheme ? "surface.sunken" : iconBg}
          color={isDarkTheme ? iconDarkColor ?? "fg.secondary" : iconColor}
          transitionProperty="color"
          transitionDuration="fast"
          borderWidth={isDarkTheme ? "1px" : "2px"}
          borderStyle="solid"
          borderColor={isDarkTheme ? "border.subtle" : "border.default"}
          borderRadius={isDarkTheme ? "md" : 0}
          data-settings-row-icon=""
        >
          {icon}
        </Box>
      </ListItemMedia>

      <ListItemContent>
        <Flex as="span" minW={0} align="center" gap={2}>
          <ListItemTitle>{title}</ListItemTitle>
          {badge}
        </Flex>
        {subtitle && <ListItemDescription>{subtitle}</ListItemDescription>}
      </ListItemContent>

      {showChevron && !disabled && (
        <ListItemActions aria-hidden="true">
          <ChevronRightIcon boxSize={5} color="fg.muted" />
        </ListItemActions>
      )}
    </>
  );

  if (onClick) {
    return (
      <ListItem
        interactive
        isDisabled={disabled}
        onClick={onClick}
        sx={
          isDarkTheme && !disabled
            ? {
                "&:hover [data-settings-row-icon]": {
                  color: iconHoverColor,
                },
              }
            : undefined
        }
      >
        {content}
      </ListItem>
    );
  }

  return <ListItem isDisabled={disabled}>{content}</ListItem>;
}
