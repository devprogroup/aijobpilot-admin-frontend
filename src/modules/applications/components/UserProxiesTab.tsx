import { useEffect, useState } from "react";
import { Box, Button, Flex, Input, NativeSelect, Table, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { api } from "../../../api";
import { PagePicker } from "../../../components/PagePicker";
import type { ProxyEligibility, ProxyProtocol, UserProxy, UserProxyFilters } from "../../../types";
import { PROXY_PROTOCOLS, protocolLabel, proxyErrorMessage } from "../proxies";
import { LastChecked, ProxyAddress, ProxyChecksDialog, ProxyExit, ProxyProfiles, ProxyStatusBadge } from "./ProxyDisplay";

const linkStyle = { color: "#15803d", textDecoration: "underline" } as const;
const COLUMNS = 9;

export const ownerName = (proxy: UserProxy) => proxy.owner ? proxy.owner.name || proxy.owner.username || proxy.owner.email || `User #${proxy.owner.id}` : "Deleted user";

function FilterSelect({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return (
    <Box>
      <Text mb="1" fontSize="xs" fontWeight="semibold" color="gray.500">{label}</Text>
      <NativeSelect.Root w="40" bg="white">
        <NativeSelect.Field aria-label={`Filter by ${label.toLowerCase()}`} value={value} onChange={(event) => onChange(event.target.value)}>
          <option value="">All</option>
          {options.map(([optionValue, optionLabel]) => <option key={optionValue} value={optionValue}>{optionLabel}</option>)}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Box>
  );
}

/** Applications > Proxies > User proxies: every user's own proxies. An admin can test or block
 * one, not edit it. */
export function UserProxiesTab() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof api.userProxies>> | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [eligibility, setEligibility] = useState("");
  const [protocol, setProtocol] = useState("");
  const [blocked, setBlocked] = useState("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [testingIds, setTestingIds] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

  // The search waits for a pause in typing.
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = (): UserProxyFilters => ({
    q: query || undefined,
    status: (status || undefined) as UserProxyFilters["status"],
    eligibility: (eligibility || undefined) as ProxyEligibility | undefined,
    protocol: (protocol || undefined) as ProxyProtocol | undefined,
    blocked: blocked ? blocked === "true" : undefined,
  });

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api.userProxies(page, filters()).then((value) => {
      if (!active) return;
      const lastPage = Math.max(1, Math.ceil(value.total / value.pageSize));
      if (page > lastPage) { setPage(lastPage); return; }
      setResult(value);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load user proxies");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, query, status, eligibility, protocol, blocked, revision]);

  const replace = (proxy: UserProxy) => setResult((current) => current && { ...current, proxies: current.proxies.map((entry) => entry.id === proxy.id ? proxy : entry) });
  /** The counts row after a block or a test, without the table going back to "Loading". */
  const refreshCounts = () => {
    void api.userProxies(page, filters()).then((value) => setResult((current) => current && { ...current, counts: value.counts })).catch(() => undefined);
  };

  const test = async (proxy: UserProxy) => {
    setActionError(""); setMessage("");
    setTestingIds((current) => [...current, proxy.id]);
    try {
      const { proxy: updated } = await api.testUserProxy(proxy.id);
      replace(updated);
      setViewingId(updated.id);
      refreshCounts();
    } catch (reason) {
      setActionError(proxyErrorMessage(reason, `Unable to test ${proxy.name}.`));
    } finally {
      setTestingIds((current) => current.filter((id) => id !== proxy.id));
    }
  };

  const setProxyBlocked = async (proxy: UserProxy, value: boolean) => {
    if (value && !window.confirm(
      `Block ${proxy.name} of ${ownerName(proxy)}?\n\nNo application goes through it until it is unblocked. Profiles fixed on it wait; rotating profiles use the user's other proxies. The user sees it as blocked by an admin.`,
    )) return;
    setActionError(""); setMessage("");
    setBusyId(proxy.id);
    try {
      const { proxy: updated } = await api.setUserProxyBlocked(proxy.id, value);
      replace(updated);
      setMessage(`${proxy.name} of ${ownerName(proxy)} ${value ? "blocked" : "unblocked"}.`);
      refreshCounts();
    } catch (reason) {
      setActionError(proxyErrorMessage(reason, `Unable to ${value ? "block" : "unblock"} ${proxy.name}.`));
    } finally {
      setBusyId(null);
    }
  };

  const clearFilters = () => { setSearch(""); setQuery(""); setStatus(""); setEligibility(""); setProtocol(""); setBlocked(""); setPage(1); };
  const pick = (setter: (value: string) => void) => (value: string) => { setter(value); setPage(1); };
  const pages = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1;
  const viewing = result?.proxies.find((proxy) => proxy.id === viewingId) ?? null;
  const counts = result?.counts;

  return (
    <>
      <Flex mb="5" gap="3" align="center" justify="space-between" wrap="wrap">
        <Text flex="1" minW="64" fontSize="sm" color="gray.600">
          The proxies users added themselves. Passwords are never shown. An admin can test or block a user's proxy, not
          edit it. The same list, for one user, is on the user's details page.
        </Text>
        <Button variant="outline" disabled={loading} onClick={() => setRevision((value) => value + 1)}>Refresh</Button>
      </Flex>

      <Flex as="dl" m="0" mb="5" gap="3" wrap="wrap">
        {([
          ["Proxies", counts?.total, "gray.800"],
          ["Users with a proxy", counts?.users, "gray.800"],
          ["Can't connect", counts?.failing, "red.600"],
          ["Not usable", counts?.notUsable, "red.600"],
          ["Blocked", counts?.blocked, "gray.800"],
        ] as const).map(([label, value, color]) => (
          <Box key={label} minW="36" borderRadius="xl" border="1px solid" borderColor="gray.200" bg="white" px="4" py="3">
            <Text as="dt" fontSize="xs" color="gray.500">{label}</Text>
            <Text as="dd" m="0" fontSize="xl" fontWeight="bold" fontVariantNumeric="tabular-nums" color={value ? color : "gray.800"}>{value == null ? "—" : value.toLocaleString()}</Text>
          </Box>
        ))}
      </Flex>

      <Flex mb="5" gap="3" align="flex-end" wrap="wrap">
        <Box flex="1" minW="64">
          <Text mb="1" fontSize="xs" fontWeight="semibold" color="gray.500">Search</Text>
          <Input bg="white" aria-label="Search user proxies" maxLength={200} placeholder="User, proxy name, host, exit IP or network" value={search} onChange={(event) => setSearch(event.target.value)} />
        </Box>
        <FilterSelect label="Connection" value={status} onChange={pick(setStatus)} options={[["ok", "Connects"], ["failing", "Can't connect"], ["untested", "Not tested"]]} />
        <FilterSelect label="Check result" value={eligibility} onChange={pick(setEligibility)} options={[["ready", "Ready"], ["warning", "Warnings"], ["not_usable", "Not usable"], ["unchecked", "Not checked"]]} />
        <FilterSelect label="Type" value={protocol} onChange={pick(setProtocol)} options={PROXY_PROTOCOLS.map((entry) => [entry.value, entry.label])} />
        <FilterSelect label="Blocked" value={blocked} onChange={pick(setBlocked)} options={[["true", "Blocked"], ["false", "Not blocked"]]} />
        <Button variant="outline" onClick={clearFilters}>Clear</Button>
      </Flex>

      {error && <Text role="alert" color="red.600" mb="4">{error}</Text>}
      {(actionError || message) && (
        <Box role={actionError ? "alert" : "status"} mb="5" borderRadius="xl" bg={actionError ? "red.50" : "green.50"} p="4" fontSize="sm" color={actionError ? "red.700" : "green.700"}>
          {actionError || message}
        </Box>
      )}

      <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="2xl" overflow="hidden">
        <Box overflowX="auto">
          <Table.Root minW="1180px" size="sm">
            <Table.Header bg="gray.50">
              <Table.Row>
                <Table.ColumnHeader p="4">User</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Proxy</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Type</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Address</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Exit</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Status</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Used by</Table.ColumnHeader>
                <Table.ColumnHeader p="4">Last checked</Table.ColumnHeader>
                <Table.ColumnHeader p="4" textAlign="right">Action</Table.ColumnHeader>
              </Table.Row>
            </Table.Header>
            <Table.Body>
              {loading || error || !result?.proxies.length ? (
                <Table.Row><Table.Cell colSpan={COLUMNS} p="8" textAlign="center" color="gray.500">
                  {loading ? "Loading user proxies..." : error ? "Unable to load user proxies. Use Refresh to retry." : counts?.total ? "No proxies match your filters." : "No user has added a proxy yet."}
                </Table.Cell></Table.Row>
              ) : result.proxies.map((proxy) => {
                const testing = testingIds.includes(proxy.id);
                return (
                  <Table.Row key={proxy.id} _hover={{ bg: "gray.50" }} verticalAlign="top">
                    <Table.Cell p="4" maxW="200px">
                      {proxy.owner
                        ? <Link to={`/users/clients/${proxy.owner.id}`} style={{ ...linkStyle, fontWeight: 600 }}>{ownerName(proxy)}</Link>
                        : <Text color="gray.500">Deleted user</Text>}
                      {proxy.owner?.email && <Text fontSize="xs" color="gray.500" overflowWrap="anywhere">{proxy.owner.email}</Text>}
                    </Table.Cell>
                    <Table.Cell p="4" maxW="200px">
                      <Text fontWeight="semibold" overflowWrap="anywhere">{proxy.name} <Text as="span" color="gray.400" fontWeight="normal">#{proxy.id}</Text></Text>
                    </Table.Cell>
                    <Table.Cell p="4" whiteSpace="nowrap">{protocolLabel(proxy.protocol)}</Table.Cell>
                    <Table.Cell p="4" maxW="240px"><ProxyAddress proxy={proxy} /></Table.Cell>
                    <Table.Cell p="4" maxW="260px"><ProxyExit proxy={proxy} /></Table.Cell>
                    <Table.Cell p="4">
                      <ProxyStatusBadge proxy={proxy} />
                      <Text mt="1" fontSize="xs" color={proxy.inUse >= proxy.concurrentCount ? "orange.700" : "gray.500"} whiteSpace="nowrap">{proxy.inUse} of {proxy.concurrentCount} in use</Text>
                      {proxy.blockedSites.length > 0 && <Text mt="1" fontSize="xs" color="orange.700" maxW="44" overflowWrap="anywhere">Blocked on {proxy.blockedSites.join(", ")}</Text>}
                      {(proxy.checks.length > 0 || proxy.error) && (
                        <Box mt="1"><Button size="xs" variant="ghost" px="1" colorPalette="green" textDecoration="underline" onClick={() => setViewingId(proxy.id)}>View checks</Button></Box>
                      )}
                    </Table.Cell>
                    <Table.Cell p="4" maxW="220px"><ProxyProfiles proxy={proxy} /></Table.Cell>
                    <Table.Cell p="4"><LastChecked value={proxy.lastCheckedAt} /></Table.Cell>
                    <Table.Cell p="4" textAlign="right">
                      <Flex justify="flex-end" gap="2" wrap="wrap">
                        <Button size="sm" variant="outline" loading={testing} disabled={testing || busyId === proxy.id} onClick={() => void test(proxy)}>Test</Button>
                        <Button size="sm" variant="outline" colorPalette={proxy.blocked ? "green" : "red"} disabled={testing || busyId === proxy.id} onClick={() => void setProxyBlocked(proxy, !proxy.blocked)}>
                          {proxy.blocked ? "Unblock" : "Block"}
                        </Button>
                      </Flex>
                      {testing && <Text mt="1" fontSize="xs" color="gray.500">Checking, about 15 seconds...</Text>}
                    </Table.Cell>
                  </Table.Row>
                );
              })}
            </Table.Body>
          </Table.Root>
        </Box>
        <Flex p="4" justify="space-between" align="center" gap="3" wrap="wrap">
          <Text fontSize="sm">{result && !loading && !error ? `${result.total.toLocaleString()} ${result.total === 1 ? "proxy" : "proxies"} · ` : ""}Page {page} of {pages}</Text>
          <Flex gap="2" align="center">
            <PagePicker page={page} totalPages={pages} onChange={setPage} disabled={loading || !!error} />
            <Button size="sm" variant="outline" disabled={loading || !!error || page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={loading || !!error || page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </Flex>
        </Flex>
      </Box>

      {viewing && <ProxyChecksDialog proxy={viewing} owner={ownerName(viewing)} onClose={() => setViewingId(null)} />}
    </>
  );
}
