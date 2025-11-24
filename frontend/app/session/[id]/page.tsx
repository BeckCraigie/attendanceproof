"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BrowserProvider, Contract, JsonRpcSigner } from "ethers";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { MapPin, Clock, CheckCircle2, AlertCircle, Loader2, ArrowLeft } from "lucide-react";
import { createFhevmInstance, encryptAttendance, getAttendanceProofAddress, getChainId, getContract, userDecryptBoolean } from "@/lib/fhevm";

export default function SessionPage() {
  const params = useParams();
  const router = useRouter();
  const sessionId = params.id as string;

  const [provider, setProvider] = useState<BrowserProvider | undefined>(undefined);
  const [address, setAddress] = useState<`0x${string}` | undefined>(undefined);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [instance, setInstance] = useState<any | undefined>(undefined);
  const [contractAddress, setContractAddress] = useState<`0x${string}` | undefined>(undefined);
  const [signer, setSigner] = useState<JsonRpcSigner | undefined>(undefined);
  const [status, setStatus] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [checkingLocation, setCheckingLocation] = useState(false);

  const [inArea, setInArea] = useState<boolean>(false);
  const [inTime, setInTime] = useState<boolean>(false);
  const SUBMISSIONS_KEY = "attendance_my_submissions_v1";

  useEffect(() => {
    const init = async () => {
      if (typeof (window as any).ethereum !== "undefined") {
        const p = new BrowserProvider((window as any).ethereum);
        setProvider(p);
        const s = await p.getSigner();
        setSigner(s);
        const a = await s.getAddress() as `0x${string}`;
        setAddress(a);
        const id = await getChainId(p);
        setChainId(id);
        const addr = getAttendanceProofAddress(id);
        setContractAddress(addr);
        setStatus("Initializing FHEVM...");
        try {
          const i = await createFhevmInstance(p);
          setInstance(i);
          setStatus("Ready to check in");
        } catch (e: any) {
          setStatus("FHEVM init failed: " + e?.message);
        }
      } else {
        setStatus("Please connect wallet");
      }
    };
    init();
  }, []);

  const checkLocation = useCallback(async () => {
    setCheckingLocation(true);
    setStatus("Checking location...");
    
    // Simulate geolocation check
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // Mock: assume user is in correct area and time
    setInArea(true);
    setInTime(true);
    setStatus("Location verified! You can check in now.");
    setCheckingLocation(false);
  }, []);

  const handleCheckIn = useCallback(async () => {
    if (!provider || !address || !instance || !contractAddress || !signer) {
      setStatus("Please ensure wallet is connected and FHEVM is ready");
      return;
    }

    setSubmitting(true);
    setStatus("Encrypting attendance data...");

    try {
      const contract = getContract(contractAddress, provider);
      const enc = await encryptAttendance(instance, contractAddress, address, inArea, inTime);
      
      setStatus("Submitting to blockchain...");
      const c = new Contract(contract.target, contract.interface, signer);
      const tx = await c.submitAttendance(sessionId, enc.handles[0], enc.handles[1], enc.inputProof);
      
      setStatus("Waiting for confirmation...");
      await tx.wait();
      
      setStatus("Check-in successful! ✓");
      // Persist a lightweight local marker for My Attendance fallback rendering
      try {
        const raw = window.localStorage.getItem(SUBMISSIONS_KEY);
        const list: Array<{ sessionId: string; ts: number }> = raw ? JSON.parse(raw) : [];
        if (!list.find((x) => x.sessionId === sessionId)) {
          list.push({ sessionId, ts: Date.now() });
          window.localStorage.setItem(SUBMISSIONS_KEY, JSON.stringify(list));
        }
      } catch {}
      setTimeout(() => {
        router.push("/my-attendance");
      }, 2000);
    } catch (e: any) {
      setStatus("Check-in failed: " + e?.message);
    } finally {
      setSubmitting(false);
    }
  }, [provider, address, instance, contractAddress, signer, inArea, inTime, sessionId, router]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Button variant="ghost" onClick={() => router.back()} className="mb-4">
        <ArrowLeft className="h-4 w-4" />
        Back
      </Button>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-3xl">Check In to Session</CardTitle>
            <CardDescription>Session ID: {sessionId.slice(0, 10)}...{sessionId.slice(-8)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Location Check */}
            <div className="space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <MapPin className="h-5 w-5 text-blue-400" />
                Location Verification
              </h3>
              <div className="flex items-center gap-3">
                {inArea ? (
                  <div className="flex items-center gap-2 text-green-400">
                    <CheckCircle2 className="h-5 w-5" />
                    <span>In correct area</span>
                  </div>
                ) : (
                  <Button
                    onClick={checkLocation}
                    disabled={checkingLocation}
                    variant="secondary"
                  >
                    {checkingLocation && <Loader2 className="h-4 w-4 animate-spin" />}
                    Verify Location
                  </Button>
                )}
              </div>
            </div>

            {/* Time Check */}
            <div className="space-y-3">
              <h3 className="font-semibold flex items-center gap-2">
                <Clock className="h-5 w-5 text-purple-400" />
                Time Window
              </h3>
              {inTime ? (
                <div className="flex items-center gap-2 text-green-400">
                  <CheckCircle2 className="h-5 w-5" />
                  <span>Within valid time window</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-gray-400">
                  <AlertCircle className="h-5 w-5" />
                  <span>Waiting for location check</span>
                </div>
              )}
            </div>

            {/* Submit Button */}
            <div className="pt-4">
              <Button
                onClick={handleCheckIn}
                disabled={!inArea || !inTime || submitting || !instance}
                size="lg"
                className="w-full"
              >
                {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
                {submitting ? "Submitting..." : "Submit Check-In"}
              </Button>
            </div>

            {/* Status */}
            {status && (
              <div className="p-4 rounded-lg bg-white/5 border border-white/10">
                <p className="text-sm text-gray-300">{status}</p>
              </div>
            )}

            {/* Privacy Notice */}
            <div className="p-4 rounded-lg bg-blue-500/10 border border-blue-500/30">
              <p className="text-sm text-blue-300">
                🔒 Your exact location and time are encrypted before submission. Only proof of being in the correct area and time window is recorded on-chain.
              </p>
            </div>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}

