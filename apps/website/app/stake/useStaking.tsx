"use client";

import { useState, useEffect, useCallback } from "react";
import { useToast } from "@chakra-ui/react";
import { transactionError } from "../utils/transactionError";
import {
  useAccount,
  useChainId,
  useSwitchChain,
  useReadContract,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { erc20Abi, parseUnits } from "viem";
import { useVaultData } from "../contexts/VaultDataContext";
import { useTokenData } from "../contexts/TokenDataContext";
import { wchanVaultAbi } from "./abi";
import {
  STAKE_CHAIN_ID,
  WCHAN_VAULT_ADDR,
  WCHAN_TOKEN_ADDR,
} from "./constants";

type TabType = "deposit" | "withdraw";

export const PENALTY_DURATION = 7 * 24 * 60 * 60; // 7 days in seconds

function stakeSuccess(toast: ReturnType<typeof useToast>, hash: string, title: string, message: string) {
  toast({
    title,
    description: (
      <>
        {message}{" "}
        <a
          href={`https://basescan.org/tx/${hash}`}
          target="_blank"
          rel="noopener noreferrer"
          style={{ textDecoration: "underline" }}
        >
          View on BaseScan
        </a>
      </>
    ),
    status: "success",
    duration: 10000,
    isClosable: true,
    position: "bottom-right",
  });
}

export function useStaking() {
  const [activeTab, setActiveTab] = useState<TabType>("deposit");
  const [amount, setAmount] = useState("");
  const [sliderValue, setSliderValue] = useState(0);
  const toast = useToast();

  const { address, isConnected: isWalletConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain } = useSwitchChain();
  const isWrongChain = isWalletConnected && chainId !== STAKE_CHAIN_ID;

  const {
    vaultData,
    isLoading: isVaultLoading,
    refetchVaultData,
  } = useVaultData();

  const { tokenData } = useTokenData();
  const tokenPrice = tokenData?.priceRaw ?? 0;

  // ETH price for WETH rewards USD display
  const [ethPrice, setEthPrice] = useState<number>(0);
  useEffect(() => {
    const fetchEthPrice = async () => {
      try {
        const res = await fetch("/api/eth-price");
        const data = await res.json();
        if (data?.ethereum?.usd) setEthPrice(data.ethereum.usd);
      } catch {
        // silent
      }
    };
    fetchEthPrice();
    const interval = setInterval(fetchEthPrice, 30_000);
    return () => clearInterval(interval);
  }, []);

  const { data: wchanBalance, refetch: refetchWchan } = useReadContract({
    address: WCHAN_TOKEN_ADDR,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 2000 },
  });

  // sWCHAN (staked) balance
  const { data: stakedBalance, refetch: refetchStaked } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 2000 },
  });

  // WCHAN allowance for vault
  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    address: WCHAN_TOKEN_ADDR,
    abi: erc20Abi,
    functionName: "allowance",
    args: address ? [address, WCHAN_VAULT_ADDR] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 2000 },
  });

  // Penalty info
  const { data: penaltyBps } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "getPenaltyBps",
    args: address ? [address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  const { data: lastDepositTs } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "lastDepositTimestamp",
    args: address ? [address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  // Preview deposit (WCHAN -> sWCHAN)
  const parsedAmount =
    amount && parseFloat(amount) > 0 ? parseUnits(amount, 18) : undefined;

  const { data: previewShares } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "previewDeposit",
    args: parsedAmount ? [parsedAmount] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: activeTab === "deposit" && !!parsedAmount },
  });

  // Preview redeem net (sWCHAN -> WCHAN, after penalty)
  const { data: previewAssetsNet } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "previewRedeemNet",
    args: parsedAmount && address ? [parsedAmount, address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: {
      enabled: activeTab === "withdraw" && !!parsedAmount && !!address,
    },
  });

  // Write contracts
  const {
    writeContract: writeApprove,
    data: approveTxHash,
    isPending: isApproving,
    reset: resetApprove,
  } = useWriteContract();

  const {
    writeContract: writeDeposit,
    data: depositTxHash,
    isPending: isDepositing,
    reset: resetDeposit,
  } = useWriteContract();

  const {
    writeContract: writeRedeem,
    data: redeemTxHash,
    isPending: isRedeeming,
    reset: resetRedeem,
  } = useWriteContract();

  // WETH rewards
  const { data: earnedWeth, refetch: refetchEarned } = useReadContract({
    address: WCHAN_VAULT_ADDR,
    abi: wchanVaultAbi,
    functionName: "earned",
    args: address ? [address] : undefined,
    chainId: STAKE_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 5000 },
  });

  const {
    writeContract: writeClaim,
    data: claimTxHash,
    isPending: isClaiming,
    reset: resetClaim,
  } = useWriteContract();

  const { isLoading: isClaimConfirming, isSuccess: isClaimConfirmed } =
    useWaitForTransactionReceipt({ hash: claimTxHash });

  const { isLoading: isApproveConfirming, isSuccess: isApproveConfirmed } =
    useWaitForTransactionReceipt({ hash: approveTxHash });

  const { isLoading: isDepositConfirming, isSuccess: isDepositConfirmed } =
    useWaitForTransactionReceipt({ hash: depositTxHash });

  const { isLoading: isRedeemConfirming, isSuccess: isRedeemConfirmed } =
    useWaitForTransactionReceipt({ hash: redeemTxHash });

  // Derived state
  const currentBalance = activeTab === "deposit" ? wchanBalance : stakedBalance;
  const currentSymbol = activeTab === "deposit" ? "WCHAN" : "sWCHAN";

  const needsApproval =
    activeTab === "deposit" &&
    parsedAmount !== undefined &&
    allowance !== undefined &&
    (allowance as bigint) < parsedAmount;

  const hasInsufficientBalance =
    parsedAmount !== undefined &&
    currentBalance !== undefined &&
    parsedAmount > (currentBalance as bigint);

  const isBusy =
    isApproving ||
    isApproveConfirming ||
    isDepositing ||
    isDepositConfirming ||
    isRedeeming ||
    isRedeemConfirming;

  const penaltyPct =
    penaltyBps !== undefined ? Number(penaltyBps as bigint) / 100 : 0;

  const zeroPenaltyDate =
    lastDepositTs !== undefined && (lastDepositTs as bigint) > 0n
      ? new Date(
          (Number(lastDepositTs as bigint) + PENALTY_DURATION) * 1000
        )
      : null;

  // After approve confirms
  useEffect(() => {
    if (isApproveConfirmed) {
      refetchAllowance().then(() => {
        toast({
          title: "Approval confirmed",
          description: "You can now deposit your WCHAN.",
          status: "success",
          duration: 3000,
          isClosable: true,
          position: "bottom-right",
        });
        resetApprove();
      });
    }
  }, [isApproveConfirmed, refetchAllowance, toast, resetApprove]);

  // After deposit confirms
  useEffect(() => {
    if (isDepositConfirmed && depositTxHash) {
      refetchWchan();
      refetchStaked();
      refetchAllowance();
      refetchVaultData();
      setAmount("");
      stakeSuccess(toast, depositTxHash, "Deposit successful", "Your WCHAN has been staked.");
      resetDeposit();
    }
  }, [
    isDepositConfirmed,
    depositTxHash,
    refetchWchan,
    refetchStaked,
    refetchAllowance,
    refetchVaultData,
    toast,
    resetDeposit,
  ]);

  // After redeem confirms
  useEffect(() => {
    if (isRedeemConfirmed && redeemTxHash) {
      refetchWchan();
      refetchStaked();
      refetchVaultData();
      setAmount("");
      stakeSuccess(toast, redeemTxHash, "Withdrawal successful", "Your WCHAN has been unstaked.");
      resetRedeem();
    }
  }, [
    isRedeemConfirmed,
    redeemTxHash,
    refetchWchan,
    refetchStaked,
    refetchVaultData,
    toast,
    resetRedeem,
  ]);

  // After claim confirms
  useEffect(() => {
    if (isClaimConfirmed && claimTxHash) {
      refetchEarned();
      stakeSuccess(toast, claimTxHash, "WETH claimed", "Your WETH rewards have been claimed.");
      resetClaim();
    }
  }, [isClaimConfirmed, claimTxHash, refetchEarned, toast, resetClaim]);

  const handleAmountChange = (val: string) => {
    if (val === "" || /^\d*\.?\d*$/.test(val)) {
      setAmount(val);
      if (
        val === "" ||
        parseFloat(val) === 0 ||
        !currentBalance ||
        (currentBalance as bigint) === 0n
      ) {
        setSliderValue(0);
      } else {
        try {
          const parsed = parseUnits(val, 18);
          const bal = currentBalance as bigint;
          const pct = Number((parsed * 100n) / bal);
          setSliderValue(Math.min(pct, 100));
        } catch {
          setSliderValue(0);
        }
      }
    }
  };

  const handleApprove = useCallback(() => {
    writeApprove(
      {
        address: WCHAN_TOKEN_ADDR,
        abi: erc20Abi,
        functionName: "approve",
        args: [WCHAN_VAULT_ADDR, parsedAmount!],
        chainId: STAKE_CHAIN_ID,
      },
      {
        onError: transactionError(toast, "Approval failed"),
      }
    );
  }, [writeApprove, parsedAmount, toast]);

  const handleDeposit = useCallback(() => {
    if (!parsedAmount || !address) return;
    writeDeposit(
      {
        address: WCHAN_VAULT_ADDR,
        abi: wchanVaultAbi,
        functionName: "deposit",
        args: [parsedAmount, address],
        chainId: STAKE_CHAIN_ID,
      },
      {
        onError: transactionError(toast, "Deposit failed"),
      }
    );
  }, [parsedAmount, address, writeDeposit, toast]);

  const handleRedeem = useCallback(() => {
    if (!parsedAmount || !address) return;
    writeRedeem(
      {
        address: WCHAN_VAULT_ADDR,
        abi: wchanVaultAbi,
        functionName: "redeem",
        args: [parsedAmount, address, address],
        chainId: STAKE_CHAIN_ID,
      },
      {
        onError: transactionError(toast, "Withdrawal failed"),
      }
    );
  }, [parsedAmount, address, writeRedeem, toast]);

  const handleClaim = useCallback(() => {
    writeClaim(
      {
        address: WCHAN_VAULT_ADDR,
        abi: wchanVaultAbi,
        functionName: "claimRewards",
        chainId: STAKE_CHAIN_ID,
      },
      {
        onError: transactionError(toast, "Claim failed"),
      }
    );
  }, [writeClaim, toast]);

  return {
    activeTab, setActiveTab, amount, setAmount, sliderValue, setSliderValue, toast,
    address, isWalletConnected, switchChain, isWrongChain, vaultData,
    isVaultLoading, refetchVaultData, tokenPrice, ethPrice, refetchWchan, stakedBalance,
    refetchStaked, refetchAllowance, lastDepositTs, parsedAmount, previewShares,
    previewAssetsNet, approveTxHash, isApproving, depositTxHash, isDepositing,
    redeemTxHash, isRedeeming, earnedWeth, isClaiming, isClaimConfirming,
    isApproveConfirming, isDepositConfirming, isRedeemConfirming, currentBalance,
    currentSymbol, needsApproval, hasInsufficientBalance, isBusy, penaltyPct,
    zeroPenaltyDate, handleAmountChange, handleApprove, handleDeposit, handleRedeem,
    handleClaim,
  };
}
