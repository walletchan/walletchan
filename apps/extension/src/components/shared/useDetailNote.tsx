import { useEffect, useState } from "react";
import { TransactionNote } from "./TransactionNote";

export function useDetailNote(id: string, note = "", target: "history" | "safe" = "history", review = false) {
  const [saved, setSaved] = useState(note);
  useEffect(() => setSaved(note), [id, note]);
  const editor = <TransactionNote key={id} id={id} target={target} review={review} note={saved} onSaved={setSaved} />;
  return { header: review || !saved ? editor : null, row: !review && saved ? editor : null };
}
