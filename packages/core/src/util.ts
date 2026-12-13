import { sha256Hex } from "./crypto/hash.js";

/** Converts a glob ("**", "*", "?") into an anchored regular expression over "/"-separated paths. */
export function globToRegExp(glob: string): RegExp {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i]!;
    if (c === "*") {
      if (glob[i + 1] === "*") {
        re += ".*";
        i++;
        if (glob[i + 1] === "/") i++;
      } else re += "[^/]*";
    } else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^$|()[\]{}\\]/g, "\\$&");
  }
  return new RegExp("^" + re + "$");
}

export const matchGlob = (glob: string, path: string) => globToRegExp(glob).test(path);

/** Host pattern: exact "api.example.com", wildcard "*.example.com" (subdomains and apex), optional ":port". */
export function matchHost(pattern: string, host: string): boolean {
  const p = pattern.toLowerCase();
  const h = host.toLowerCase();
  if (p.startsWith("*.")) {
    const base = p.slice(2);
    return h === base || h.endsWith("." + base);
  }
  return p === h || (!p.includes(":") && h.split(":")[0] === p);
}

/** Pattern "host[:port][/prefix]" against a URL. */
export function matchUrlPattern(pattern: string, url: URL): boolean {
  const slash = pattern.indexOf("/");
  const hostPart = slash < 0 ? pattern : pattern.slice(0, slash);
  const prefix = slash < 0 ? "" : pattern.slice(slash);
  if (!matchHost(hostPart, url.host)) return false;
  return !prefix || url.pathname === prefix || url.pathname.startsWith(prefix.endsWith("/") ? prefix : prefix + "/");
}

export function effectId(...parts: string[]): string {
  return "fx_" + sha256Hex(parts.join("\u0000")).slice(0, 12);
}

export function emptyCounts() {
  return { applied: 0, conflict: 0, failed: 0, rejected: 0, blocked: 0, skipped: 0 };
}

export const toPosix = (p: string) => p.split("\\").join("/");
