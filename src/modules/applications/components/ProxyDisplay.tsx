import { Badge, Box, Button, Dialog, Flex, Grid, Portal, Text, chakra } from "@chakra-ui/react";
import { CircleCheck, CircleMinus, CircleX, TriangleAlert } from "lucide-react";
import type { ProxyCheckLine, ProxyEligibility, ProxyView } from "../../../types";
import { CHECK_TITLES, ipTypeLabel, protocolLabel, proxyStatus, timeAgo, verdictText } from "../proxies";

/** How the proxy pages show a proxy: status badge, address, exit, check list. */

export function ProxyStatusBadge({ proxy }: { proxy: ProxyView }) {
  const status = proxyStatus(proxy);
  return (
    <Badge colorPalette={status.palette} variant="subtle" borderRadius="full" px="2.5" py="1" whiteSpace="nowrap" display="inline-flex" alignItems="center" gap="1.5" title={status.hint}>
      <Box as="span" h="1.5" w="1.5" borderRadius="full" bg="currentColor" />
      {status.label}
    </Badge>
  );
}

/** host:port with the login under it; the password itself is never sent to this app. */
export function ProxyAddress({ proxy }: { proxy: ProxyView }) {
  const login = proxy.protocol === "socks4"
    ? "No login (SOCKS4)"
    : proxy.username
      ? `Login: ${proxy.username}${proxy.hasPassword ? " · password saved" : " · no password"}`
      : proxy.hasPassword ? "No username · password saved" : "No login";
  return (
    <Box>
      <Text fontFamily="mono" fontSize="xs" wordBreak="break-all">{proxy.host}:{proxy.port}</Text>
      <Text fontSize="xs" color="gray.500" wordBreak="break-all">{login}</Text>
    </Box>
  );
}

/** Where the proxy comes out: exit IP and place, then the network and its type. */
export function ProxyExit({ proxy }: { proxy: ProxyView }) {
  if (!proxy.ip) return <Text fontSize="xs" color={proxy.error ? "red.600" : "gray.400"} whiteSpace="normal">{proxy.error || "—"}</Text>;
  const network = [proxy.isp, ipTypeLabel(proxy.ipType), proxy.latencyMs != null ? `${proxy.latencyMs} ms` : ""].filter(Boolean).join(" · ");
  return (
    <Box>
      <Text><chakra.span fontFamily="mono" fontSize="xs">{proxy.ip}</chakra.span>{proxy.location ? ` · ${proxy.location}` : ""}</Text>
      {network && <Text fontSize="xs" color="gray.500">{network}</Text>}
      {proxy.error && <Text fontSize="xs" color="red.600" whiteSpace="normal">{proxy.error}</Text>}
    </Box>
  );
}

export function LastChecked({ value }: { value: string | null }) {
  if (!value) return <Text color="gray.400">Never</Text>;
  return <chakra.span whiteSpace="nowrap" title={new Date(value).toLocaleString()}>{timeAgo(value)}</chakra.span>;
}

const LINE_STYLES = {
  ok: { icon: CircleCheck, color: "green.600", label: "OK" },
  warning: { icon: TriangleAlert, color: "orange.500", label: "Warning" },
  failed: { icon: CircleX, color: "red.600", label: "Failed" },
  skipped: { icon: CircleMinus, color: "gray.400", label: "Not run" },
} as const;

const VERDICT_STYLES: Record<ProxyEligibility, { bg: string; color: string; border: string }> = {
  ready: { bg: "green.50", color: "green.800", border: "green.200" },
  warning: { bg: "orange.50", color: "orange.800", border: "orange.200" },
  not_usable: { bg: "red.50", color: "red.700", border: "red.200" },
  unchecked: { bg: "gray.50", color: "gray.700", border: "gray.200" },
};

/** A full check's result: the verdict on top, then one row per check line. */
export function ProxyCheckList({ eligibility, checks, note, error }: {
  eligibility: ProxyEligibility;
  checks: ProxyCheckLine[];
  /** Shown next to the verdict, e.g. when the check ran. */
  note?: string;
  /** The connection error, shown when the check has no lines. */
  error?: string | null;
}) {
  const verdict = VERDICT_STYLES[eligibility] ?? VERDICT_STYLES.unchecked;
  return (
    <Box role="status" borderRadius="lg" border="1px solid" borderColor={verdict.border} overflow="hidden">
      <Flex px="3.5" py="3" bg={verdict.bg} align="baseline" justify="space-between" gap="3" wrap="wrap">
        <Text fontWeight="bold" color={verdict.color}>{verdictText(eligibility, checks)}</Text>
        {note && <Text fontSize="xs" color="gray.600">{note}</Text>}
      </Flex>
      {checks.map((line) => {
        const style = LINE_STYLES[line.status] ?? LINE_STYLES.skipped;
        return (
          <Grid key={line.id} templateColumns={{ base: "20px minmax(0, 1fr)", md: "20px 160px minmax(0, 1fr)" }} gap="2.5" px="3.5" py="2.5" borderTop="1px solid" borderColor="gray.200" fontSize="sm" alignItems="start">
            <chakra.span color={style.color} pt="0.5" title={style.label} aria-label={style.label} role="img"><style.icon size={16} /></chakra.span>
            <Text fontWeight="semibold">{CHECK_TITLES[line.id] ?? line.id}</Text>
            <Text color={line.status === "skipped" ? "gray.500" : "gray.700"} gridColumn={{ base: "2", md: "auto" }} overflowWrap="anywhere">{line.text}</Text>
          </Grid>
        );
      })}
      {!checks.length && (
        <Text px="3.5" py="2.5" borderTop="1px solid" borderColor="gray.200" fontSize="sm" color="gray.600">
          {error || (eligibility === "unchecked" ? "Use Test to run the full check (about 15 seconds)." : "This check has no details.")}
        </Text>
      )}
    </Box>
  );
}

/** The last full check of a stored proxy, line by line. */
export function ProxyChecksDialog({ proxy, owner, onClose }: { proxy: ProxyView; /** Whose proxy it is, for a user's own. */ owner?: string; onClose: () => void }) {
  return (
    <Dialog.Root open scrollBehavior="inside" onOpenChange={({ open }) => { if (!open) onClose(); }}>
      <Portal>
        <Dialog.Backdrop bg="blackAlpha.600" />
        <Dialog.Positioner>
          <Dialog.Content maxW="2xl" borderRadius="2xl">
            <Dialog.Header>
              <Box>
                <Dialog.Title>{proxy.name}: last check</Dialog.Title>
                <Text mt="1" fontSize="sm" color="gray.500" wordBreak="break-all">
                  {owner ? `${owner} · ` : ""}{protocolLabel(proxy.protocol)} · {proxy.host}:{proxy.port}
                </Text>
              </Box>
            </Dialog.Header>
            <Dialog.Body>
              <ProxyCheckList eligibility={proxy.eligibility} checks={proxy.checks} error={proxy.error}
                note={proxy.lastFullCheckAt ? `Checked ${new Date(proxy.lastFullCheckAt).toLocaleString()}` : proxy.lastCheckedAt ? `Last tried ${new Date(proxy.lastCheckedAt).toLocaleString()}` : undefined} />
              {proxy.status === "failing" && proxy.eligibility !== "unchecked" && (
                <Text mt="3" fontSize="sm" color="red.700">
                  It can't connect right now{proxy.error ? `: ${proxy.error}` : "."}{proxy.lastOkAt ? ` Last worked ${new Date(proxy.lastOkAt).toLocaleString()}.` : ""}
                </Text>
              )}
              {proxy.blockedSites.length > 0 && (
                <Text mt="3" fontSize="sm" color="gray.600">Rotating profiles skip this proxy for: {proxy.blockedSites.join(", ")}.</Text>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              <Button variant="outline" onClick={onClose}>Close</Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** The profiles on a proxy, one per line; "waiting" marks a profile held for a usable proxy. */
export function ProxyProfiles({ proxy, limit = 4 }: { proxy: ProxyView; limit?: number }) {
  if (!proxy.usedBy.length) return <Text color="gray.400">None</Text>;
  const shown = proxy.usedBy.slice(0, limit);
  const rest = proxy.usedBy.slice(limit);
  const describe = (entry: ProxyView["usedBy"][number]) => `${entry.label} (${entry.mode}${entry.byDefault ? ", default" : ""}${entry.heldUntil ? ", waiting" : ""})`;
  return (
    <Box fontSize="xs">
      {shown.map((entry) => <Text key={entry.profileId} color={entry.heldUntil ? "orange.700" : undefined}>{describe(entry)}</Text>)}
      {rest.length > 0 && <Text color="gray.500" title={rest.map(describe).join("\n")}>+{rest.length} more</Text>}
    </Box>
  );
}
