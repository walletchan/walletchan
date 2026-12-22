import { useEffect, useState } from "react";
import { Box, Image } from "@chakra-ui/react";
import { cachedSiteFavicon } from "@/lib/browserFavicon";
import { getRpcProviderDomain } from "./rpcEndpointModel";

export function RpcEndpointFavicon({
  rpcUrl,
  size = "24px",
}: {
  rpcUrl: string;
  size?: string;
}) {
  const domain = getRpcProviderDomain(rpcUrl);
  const [icon, setIcon] = useState<{ domain: string; src: string }>();

  useEffect(() => {
    setIcon(undefined);
    if (!domain) return;
    let active = true;
    void cachedSiteFavicon(domain).then((src) => {
      if (active && src) setIcon({ domain, src });
    });
    return () => { active = false; };
  }, [domain]);

  if (!icon || icon.domain !== domain) return null;
  return (
    <Box
      as="span"
      boxSize={size}
      display="flex"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      bg="whiteAlpha.900"
      borderRadius="sm"
      overflow="hidden"
      aria-hidden="true"
    >
      <Image
        src={icon.src}
        alt=""
        boxSize="72%"
        objectFit="contain"
        onError={() => setIcon(undefined)}
      />
    </Box>
  );
}
