/**
 * Signed content updates. The server publishes one small signed manifest and year files of rulings;
 * the app trusts a year file only if its SHA-256 is in a manifest signed with the Mizan key.
 */
import { ed25519 } from '@noble/curves/ed25519.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';
import type { Principle } from './sjc';

export interface UpdateFile { name: string; sha256: string; n: number }
export interface Manifest { kind: 'mizan-sjc'; v: 1; seq: number; at: string; files: UpdateFile[] }
/** What is published at the update URL: the manifest as signed text, and its signature. */
export interface SignedManifest { body: string; sig: string }

export const sha256Hex = (s: string) => bytesToHex(sha256(utf8ToBytes(s)));
const yearOf = (p: Principle) => /^\d{4}/.test(p.k) ? p.k.slice(0, 4) : 'undated';

/** Year files, each sorted by id, so the same rulings always give the same bytes. */
export function packYears(items: Principle[]): Record<string, string> {
  const by = new Map<string, Principle[]>();
  for (const p of items) { const m = `sjc/${yearOf(p)}.json`; by.set(m, [...(by.get(m) ?? []), p]); }
  return Object.fromEntries([...by].sort(([a], [b]) => a.localeCompare(b)).map(([m, L]) => [m, JSON.stringify(L.sort((a, b) => a.id - b.id))]));
}

export function signManifest(files: Record<string, string>, seq: number, at: string, secretKeyHex: string): SignedManifest {
  const m: Manifest = { kind: 'mizan-sjc', v: 1, seq, at, files: Object.entries(files).map(([name, s]) => ({ name, sha256: sha256Hex(s), n: (JSON.parse(s) as unknown[]).length })) };
  const body = JSON.stringify(m);
  return { body, sig: bytesToHex(ed25519.sign(utf8ToBytes(body), hexToBytes(secretKeyHex))) };
}

const isFile = (f: unknown): f is UpdateFile => !!f && typeof f === 'object' && typeof (f as UpdateFile).name === 'string' && /^sjc\/[\w-]+\.json$/.test((f as UpdateFile).name)
  && /^[0-9a-f]{64}$/.test((f as UpdateFile).sha256) && Number.isInteger((f as UpdateFile).n);

/** The manifest, or null if the signature or the shape is wrong. Never throws on bad input. */
export function openManifest(raw: unknown, publicKeyHex: string): Manifest | null {
  try {
    const s = raw as SignedManifest;
    if (typeof s?.body !== 'string' || typeof s.sig !== 'string' || !/^[0-9a-f]{128}$/.test(s.sig)) return null;
    if (!ed25519.verify(hexToBytes(s.sig), utf8ToBytes(s.body), hexToBytes(publicKeyHex))) return null;
    const m = JSON.parse(s.body) as Manifest;
    return m.kind === 'mizan-sjc' && m.v === 1 && Number.isInteger(m.seq) && typeof m.at === 'string' && Array.isArray(m.files) && m.files.every(isFile) ? m : null;
  } catch { return null; }
}

const isPrinciple = (p: unknown): p is Principle => !!p && typeof p === 'object' && Number.isInteger((p as Principle).id)
  && (['kind', 'no', 'date', 'k', 'court', 'p', 'x'] as const).every(k => typeof (p as Principle)[k] === 'string');

/** The rulings of a year file, or null if it is not the exact file the manifest names. */
export function openYear(text: string, f: UpdateFile): Principle[] | null {
  if (sha256Hex(text) !== f.sha256) return null;
  try { const L = JSON.parse(text) as unknown; return Array.isArray(L) && L.every(isPrinciple) ? L : null; } catch { return null; }
}

export const newKeyPair = () => { const sk = ed25519.utils.randomSecretKey(); return { secret: bytesToHex(sk), public: bytesToHex(ed25519.getPublicKey(sk)) }; };
