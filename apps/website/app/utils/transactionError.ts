import type { useToast } from "@chakra-ui/react";

export function transactionError(toast: ReturnType<typeof useToast>, title: string) {
  return (err: Error) => {
    toast({
      title,
      description: err.message.split("\n")[0],
      status: "error",
      duration: 5000,
      isClosable: true,
      position: "bottom-right",
    });
  };
}
