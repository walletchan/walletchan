import { memo } from "react";
import type { CompletedTransaction } from "@/chrome/txHistoryStorage";
import { TxDetailController } from "./TxDetailController";

interface TxDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  tx: CompletedTransaction;
}

export default memo<TxDetailModalProps>(TxDetailController);
