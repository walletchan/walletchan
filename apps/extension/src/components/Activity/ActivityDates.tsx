import { CalendarIcon, CloseIcon } from "@chakra-ui/icons";
import { FormControl, FormLabel, Text, HStack, IconButton, Input } from "@chakra-ui/react";

export type ActivityDates = { from: string; through: string };
type Props = { dates: ActivityDates | null; onChange: (dates: ActivityDates | null) => void };

export function ActivityDateToggle({ dates, onChange }: Props) {
  return (
    <IconButton
      aria-label="Filter transactions by date"
      aria-expanded={!!dates}
      icon={<CalendarIcon boxSize="16px" />}
      size="sm"
      variant="ghost"
      color={dates ? "fg.primary" : "fg.secondary"}
      bg={dates ? "surface.raisedHover" : undefined}
      onClick={() => onChange(dates ? null : { from: "", through: "" })}
    />
  );
}

export function ActivityDateFields({ dates, onChange }: Props) {
  if (!dates) return null;
  const reversed = dates.from && dates.through && dates.from > dates.through;
  return (
    <>
      <HStack align="end" spacing={1} onKeyDown={event => {
        if (event.key === "Escape") onChange(null);
      }}>
        {(["from", "through"] as const).map(key => (
          <FormControl key={key} minW={0}>
            <FormLabel fontSize="xs" color="fg.secondary" mb={1}>
              {key === "from" ? "From" : "Through"}
            </FormLabel>
            <Input
              type="date"
              size="sm"
              fontSize="xs"
              px={1}
              minW={0}
              value={dates[key]}
              min={key === "through" ? dates.from || undefined : undefined}
              max={key === "from" ? dates.through || undefined : undefined}
              onChange={event => onChange({ ...dates, [key]: event.target.value })}
            />
          </FormControl>
        ))}
        <IconButton aria-label="Clear date filter" icon={<CloseIcon boxSize="10px" />}
          size="sm" variant="ghost" color="fg.secondary" onClick={() => onChange(null)} />
      </HStack>
      {reversed && <Text role="alert" fontSize="xs">The end date must be on or after the start date.</Text>}
    </>
  );
}
