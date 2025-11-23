export type SessionMeta = {
  sessionId: string;
  courseId: string;
  name?: string;
  subject?: string;
  description?: string;
  start?: number; // epoch seconds
  end?: number;
  centerLat?: number; // micro-deg
  centerLng?: number;
  radius?: number; // meters
};

const KEY = "attendance_sessions_meta_v1";

export function loadAllMeta(): Record<string, SessionMeta> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SessionMeta>;
  } catch {
    return {};
  }
}

export function saveMeta(meta: SessionMeta) {
  if (typeof window === "undefined") return;
  const all = loadAllMeta();
  all[meta.sessionId] = meta;
  window.localStorage.setItem(KEY, JSON.stringify(all));
}

export function getMeta(sessionId: string): SessionMeta | undefined {
  const all = loadAllMeta();
  return all[sessionId];
}


