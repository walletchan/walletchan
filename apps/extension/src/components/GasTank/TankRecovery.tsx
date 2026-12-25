import { useState } from "react";
import { Button, FormControl, FormLabel, Input, Select, Stack, Text } from "@chakra-ui/react";
import { AppHeader, AppScreen, ScreenBody } from "../ui";
import { LAST_TANK_INDEX } from "@/chrome/gasTank/registry";
import type { TankState } from "./useTankSeeds";

export function TankRecovery({ seeds, back }: { seeds: TankState; back: () => void }) {
  const [group, choose] = useState(seeds.activeGroup);
  const [input, setInput] = useState("");
  const [start, setStart] = useState(0);
  const [searching, setSearching] = useState(false);
  const [summary, setSummary] = useState("");
  const count = Math.min(10, LAST_TANK_INDEX - start + 1);
  const index = Number(input);
  const valid = /^\d+$/.test(input) && index <= LAST_TANK_INDEX;
  const available = seeds.groups.some(g => g.id === group);
  async function scan() {
    if (!available || !count || seeds.saving) return;
    setSearching(true);
    const result = await seeds.update({action:"discover",seedGroupId:group,start,count});
    setSearching(false);
    if (!result) return;
    const found: number[] = result.found;
    setSummary(found.length === 1 ? `Found a funded tank at index ${found[0]}.`
      : found.length ? `Found funded tanks at indexes ${found.join(", ")}.`
      : `No funds found at indexes ${start}–${start + count - 1}.`);
    setStart(start + count);
  }
  async function restore() {
    if (!available || !valid || seeds.saving) return;
    if (await seeds.update({action:"restore",seedGroupId:group,index})) back();
  }
  return <AppScreen>
    <AppHeader title="Recover Gas Tanks" onBack={back} isBackDisabled={seeds.saving}/>
    <ScreenBody pt={4}>
      <Stack spacing={5}>
        <FormControl>
          <FormLabel fontSize="sm">Seed phrase</FormLabel>
          <Select value={group} isDisabled={seeds.saving || seeds.groups.length < 2}
            onChange={e => { choose(e.target.value); setStart(0); setSummary(""); setInput(""); seeds.clearError(); }}>
            {seeds.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </FormControl>
        <Stack spacing={3}>
          <Text fontSize="sm" color="fg.secondary">Search for Gas Tanks with USDC on Base. Funded tanks appear in your list automatically.</Text>
          {!!count && <Button variant="brand" isLoading={searching} isDisabled={!available || seeds.saving} onClick={scan}>
            Search indexes {start}–{start + count - 1}
          </Button>}
          {summary && <Text role="status" fontSize="sm">{summary}</Text>}
        </Stack>
        <Stack spacing={3} borderTopWidth="1px" pt={4}>
          <FormControl>
            <FormLabel fontSize="sm">Know the tank index?</FormLabel>
            <Input value={input} placeholder="Enter index, e.g. 6" inputMode="numeric" maxLength={10}
              isDisabled={seeds.saving} onChange={e => setInput(e.target.value)}/>
          </FormControl>
          <Button variant="secondary" isLoading={seeds.saving && !searching} onClick={restore} isDisabled={!available || !valid || seeds.saving}>Restore by index</Button>
        </Stack>
        {(!available || seeds.error) && <Text role="alert" fontSize="sm" color="status.error.emphasis">
          {seeds.error || "Seed phrase changed. Reopen recovery."}
        </Text>}
        <Text fontSize="sm" color="fg.secondary">Your seed phrase restores access to funds. Names and account permissions stay on this device.</Text>
      </Stack>
    </ScreenBody>
  </AppScreen>;
}
