import { useEffect, useRef, useState, type ReactNode } from "react";
import { EditIcon } from "@chakra-ui/icons";
import { Box, HStack, IconButton, Text, Textarea, Tooltip } from "@chakra-ui/react";
import { CompactModal } from "@/components/ui";

type Props = { id: string; note?: string; target: "request" | "history" | "safe"; review?: boolean; onSaved?: (value: string) => void };

export function ReviewActions({ id, children }: { id: string; children: ReactNode }) {
  return <HStack spacing={1}><TransactionNote key={id} id={id} target="request" review />{children}</HStack>;
}

export function TransactionNote({ id, note = "", target, review, onSaved }: Props) {
  const pending = target === "request";
  const [reviewNote, setReviewNote] = useState("");
  const saved = pending ? reviewNote : note;
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [ready, setReady] = useState(!pending);
  const field = useRef<HTMLTextAreaElement>(null);
  const label = saved ? "Edit note" : "Add note";

  useEffect(() => {
    if (!pending) return;
    let active = true;
    chrome.runtime.sendMessage({ type: "transactionNote", txId: id, target })
      .then(result => {
        if (active && result?.success) setReviewNote(result.note);
      })
      .catch(() => {})
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [id, pending, target]);

  const open = () => {
    setHovered(false);
    setDraft(saved);
    setError(false);
  };
  const close = () => { if (!saving) setDraft(null); };
  const save = async () => {
    setSaving(true);
    try {
      const result = await chrome.runtime.sendMessage({
        type: "transactionNote", txId: id, target, note: draft?.trim(),
      });
      if (!result?.success) throw Error();
      if (pending) setReviewNote(result.note);
      else onSaved?.(result.note);
      setDraft(null);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {review || !saved ? (
        <Tooltip label={label} fontSize="xs" hasArrow={false} isOpen={hovered && draft === null}>
          <IconButton aria-label={label} icon={<EditIcon />} size={review ? "xs" : "sm"} variant="ghost"
            color={saved ? "accent.highlight" : "text.secondary"} isDisabled={!ready}
            onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
            onClick={open} _hover={{ bg: "bg.muted" }} />
        </Tooltip>
      ) : (
        <Box display="flow-root" w="full" minW={0} bg="surface.raisedHover" borderRadius="lg" px={3} py={2}>
          <IconButton aria-label={label} icon={<EditIcon />} size="xs" variant="ghost"
            color="accent.secondary" float="right" ml={2} mr={-1} my={-1.5} onClick={open} />
          <Text fontSize="sm" whiteSpace="pre-wrap" overflowWrap="anywhere" dir="auto">
            {saved}
          </Text>
        </Box>
      )}
      <CompactModal title={label} isOpen={draft !== null} onClose={close} initialFocusRef={field}
        onSave={save} isSaving={saving} isSaveDisabled={draft?.trim() === saved}>
        <Textarea ref={field} aria-label="Transaction note" placeholder="Write a note…"
          rows={3} minH="76px" fontSize="sm" px={3} py={2} resize="none" maxLength={2000} value={draft ?? ""} isReadOnly={saving}
          onChange={event => setDraft(event.target.value)} />
        {error && <Text role="alert" fontSize="sm" mt={2}>Couldn’t save note. Try again.</Text>}
      </CompactModal>
    </>
  );
}
