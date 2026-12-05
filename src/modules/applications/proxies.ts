import { ApiError } from "../../api";
import type { ProxyCheck, ProxyEligibility, ProxyIpType, ProxyProtocol, ProxyView } from "../../types";

/** Wording and small helpers shared by the proxy pages (Applications > Proxies, the user details
 * page, the add / edit dialog). */

export const PROXY_PROTOCOLS: { value: ProxyProtocol; label: string; hint: string }[] = [
  { value: "http", label: "HTTP", hint: "Most providers. Login is optional." },
  { value: "https", label: "HTTPS", hint: "Encrypted connection to the proxy itself. Login is optional." },
  { value: "socks5", label: "SOCKS5", hint: "Login is optional. Works for every site the bot opens." },
  { value: "socks4", label: "SOCKS4", hint: "No login in this protocol: the provider must allow our server's IP." },
];
export const protocolLabel = (protocol: string) => PROXY_PROTOCOLS.find((entry) => entry.value === protocol)?.label ?? protocol.toUpperCase();

export const CHECK_TITLES: Record<string, string> = {
  connection: "Connection, login",
  https: "HTTPS sites",
  exit_ip: "Exit IP",
  stable_ip: "Stable exit IP",
  parallel: "Parallel connections",
  speed: "Speed",
  job_sites: "Job sites",
  country: "Country",
  ip_type: "Network type",
};

const IP_TYPE_LABELS: Record<ProxyIpType, string> = { datacenter: "Datacenter", mobile: "Mobile network", isp: "Internet provider", unknown: "" };
export const ipTypeLabel = (ipType: ProxyIpType | null) => (ipType ? IP_TYPE_LABELS[ipType] ?? "" : "");

/** The badge of a proxy row. The first case that applies wins. */
export function proxyStatus(proxy: Pick<ProxyView, "blocked" | "enabled" | "eligibility" | "status">): { label: string; palette: "green" | "orange" | "red" | "gray"; hint: string } {
  if (proxy.blocked) return { label: "Blocked", palette: "gray", hint: "Blocked by an admin: no application goes through it." };
  if (!proxy.enabled) return { label: "Off", palette: "gray", hint: "Switched off: no application goes through it." };
  if (proxy.eligibility === "unchecked") return { label: "Not checked", palette: "gray", hint: "No full check has run on it yet." };
  if (proxy.status === "failing") return { label: "Can't connect", palette: "red", hint: "The last checks could not connect. It is checked again every few minutes while a profile uses it." };
  if (proxy.eligibility === "not_usable") return { label: "Not usable", palette: "red", hint: "The last full check failed: no profile can use it until a check passes." };
  if (proxy.eligibility === "warning") return { label: "Warnings", palette: "orange", hint: "Usable, with warnings from the last full check." };
  return { label: "Ready", palette: "green", hint: "The last full check passed." };
}

/** The verdict line on top of a check list. */
export function verdictText(eligibility: ProxyEligibility, checks: ProxyCheck["checks"]): string {
  if (eligibility === "unchecked") return "Not checked yet";
  if (eligibility === "not_usable") return "Not usable";
  if (eligibility === "ready") return "Ready";
  const warnings = checks.filter((line) => line.status === "warning").length;
  return warnings ? `Usable, ${warnings} warning${warnings === 1 ? "" : "s"}` : "Usable, with warnings";
}

/** "+$0.005": the extra price of a submitted application. */
export const extraPrice = (value: number) => `+$${Number.isFinite(value) ? String(Number(value.toFixed(6))) : "?"}`;

/** "6 min ago", "2 h ago", "3 days ago"; "never" without a time. */
export function timeAgo(value: string | null): string {
  if (!value) return "never";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  const days = Math.floor(seconds / 86400);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

export type ParsedProxyLine = {
  /** Null when the line names no scheme: the type stays as chosen. */
  protocol: ProxyProtocol | null;
  host: string;
  port: number;
  username: string | null;
  password: string | null;
};

const SCHEMES: Record<string, ProxyProtocol> = {
  http: "http",
  https: "https",
  socks5: "socks5",
  socks5h: "socks5",
  socks: "socks5",
  socks4: "socks4",
  socks4a: "socks4",
};

const HOST = String.raw`(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?)`;

/**
 * One pasted proxy line (the same rules as packages/proxy-tools parse.ts). Accepted:
 * `scheme://user:pass@host:port`, `user:pass@host:port`, `host:port`, `host:port:user:pass`.
 * Null when it is none of them.
 */
export function parseProxyLine(text: string): ParsedProxyLine | null {
  const line = text.trim();
  if (!line || /\s/.test(line)) return null;
  const schemeMatch = line.match(/^([a-z0-9+]+):\/\//i);
  const scheme = schemeMatch ? schemeMatch[1].toLowerCase() : null;
  if (scheme && !(scheme in SCHEMES)) return null;
  const rest = (schemeMatch ? line.slice(schemeMatch[0].length) : line).replace(/\/+$/, "");
  const protocol = scheme ? SCHEMES[scheme] : null;

  const build = (host: string, port: string, username?: string, password?: string): ParsedProxyLine | null => {
    const portNumber = Number(port);
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) return null;
    const decode = (value?: string) => {
      if (!value) return null;
      try { return decodeURIComponent(value); } catch { return value; }
    };
    return { protocol, host: host.replace(/^\[|\]$/g, ""), port: portNumber, username: decode(username), password: decode(password) };
  };

  // user:pass@host:port (the password may contain ':' and '@' is the last one)
  const at = rest.lastIndexOf("@");
  if (at > 0) {
    const login = rest.slice(0, at);
    const address = rest.slice(at + 1).match(new RegExp(String.raw`^${HOST}:(\d{1,5})$`));
    const colon = login.indexOf(":");
    if (!address) return null;
    return colon < 0 ? build(address[1], address[2], login) : build(address[1], address[2], login.slice(0, colon), login.slice(colon + 1));
  }
  // host:port or host:port:user:pass (the password may contain ':')
  const plain = rest.match(new RegExp(String.raw`^${HOST}:(\d{1,5})(?::([^:]+):(.+))?$`));
  return plain ? build(plain[1], plain[2], plain[3], plain[4]) : null;
}

/** The first message of the API's "Request validation failed" answer, e.g. "host: Enter a host name or an IP address". */
function firstIssue(tree: unknown, field = ""): string | null {
  if (!tree || typeof tree !== "object") return null;
  const node = tree as { errors?: unknown; properties?: Record<string, unknown> };
  if (Array.isArray(node.errors) && typeof node.errors[0] === "string") return field ? `${field}: ${node.errors[0]}` : node.errors[0];
  for (const [key, child] of Object.entries(node.properties ?? {})) {
    const found = firstIssue(child, key === "body" || key === "query" || key === "params" ? field : key);
    if (found) return found;
  }
  return null;
}

/** What to show for a failed proxy request. */
export function proxyErrorMessage(reason: unknown, fallback: string): string {
  if (reason instanceof ApiError && reason.status === 400 && reason.body.issues) return firstIssue(reason.body.issues) ?? reason.message;
  return reason instanceof Error && reason.message ? reason.message : fallback;
}

/** The profiles a 409 "proxy_in_use" answer names, or null when the error is something else. */
export function profilesInUse(reason: unknown): { profileId: number; label: string; mode: string }[] | null {
  if (!(reason instanceof ApiError) || reason.status !== 409 || reason.body.code !== "proxy_in_use") return null;
  return Array.isArray(reason.body.profiles) ? reason.body.profiles as { profileId: number; label: string; mode: string }[] : [];
}
