"use client";

import { BalanceSlider } from "../../components/BalanceSlider";
import { STAKE_CHAIN_ID, WCHAN_VAULT_ADDR } from "../../stake/constants";

import { SwitchToBaseBanner } from "../../components/SwitchToBaseBanner";
import { formatBalance, formatTokenUsd as formatUsd } from "../../utils/tokenDisplay";
import {
  Box,
  VStack,
  HStack,
  Text,
  Button,
  Input,
  Flex,
  Image,
  Link,
  Spinner,
} from "@chakra-ui/react";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { ConnectButton } from "@rainbow-me/rainbowkit";
import { formatUnits } from "viem";
import { PENALTY_DURATION, useStaking } from "../../stake/useStaking";

export function StakingPanel() {
  const {
    activeTab, setActiveTab, amount, setAmount, sliderValue, setSliderValue,
    isWalletConnected, switchChain, isWrongChain, vaultData, isVaultLoading,
    tokenPrice, ethPrice, stakedBalance, lastDepositTs, parsedAmount, previewShares,
    previewAssetsNet, approveTxHash, isApproving, depositTxHash, isDepositing,
    redeemTxHash, isRedeeming, earnedWeth, isClaiming, isClaimConfirming,
    isApproveConfirming, isDepositConfirming, isRedeemConfirming, currentBalance,
    currentSymbol, needsApproval, hasInsufficientBalance, isBusy, penaltyPct,
    zeroPenaltyDate, handleAmountChange, handleApprove, handleDeposit, handleRedeem,
    handleClaim,
  } = useStaking();

  const handleAction = () => {
    if (activeTab === "deposit") {
      if (needsApproval) {
        handleApprove();
      } else {
        handleDeposit();
      }
    } else {
      handleRedeem();
    }
  };

  const getButtonLabel = (): string => {
    if (activeTab === "deposit") {
      if (isApproving || isApproveConfirming) return "Approving...";
      if (isDepositing || isDepositConfirming) return "Depositing...";
      if (needsApproval) return "Approve WCHAN";
      return "Deposit";
    }
    if (isRedeeming || isRedeemConfirming) return "Withdrawing...";
    return "Withdraw";
  };

  return (
    <Box h="100%" overflowY="auto" bg="white">
      <VStack spacing={4} align="stretch" px={5} pt={4} pb={8}>
        {/* Heading */}
        <Text
          fontSize="lg"
          fontWeight="900"
          textTransform="uppercase"
          letterSpacing="wide"
          textAlign="center"
        >
          WCHAN Staking
        </Text>

        {/* Stats Row */}
        {!isVaultLoading && vaultData && (
          <Flex gap={3}>
            {/* APY Box */}
            <Box
              flex={1}
              bg="white"
              border="3px solid"
              borderColor="bauhaus.black"
              boxShadow="4px 4px 0px 0px #121212"
              px={3}
              py={2}
              textAlign="center"
            >
              <Text
                fontSize="xs"
                fontWeight="800"
                textTransform="uppercase"
                letterSpacing="wider"
                color="gray.500"
              >
                Total APY
              </Text>
              <Text fontSize="lg" fontWeight="900" color="bauhaus.blue">
                {vaultData.totalApy.toFixed(2)}%
              </Text>
              <Flex gap={1.5} justify="center" mt={1}>
                <Text fontSize="xs" fontWeight="800" color="gray.500">
                  WCHAN {vaultData.wchanApy.toFixed(1)}%
                </Text>
                <Text fontSize="xs" fontWeight="900" color="gray.400">
                  +
                </Text>
                <Text fontSize="xs" fontWeight="800" color="gray.500">
                  WETH {vaultData.wethApy.toFixed(1)}%
                </Text>
              </Flex>
            </Box>

            {/* TVL Box */}
            <Flex
              flex={1}
              bg="bauhaus.yellow"
              border="3px solid"
              borderColor="bauhaus.black"
              boxShadow="4px 4px 0px 0px #121212"
              px={3}
              py={2}
              textAlign="center"
              direction="column"
              align="center"
              justify="center"
            >
              <Text
                fontSize="xs"
                fontWeight="800"
                textTransform="uppercase"
                letterSpacing="wider"
                color="bauhaus.black"
              >
                TVL
              </Text>
              <Text fontSize="lg" fontWeight="900" color="bauhaus.black">
                {formatUsd(vaultData.tvlUsd)}
              </Text>
            </Flex>
          </Flex>
        )}

        {/* Wrong Chain Banner */}
        {isWrongChain && (
          <SwitchToBaseBanner onSwitch={() => switchChain({ chainId: STAKE_CHAIN_ID })} />
        )}

        {/* Staked Balance + WETH Rewards */}
        {isWalletConnected && !isWrongChain && (
          <Box
            bg="white"
            border="3px solid"
            borderColor="bauhaus.black"
            boxShadow="4px 4px 0px 0px #121212"
          >
            {/* Staked Balance */}
            <Box px={4} py={3} borderBottom="2px solid" borderColor="gray.100">
              <Text
                fontSize="xs"
                fontWeight="800"
                textTransform="uppercase"
                letterSpacing="wider"
                color="gray.500"
              >
                Your Staked Balance
              </Text>
              <HStack spacing={2} align="baseline">
                <Text fontSize="lg" fontWeight="900" color="bauhaus.black">
                  {formatBalance(stakedBalance as bigint | undefined)} sWCHAN
                </Text>
                {tokenPrice > 0 &&
                  vaultData &&
                  stakedBalance !== undefined && (
                    <Text fontSize="xs" fontWeight="600" color="gray.400">
                      {formatUsd(
                        parseFloat(
                          formatUnits(stakedBalance as bigint, 18)
                        ) *
                          parseFloat(
                            formatUnits(
                              BigInt(vaultData.sharePrice || "0"),
                              18
                            )
                          ) *
                          tokenPrice
                      )}
                    </Text>
                  )}
              </HStack>
            </Box>

            {/* Claimable WETH Rewards */}
            <Flex px={4} py={3} align="center" justify="space-between">
              <Box>
                <Text
                  fontSize="xs"
                  fontWeight="800"
                  textTransform="uppercase"
                  letterSpacing="wider"
                  color="gray.500"
                >
                  Claimable WETH
                </Text>
                <HStack spacing={2} align="baseline">
                  <Text fontSize="lg" fontWeight="900" color="bauhaus.black">
                    {earnedWeth !== undefined
                      ? `${formatUnits(earnedWeth as bigint, 18).slice(0, 12)} WETH`
                      : "\u2014"}
                  </Text>
                  {earnedWeth !== undefined &&
                    (earnedWeth as bigint) > 0n &&
                    ethPrice > 0 && (
                      <Text fontSize="sm" fontWeight="700" color="gray.400">
                        {formatUsd(
                          parseFloat(
                            formatUnits(earnedWeth as bigint, 18)
                          ) * ethPrice
                        )}
                      </Text>
                    )}
                </HStack>
              </Box>
              <Button
                variant="primary"
                size="sm"
                onClick={handleClaim}
                isLoading={isClaiming || isClaimConfirming}
                loadingText="Claiming..."
                isDisabled={
                  isClaiming ||
                  isClaimConfirming ||
                  !earnedWeth ||
                  (earnedWeth as bigint) === 0n
                }
              >
                Claim
              </Button>
            </Flex>
          </Box>
        )}

        {/* Staking Card */}
        <Box
          bg="white"
          border="4px solid"
          borderColor="bauhaus.black"
          boxShadow="8px 8px 0px 0px #121212"
          position="relative"
          overflow="hidden"
        >
          {/* Tabs */}
          <Flex borderBottom="4px solid" borderColor="bauhaus.black">
            <Box
              as="button"
              flex={1}
              py={3}
              bg={activeTab === "deposit" ? "bauhaus.blue" : "white"}
              color={activeTab === "deposit" ? "white" : "bauhaus.black"}
              fontWeight="900"
              fontSize="sm"
              textTransform="uppercase"
              letterSpacing="wider"
              borderRight="2px solid"
              borderColor="bauhaus.black"
              transition="all 0.15s ease-out"
              _hover={{
                bg: activeTab === "deposit" ? "bauhaus.blue" : "gray.50",
              }}
              onClick={() => {
                setActiveTab("deposit");
                setAmount("");
                setSliderValue(0);
              }}
            >
              Deposit
            </Box>
            <Box
              as="button"
              flex={1}
              py={3}
              bg={activeTab === "withdraw" ? "bauhaus.blue" : "white"}
              color={activeTab === "withdraw" ? "white" : "bauhaus.black"}
              fontWeight="900"
              fontSize="sm"
              textTransform="uppercase"
              letterSpacing="wider"
              borderLeft="2px solid"
              borderColor="bauhaus.black"
              transition="all 0.15s ease-out"
              _hover={{
                bg: activeTab === "withdraw" ? "bauhaus.blue" : "gray.50",
              }}
              onClick={() => {
                setActiveTab("withdraw");
                setAmount("");
                setSliderValue(0);
              }}
            >
              Withdraw
            </Box>
          </Flex>

          {/* Content */}
          <VStack spacing={4} p={5} position="relative" zIndex={1}>
            {/* Balance display */}
            <Flex justify="space-between" w="full" align="center">
              <Text
                fontSize="xs"
                fontWeight="800"
                textTransform="uppercase"
                letterSpacing="wider"
                color="gray.500"
              >
                {activeTab === "deposit"
                  ? "Deposit WCHAN"
                  : "Withdraw sWCHAN"}
              </Text>
              {isWalletConnected && (
                <HStack spacing={1}>
                  <Text
                    fontSize="xs"
                    fontWeight="700"
                    color="gray.500"
                    textTransform="uppercase"
                    letterSpacing="wider"
                  >
                    Balance:
                  </Text>
                  <Text fontSize="xs" fontWeight="900" color="bauhaus.black">
                    {formatBalance(currentBalance as bigint | undefined)}{" "}
                    {currentSymbol}
                  </Text>
                </HStack>
              )}
            </Flex>

            {/* Input */}
            <Box w="full">
              <Flex
                border="3px solid"
                borderColor={
                  hasInsufficientBalance ? "red.400" : "bauhaus.black"
                }
                align="center"
                px={4}
                h="52px"
              >
                <Input
                  value={amount}
                  onChange={(e) => handleAmountChange(e.target.value)}
                  placeholder="0.0"
                  border="none"
                  borderRadius={0}
                  fontWeight="900"
                  fontSize="xl"
                  h="full"
                  p={0}
                  flex={1}
                  _focus={{ boxShadow: "none" }}
                  isDisabled={isBusy}
                />
                <HStack spacing={3} flexShrink={0} ml={3}>
                  {amount && parseFloat(amount) > 0 && tokenPrice > 0 && (
                    <Text
                      fontSize="xs"
                      fontWeight="700"
                      color="gray.400"
                      whiteSpace="nowrap"
                    >
                      ≈ {formatUsd(parseFloat(amount) * tokenPrice)}
                    </Text>
                  )}
                  <Text
                    fontSize="sm"
                    fontWeight="900"
                    color="gray.400"
                    textTransform="uppercase"
                  >
                    {currentSymbol}
                  </Text>
                </HStack>
              </Flex>

              {/* Percentage slider */}
              {isWalletConnected &&
                currentBalance !== undefined &&
                (currentBalance as bigint) > 0n && (
                  <BalanceSlider
                    balance={currentBalance as bigint}
                    sliderValue={sliderValue}
                    setSliderValue={setSliderValue}
                    setAmount={setAmount}
                  />
                )}
            </Box>

            {/* Insufficient balance warning */}
            {hasInsufficientBalance && (
              <Text
                fontSize="xs"
                fontWeight="700"
                color="red.500"
                textTransform="uppercase"
                letterSpacing="wider"
                alignSelf="flex-start"
              >
                Insufficient {currentSymbol} balance
              </Text>
            )}

            {/* Penalty warning */}
            {activeTab === "withdraw" && penaltyPct > 0 && (
              <HStack
                w="full"
                spacing={2}
                bg="orange.50"
                border="2px solid"
                borderColor="orange.300"
                px={4}
                py={3}
              >
                <AlertTriangle
                  size={14}
                  color="#DD6B20"
                  style={{ flexShrink: 0 }}
                />
                <Box>
                  <Text fontSize="xs" fontWeight="700" color="orange.700">
                    Early withdrawal penalty: {penaltyPct.toFixed(1)}%
                    (decays linearly to 0%)
                  </Text>
                  {zeroPenaltyDate && (
                    <Text fontSize="xs" fontWeight="600" color="orange.600">
                      0% penalty in{" "}
                      {(() => {
                        const diff =
                          zeroPenaltyDate.getTime() - Date.now();
                        const days = Math.max(
                          0,
                          Math.ceil(diff / (1000 * 60 * 60 * 24))
                        );
                        const formatted = zeroPenaltyDate.toLocaleString(
                          "en-GB",
                          {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                            hour12: false,
                          }
                        );
                        return `${days} day${days !== 1 ? "s" : ""} (${formatted})`;
                      })()}
                    </Text>
                  )}
                </Box>
              </HStack>
            )}

            {/* Preview info row */}
            {activeTab === "deposit" &&
              parsedAmount &&
              previewShares !== undefined && (
                <Box
                  w="full"
                  bg="gray.50"
                  border="2px solid"
                  borderColor="gray.200"
                >
                  <Flex justify="space-between" px={4} py={3}>
                    <Text
                      fontSize="xs"
                      fontWeight="700"
                      color="gray.500"
                      textTransform="uppercase"
                      letterSpacing="wider"
                    >
                      You receive
                    </Text>
                    <Text
                      fontSize="xs"
                      fontWeight="900"
                      color="bauhaus.black"
                    >
                      {formatBalance(previewShares as bigint)} sWCHAN
                    </Text>
                  </Flex>
                  {stakedBalance !== undefined &&
                    lastDepositTs !== undefined && (
                      <Flex
                        justify="space-between"
                        px={4}
                        py={2}
                        borderTop="1px solid"
                        borderColor="gray.200"
                      >
                        <Text
                          fontSize="xs"
                          fontWeight="700"
                          color="orange.500"
                          textTransform="uppercase"
                          letterSpacing="wider"
                        >
                          0% penalty at
                        </Text>
                        <Text
                          fontSize="xs"
                          fontWeight="800"
                          color="orange.600"
                        >
                          {(() => {
                            const existing = stakedBalance as bigint;
                            const newShares = previewShares as bigint;
                            const oldTs = lastDepositTs as bigint;
                            const nowSec = BigInt(
                              Math.floor(Date.now() / 1000)
                            );
                            const newTs =
                              existing > 0n && oldTs > 0n
                                ? (oldTs * existing +
                                    nowSec * newShares) /
                                  (existing + newShares)
                                : nowSec;
                            const zeroPenalty = new Date(
                              (Number(newTs) + PENALTY_DURATION) * 1000
                            );
                            const diff =
                              zeroPenalty.getTime() - Date.now();
                            const days = Math.max(
                              0,
                              Math.ceil(diff / (1000 * 60 * 60 * 24))
                            );
                            const formatted =
                              zeroPenalty.toLocaleString("en-GB", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                                hour12: false,
                              });
                            return `in ${days} day${days !== 1 ? "s" : ""} (${formatted})`;
                          })()}
                        </Text>
                      </Flex>
                    )}
                </Box>
              )}

            {activeTab === "withdraw" &&
              parsedAmount &&
              previewAssetsNet !== undefined && (
                <Flex
                  w="full"
                  justify="space-between"
                  bg="gray.50"
                  border="2px solid"
                  borderColor="gray.200"
                  px={4}
                  py={3}
                >
                  <Text
                    fontSize="xs"
                    fontWeight="700"
                    color="gray.500"
                    textTransform="uppercase"
                    letterSpacing="wider"
                  >
                    You receive
                  </Text>
                  <Box textAlign="right">
                    <Text
                      fontSize="xs"
                      fontWeight="900"
                      color="bauhaus.black"
                    >
                      {formatBalance(previewAssetsNet as bigint)} WCHAN
                    </Text>
                    {penaltyPct > 0 && (
                      <Text
                        fontSize="xs"
                        fontWeight="700"
                        color="orange.500"
                      >
                        ({penaltyPct.toFixed(1)}% penalty)
                      </Text>
                    )}
                  </Box>
                </Flex>
              )}

            {/* Tx status indicator */}
            {(approveTxHash || depositTxHash || redeemTxHash) && (
              <HStack
                w="full"
                justify="center"
                spacing={2}
                bg="gray.50"
                border="2px solid"
                borderColor="gray.200"
                px={4}
                py={2}
              >
                {(isApproveConfirming ||
                  isDepositConfirming ||
                  isRedeemConfirming) && (
                  <>
                    <Spinner size="xs" color="bauhaus.blue" />
                    <Text
                      fontSize="xs"
                      fontWeight="700"
                      color="gray.500"
                      textTransform="uppercase"
                    >
                      Confirming...
                    </Text>
                  </>
                )}
                <Link
                  href={`https://basescan.org/tx/${approveTxHash || depositTxHash || redeemTxHash}`}
                  isExternal
                  fontSize="xs"
                  fontWeight="700"
                  color="bauhaus.blue"
                  textTransform="uppercase"
                  display="inline-flex"
                  alignItems="center"
                  gap={1}
                >
                  View on BaseScan
                  <ExternalLink size={10} />
                </Link>
              </HStack>
            )}

            {/* Action Button */}
            {!isWalletConnected ? (
              <Box
                w="full"
                sx={{
                  "& button": {
                    w: "full",
                    borderRadius: "0 !important",
                    fontWeight: "bold !important",
                    textTransform: "uppercase",
                    fontFamily: "'Outfit', sans-serif !important",
                    h: "48px",
                    fontSize: "md !important",
                  },
                }}
              >
                <ConnectButton.Custom>
                  {({ openConnectModal }) => (
                    <Button
                      w="full"
                      variant="primary"
                      size="lg"
                      h="48px"
                      onClick={openConnectModal}
                    >
                      Connect Wallet
                    </Button>
                  )}
                </ConnectButton.Custom>
              </Box>
            ) : isWrongChain ? (
              <Button
                w="full"
                variant="secondary"
                size="lg"
                h="48px"
                onClick={() => switchChain({ chainId: STAKE_CHAIN_ID })}
                leftIcon={
                  <Image
                    src="/images/base.svg"
                    alt="Base"
                    w="18px"
                    h="18px"
                  />
                }
              >
                Switch to Base
              </Button>
            ) : (
              <Button
                w="full"
                variant={
                  activeTab === "deposit"
                    ? needsApproval
                      ? "yellow"
                      : "secondary"
                    : "primary"
                }
                size="lg"
                h="48px"
                isDisabled={
                  !amount ||
                  parseFloat(amount) <= 0 ||
                  hasInsufficientBalance ||
                  isBusy
                }
                isLoading={isBusy}
                loadingText={getButtonLabel()}
                onClick={handleAction}
              >
                {getButtonLabel()}
              </Button>
            )}
          </VStack>
        </Box>

        {/* Vault link */}
        <Flex justify="center">
          <Link
            href={`https://basescan.org/address/${WCHAN_VAULT_ADDR}`}
            isExternal
            display="inline-flex"
            alignItems="center"
            gap={1}
            fontSize="xs"
            fontWeight="700"
            color="gray.500"
            _hover={{ color: "bauhaus.red" }}
          >
            Vault
            <ExternalLink size={12} />
          </Link>
        </Flex>
      </VStack>
    </Box>
  );
}
