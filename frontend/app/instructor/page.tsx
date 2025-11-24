"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { BrowserProvider, Contract, JsonRpcSigner, ethers } from "ethers";
import { motion } from "framer-motion";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Plus, Users, Loader2, Eye, CalendarClock, NotebookPen } from "lucide-react";
import { createFhevmInstance, getAttendanceProofAddress, getChainId, getContract, userDecryptUint } from "@/lib/fhevm";
import { loadAllMeta, saveMeta } from "@/lib/sessionMeta";

type CreatedSession = {
  id: string;
  courseId: string;
  name: string;
  subject?: string;
  start?: number;
  end?: number;
  created: boolean;
  aggregateHandle?: string;
  aggregateClear?: string;
};

export default function InstructorPage() {
  const [provider, setProvider] = useState<BrowserProvider | undefined>(undefined);
  const [address, setAddress] = useState<`0x${string}` | undefined>(undefined);
  const [chainId, setChainId] = useState<number | undefined>(undefined);
  const [instance, setInstance] = useState<any | undefined>(undefined);
  const [contractAddress, setContractAddress] = useState<`0x${string}` | undefined>(undefined);
  const [signer, setSigner] = useState<JsonRpcSigner | undefined>(undefined);
  const [status, setStatus] = useState<string>("");
  const [creating, setCreating] = useState(false);

  // Human-friendly fields
  const [courseName, setCourseName] = useState<string>("");
  const [subject, setSubject] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [startTime, setStartTime] = useState<string>(""); // ISO string from <input type=\"datetime-local\">
  const [endTime, setEndTime] = useState<string>("");
  const [centerLat, setCenterLat] = useState<string>("");
  const [centerLng, setCenterLng] = useState<string>("");
  const [radiusMeters, setRadiusMeters] = useState<string>("");

  const [sessions, setSessions] = useState<CreatedSession[]>([]);

  useEffect(() => {
    const init = async () => {
      if (typeof window.ethereum !== "undefined") {
        const p = new BrowserProvider(window.ethereum as any);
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

  // Load sessions created by this instructor from chain events (plus local cache fallback)
  useEffect(() => {
    if (!provider || !contractAddress || !address) return;
    let mounted = true;
    let c: Contract | null = null;
    const run = async () => {
      try {
        setStatus("Loading your sessions...");
        c = getContract(contractAddress, provider) as unknown as Contract;
        // filter SessionCreated(sessionId, courseId, instructor)
        const filter = (c as Contract).filters.SessionCreated(null, null, address);
        const latest = await provider.getBlockNumber();
        const logs = await (c as Contract).queryFilter(filter, 0, latest);
        const metas = loadAllMeta();
        const items: CreatedSession[] = (logs as any[]).map((l) => {
          const { sessionId, courseId } = (l.args as any);
          const sid = String(sessionId);
          const meta = metas[sid];
          return {
            id: sid,
            courseId: String(courseId),
            name: meta?.name || "Unnamed Course",
            subject: meta?.subject,
            start: meta?.start,
            end: meta?.end,
            created: true
          };
        });
        // Only include local metas that actually exist on the CURRENT contract
        const existingIds = new Set(items.map((it) => it.id));
        const localCandidates = Object.values(metas).filter((m) => !existingIds.has(m.sessionId));
        try {
          const verifiedLocals = await Promise.all(
            localCandidates.map(async (m) => {
              try {
                const s = await (c as Contract).sessions(m.sessionId);
                const exists: boolean = (s as any)?.exists ?? Boolean((s as any)?.[3]);
                if (!exists) return null;
                return {
                  id: m.sessionId,
                  courseId: m.courseId,
                  name: m.name || "Unnamed Course",
                  subject: m.subject,
                  start: m.start,
                  end: m.end,
                  created: true
                } as CreatedSession;
              } catch {
                return null;
              }
            })
          );
          verifiedLocals.forEach((x) => x && items.push(x));
        } catch {}
        if (mounted) {
          // newest first
          setSessions(items.reverse());
          setStatus("Ready");
        }
        // live update on new creations
        const handler = (sessionId: string, courseId: string, instr: string) => {
          if (instr.toLowerCase() !== address.toLowerCase()) return;
          const sid = String(sessionId);
          const meta = loadAllMeta()[sid];
          setSessions((prev) => {
            if (prev.find((r) => r.id === sid)) return prev;
            return [
              {
                id: sid,
                courseId: String(courseId),
                name: meta?.name || "Unnamed Course",
                subject: meta?.subject,
                start: meta?.start,
                end: meta?.end,
                created: true
              },
              ...prev
            ];
          });
        };
        (c as Contract).on((c as Contract).filters.SessionCreated(null, null, address), handler);
      } catch (e: any) {
        setStatus("Failed to load sessions: " + e?.message);
      }
    };
    run();
    return () => {
      mounted = false;
      if (c) {
        try {
          (c as Contract).removeAllListeners((c as Contract).filters.SessionCreated(null, null, address));
        } catch {}
      }
    };
  }, [provider, contractAddress, address]);

  // Derive bytes32 from human fields (preview)
  const derived = useMemo(() => {
    try {
      const s = Math.floor(new Date(startTime).getTime() / 1000);
      const e = Math.floor(new Date(endTime).getTime() / 1000);
      const lat = Math.round(parseFloat(centerLat) * 1e6); // micro-degrees
      const lng = Math.round(parseFloat(centerLng) * 1e6);
      const r = Math.round(parseFloat(radiusMeters));

      const abi = ethers.AbiCoder.defaultAbiCoder();
      const policyEncoded = abi.encode(
        ["int32", "int32", "uint32", "uint64", "uint64"],
        [lat || 0, lng || 0, r || 0, s || 0, e || 0]
      );
      const policyHash = ethers.keccak256(policyEncoded);

      const courseId = ethers.keccak256(ethers.toUtf8Bytes(courseName || "Unnamed Course"));
      const sessionId = ethers.keccak256(
        abi.encode(["bytes32", "uint64", "uint64"], [courseId, s || 0, e || 0])
      );

      return { sessionId, courseId, policyHash, s, e };
    } catch {
      return { sessionId: "", courseId: "", policyHash: "", s: 0, e: 0 };
    }
  }, [courseName, startTime, endTime, centerLat, centerLng, radiusMeters]);

  const createSession = useCallback(async () => {
    if (!provider || !contractAddress || !signer) {
      setStatus("Please connect wallet");
      return;
    }
    if (!derived.sessionId || !derived.courseId || !derived.policyHash) {
      setStatus("Please complete the form (name, time window, optional geofence)");
      return;
    }

    setCreating(true);
    setStatus("Creating session...");

    try {
      const contract = getContract(contractAddress, provider);
      const c = new Contract(contract.target, contract.interface, signer);
      const tx = await c.createSession(derived.sessionId, derived.courseId, derived.policyHash);
      setStatus("Waiting for confirmation...");
      await tx.wait();
      setStatus("Session created successfully!");
      
      console.log("✅ Transaction confirmed! SessionId:", derived.sessionId);
      
      // persist human-friendly metadata locally for UI rendering
      const meta = {
        sessionId: derived.sessionId,
        courseId: derived.courseId,
        name: courseName || "Unnamed Course",
        subject,
        description,
        start: derived.s,
        end: derived.e,
        // store geofence as micro-deg if provided
        centerLat: centerLat ? Math.round(parseFloat(centerLat) * 1e6) : undefined,
        centerLng: centerLng ? Math.round(parseFloat(centerLng) * 1e6) : undefined,
        radius: radiusMeters ? Math.round(parseFloat(radiusMeters)) : undefined,
      };
      
      console.log("💾 Saving metadata to localStorage:", meta);
      saveMeta(meta);
      
      // Verify it was saved
      const saved = window.localStorage.getItem("attendance_sessions_meta_v1");
      console.log("📦 LocalStorage after save:", saved ? JSON.parse(saved) : null);
      
      // Broadcast to other components/tabs that a new session was created
      console.log("📡 Broadcasting session-created event");
      window.dispatchEvent(new CustomEvent("session-created", { detail: { sessionId: derived.sessionId } }));
      
      setSessions(prev => [
        ...prev,
        {
          id: derived.sessionId,
          courseId: derived.courseId,
          name: courseName || "Unnamed Course",
          subject,
          start: derived.s,
          end: derived.e,
          created: true
        },
      ]);

      // Reset human-friendly fields
      setCourseName("");
      setSubject("");
      setDescription("");
      setStartTime("");
      setEndTime("");
      setCenterLat("");
      setCenterLng("");
      setRadiusMeters("");
    } catch (e: any) {
      setStatus("Create failed: " + e?.message);
    } finally {
      setCreating(false);
    }
  }, [provider, contractAddress, signer, derived, courseName, subject]);

  const fetchAggregate = useCallback(async (sessionId: string) => {
    if (!provider || !contractAddress) return;
    setStatus(`Fetching aggregate for session...`);
    try {
      const contract = getContract(contractAddress, provider);
      const handle = await contract.sessionAggregate(sessionId);
      setSessions(prev => prev.map(s =>
        s.id === sessionId ? { ...s, aggregateHandle: handle } : s
      ));
      setStatus(`Aggregate handle retrieved`);
    } catch (e: any) {
      setStatus(`Fetch failed: ${e?.message}`);
    }
  }, [provider, contractAddress]);

  const decryptAggregate = useCallback(async (sessionId: string, handle: string) => {
    if (!instance || !contractAddress || !signer) return;
    setStatus(`Decrypting aggregate...`);
    try {
      const count = await userDecryptUint(instance, contractAddress, handle, signer);
      setSessions(prev => prev.map(s =>
        s.id === sessionId ? { ...s, aggregateClear: count.toString() } : s
      ));
      setStatus(`Decryption complete: ${count} students`);
    } catch (e: any) {
      setStatus(`Decrypt failed: ${e?.message}`);
    }
  }, [instance, contractAddress, signer]);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-2"
      >
        <h1 className="text-4xl font-bold">Instructor Dashboard</h1>
        <p className="text-gray-400">
          Create sessions and view encrypted attendance aggregates
        </p>
      </motion.div>

      {status && (
        <div className="p-4 rounded-lg bg-white/5 border border-white/10">
          <p className="text-sm text-gray-300">{status}</p>
        </div>
      )}

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Create Session (human-friendly) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Plus className="h-5 w-5" />
              Create New Session
            </CardTitle>
            <CardDescription>Enter human-friendly info; we’ll hash it to bytes32 on submit</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Course Name</label>
                <Input value={courseName} onChange={e => setCourseName(e.target.value)} placeholder="e.g. Introduction to Cryptography" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Subject</label>
                <Input value={subject} onChange={e => setSubject(e.target.value)} placeholder="e.g. CS / Cryptography" />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Short Description</label>
              <Input value={description} onChange={e => setDescription(e.target.value)} placeholder="Optional" />
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2"><CalendarClock className="h-4 w-4" />Start Time</label>
                <Input type="datetime-local" value={startTime} onChange={e => setStartTime(e.target.value)} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2"><CalendarClock className="h-4 w-4" />End Time</label>
                <Input type="datetime-local" value={endTime} onChange={e => setEndTime(e.target.value)} />
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Center Lat</label>
                <Input value={centerLat} onChange={e => setCenterLat(e.target.value)} placeholder="e.g. 37.7749" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Center Lng</label>
                <Input value={centerLng} onChange={e => setCenterLng(e.target.value)} placeholder="e.g. -122.4194" />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Radius (meters)</label>
                <Input value={radiusMeters} onChange={e => setRadiusMeters(e.target.value)} placeholder="e.g. 150" />
              </div>
            </div>

            {/* Preview of derived bytes32 */}
            <div className="p-3 rounded-lg bg-white/5 border border-white/10 font-mono text-xs text-gray-400 space-y-1">
              <div>sessionId: {derived.sessionId ? `${derived.sessionId.slice(0, 10)}...${derived.sessionId.slice(-6)}` : "-"}</div>
              <div>courseId: {derived.courseId ? `${derived.courseId.slice(0, 10)}...${derived.courseId.slice(-6)}` : "-"}</div>
              <div>policyHash: {derived.policyHash ? `${derived.policyHash.slice(0, 10)}...${derived.policyHash.slice(-6)}` : "-"}</div>
            </div>

            <Button
              onClick={createSession}
              disabled={creating || !contractAddress}
              className="w-full"
            >
              {creating && <Loader2 className="h-4 w-4 animate-spin" />}
              {creating ? "Creating..." : "Create Session"}
            </Button>
          </CardContent>
        </Card>

        {/* Sessions List */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Your Sessions
            </CardTitle>
            <CardDescription>View and decrypt attendance aggregates</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {sessions.map((session) => (
              <div
                key={session.id}
                className="p-4 rounded-lg bg-white/5 border border-white/10 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold">{session.name}</div>
                    <div className="text-xs text-gray-400">{session.subject}</div>
                  </div>
                  {session.aggregateClear && (
                    <div className="text-green-400 text-sm font-semibold">
                      {session.aggregateClear} students
                    </div>
                  )}
                </div>
                <div className="text-xs text-gray-500 font-mono break-all">
                  {session.id.slice(0, 20)}...
                </div>
                {session.aggregateClear ? (
                  <div className="text-sm text-gray-400">Aggregate decrypted</div>
                ) : session.aggregateHandle ? (
                  <Button
                    onClick={() => decryptAggregate(session.id, session.aggregateHandle!)}
                    variant="secondary"
                    size="sm"
                    className="w-full"
                  >
                    <Eye className="h-4 w-4" />
                    Decrypt Count
                  </Button>
                ) : (
                  <Button
                    onClick={() => fetchAggregate(session.id)}
                    variant="secondary"
                    size="sm"
                    className="w-full"
                  >
                    Fetch Aggregate
                  </Button>
                )}
              </div>
            ))}
            {sessions.length === 0 && (
              <p className="text-center text-gray-500 py-8">No sessions created yet</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

