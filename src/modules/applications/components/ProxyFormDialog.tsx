import { useState } from "react";
import { Box, Button, Dialog, Flex, Input, Portal, SimpleGrid, Spinner, Text } from "@chakra-ui/react";
import { api } from "../../../api";
import type { ProxyCheck, ProxyPayload, ProxyProtocol, ProxyView } from "../../../types";
import { PROXY_PROTOCOLS, parseProxyLine, proxyErrorMessage } from "../proxies";
import { ProxyCheckList } from "./ProxyDisplay";

type Draft = { name: string; protocol: ProxyProtocol; host: string; port: string; username: string; password: string; slots: string };
/** "Applications at once": what a new proxy starts with, and the most the server takes. */
const DEFAULT_SLOTS = 4;
const MAX_SLOTS = 200;

const CHECK_TIME = "This takes about 15 seconds.";

/**
 * Add or edit a common proxy. "Test" checks the typed values without storing them; saving stores
 * the proxy and the server checks it again when its type, address or login changed. Both show the
 * check list.
 */
export function ProxyFormDialog({ proxy, egressIps, onSaved, onClose }: {
  /** The proxy being edited; left out to add one. */
  proxy?: ProxyView;
  /** Our server's IPs, for providers that allow a proxy by IP instead of a login. */
  egressIps: string[];
  /** The proxy is stored; the dialog stays open while it shows the new check. */
  onSaved: (proxy: ProxyView, added: boolean) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<Draft>({
    name: proxy?.name ?? "",
    protocol: proxy?.protocol ?? "http",
    host: proxy?.host ?? "",
    port: proxy ? String(proxy.port) : "",
    username: proxy?.username ?? "",
    password: "",
    slots: String(proxy?.concurrentCount ?? DEFAULT_SLOTS),
  });
  const [paste, setPaste] = useState("");
  const [pasteState, setPasteState] = useState<"" | "filled" | "unknown">("");
  /** Edit only: take the stored password away. */
  const [removePassword, setRemovePassword] = useState(false);
  const [busy, setBusy] = useState<"" | "test" | "save">("");
  const [error, setError] = useState("");
  /** The result of "Test" on the typed values. */
  const [check, setCheck] = useState<ProxyCheck | null>(null);
  /** Set once the proxy is stored and the server checked it: the dialog shows that check. */
  const [saved, setSaved] = useState<{ proxy: ProxyView; test: ProxyCheck } | null>(null);

  const hasLogin = draft.protocol !== "socks4";
  const typeHint = PROXY_PROTOCOLS.find((entry) => entry.value === draft.protocol)?.hint ?? "";

  // A change to the name says nothing about the connection; any other change makes the last test stale.
  const change = (values: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...values }));
    if (Object.keys(values).some((key) => key !== "name")) setCheck(null);
  };

  const pasteLine = (text: string) => {
    setPaste(text);
    if (!text.trim()) return setPasteState("");
    const parsed = parseProxyLine(text);
    if (!parsed) return setPasteState("unknown");
    change({
      protocol: parsed.protocol ?? draft.protocol,
      host: parsed.host,
      port: String(parsed.port),
      username: parsed.username ?? "",
      password: parsed.password ?? "",
    });
    setRemovePassword(false);
    setPasteState("filled");
  };

  /** The typed address, or the reason it can't be used yet. */
  const readAddress = (): { protocol: ProxyProtocol; host: string; port: number } | string => {
    const host = draft.host.trim();
    const port = Number(draft.port);
    if (!host || /\s/.test(host)) return "Enter the proxy's host name or IP address.";
    if (!/^\d+$/.test(draft.port.trim()) || port < 1 || port > 65535) return "Enter a port between 1 and 65535.";
    return { protocol: draft.protocol, host, port };
  };
  const username = hasLogin ? draft.username.trim() || null : null;

  const test = async () => {
    const address = readAddress();
    if (typeof address === "string") return setError(address);
    setError("");
    setCheck(null);
    setBusy("test");
    try {
      // Editing with no password typed: the server tests with the stored one (found by id).
      const password = !hasLogin || removePassword ? null : draft.password || (proxy ? undefined : null);
      setCheck(await api.testProxyValues({ ...address, username, ...(password !== undefined ? { password } : {}), ...(proxy ? { id: proxy.id } : {}) }));
    } catch (reason) {
      setError(proxyErrorMessage(reason, "Unable to test the proxy."));
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    const name = draft.name.trim();
    const address = readAddress();
    if (!name) return setError("Give the proxy a name.");
    if (typeof address === "string") return setError(address);
    const slots = Number(draft.slots);
    if (!/^\d+$/.test(draft.slots.trim()) || slots < 1 || slots > MAX_SLOTS) return setError(`Enter applications at once between 1 and ${MAX_SLOTS}.`);
    setError("");
    setBusy("save");
    try {
      if (!proxy) {
        const result = await api.createCommonProxy({ name, ...address, username, password: hasLogin ? draft.password || null : null, concurrentCount: slots });
        onSaved(result.proxy, true);
        setSaved(result);
        return;
      }
      const payload: Partial<ProxyPayload> = {};
      if (name !== proxy.name) payload.name = name;
      if (address.protocol !== proxy.protocol) payload.protocol = address.protocol;
      if (address.host !== proxy.host) payload.host = address.host;
      if (address.port !== proxy.port) payload.port = address.port;
      if (username !== proxy.username) payload.username = username;
      if (slots !== proxy.concurrentCount) payload.concurrentCount = slots;
      // SOCKS4: the server drops the login itself. Otherwise an empty password field keeps the stored one.
      if (hasLogin && draft.password) payload.password = draft.password;
      else if (hasLogin && removePassword && proxy.hasPassword) payload.password = null;
      if (!Object.keys(payload).length) return onClose();
      const result = await api.updateCommonProxy(proxy.id, payload);
      onSaved(result.proxy, false);
      if (result.test) setSaved({ proxy: result.proxy, test: result.test });
      else onClose();
    } catch (reason) {
      setError(proxyErrorMessage(reason, "Unable to save the proxy."));
    } finally {
      setBusy("");
    }
  };

  const fieldLabel = (text: string, required = false) => (
    <Text mb="1" fontSize="sm" fontWeight="semibold">{text}{required && <Text as="span" color="red.600"> *</Text>}</Text>
  );

  return (
    <Dialog.Root open scrollBehavior="inside" closeOnInteractOutside={false} onOpenChange={({ open }) => { if (!open && !busy) onClose(); }}>
      <Portal>
        <Dialog.Backdrop bg="blackAlpha.600" />
        <Dialog.Positioner>
          <Dialog.Content maxW="2xl" borderRadius="2xl">
            <Dialog.Header>
              <Box>
                <Dialog.Title>{saved ? `${saved.proxy.name} ${proxy ? "saved" : "added"}` : proxy ? `Edit ${proxy.name}` : "Add common proxy"}</Dialog.Title>
                <Text mt="1" fontSize="sm" color="gray.500">
                  {saved
                    ? "The server checked the proxy as it is stored now."
                    : proxy
                      ? "Changing the type, address or login runs the full check again. Leave the password empty to keep the saved one."
                      : "Every user can choose a common proxy for their profiles. They see its name, location and status, never the address or login."}
                </Text>
              </Box>
            </Dialog.Header>
            <Dialog.Body>
              {saved ? (
                <>
                  <ProxyCheckList eligibility={saved.test.eligibility} checks={saved.test.checks} error={saved.test.error} note="Checked just now from the server" />
                  {saved.test.eligibility === "not_usable" && (
                    <Text mt="3" fontSize="sm" color="red.700">It is saved, but no profile can use it until a check passes. Edit it, or use Test in the list once the cause is fixed.</Text>
                  )}
                </>
              ) : (
                <Flex direction="column" gap="4">
                  <Box borderRadius="lg" border="1px dashed" borderColor="gray.300" bg="gray.50" p="3">
                    {fieldLabel("Paste a proxy (optional, fills the fields)")}
                    <Input bg="white" fontFamily="mono" fontSize="sm" aria-label="Paste a proxy line" autoComplete="off" spellCheck={false} disabled={!!busy}
                      placeholder="socks5://user:pass@host:1080  or  host:port:user:pass" value={paste} onChange={(event) => pasteLine(event.target.value)} />
                    <Text mt="1" fontSize="xs" color={pasteState === "unknown" ? "red.600" : "gray.500"}>
                      {pasteState === "filled"
                        ? "Filled the fields below."
                        : pasteState === "unknown"
                          ? "Not a proxy line. Use scheme://user:pass@host:port, user:pass@host:port, host:port or host:port:user:pass."
                          : "scheme://user:pass@host:port, user:pass@host:port, host:port or host:port:user:pass."}
                    </Text>
                  </Box>

                  <Box>
                    {fieldLabel("Name", true)}
                    <Input aria-label="Proxy name" maxLength={60} placeholder="US East residential" disabled={!!busy} value={draft.name} onChange={(event) => change({ name: event.target.value })} />
                  </Box>

                  <Box>
                    {fieldLabel("Type", true)}
                    <SimpleGrid role="radiogroup" aria-label="Proxy type" columns={{ base: 2, sm: 4 }} gap="2">
                      {PROXY_PROTOCOLS.map((entry) => (
                        <Button key={entry.value} role="radio" aria-checked={draft.protocol === entry.value} size="sm" disabled={!!busy}
                          variant={draft.protocol === entry.value ? "solid" : "outline"} colorPalette={draft.protocol === entry.value ? "green" : "gray"}
                          onClick={() => change({ protocol: entry.value })}>
                          {entry.label}
                        </Button>
                      ))}
                    </SimpleGrid>
                    <Text mt="1" fontSize="xs" color="gray.500">{typeHint}</Text>
                  </Box>

                  <Flex gap="3">
                    <Box flex="2" minW="0">
                      {fieldLabel("Host or IP", true)}
                      <Input aria-label="Host or IP" fontFamily="mono" maxLength={255} autoComplete="off" spellCheck={false} placeholder="proxy.example.net" disabled={!!busy}
                        value={draft.host} onChange={(event) => change({ host: event.target.value })} />
                    </Box>
                    <Box flex="1" minW="0">
                      {fieldLabel("Port", true)}
                      <Input aria-label="Port" fontFamily="mono" inputMode="numeric" maxLength={5} placeholder="8080" disabled={!!busy}
                        value={draft.port} onChange={(event) => change({ port: event.target.value.replace(/\D/g, "") })} />
                    </Box>
                  </Flex>

                  <Box>
                    {fieldLabel("Applications at once", true)}
                    <Input aria-label="Applications at once" w="28" inputMode="numeric" maxLength={3} disabled={!!busy}
                      value={draft.slots} onChange={(event) => setDraft((current) => ({ ...current, slots: event.target.value.replace(/\D/g, "") }))} />
                    <Text mt="1" fontSize="xs" color="gray.500">How many applications may go through this proxy at the same time. More wait in the queue for a free slot.</Text>
                  </Box>

                  {hasLogin && (
                    <Box>
                      <Flex gap="3">
                        <Box flex="1" minW="0">
                          {fieldLabel("Username")}
                          <Input aria-label="Username" maxLength={255} autoComplete="off" spellCheck={false} disabled={!!busy}
                            value={draft.username} onChange={(event) => change({ username: event.target.value })} />
                        </Box>
                        <Box flex="1" minW="0">
                          {fieldLabel("Password")}
                          <Input aria-label="Password" type="password" maxLength={255} autoComplete="new-password" disabled={!!busy || removePassword}
                            placeholder={proxy?.hasPassword ? "Saved. Leave empty to keep it" : proxy ? "None saved" : ""}
                            value={draft.password} onChange={(event) => change({ password: event.target.value })} />
                        </Box>
                      </Flex>
                      {proxy?.hasPassword && (
                        <Flex as="label" mt="2" align="center" gap="2" fontSize="sm" cursor="pointer">
                          <input type="checkbox" checked={removePassword} disabled={!!busy} aria-label="Remove the saved password"
                            onChange={(event) => { setRemovePassword(event.target.checked); if (event.target.checked) change({ password: "" }); else setCheck(null); }} />
                          Remove the saved password
                        </Flex>
                      )}
                    </Box>
                  )}

                  {(!hasLogin || !draft.username.trim()) && (
                    <Box borderRadius="lg" bg="blue.50" p="3" fontSize="sm" color="blue.800">
                      No login? The provider must allow our server's IP{egressIps.length ? <>: <Text as="span" fontFamily="mono" fontWeight="semibold">{egressIps.join(", ")}</Text></> : " (set PROXY_EGRESS_IPS in Settings so it is shown here)."}
                    </Box>
                  )}

                  <Box borderTop="1px solid" borderColor="gray.200" pt="4">
                    <Flex align="center" justify="space-between" gap="3" wrap="wrap">
                      <Text flex="1" minW="56" fontSize="sm" color="gray.600">
                        Test checks from our server that applications can really go through the typed values. Nothing is stored. About 15 seconds.
                      </Text>
                      <Button variant="outline" loading={busy === "test"} disabled={!!busy} onClick={() => void test()}>Test proxy</Button>
                    </Flex>
                    {busy && (
                      <Flex role="status" mt="3" align="center" gap="2" fontSize="sm" color="gray.700">
                        <Spinner size="sm" color="green.600" />
                        {busy === "test" ? `Checking the proxy from the server. ${CHECK_TIME}` : proxy ? `Saving, and checking the proxy again if its connection changed. ${CHECK_TIME}` : `Saving, then checking the proxy from the server. ${CHECK_TIME}`}
                      </Flex>
                    )}
                    {check && !busy && (
                      <Box mt="3">
                        <ProxyCheckList eligibility={check.eligibility} checks={check.checks} error={check.error} note="Checked just now from the server, not saved yet" />
                      </Box>
                    )}
                  </Box>

                  {error && <Box role="alert" borderRadius="lg" bg="red.50" p="3" fontSize="sm" color="red.700">{error}</Box>}
                </Flex>
              )}
            </Dialog.Body>
            <Dialog.Footer>
              {saved ? (
                <Button colorPalette="green" onClick={onClose}>Done</Button>
              ) : (
                <>
                  <Button variant="outline" onClick={onClose} disabled={!!busy}>Cancel</Button>
                  <Button colorPalette="green" loading={busy === "save"} disabled={!!busy} onClick={() => void save()}>{proxy ? "Save" : "Add proxy"}</Button>
                </>
              )}
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
