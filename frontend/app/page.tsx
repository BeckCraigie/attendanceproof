"use client";

import { useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract, ethers } from "ethers";
import Link from "next/link";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, MapPin, Users, ArrowRight } from "lucide-react";
import { createFhevmInstance, getAttendanceProofAddress, getChainId, getContract } from "@/lib/fhevm";
import { loadAllMeta } from "@/lib/sessionMeta";

export default function HomePage() {
  const [provider, setProvider] = useState<BrowserProvider | undefined>(undefined);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [instance, setInstance] = useState<any | undefined>(undefined);
  const [status, setStatus] = useState<string>("Not connected");
  const [sessions, setSessions] = useState<Array<{
    sessionId: string;
    courseId: string;
    instructor: string;
  }>>([]);
  const [contractAddress, setContractAddress] = useState<`0x${string}` | undefined>(undefined);
  const [metaMap, setMetaMap] = useState<Record<string, any>>({});
  const [refreshTrigger, setRefreshTrigger] = useState(0);

  useEffect(() => {
    const init = async () => {
      if (typeof (window as any).ethereum !== "undefined") {
        const p = new BrowserProvider((window as any).ethereum);
        setProvider(p);
        try {
          const id = await getChainId(p);
          setChainId(id);
          setStatus("Initializing FHEVM...");
          const i = await createFhevmInstance(p);
          setInstance(i);
          // resolve contract
          const addr = getAttendanceProofAddress(id);
          setContractAddress(addr);
          setStatus("FHEVM ready");
        } catch (e: any) {
          setStatus("Error: " + e?.message);
        }
      }
    };
    init();
  }, []);

  // Reload metadata from localStorage whenever refreshTrigger changes or on mount
  useEffect(() => {
    setMetaMap(loadAllMeta());
  }, [refreshTrigger]);

  // Aggressive auto-refresh every 2 seconds to catch new sessions
  useEffect(() => {
    const interval = setInterval(() => {
      setRefreshTrigger(prev => prev + 1);
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  // Auto-refresh when window regains focus (user returns from instructor page)
  useEffect(() => {
    const handleFocus = () => {
      setRefreshTrigger(prev => prev + 1);
    };
    window.addEventListener("focus", handleFocus);
    
    // Also refresh on storage events from other tabs
    const handleStorage = (e: StorageEvent) => {
      if (e.key === "attendance_sessions_meta_v1") {
        setRefreshTrigger(prev => prev + 1);
      }
    };
    window.addEventListener("storage", handleStorage);
    
    // Listen for session-created events from instructor page (same tab/window)
    const handleSessionCreated = () => {
      setRefreshTrigger(prev => prev + 1);
    };
    window.addEventListener("session-created", handleSessionCreated as EventListener);
    
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("session-created", handleSessionCreated as EventListener);
    };
  }, []);

  // Load sessions from BOTH chain events AND localStorage metadata
  useEffect(() => {
    if (!provider || !contractAddress) return;
    let mounted = true;
    let c: Contract | null = null;
    
    const loadSessions = async () => {
      try {
        c = getContract(contractAddress, provider) as unknown as Contract;
        
        // 1. Try to load from chain events first
        const filter = (c as Contract).filters.SessionCreated();
        const latest = await provider.getBlockNumber();
        const logs = await (c as Contract).queryFilter(filter, 0, latest);
        const chainSessions = logs.map((l) => {
          const { sessionId, courseId, instructor } = (l as any).args as any;
          return {
            sessionId: String(sessionId),
            courseId: String(courseId),
            instructor: String(instructor),
          };
        });
        
        console.log("🔗 Chain sessions from events:", chainSessions.length, chainSessions);
        
        // 2. Also load from localStorage and verify on-chain
        const localMeta = loadAllMeta();
        const localIds = Object.keys(localMeta);
        console.log("💾 LocalStorage sessions:", localIds.length, localIds);
        
        const localChecks = await Promise.all(
          localIds.map(async (id) => {
            try {
              const s = await (c as any).sessions(id);
              console.log(`  ✓ Checking ${id.slice(0,10)}... exists=${s?.exists}`);
              if (s?.exists) {
                return {
                  sessionId: id,
                  courseId: s.courseId || localMeta[id]?.courseId || "0x",
                  instructor: s.instructor || "",
                };
              }
            } catch (err) {
              console.log(`  ✗ Error checking ${id.slice(0,10)}...`, err);
            }
            return null;
          })
        );
        
        const validLocal = localChecks.filter(Boolean);
        console.log("✅ Valid local sessions verified on-chain:", validLocal.length, validLocal);
        
        // 3. Merge chain and local results (dedup by sessionId)
        const sessionMap = new Map<string, any>();
        chainSessions.forEach(s => sessionMap.set(s.sessionId, s));
        localChecks.forEach(s => {
          if (s && !sessionMap.has(s.sessionId)) {
            sessionMap.set(s.sessionId, s);
          }
        });
        
        const finalSessions = Array.from(sessionMap.values()).reverse();
        console.log("🎯 Final merged sessions:", finalSessions.length, finalSessions);
        
        if (mounted) {
          setSessions(finalSessions);
        }
        
        // 4. Setup live event listener
        const handler = (sessionId: string, courseId: string, instructor: string) => {
          console.log("📡 New session event received:", sessionId);
          setSessions((prev) => {
            if (prev.find((s) => s.sessionId === sessionId)) return prev;
            return [{ sessionId, courseId, instructor }, ...prev];
          });
        };
        (c as Contract).on(filter, handler);
      } catch (e) {
        console.error("❌ Failed to load sessions:", e);
      }
    };
    
    loadSessions();
    
    return () => {
      mounted = false;
      if (c) {
        try {
          const filter = (c as Contract).filters.SessionCreated();
          (c as Contract).removeAllListeners(filter);
        } catch {}
      }
    };
  }, [provider, contractAddress, refreshTrigger]);

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: {
        staggerChildren: 0.1,
      },
    },
  };

  const item = {
    hidden: { opacity: 0, y: 20 },
    show: { opacity: 1, y: 0 },
  };

  return (
    <div className="space-y-8">
      {/* Hero Section */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="text-center space-y-4 py-12"
      >
        <h1 className="text-5xl font-bold bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
          Privacy-Preserving Attendance
        </h1>
        <p className="text-xl text-gray-400 max-w-3xl mx-auto">
          🔒 Your exact location and time are encrypted before submission. Only proof of being in the correct area and time window is recorded on-chain.
        </p>
        <div className="flex items-center justify-center gap-4 text-sm">
          {chainId && (
            <div className="px-4 py-2 rounded-lg bg-blue-500/20 border border-blue-500/30">
              Chain: {chainId}
            </div>
          )}
          <div className={`px-4 py-2 rounded-lg ${instance ? 'bg-green-500/20 border-green-500/30' : 'bg-gray-500/20 border-gray-500/30'}`}>
            {status}
          </div>
        </div>
      </motion.div>

      {/* Sessions Grid from chain */}
      <div className="text-sm text-gray-400 px-1">Found {sessions.length} session(s)</div>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
        {sessions.map((s) => {
          const meta = metaMap[s.sessionId] || {};
          const displayName = meta.name || "Unnamed Course";
          const subject = meta.subject || "Subject (encrypted)";
          const when =
            meta.start && meta.end
              ? `${new Date(meta.start * 1000).toLocaleString()} - ${new Date(meta.end * 1000).toLocaleTimeString()}`
              : "Time (encrypted)";
          return (
            <div key={s.sessionId} className="rounded-xl bg-white/5 border border-white/10 p-5 hover:border-blue-400/40 transition-colors">
              <div className="space-y-1">
                <div className="text-lg font-semibold">{displayName}</div>
                <div className="text-sm text-gray-400">{subject}</div>
              </div>
              <div className="mt-4 space-y-2 text-sm">
                <div className="flex items-center gap-2 text-gray-300">
                  <Clock className="h-4 w-4 text-blue-400" />
                  <span>{when}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-300">
                  <MapPin className="h-4 w-4 text-purple-400" />
                  <span>{meta?.radius ? `Geofence ~${meta.radius}m (Encrypted)` : "Location (Encrypted)"}</span>
                </div>
              </div>
              <Link href={`/session/${s.sessionId}`} className="block mt-5">
                <Button className="w-full" variant="default">
                  Check In
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          );
        })}
      </div>
      {sessions.length === 0 && (
        <div className="text-center text-gray-500 py-8">No sessions found yet</div>
      )}

      {/* Info Section */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.5 }}
        className="grid md:grid-cols-3 gap-6 mt-12"
      >
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">🔒 Private Location</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-400">
              Your exact GPS coordinates are never stored on-chain, only encrypted proof of being in the correct area.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">⏰ Hidden Time</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-400">
              Precise check-in time remains encrypted, only proof of being within the time window is recorded.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">🎓 Verifiable Proof</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-gray-400">
              Cryptographically prove attendance to instructors without revealing sensitive personal data.
            </p>
          </CardContent>
        </Card>
      </motion.div>
    </div>
  );
}
