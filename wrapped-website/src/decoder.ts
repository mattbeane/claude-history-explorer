/**
 * Decoder for Wrapped story data.
 * Decodes MessagePack + Base64URL encoded data from URLs.
 *
 * Supports both v1 (strings) and v2 (indices) formats.
 */

import msgpack from 'msgpack-lite';

// Dictionaries for v2 index decoding - MUST stay in sync with Python history.py
const WRAPPED_TRAITS = [
  "Agent-driven",      // 0
  "Collaborative",     // 1
  "Hands-on",          // 2
  "Deep-work focused", // 3
  "Steady-paced",      // 4
  "Quick-iterative",   // 5
  "High-intensity",    // 6
  "Moderately active", // 7
  "Deliberate",        // 8
];

const WRAPPED_COLLAB_STYLES = [
  "Heavy delegation",  // 0
  "Balanced",          // 1
  "Hands-on",          // 2
  "Agent-only",        // 3
];

const WRAPPED_WORK_PACES = [
  "Rapid-fire",        // 0
  "Steady",            // 1
  "Deliberate",        // 2
  "Methodical",        // 3
];

export interface WrappedStory {
  v?: number;     // version (2 for indexed format)
  y: number;      // year
  n?: string;     // display name
  p: number;      // projects
  s: number;      // sessions
  m: number;      // messages
  h: number;      // hours
  t: string[];    // traits (decoded from indices in v2)
  c: string;      // collaboration style (decoded from index in v2)
  w: string;      // work pace (decoded from index in v2)
  pp: string;     // peak project name
  pm: number;     // peak project messages
  ci: number;     // max concurrent instances
  ls: number;     // longest session hours
  a: number[];    // monthly activity (12 values)
  tp: TopProject[]; // top 3 projects
}

export interface TopProject {
  n: string;  // name
  m: number;  // messages
  d: number;  // days
}

/**
 * Decode Base64URL string (without padding) to Uint8Array
 */
function base64UrlDecode(str: string): Uint8Array {
  // Add padding if needed
  const paddingNeeded = (4 - (str.length % 4)) % 4;
  const padded = str + '='.repeat(paddingNeeded);

  // Convert Base64URL to Base64
  const base64 = padded.replace(/-/g, '+').replace(/_/g, '/');

  // Decode
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

/**
 * Decode a wrapped story from URL-safe encoded string.
 * Handles both v1 (strings) and v2 (indices) formats.
 */
export function decodeWrappedStory(encoded: string): WrappedStory {
  try {
    const bytes = base64UrlDecode(encoded);
    const raw = msgpack.decode(bytes);

    // Check version and decode indices if v2
    const version = raw.v || 1;

    let traits: string[];
    let collab: string;
    let pace: string;

    if (version >= 2) {
      // V2: decode indices to strings
      traits = (raw.t || []).map((t: number | string) => {
        if (typeof t === 'number' && t >= 0 && t < WRAPPED_TRAITS.length) {
          return WRAPPED_TRAITS[t];
        }
        return String(t);
      });

      if (typeof raw.c === 'number' && raw.c >= 0 && raw.c < WRAPPED_COLLAB_STYLES.length) {
        collab = WRAPPED_COLLAB_STYLES[raw.c];
      } else {
        collab = String(raw.c || '');
      }

      if (typeof raw.w === 'number' && raw.w >= 0 && raw.w < WRAPPED_WORK_PACES.length) {
        pace = WRAPPED_WORK_PACES[raw.w];
      } else {
        pace = String(raw.w || '');
      }
    } else {
      // V1: already strings
      traits = raw.t || [];
      collab = raw.c || '';
      pace = raw.w || '';
    }

    return {
      v: version,
      y: raw.y,
      n: raw.n,
      p: raw.p || 0,
      s: raw.s || 0,
      m: raw.m || 0,
      h: raw.h || 0,
      t: traits,
      c: collab,
      w: pace,
      pp: raw.pp || '',
      pm: raw.pm || 0,
      ci: raw.ci || 0,
      ls: raw.ls || 0,
      a: raw.a || [],
      tp: raw.tp || [],
    };
  } catch (error) {
    throw new Error(`Failed to decode wrapped story: ${error}`);
  }
}

/**
 * Validate that the story data is well-formed
 */
export function validateStory(story: WrappedStory): { valid: boolean; error?: string } {
  if (!story.y || typeof story.y !== 'number') {
    return { valid: false, error: 'Missing or invalid year' };
  }
  if (story.y < 2024 || story.y > new Date().getFullYear() + 1) {
    return { valid: false, error: `Invalid year: ${story.y}` };
  }
  if (typeof story.m !== 'number' || story.m < 0) {
    return { valid: false, error: 'Missing or invalid message count' };
  }
  return { valid: true };
}

/**
 * Format a number with commas
 */
export function formatNumber(num: number): string {
  return num.toLocaleString('en-US');
}

/**
 * Get a descriptor for message count
 */
export function getMessageDescriptor(count: number): string {
  if (count > 50000) return "an extraordinary";
  if (count > 20000) return "a remarkable";
  if (count > 10000) return "an impressive";
  if (count > 5000) return "a substantial";
  if (count > 1000) return "a solid";
  return "a growing";
}

/**
 * Generate a sparkline from monthly data
 */
export function generateSparkline(data: number[]): string {
  if (!data || data.length === 0) return '';

  const chars = '▁▂▃▄▅▆▇█';
  const max = Math.max(...data);
  if (max === 0) return chars[0].repeat(data.length);

  return data.map(val => {
    const index = Math.round((val / max) * (chars.length - 1));
    return chars[index];
  }).join('');
}

// =============================================================================
// Thread Map Decoding
// =============================================================================

// Pattern names - must stay in sync with Python history.py
const THREAD_MAP_PATTERNS = [
  "hub-and-spoke",  // 0
  "chain",          // 1
  "parallel",       // 2
  "deep",           // 3
];

export interface ThreadNode {
  id: string;
  type: "main" | "agent";
  start: number;  // Unix timestamp
  end: number;    // Unix timestamp
  messages: number;
  slug: string;
  children: ThreadNode[];
  depth: number;
}

export interface ThreadMapStats {
  totalSessions: number;
  mainSessions: number;
  agentSessions: number;
  maxDepth: number;
  maxConcurrent: number;
  avgAgentsPerMain: number;
  totalMessages: number;
  totalHours: number;
}

export interface ThreadMap {
  project: string;
  path: string;
  roots: ThreadNode[];
  orphans: ThreadNode[];
  patterns: string[];
  stats: ThreadMapStats;
  timespan: [number, number];  // Unix timestamps
}

/**
 * Decode a compact node array to ThreadNode
 */
function decodeNode(data: any[], depth: number = 0): ThreadNode {
  const children = (data[6] || []).map((c: any[]) => decodeNode(c, depth + 1));
  return {
    id: data[0] || '',
    type: data[1] === 0 ? 'main' : 'agent',
    start: data[2] || 0,
    end: data[3] || 0,
    messages: data[4] || 0,
    slug: data[5] || '',
    children,
    depth,
  };
}

const THREAD_MAP_VERSION = 1;

/**
 * Decode a ThreadMap from URL-safe encoded string
 */
export function decodeThreadMap(encoded: string): ThreadMap {
  try {
    const bytes = base64UrlDecode(encoded);
    const raw = msgpack.decode(bytes);

    // Check version compatibility
    const version = raw.v || 1;
    if (version > THREAD_MAP_VERSION) {
      throw new Error(
        `Unsupported thread map version ${version}. Please refresh the page or try again later.`
      );
    }

    const roots = (raw.r || []).map((r: any[]) => decodeNode(r, 0));
    const orphans = (raw.o || []).map((o: any[]) => decodeNode(o, 0));
    const patternIndices = raw.pt || [];
    const patterns = patternIndices
      .filter((i: number) => i >= 0 && i < THREAD_MAP_PATTERNS.length)
      .map((i: number) => THREAD_MAP_PATTERNS[i]);

    const st = raw.st || {};
    const stats: ThreadMapStats = {
      totalSessions: st.ts || 0,
      mainSessions: st.ms || 0,
      agentSessions: st.as || 0,
      maxDepth: st.md || 0,
      maxConcurrent: st.mc || 0,
      avgAgentsPerMain: st.aa || 0,
      totalMessages: st.tm || 0,
      totalHours: st.th || 0,
    };

    const ts = raw.ts || [0, 0];

    return {
      project: raw.p || '',
      path: raw.pa || '',  // May be empty for privacy
      roots,
      orphans,
      patterns,
      stats,
      timespan: [ts[0], ts[1]],
    };
  } catch (error) {
    throw new Error(`Failed to decode thread map: ${error}`);
  }
}

/**
 * Validate that the thread map data is well-formed
 */
export function validateThreadMap(map: ThreadMap): { valid: boolean; error?: string } {
  if (!map.project) {
    return { valid: false, error: 'Missing project name' };
  }
  if (!map.roots || !Array.isArray(map.roots)) {
    return { valid: false, error: 'Missing or invalid roots' };
  }
  return { valid: true };
}
