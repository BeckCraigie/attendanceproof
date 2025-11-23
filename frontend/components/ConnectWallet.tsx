"use client";

import { useEffect, useState } from "react";
import { BrowserProvider } from "ethers";
import { Button } from "./ui/button";
import { Wallet } from "lucide-react";
import { truncateAddress } from "@/lib/utils";

export function ConnectWallet(props: { onConnected: (p: BrowserProvider, a: `0x${string}`) => void }) {
  const [address, setAddress] = useState<`0x${string}` | undefined>(undefined);
  const [provider, setProvider] = useState<BrowserProvider | undefined>(undefined);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined" && (window as any).ethereum) {
      const p = new BrowserProvider((window as any).ethereum);
      setProvider(p);

      // Listen for account changes
      (window as any).ethereum.on?.("accountsChanged", (accounts: string[]) => {
        if (accounts.length === 0) {
          setAddress(undefined);
        } else {
          setAddress(accounts[0] as `0x${string}`);
        }
      });
    }
  }, []);

  const connect = async () => {
    if (!provider) return;
    setConnecting(true);
    try {
      await provider.send("eth_requestAccounts", []);
      const signer = await provider.getSigner();
      const addr = await signer.getAddress() as `0x${string}`;
      setAddress(addr);
      props.onConnected(provider, addr);
    } finally {
      setConnecting(false);
    }
  };

  if (address) {
    return (
      <div className="flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 border border-white/20 backdrop-blur-sm">
        <div className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
        <span className="text-sm font-mono text-gray-200">{truncateAddress(address)}</span>
      </div>
    );
  }

  return (
    <Button onClick={connect} disabled={!provider || connecting} variant="default" size="default">
      <Wallet className="h-4 w-4" />
      {connecting ? "Connecting..." : "Connect Wallet"}
    </Button>
  );
}
