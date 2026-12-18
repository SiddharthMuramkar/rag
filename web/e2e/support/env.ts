/**
 * Single source of truth for the e2e server topology.
 *
 * Inputs (optional): PLAYWRIGHT_BACKEND_PORT, PLAYWRIGHT_WEB_PORT, PLAYWRIGHT_SIGNED_IN_PORT,
 * PLAYWRIGHT_DATABASE_PATH (absolute). Outputs, written by playwright.config.ts and inherited by
 * workers: PLAYWRIGHT_BACKEND_URL, PLAYWRIGHT_WEB_URL, PLAYWRIGHT_SIGNED_IN_URL,
 * PLAYWRIGHT_DATABASE_PATH.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/** Non-default ports so a developer's running dev servers (8000/3000) are never reused. */
export const DEFAULT_PORTS = { backend: 18000, web: 13000, signedIn: 13001 } as const;

export interface E2EPorts {
  backend: number;
  web: number;
  signedIn: number;
}

export interface E2EUrls {
  backend: string;
  web: string;
  signedIn: string;
}

function readPort(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`${name} must be a TCP port between 1 and 65535, got "${raw}".`);
  }
  return port;
}

export function resolvePorts(): E2EPorts {
  const ports: E2EPorts = {
    backend: readPort("PLAYWRIGHT_BACKEND_PORT", DEFAULT_PORTS.backend),
    web: readPort("PLAYWRIGHT_WEB_PORT", DEFAULT_PORTS.web),
    signedIn: readPort("PLAYWRIGHT_SIGNED_IN_PORT", DEFAULT_PORTS.signedIn),
  };
  if (new Set([ports.backend, ports.web, ports.signedIn]).size !== 3) {
    throw new Error(`e2e ports must be distinct, got ${JSON.stringify(ports)}.`);
  }
  return ports;
}

export function urlsFor(ports: E2EPorts): E2EUrls {
  return {
    backend: `http://127.0.0.1:${ports.backend}`,
    web: `http://127.0.0.1:${ports.web}`,
    signedIn: `http://127.0.0.1:${ports.signedIn}`,
  };
}

/**
 * Returns the absolute SQLite path the e2e backend uses. The first config evaluation creates a
 * fresh temp dir and publishes it through PLAYWRIGHT_DATABASE_PATH, so worker processes (which
 * re-evaluate the config) inherit the same path. Only the creating process deletes the dir.
 */
export function ensureDatabasePath(): string {
  const existing = process.env.PLAYWRIGHT_DATABASE_PATH;
  if (existing !== undefined && existing.trim() !== "") {
    if (!path.isAbsolute(existing)) {
      throw new Error(`PLAYWRIGHT_DATABASE_PATH must be absolute, got "${existing}".`);
    }
    return existing;
  }
  const dir = mkdtempSync(path.join(tmpdir(), "diversified-e2e-"));
  const databasePath = path.join(dir, "e2e.db");
  process.env.PLAYWRIGHT_DATABASE_PATH = databasePath;
  process.on("exit", () => rmSync(dir, { recursive: true, force: true }));
  return databasePath;
}

/** Publishes resolved URLs for specs and fixtures; ports are the inputs, URLs the outputs. */
export function publishUrls(urls: E2EUrls): void {
  process.env.PLAYWRIGHT_BACKEND_URL = urls.backend;
  process.env.PLAYWRIGHT_WEB_URL = urls.web;
  process.env.PLAYWRIGHT_SIGNED_IN_URL = urls.signedIn;
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`${name} is not set. Run e2e specs through web/playwright.config.ts (pnpm --dir web test:e2e).`);
  }
  return value;
}
