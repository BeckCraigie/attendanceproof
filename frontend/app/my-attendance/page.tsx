"use client";

import { useCallback, useEffect, useState } from "react";
import { BrowserProvider, Contract, JsonRpcSigner } from "ethers";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle2, XCircle, Loader2, Eye, EyeOff } from "lucide-react";
import { createFhevmInstance, getAttendanceProofAddress, getChainId, getContract, userDecryptBoolean } from "@/lib/fhevm";
import { loadAllMeta } from "@/lib/sessionMeta";

type AttendanceRecord = {
  sessionId: string;
  courseName: string;
  date: string;
  handle?: string;
  decrypted?: boolean;
  attended?: boolean;
};

export default function MyAttendancePage() {
  const [provider, setProvider] = useState<BrowserProvider | undefined>(undefined);
  const [address, setAddress] = useState<`0x${string}` | undefined>(undefined);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [instance, setInstance] = useState<any | undefined>(undefined);
  const [contractAddress, setContractAddress] = useState<`0x${string}` | undefined>(undefined);
  const [signer, setSigner] = useState<JsonRpcSigner | undefined>(undefined);
  const [status, setStatus] = useState<string>("");
  const [decrypting, setDecrypting] = useState<string | null>(null);

  // Real attendance records for current user (from AttendanceSubmitted events)
  const [records, setRecords] = useState<AttendanceRecord[]>([]);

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
          setStatus("Ready");
        } catch (e: any) {
          setStatus("FHEVM init failed: " + e?.message);
        }
      }
    };
    init();
  }, []);

  // Load user's submitted attendance sessions from chain events
  useEffect(() => {
    if (!provider || !contractAddress || !address) return;
    let mounted = true;
    let c: Contract | null = null;
    const run = async () => {
      try {
        setStatus("Loading your attendance records...");
        c = getContract(contractAddress, provider) as unknown as Contract;
        // filter AttendanceSubmitted(sessionId, student)
        const filter = (c as Contract).filters.AttendanceSubmitted(null, address);
        const latest = await provider.getBlockNumber();
        const logs = await (c as Contract).queryFilter(filter, 0, latest);
        // unique by sessionId
        const seen = new Set<string>();
        const metas = loadAllMeta();
        const items: AttendanceRecord[] = [];
        logs.forEach((l) => {
          const { sessionId } = (l as any).args as any;
          const sid = String(sessionId);
          if (seen.has(sid)) return;
          seen.add(sid);
          const meta = metas[sid];
          const courseName = meta?.name || "Unnamed Course";
          const date = meta?.start
            ? `${new Date(meta.start * 1000).toLocaleString()}`
            : "Time (encrypted)";
          items.push({ sessionId: sid, courseName, date });
        });
        // Fallback: merge local submissions, BUT verify the session exists on the CURRENT contract
        try {
          const raw = window.localStorage.getItem("attendance_my_submissions_v1");
          const locals: Array<{ sessionId: string; ts: number }> = raw ? JSON.parse(raw) : [];
          const contractForVerify = c as Contract;
          const verified = await Promise.all(
            locals.map(async ({ sessionId }) => {
              if (seen.has(sessionId)) return null;
              try {
                const s = await (contractForVerify as any).sessions(sessionId);
                const exists: boolean = (s?.exists ?? s?.[3]) === true;
                if (!exists) return null;
              } catch {
                return null;
              }
              seen.add(sessionId);
              const meta = metas[sessionId];
              const courseName = meta?.name || "Unnamed Course";
              const date = meta?.start
                ? `${new Date(meta.start * 1000).toLocaleString()}`
                : "Time (encrypted)";
              return { sessionId, courseName, date } as AttendanceRecord;
            })
          );
          verified.forEach((v) => v && items.push(v));
        } catch {}
        if (mounted) {
          setRecords(items.reverse());
          setStatus("Ready");
        }
        // live update
        const handler = (sessionId: string, student: string) => {
          if (student.toLowerCase() !== address.toLowerCase()) return;
          const sid = String(sessionId);
          const meta = loadAllMeta()[sid];
          setRecords((prev) => {
            if (prev.find((r) => r.sessionId === sid)) return prev;
            return [
              {
                sessionId: sid,
                courseName: meta?.name || "Unnamed Course",
                date: meta?.start ? `${new Date(meta.start * 1000).toLocaleString()}` : "Time (encrypted)",
              },
              ...prev,
            ];
          });
        };
        (c as Contract).on((c as Contract).filters.AttendanceSubmitted(null, null), handler);
      } catch (e: any) {
        setStatus("Failed to load attendance: " + e?.message);
      }
    };
    run();
    return () => {
      mounted = false;
      if (c) {
        try {
          (c as Contract).removeAllListeners((c as Contract).filters.AttendanceSubmitted(null, null));
        } catch {}
      }
    };
  }, [provider, contractAddress, address]);

  const decryptAttendance = useCallback(async (sessionId: string) => {
    if (!provider || !address || !instance || !contractAddress || !signer) {
      setStatus("Please connect wallet");
      return;
    }

    setDecrypting(sessionId);
    setStatus(`Fetching encrypted record...`);

    try {
      const contract = getContract(contractAddress, signer);
      const handle = await contract.myAttendance(sessionId);
      
      setStatus(`Decrypting with user key...`);
      const attended = await userDecryptBoolean(instance, contractAddress, handle, signer);
      
      setRecords(prev => prev.map(r => 
        r.sessionId === sessionId 
          ? { ...r, handle, decrypted: true, attended }
          : r
      ));
      setStatus(`Decryption complete`);
    } catch (e: any) {
      setStatus(`Decrypt failed: ${e?.message}`);
    } finally {
      setDecrypting(null);
    }
  }, [provider, address, instance, contractAddress, signer]);

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1 },
    },
  };

  const item = {
    hidden: { opacity: 0, x: -20 },
    show: { opacity: 1, x: 0 },
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-2"
      >
        <h1 className="text-4xl font-bold">My Attendance</h1>
        <p className="text-gray-400">
          View your encrypted attendance records. Only you can decrypt them.
        </p>
      </motion.div>

      {status && (
        <div className="p-4 rounded-lg bg-white/5 border border-white/10">
          <p className="text-sm text-gray-300">{status}</p>
        </div>
      )}

      <div className="space-y-2 text-sm text-gray-400">Found {records.length} record(s)</div>
      <div className="space-y-4">
        {records.map((record) => (
          <div key={record.sessionId}>
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle>{record.courseName}</CardTitle>
                    <CardDescription>{record.date}</CardDescription>
                  </div>
                  {record.decrypted && (
                    record.attended ? (
                      <div className="flex items-center gap-2 text-green-400 bg-green-500/20 px-3 py-1 rounded-lg">
                        <CheckCircle2 className="h-4 w-4" />
                        <span className="text-sm font-medium">Attended</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2 text-red-400 bg-red-500/20 px-3 py-1 rounded-lg">
                        <XCircle className="h-4 w-4" />
                        <span className="text-sm font-medium">Not Attended</span>
                      </div>
                    )
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {record.decrypted ? (
                  <div className="space-y-2">
                    <div className="text-xs text-gray-500 font-mono break-all">
                      Handle: {record.handle?.slice(0, 20)}...
                    </div>
                    <p className="text-sm text-gray-400">
                      ✓ Your attendance has been verified and decrypted
                    </p>
                  </div>
                ) : (
                  <Button
                    onClick={() => decryptAttendance(record.sessionId)}
                    disabled={decrypting === record.sessionId || !instance}
                    variant="secondary"
                    className="w-full"
                  >
                    {decrypting === record.sessionId ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Decrypting...
                      </>
                    ) : (
                      <>
                        <Eye className="h-4 w-4" />
                        Decrypt Attendance
                      </>
                    )}
                  </Button>
                )}
              </CardContent>
            </Card>
          </div>
        ))}
      </div>

      {records.length === 0 && (
        <Card>
          <CardContent className="py-12 text-center">
            <p className="text-gray-400">No attendance records found</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

