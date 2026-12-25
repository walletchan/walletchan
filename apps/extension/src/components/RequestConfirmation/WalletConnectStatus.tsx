import { Spinner, Text } from "@chakra-ui/react";
import WalletConnectLogoIcon from "@/components/WalletConnectLogoIcon";
import { ViewOnlySigningNotice } from "@/components/shared/ViewOnlySigningNotice";

export function WalletConnectStatus({ rejected = false, message = "Approve in your connected wallet", partial = false }) {
  if (rejected) return (
    <Text role="alert" fontSize="sm" color="status.error.emphasis">
      Your wallet rejected the request.{partial && " Only remaining calls are shown."}
    </Text>
  );
  return <ViewOnlySigningNotice message={message}
    icon={<WalletConnectLogoIcon boxSize={6} flexShrink={0} aria-hidden="true" />}
    trailing={<Spinner size="sm" color="accentFg.highlight" flexShrink={0} />} />;
}
