import type { ReactNode } from "react";
import {
  Button, Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalOverlay, type ModalProps,
} from "@chakra-ui/react";

type CompactModalProps = Pick<ModalProps, "isOpen" | "onClose" | "initialFocusRef" | "children"> & {
  title: ReactNode;
  onSave: () => void;
  isSaveDisabled?: boolean;
  isSaving?: boolean;
  saveLabel?: string;
};

export function CompactModal({
  title, children, onSave, isSaveDisabled, isSaving, saveLabel = "Save", ...modal
}: CompactModalProps) {
  return (
    <Modal {...modal} isCentered scrollBehavior="inside" closeOnEsc={!isSaving} closeOnOverlayClick={!isSaving}>
      <ModalOverlay />
      <ModalContent mx={4} maxW="sm">
        <ModalHeader px={4} pt={3} pb={2} fontSize="md">{title}</ModalHeader>
        <ModalBody px={4} py={0}>{children}</ModalBody>
        <ModalFooter gap={2} px={4} py={3}>
          <Button size="sm" variant="ghost" onClick={modal.onClose} isDisabled={isSaving}>Cancel</Button>
          <Button size="sm" variant="brand" onClick={onSave} isLoading={isSaving} isDisabled={isSaveDisabled}>
            {saveLabel}
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
