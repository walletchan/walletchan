import { useState } from "react";
import { Box, Button, Flex, FormControl, FormLabel, Input, Stack, Text } from "@chakra-ui/react";
import { CheckIcon } from "@chakra-ui/icons";
import { nameKey, type NamedTank } from "@/chrome/gasTank/registry";
import { AppHeader, AppScreen, ScreenBody, StickyActionBar } from "../ui";
import { Fuel } from "./Fuel";
import type { TankState } from "./useTankSeeds";

export function TankEditor({ seeds, tank, back }: { seeds: TankState; tank?: NamedTank; back: () => void }) {
  const [name, setName] = useState(() => {
    if (tank) return tank.name;
    let next = seeds.tanks.length + 1;
    while (seeds.tanks.some(t => t.name === "Gas Tank " + next)) next++;
    return "Gas Tank " + next;
  });
  const [group, setGroup] = useState(tank?.group ?? seeds.activeGroup);
  const duplicate = seeds.tanks.some(t => (t.group !== tank?.group || t.index !== tank.index) &&
    nameKey(t.name) === nameKey(name));
  const valid = !duplicate && !!group && !!name.trim() && name.trim() !== tank?.name && seeds.groups.some(g => g.id === group);
  async function save() {
    if (!valid || seeds.saving) return;
    if (await seeds.update({action: tank ? "rename" : "add", seedGroupId: group, index: tank?.index, name: name.trim()})) back();
  }
  return <AppScreen>
    <AppHeader title={tank ? "Rename Gas Tank" : "Add Gas Tank"} onBack={back} isBackDisabled={seeds.saving}/>
    <ScreenBody pt={4}>
      <Stack as="form" id="tank-name" spacing={5} onSubmit={e => { e.preventDefault(); void save(); }}>
        {!tank && <Text fontSize="sm" color="fg.secondary">
          Use separate Gas Tanks for different groups of accounts to help keep their activity separate onchain.
        </Text>}
        <FormControl>
          <FormLabel fontSize="sm">Name</FormLabel>
          <Input value={name} autoFocus maxLength={48} autoComplete="off" onFocus={e => e.target.select()}
            onChange={e => setName(e.target.value)} placeholder="Gas Tank name"/>
          {duplicate && <Text color="status.error.emphasis" fontSize="sm" mt={2}>This name is already in use.</Text>}
        </FormControl>
        {tank && <Text fontSize="sm" color="fg.secondary">
          {seeds.groups.find(g => g.id === group)?.name} · Recovery index {tank.index}
        </Text>}
        {!tank && seeds.groups.length > 1 && <Box>
          <Text fontSize="sm" fontWeight="medium" mb={2}>Seed phrase</Text>
          <Stack spacing={2}>{seeds.groups.map(g => <Button type="button" key={g.id} variant="unstyled" display="flex"
            px={3} h="48px" gap={2} borderWidth="1px" aria-pressed={g.id === group}
            borderColor={g.id === group ? "accent.highlight":"border.default"} bg="surface.raised" onClick={() => setGroup(g.id)}>
            <Flex color="accent.highlight"><Fuel size="17px"/></Flex>
            <Text flex={1} textAlign="left" fontSize="sm" isTruncated>{g.name}</Text>
            {g.id === group && <CheckIcon color="accent.highlight" boxSize={3}/>}
          </Button>)}</Stack>
        </Box>}
      </Stack>
    </ScreenBody>
    <StickyActionBar notice={seeds.error && <Text role="alert" fontSize="sm" color="status.error.emphasis">{seeds.error}</Text>}
      primaryAction={<Button type="submit" form="tank-name" variant="brand" isLoading={seeds.saving} isDisabled={!valid}>
        {tank ? "Save" : "Create Gas Tank"}</Button>} />
  </AppScreen>;
}
