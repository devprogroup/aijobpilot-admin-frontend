import { useEffect, useState } from "react";
import { Box, Button, Flex, Table, Text } from "@chakra-ui/react";
import { Link } from "react-router-dom";
import { api } from "../../../api";
import type { ProfileProxySetting, UserProxy } from "../../../types";
import { protocolLabel, proxyErrorMessage } from "../../applications/proxies";
import { LastChecked, ProxyAddress, ProxyChecksDialog, ProxyExit, ProxyProfiles, ProxyStatusBadge } from "../../applications/components/ProxyDisplay";

const linkStyle = { color: "#15803d", textDecoration: "underline" } as const;

/** "Own proxy, fixed: Home office", "Common proxies, rotating", "No proxy". */
function settingText(profile: ProfileProxySetting): string {
  if (profile.source === "none") return "No proxy";
  const list = profile.source === "own" ? "Own" : "Common";
  if (profile.mode === "fixed") return `${list} proxy, fixed: ${profile.proxyName ?? (profile.proxyId != null ? `#${profile.proxyId}` : "none chosen")}`;
  return `${list} proxies, rotating${profile.byDefault ? " (default for an internal user)" : ""}`;
}

/** The client's own proxies (an admin can test or block one, not edit it) and the proxy setting
 * of each of their profiles. */
export function UserProxies({ userId }: { userId: number }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.userProxiesByUser>> | null>(null);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewingId, setViewingId] = useState<number | null>(null);
  const [testingIds, setTestingIds] = useState<number[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api.userProxiesByUser(userId).then((result) => { if (active) setData(result); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load proxies"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, revision]);

  const replace = (proxy: UserProxy) => setData((current) => current && { ...current, proxies: current.proxies.map((entry) => entry.id === proxy.id ? proxy : entry) });
  const test = async (proxy: UserProxy) => {
    setError("");
    setTestingIds((current) => [...current, proxy.id]);
    try {
      const { proxy: updated } = await api.testUserProxy(proxy.id);
      replace(updated);
      setViewingId(updated.id);
      // A proxy that works again frees the profiles that waited for it.
      setRevision((value) => value + 1);
    } catch (reason) {
      setError(proxyErrorMessage(reason, `Unable to test ${proxy.name}.`));
    } finally {
      setTestingIds((current) => current.filter((id) => id !== proxy.id));
    }
  };
  const setProxyBlocked = async (proxy: UserProxy, value: boolean) => {
    if (value && !window.confirm(
      `Block ${proxy.name}?\n\nNo application goes through it until it is unblocked. Profiles fixed on it wait; rotating profiles use the user's other proxies. The user sees it as blocked by an admin.`,
    )) return;
    setError("");
    setBusyId(proxy.id);
    try {
      replace((await api.setUserProxyBlocked(proxy.id, value)).proxy);
    } catch (reason) {
      setError(proxyErrorMessage(reason, `Unable to ${value ? "block" : "unblock"} ${proxy.name}.`));
    } finally {
      setBusyId(null);
    }
  };

  const viewing = data?.proxies.find((proxy) => proxy.id === viewingId) ?? null;
  return <Box bg="white" borderRadius="2xl" p="5" mt="6">
    <Flex justify="space-between" align="center" mb="4">
      <Box>
        <Text fontWeight="bold">Proxies{data ? ` (${data.proxies.length})` : ""}</Text>
        <Text fontSize="xs" color="gray.500">The client's own proxies and the proxy each profile's applications go out through. Passwords are never shown</Text>
      </Box>
      <Button size="sm" variant="outline" disabled={loading} onClick={() => setRevision((value) => value + 1)}>Refresh</Button>
    </Flex>
    {error && <Text role="alert" color="red.600" mb="3">{error}</Text>}
    {loading && !data && <Text role="status">Loading proxies...</Text>}
    {data && <>
      <Box overflowX="auto"><Table.Root size="sm" minW="900px">
        <Table.Header><Table.Row>{["Proxy", "Type", "Address", "Exit", "Status", "Used by", "Last checked", "Actions"].map((label) => <Table.ColumnHeader key={label}>{label}</Table.ColumnHeader>)}</Table.Row></Table.Header>
        <Table.Body>
          {!data.proxies.length ? <Table.Row><Table.Cell colSpan={8} py="6">No proxies of their own.</Table.Cell></Table.Row> : data.proxies.map((proxy) => {
            const testing = testingIds.includes(proxy.id);
            return <Table.Row key={proxy.id} verticalAlign="top">
              <Table.Cell maxW="200px"><Text fontWeight="semibold" overflowWrap="anywhere">{proxy.name} <Text as="span" color="gray.400" fontWeight="normal">#{proxy.id}</Text></Text></Table.Cell>
              <Table.Cell whiteSpace="nowrap">{protocolLabel(proxy.protocol)}</Table.Cell>
              <Table.Cell maxW="220px"><ProxyAddress proxy={proxy} /></Table.Cell>
              <Table.Cell maxW="240px"><ProxyExit proxy={proxy} /></Table.Cell>
              <Table.Cell>
                <ProxyStatusBadge proxy={proxy} />
                {proxy.blockedSites.length > 0 && <Text mt="1" fontSize="xs" color="orange.700" maxW="44" overflowWrap="anywhere">Blocked on {proxy.blockedSites.join(", ")}</Text>}
                {(proxy.checks.length > 0 || proxy.error) && <Box mt="1"><Button size="xs" variant="ghost" px="1" colorPalette="green" textDecoration="underline" onClick={() => setViewingId(proxy.id)}>View checks</Button></Box>}
              </Table.Cell>
              <Table.Cell maxW="200px"><ProxyProfiles proxy={proxy} /></Table.Cell>
              <Table.Cell><LastChecked value={proxy.lastCheckedAt} /></Table.Cell>
              <Table.Cell>
                <Flex gap="2">
                  <Button size="xs" variant="outline" loading={testing} disabled={testing || busyId === proxy.id} onClick={() => void test(proxy)}>Test</Button>
                  <Button size="xs" variant="outline" colorPalette={proxy.blocked ? "green" : "red"} disabled={testing || busyId === proxy.id} onClick={() => void setProxyBlocked(proxy, !proxy.blocked)}>{proxy.blocked ? "Unblock" : "Block"}</Button>
                </Flex>
                {testing && <Text mt="1" fontSize="xs" color="gray.500">Checking, about 15 seconds...</Text>}
              </Table.Cell>
            </Table.Row>;
          })}
        </Table.Body>
      </Table.Root></Box>
      <Text mt="5" mb="2" fontSize="sm" fontWeight="semibold">Proxy setting of each profile</Text>
      <Box overflowX="auto"><Table.Root size="sm">
        <Table.Header><Table.Row>{["ID", "Profile", "Proxy", "Waiting"].map((label) => <Table.ColumnHeader key={label}>{label}</Table.ColumnHeader>)}</Table.Row></Table.Header>
        <Table.Body>
          {!data.profiles.length ? <Table.Row><Table.Cell colSpan={4} py="6">No profiles yet.</Table.Cell></Table.Row> : data.profiles.map((profile) => <Table.Row key={profile.profileId}>
            <Table.Cell fontFamily="mono" color="gray.600">#{profile.profileId}</Table.Cell>
            <Table.Cell><Link to={`/users/clients/${userId}/profiles/${profile.profileId}`} style={linkStyle}>{profile.label}</Link></Table.Cell>
            <Table.Cell color={profile.source === "none" ? "gray.500" : undefined}>{settingText(profile)}</Table.Cell>
            <Table.Cell>
              {profile.heldUntil
                ? <Text color="orange.700">Applications wait until {new Date(profile.heldUntil).toLocaleString()}{profile.holdReason ? `: ${profile.holdReason}` : ""}</Text>
                : <Text color="gray.400">—</Text>}
            </Table.Cell>
          </Table.Row>)}
        </Table.Body>
      </Table.Root></Box>
    </>}
    {viewing && <ProxyChecksDialog proxy={viewing} onClose={() => setViewingId(null)} />}
  </Box>;
}
