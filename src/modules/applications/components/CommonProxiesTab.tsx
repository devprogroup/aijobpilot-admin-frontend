import { useCallback, useEffect, useRef, useState } from "react";
import { Box, Button, Flex, Table, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { api } from "../../../api";
import type { ProxyPrices, ProxySettings, ProxyView } from "../../../types";
import { extraPrice, profilesInUse, protocolLabel, proxyErrorMessage } from "../proxies";
import { LastChecked, ProxyAddress, ProxyChecksDialog, ProxyExit, ProxyStatusBadge } from "./ProxyDisplay";
import { ProxyFormDialog } from "./ProxyFormDialog";

const linkStyle = { color: "#15803d", textDecoration: "underline" } as const;
const COLUMNS = 9;
/** "Test all" runs on the server; the list is read again this often until the results are in. */
const POLL_MS = 5000;

/** Applications > Proxies > Common proxies: the list every user can choose from. */
export function CommonProxiesTab() {
  const [proxies, setProxies] = useState<ProxyView[]>([]);
  const [prices, setPrices] = useState<ProxyPrices | null>(null);
  const [settings, setSettings] = useState<ProxySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<ProxyView | null>(null);
  /** The proxy whose check lines are open. */
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [testingIds, setTestingIds] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  /** How many proxies a running "Test all" started (0: none running). */
  const [testingAll, setTestingAll] = useState(0);
  const pollTimer = useRef<number | undefined>(undefined);
  /** False once the tab is gone, so a running "Test all" stops reading the list. */
  const mounted = useRef(true);

  const load = useCallback(async () => {
    const result = await api.commonProxies();
    setProxies(result.proxies);
    setPrices(result.prices);
    setSettings(result.settings);
    return result.proxies;
  }, []);

  useEffect(() => {
    mounted.current = true;
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load the common proxies."))
      .finally(() => setLoading(false));
    return () => { mounted.current = false; window.clearTimeout(pollTimer.current); };
  }, [load]);

  const replace = (proxy: ProxyView) => setProxies((current) => current.map((entry) => entry.id === proxy.id ? proxy : entry));

  const test = async (proxy: ProxyView) => {
    setError("");
    setMessage("");
    setTestingIds((current) => [...current, proxy.id]);
    try {
      const result = await api.testCommonProxy(proxy.id);
      replace(result.proxy);
      setViewingId(result.proxy.id);
    } catch (reason) {
      setError(proxyErrorMessage(reason, `Unable to test ${proxy.name}.`));
    } finally {
      setTestingIds((current) => current.filter((id) => id !== proxy.id));
    }
  };

  const testAll = async () => {
    setError("");
    setMessage("");
    window.clearTimeout(pollTimer.current);
    const before = new Map(proxies.map((proxy) => [proxy.id, proxy.lastCheckedAt]));
    try {
      const { started } = await api.testAllCommonProxies();
      if (!started) return setMessage("No common proxy is switched on, so nothing was tested.");
      setTestingAll(started);
      // The server runs 4 checks at a time, about 15 seconds each.
      const deadline = Date.now() + (30 + Math.ceil(started / 4) * 25) * 1000;
      const poll = async () => {
        const latest = await load().catch(() => null);
        if (!mounted.current) return;
        const pending = latest ? latest.filter((proxy) => proxy.enabled && before.has(proxy.id) && proxy.lastCheckedAt === before.get(proxy.id)).length : started;
        if (pending === 0 || Date.now() > deadline) {
          setTestingAll(0);
          setMessage(pending === 0 ? `Tested ${started} ${started === 1 ? "proxy" : "proxies"}.` : "Some checks are still running. Use Refresh to see their results.");
        } else {
          pollTimer.current = window.setTimeout(() => void poll(), POLL_MS);
        }
      };
      pollTimer.current = window.setTimeout(() => void poll(), POLL_MS);
    } catch (reason) {
      setError(proxyErrorMessage(reason, "Unable to start the checks."));
    }
  };

  const toggleEnabled = async (proxy: ProxyView) => {
    if (proxy.enabled && proxy.usedBy.length > 0 && !window.confirm(
      `Turn ${proxy.name} off?\n\nNo application goes through it while it is off. Rotating profiles use the other common proxies; profiles fixed on it wait until it is on again.`,
    )) return;
    setError("");
    setMessage("");
    setBusyId(proxy.id);
    try {
      const result = await api.updateCommonProxy(proxy.id, { enabled: !proxy.enabled });
      replace(result.proxy);
      setMessage(`${proxy.name} turned ${proxy.enabled ? "off" : "on"}.`);
    } catch (reason) {
      setError(proxyErrorMessage(reason, `Unable to turn ${proxy.name} ${proxy.enabled ? "off" : "on"}.`));
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (proxy: ProxyView) => {
    if (!window.confirm(`Delete ${proxy.name}?\n\nPast applications keep its name. This cannot be undone.`)) return;
    setError("");
    setMessage("");
    setBusyId(proxy.id);
    try {
      let moved = 0;
      try {
        await api.deleteCommonProxy(proxy.id);
      } catch (reason) {
        // 409: profiles depend on it. Ask once more, naming them, then delete anyway.
        const profiles = profilesInUse(reason);
        if (!profiles) throw reason;
        const names = profiles.map((profile) => `- ${profile.label} (${profile.mode})`).join("\n");
        if (!window.confirm(
          `${profiles.length === 1 ? "1 profile uses" : `${profiles.length} profiles use`} ${proxy.name}:\n\n${names}\n\nIf you delete it, these profiles will rotate over the remaining common proxies, or use no proxy if this is the last one.\n\nDelete it anyway?`,
        )) return;
        moved = (await api.deleteCommonProxy(proxy.id, true)).changedProfileIds.length;
      }
      await load();
      setMessage(`${proxy.name} deleted.${moved ? ` ${moved} ${moved === 1 ? "profile was" : "profiles were"} moved off it.` : ""}`);
    } catch (reason) {
      setError(proxyErrorMessage(reason, `Unable to delete ${proxy.name}.`));
    } finally {
      setBusyId(null);
    }
  };

  const refresh = () => {
    setError("");
    setLoading(true);
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load the common proxies."))
      .finally(() => setLoading(false));
  };

  const viewing = proxies.find((proxy) => proxy.id === viewingId) ?? null;

  return (
    <>
      <Flex mb="5" gap="3" align="center" justify="space-between" wrap="wrap">
        <Text flex="1" minW="64" fontSize="sm" color="gray.600">
          Users see a common proxy's name, location and status only. A proxy that can't connect is skipped by rotating
          profiles; profiles fixed on it wait until it works again.
        </Text>
        <Flex gap="2">
          <Button variant="outline" disabled={loading} onClick={refresh}>Refresh</Button>
          <Button variant="outline" loading={testingAll > 0} disabled={loading || testingAll > 0 || !proxies.some((proxy) => proxy.enabled)}
            title="Run the full check on every common proxy that is on" onClick={() => void testAll()}>Test all</Button>
          <Button colorPalette="green" onClick={() => setAdding(true)}>Add proxy</Button>
        </Flex>
      </Flex>

      <Box mb="5" borderRadius="xl" bg="gray.50" p="4" fontSize="sm" color="gray.700">
        {prices && (
          <Text>
            A submitted application costs <b>{extraPrice(prices.common)}</b> more through a common proxy the profile is
            fixed on, <b>{extraPrice(prices.commonRotating)}</b> more through a random common proxy, and{" "}
            <b>{extraPrice(prices.own)}</b> more through a user's own proxy. Nothing is added when the application is not
            submitted or uses no proxy.
          </Text>
        )}
        {settings && (
          <Text mt={prices ? "2" : "0"}>
            A user can keep up to <b>{settings.maxPerUser}</b> proxies. The check accepts{" "}
            {settings.allowedCountries.length ? <>exit countries <b>{settings.allowedCountries.join(", ")}</b></> : "any exit country"},{" "}
            {settings.requireStableIp ? "needs a stable exit IP" : "only warns about a changing exit IP"} and tries{" "}
            {settings.probeUrls.length} job site {settings.probeUrls.length === 1 ? "page" : "pages"}.
            {" "}A profile without a proxy choice uses{" "}
            {settings.internalDefault === "common"
              ? <><b>the common proxies</b> when its user is internal, and no proxy otherwise.</>
              : <><b>no proxy</b>: the site's VPN or the server's own address, as before proxy mode.</>}
            {settings.egressIps.length > 0 && <> Our server's IP for providers that allow by IP: <Text as="span" fontFamily="mono">{settings.egressIps.join(", ")}</Text>.</>}
            {settings.locationCredit && <> <a href={settings.locationCredit.url} target="_blank" rel="noreferrer" style={{ textDecoration: "underline" }}>{settings.locationCredit.text}</a>.</>}
          </Text>
        )}
        <Text mt={prices || settings ? "2" : "0"}>
          Change these in <Link to="/settings/constants" style={linkStyle}>Settings &rsaquo; Constants</Link>:{" "}
          <Text as="span" fontFamily="mono" fontSize="xs">
            PROXY_USER_EXTRA_PRICE, PROXY_COMMON_EXTRA_PRICE, PROXY_COMMON_ROTATING_EXTRA_PRICE, PROXY_MAX_PER_USER, PROXY_TEST_URL, PROXY_EGRESS_IPS,
            PROXY_PROBE_URLS, PROXY_ALLOWED_COUNTRIES, PROXY_REQUIRE_STABLE_IP, PROXY_INTERNAL_DEFAULT
          </Text>.
        </Text>
      </Box>

      {testingAll > 0 && (
        <Box role="status" mb="5" borderRadius="xl" bg="blue.50" p="4" fontSize="sm" color="blue.800">
          Checking {testingAll} {testingAll === 1 ? "proxy" : "proxies"} on the server, about 15 seconds each. The list updates as the results arrive.
        </Box>
      )}
      {(error || message) && (
        <Box role={error ? "alert" : "status"} mb="5" borderRadius="xl" bg={error ? "red.50" : "green.50"} p="4" fontSize="sm" color={error ? "red.700" : "green.700"}>
          {error || message}
        </Box>
      )}

      <Box overflowX="auto" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white">
        <Table.Root minW="1180px" size="sm">
          <Table.Header bg="gray.50">
            <Table.Row>
              <Table.ColumnHeader p="4">Name</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Type</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Address</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Exit</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Status</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Blocked on</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Used by</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Last checked</Table.ColumnHeader>
              <Table.ColumnHeader p="4" textAlign="right">Action</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {loading && !proxies.length ? (
              <Table.Row><Table.Cell colSpan={COLUMNS} p="8" textAlign="center" color="gray.500">Loading common proxies...</Table.Cell></Table.Row>
            ) : proxies.length === 0 ? (
              <Table.Row><Table.Cell colSpan={COLUMNS} p="8" textAlign="center" color="gray.500">
                No common proxy yet. Until one is added, users can only choose their own proxies.
              </Table.Cell></Table.Row>
            ) : proxies.map((proxy) => {
              const testing = testingIds.includes(proxy.id);
              const fixed = proxy.usedBy.filter((entry) => entry.mode === "fixed").length;
              const waiting = proxy.usedBy.filter((entry) => entry.heldUntil).length;
              return (
                <Table.Row key={proxy.id} _hover={{ bg: "gray.50" }} verticalAlign="top">
                  <Table.Cell p="4" maxW="220px">
                    <Text fontWeight="semibold" overflowWrap="anywhere">{proxy.name} <Text as="span" color="gray.400" fontWeight="normal">#{proxy.id}</Text></Text>
                  </Table.Cell>
                  <Table.Cell p="4" whiteSpace="nowrap">{protocolLabel(proxy.protocol)}</Table.Cell>
                  <Table.Cell p="4" maxW="240px"><ProxyAddress proxy={proxy} /></Table.Cell>
                  <Table.Cell p="4" maxW="260px"><ProxyExit proxy={proxy} /></Table.Cell>
                  <Table.Cell p="4">
                    <ProxyStatusBadge proxy={proxy} />
                    <Text mt="1" fontSize="xs" color={proxy.inUse >= proxy.concurrentCount ? "orange.700" : "gray.500"} whiteSpace="nowrap">{proxy.inUse} of {proxy.concurrentCount} in use</Text>
                    {(proxy.checks.length > 0 || proxy.error) && (
                      <Box mt="1"><Button size="xs" variant="ghost" px="1" colorPalette="green" textDecoration="underline" onClick={() => setViewingId(proxy.id)}>View checks</Button></Box>
                    )}
                  </Table.Cell>
                  <Table.Cell p="4" maxW="180px">
                    {proxy.blockedSites.length ? <Text color="orange.700" overflowWrap="anywhere">{proxy.blockedSites.join(", ")}</Text> : <Text color="gray.400">—</Text>}
                  </Table.Cell>
                  <Table.Cell p="4" whiteSpace="nowrap" title={proxy.usedBy.map((entry) => `${entry.label} (${entry.mode}${entry.heldUntil ? ", waiting" : ""})`).join("\n") || undefined}>
                    <Text fontWeight="semibold">{proxy.usedBy.length} {proxy.usedBy.length === 1 ? "profile" : "profiles"}</Text>
                    {proxy.usedBy.length > 0 && <Text fontSize="xs" color="gray.500">{fixed} fixed · {proxy.usedBy.length - fixed} rotating</Text>}
                    {waiting > 0 && <Text fontSize="xs" color="orange.700">{waiting} waiting</Text>}
                  </Table.Cell>
                  <Table.Cell p="4"><LastChecked value={proxy.lastCheckedAt} /></Table.Cell>
                  <Table.Cell p="4" textAlign="right">
                    <Flex justify="flex-end" gap="2" wrap="wrap">
                      <Button size="sm" variant="outline" loading={testing} disabled={testing || busyId === proxy.id} onClick={() => void test(proxy)}>Test</Button>
                      <Button size="sm" variant="outline" disabled={testing || busyId === proxy.id} onClick={() => setEditing(proxy)}>Edit</Button>
                      <Button size="sm" variant="outline" colorPalette={proxy.enabled ? "orange" : "green"} disabled={testing || busyId === proxy.id} onClick={() => void toggleEnabled(proxy)}>
                        {proxy.enabled ? "Turn off" : "Turn on"}
                      </Button>
                      <Button size="sm" variant="outline" colorPalette="red" disabled={testing || busyId === proxy.id} onClick={() => void remove(proxy)}>Delete</Button>
                    </Flex>
                    {testing && <Text mt="1" fontSize="xs" color="gray.500">Checking, about 15 seconds...</Text>}
                  </Table.Cell>
                </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>

      {(adding || editing) && (
        <ProxyFormDialog
          key={editing?.id ?? "new"}
          proxy={editing ?? undefined}
          egressIps={settings?.egressIps ?? []}
          onSaved={(proxy, added) => {
            setError("");
            setProxies((current) => added ? [...current, proxy] : current.map((entry) => entry.id === proxy.id ? proxy : entry));
            setMessage(`${proxy.name} ${added ? "added" : "saved"}.`);
          }}
          onClose={() => { setAdding(false); setEditing(null); }}
        />
      )}
      {viewing && <ProxyChecksDialog proxy={viewing} onClose={() => setViewingId(null)} />}
    </>
  );
}
