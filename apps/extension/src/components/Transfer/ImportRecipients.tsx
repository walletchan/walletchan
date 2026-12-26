import { DownloadIcon } from "@chakra-ui/icons";
import { IconButton, Text, Textarea } from "@chakra-ui/react";
import { useRef, useState } from "react";
import { formatUnits } from "viem";
import { CompactModal } from "@/components/ui";
import { formatWithCommas } from "@/lib/convertUtils";
import { isResolvableName } from "@/lib/ensUtils";
import { parseRecipientList, type ImportedRecipient } from "./model/recipientImport";

const example = `0x314a…b182 3.141592
apoorv.eth,2.7182
0x141c…f584=1.41421`;

export function ImportRecipients({ decimals, symbol, disabled, onSave }: {
  decimals: number; symbol: string; disabled: boolean; onSave: (rows: ImportedRecipient[]) => void;
}) {
  const [input, setInput] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const close = () => setInput(null);
  let parsed;
  let error = "";
  if (input?.trim()) {
    try { parsed = parseRecipientList(input, decimals, isResolvableName); }
    catch (cause) { error = (cause as Error).message; }
  }
  const entries = parsed?.entries;
  return <>
    <IconButton aria-label="Import recipients" title="Import recipients" variant="ghost" boxSize="44px"
      icon={<DownloadIcon boxSize={5} />} onClick={() => setInput("")} isDisabled={disabled} />
    <CompactModal title="Import recipients" isOpen={input !== null} onClose={close} initialFocusRef={field}
      isSaveDisabled={disabled || !entries?.length} onSave={() => {
        if (!entries?.length) return;
        onSave(entries);
        close();
      }}>
      <Text mb={2} fontSize="sm" color="fg.secondary">
        Enter address and {symbol} amount one per line, multiple formats supported
      </Text>
      <Textarea ref={field} aria-label="Recipients and amounts" fontFamily="mono" fontSize="xs" lineHeight="1.5"
        wordBreak="break-all" rows={5} px={3} py={2} resize="none" spellCheck={false} autoComplete="off"
        autoCapitalize="off" placeholder={example} value={input ?? ""} onChange={event => setInput(event.target.value)}
        isInvalid={!!error} />
      {error && <Text mt={2} role="alert" fontSize="xs" color="status.error.emphasis">{error}</Text>}
      {parsed && (
        <Text mt={2} fontSize="xs" color="fg.secondary" overflowWrap="anywhere" role="status">
          {parsed.entries.length} {parsed.entries.length === 1 ? "recipient" : "recipients"} · {formatWithCommas(formatUnits(parsed.total, decimals))} {symbol}
        </Text>
      )}
    </CompactModal>
  </>;
}
