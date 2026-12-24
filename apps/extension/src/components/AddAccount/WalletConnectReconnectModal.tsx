import { Modal, ModalBody, ModalCloseButton, ModalContent, ModalFooter, ModalHeader, ModalOverlay } from "@chakra-ui/react";
import { WalletConnectSetup } from "./WalletConnectSetup";

interface Props {
  request: { accountId?: string; accountAddress?: string };
  onClose: () => void;
}

/** Restoring a session returns to review. Only a fresh confirmation can submit. */
export function WalletConnectReconnectModal({ request, onClose }: Props) {
  const { accountId, accountAddress } = request;
  if (!accountId || !accountAddress) return null;
  return (
    <WalletConnectSetup
      expected={{ id: accountId, address: accountAddress }}
      onBack={onClose}
      onAdded={onClose}
      renderLayout={(content, action, saving) => (
        <Modal isOpen isCentered size="sm" scrollBehavior="inside" onClose={onClose}
          closeOnEsc={!saving} closeOnOverlayClick={!saving}>
          <ModalOverlay bg="surface.overlay" />
          <ModalContent mx={3} my={3} maxH="calc(100dvh - 32px)" bg="surface.base" color="fg.primary">
            <ModalHeader fontSize="lg" px={4} pr={12} pb={2}>Reconnect wallet</ModalHeader>
            <ModalCloseButton aria-label="Close" isDisabled={saving} />
            <ModalBody px={4} pt={0} pb={4}>{content}</ModalBody>
            {action && <ModalFooter p={4} borderTopWidth="1px" borderColor="border.subtle">{action}</ModalFooter>}
          </ModalContent>
        </Modal>
      )}
    />
  );
}
