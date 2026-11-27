import { useCallback, useEffect, useState } from "react";
import { Box, Button, Dialog, Flex, Input, Portal, Table, Text, Textarea } from "@chakra-ui/react";
import { RefreshCw } from "lucide-react";
import { api } from "../../api";
import type { GoogleApp, GoogleAppTokenCheck } from "../../types";

/** Settings > Google apps: the Google OAuth clients Gmail profiles sign in through. An unverified
 * Google app allows about 100 users, so there are several; every time a profile activates Gmail
 * it gets an active app. An inactive app is given to nobody but keeps serving its profiles. */

type Draft = {
  name: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  userCount: string;
  maxUsers: string;
  notes: string;
};

const EMPTY_DRAFT: Draft = { name: "", clientId: "", clientSecret: "", redirectUri: "", userCount: "0", maxUsers: "95", notes: "" };

/** Client ID and secret from the JSON file Google's console downloads ({"web":{...}}). */
function readClientJson(text: string): { clientId: string; clientSecret: string } | null {
  try {
    const parsed = JSON.parse(text) as Record<string, any>;
    const client = parsed.web ?? parsed.installed ?? parsed;
    const clientId = String(client.client_id ?? client.clientId ?? "").trim();
    const clientSecret = String(client.client_secret ?? client.clientSecret ?? "").trim();
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  } catch {
    return null;
  }
}

function CopyableUrl({ label, url, known }: { label: string; url: string; known: boolean }) {
  const [copied, setCopied] = useState(false);
  const shown = known || !url.startsWith("/") ? url : `<client API address>${url}`;
  const copy = () => {
    void navigator.clipboard?.writeText(shown).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <Box>
      <Text fontSize="xs" color="gray.500">{label}</Text>
      <Flex align="center" gap="2">
        <Text fontFamily="mono" fontSize="xs" wordBreak="break-all">{shown}</Text>
        <Button size="xs" variant="ghost" flexShrink={0} onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
      </Flex>
    </Box>
  );
}

export function GoogleAppsPage() {
  const [apps, setApps] = useState<GoogleApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editing, setEditing] = useState<GoogleApp | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [clientJson, setClientJson] = useState("");
  /** The dialog's "Includes Gmail access" checkbox. */
  const [gmailAccess, setGmailAccess] = useState(true);
  const [dialogError, setDialogError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  // Token checks made on this page (refresh button in the Profiles column), by app id.
  const [checks, setChecks] = useState<Record<number, GoogleAppTokenCheck>>({});
  const [checkingId, setCheckingId] = useState<number | null>(null);

  const load = useCallback(async () => {
    const result = await api.googleApps();
    setApps(result.apps);
  }, []);

  useEffect(() => {
    load()
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load Google apps."))
      .finally(() => setLoading(false));
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setAdding(true);
    setDraft(EMPTY_DRAFT);
    setGmailAccess(true);
    setClientJson("");
    setDialogError("");
  };

  const openEdit = (app: GoogleApp) => {
    setAdding(false);
    setEditing(app);
    setDraft({
      name: app.name,
      clientId: app.clientId,
      clientSecret: "",
      redirectUri: app.redirectUri ?? "",
      userCount: String(app.userCount),
      maxUsers: String(app.maxUsers),
      notes: app.notes ?? "",
    });
    setGmailAccess(app.includesGmailAccess);
    setClientJson("");
    setDialogError("");
  };

  const closeDialog = () => {
    if (saving) return;
    setAdding(false);
    setEditing(null);
  };

  const pasteClientJson = (text: string) => {
    setClientJson(text);
    const client = readClientJson(text);
    if (client) setDraft((current) => ({ ...current, ...client }));
  };

  const save = async () => {
    const userCount = Number(draft.userCount);
    const maxUsers = Number(draft.maxUsers);
    if (!draft.name.trim()) return setDialogError("Give the app a name.");
    if (adding && (!draft.clientId.trim() || !draft.clientSecret.trim())) return setDialogError("Client ID and client secret are required.");
    if (!Number.isInteger(userCount) || userCount < 0 || !Number.isInteger(maxUsers) || maxUsers < 0) {
      return setDialogError("Used and max users must be whole numbers.");
    }
    if (editing && gmailAccess !== editing.includesGmailAccess && editing.connectedProfiles > 0 && !window.confirm(
      gmailAccess
        ? `Turn Gmail access ON for ${editing.name}?

${editing.connectedProfiles} connected profile${editing.connectedProfiles === 1 ? "" : "s"} on this app signed in for the calendar only. Their tokens will fail the Gmail check and each has to sign in again.`
        : `Turn Gmail access OFF for ${editing.name}?

${editing.connectedProfiles} connected profile${editing.connectedProfiles === 1 ? " is" : "s are"} read through the Gmail API on this app. The bot will switch to forwarded mail for them at once, and each has to set up Gmail forwarding before it can be activated again.`,
    )) return;
    setDialogError("");
    setError("");
    setMessage("");
    setSaving(true);
    try {
      const common = { name: draft.name.trim(), redirectUri: draft.redirectUri.trim() || null, includesGmailAccess: gmailAccess, userCount, maxUsers, notes: draft.notes.trim() || null };
      if (adding) {
        const { app } = await api.createGoogleApp({ ...common, clientId: draft.clientId.trim(), clientSecret: draft.clientSecret.trim() });
        setMessage(`${app.name} added. Register its redirect URI in Google, then activate it.`);
      } else if (editing) {
        await api.updateGoogleApp(editing.id, { ...common, ...(draft.clientSecret.trim() ? { clientSecret: draft.clientSecret.trim() } : {}) });
        setMessage(`${common.name} updated.`);
      }
      await load();
      setAdding(false);
      setEditing(null);
    } catch (reason) {
      setDialogError(reason instanceof Error ? reason.message : "Unable to save the Google app.");
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (app: GoogleApp) => {
    if (!app.isActive && !window.confirm(
      `Activate ${app.name}?\n\nProfiles activating Gmail can be sent to this app. Make sure this redirect URI is registered in its Google client:\n\n${app.googleRedirectUri}`,
    )) return;
    if (app.isActive && !window.confirm(
      `Deactivate ${app.name}?\n\nNo profile will be given this app any more. Profiles already on it keep working, and get another app the next time they have to activate Gmail.`,
    )) return;
    setError("");
    setMessage("");
    setBusyId(app.id);
    try {
      await api.updateGoogleApp(app.id, { isActive: !app.isActive });
      await load();
      setMessage(`${app.name} ${app.isActive ? "deactivated" : "activated"}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to update the Google app.");
    } finally {
      setBusyId(null);
    }
  };

  const checkTokens = async (app: GoogleApp) => {
    setError("");
    setMessage("");
    setCheckingId(app.id);
    try {
      const { check } = await api.checkGoogleAppTokens(app.id);
      setChecks((current) => ({ ...current, [app.id]: check }));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to check the tokens.");
    } finally {
      setCheckingId(null);
    }
  };

  /** Why an app cannot be deleted right now ("" = it can). The server checks again with Google. */
  const deleteBlocker = (app: GoogleApp): string => {
    if (apps.length <= 1) return "This is the only Google app.";
    if (app.connectedProfiles === 0) return "";
    const check = checks[app.id];
    if (!check) return "Check its tokens first (refresh button in the Profiles column).";
    if (check.valid > 0) return `${check.valid} profile${check.valid === 1 ? " still has" : "s still have"} a working token on this app.`;
    if (check.unknown > 0) return `${check.unknown} token${check.unknown === 1 ? "" : "s"} could not be checked. Check again.`;
    return "";
  };

  const remove = async (app: GoogleApp) => {
    const linked = app.linkedProfiles > 0
      ? `\n\n${app.linkedProfiles} profile${app.linkedProfiles === 1 ? " is" : "s are"} still linked to it. None has a working token; each gets another app the next time it activates Gmail.`
      : "";
    if (!window.confirm(`Delete ${app.name}?${linked}\n\nThis cannot be undone.`)) return;
    setError("");
    setMessage("");
    setBusyId(app.id);
    try {
      await api.deleteGoogleApp(app.id);
      setChecks((current) => {
        const { [app.id]: _removed, ...rest } = current;
        return rest;
      });
      await load();
      setMessage(`${app.name} deleted.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to delete the Google app.");
    } finally {
      setBusyId(null);
    }
  };

  const totalFree = apps.filter((app) => app.isActive).reduce((sum, app) => sum + app.freeSlots, 0);
  const dialogOpen = adding || Boolean(editing);
  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value })),
  });

  return (
    <>
      <Flex as="header" mb="6" align="flex-end" justify="space-between" gap="4">
        <Box>
          <Text mb="2" fontSize="xs" fontWeight="bold" letterSpacing="0.18em" textTransform="uppercase" color="#498366">
            Configuration
          </Text>
          <Text as="h1" m="0" fontSize="3xl" fontWeight="bold" letterSpacing="tight">Google apps</Text>
        </Box>
        <Button colorPalette="green" onClick={openAdd}>Add Google app</Button>
      </Flex>

      <Box mb="5" borderRadius="xl" bg="gray.50" p="4" fontSize="sm" color="gray.700">
        An unverified Google app allows about 100 users. Every time a profile activates Gmail (first time, or again after
        its access is gone or expired) it gets an <b>active</b> app: one its Google account already used, otherwise the one
        with the most free slots. An <b>inactive</b> app is given to nobody, but it is still in use: its profiles keep
        working until they have to activate again, and then move to an active app. Google has no API for an app's real
        user count: check <b>Used</b> against the Google console now and then and correct it here. Free slots on active
        apps: <b>{totalFree}</b>.
      </Box>

      {(error || message) && (
        <Box mb="5" borderRadius="xl" bg={error ? "red.50" : "green.50"} p="4" fontSize="sm" color={error ? "red.700" : "green.700"}>
          {error || message}
        </Box>
      )}

      <Box overflowX="auto" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white">
        <Table.Root minW="1060px" size="sm">
          <Table.Header bg="gray.50">
            <Table.Row>
              <Table.ColumnHeader p="4">App</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Used / max</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Profiles</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Status</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Gmail access</Table.ColumnHeader>
              <Table.ColumnHeader p="4">Callback</Table.ColumnHeader>
              <Table.ColumnHeader p="4" textAlign="right">Action</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {loading ? (
              <Table.Row><Table.Cell colSpan={7} p="8" textAlign="center" color="gray.500">Loading Google apps...</Table.Cell></Table.Row>
            ) : apps.length === 0 ? (
              <Table.Row><Table.Cell colSpan={7} p="8" textAlign="center" color="gray.500">No Google app yet.</Table.Cell></Table.Row>
            ) : apps.map((app) => {
              const check = checks[app.id];
              const blocker = deleteBlocker(app);
              const notValid = check ? check.profiles.filter((profile) => profile.result !== "valid") : [];
              return (
              <Table.Row key={app.id} _hover={{ bg: "gray.50" }} verticalAlign="top">
                <Table.Cell p="4" maxW="260px">
                  <Text fontWeight="semibold">{app.name} <Text as="span" color="gray.400" fontWeight="normal">#{app.id}</Text></Text>
                  <Text fontFamily="mono" fontSize="xs" color="gray.600" wordBreak="break-all">{app.clientId}</Text>
                  {app.notes && <Text mt="1" fontSize="xs" color="gray.500">{app.notes}</Text>}
                </Table.Cell>
                <Table.Cell p="4" whiteSpace="nowrap">
                  <Text fontWeight="semibold" color={app.freeSlots === 0 ? "red.600" : "gray.800"}>{app.userCount} / {app.maxUsers}</Text>
                  <Text fontSize="xs" color="gray.500">{app.freeSlots} free</Text>
                </Table.Cell>
                <Table.Cell p="4" whiteSpace="nowrap">
                  <Flex align="flex-start" gap="1">
                    <Box>
                      <Text>{app.linkedProfiles} linked</Text>
                      <Text fontSize="xs" color="gray.500">{app.connectedProfiles} connected</Text>
                    </Box>
                    <Button size="xs" variant="ghost" px="1" aria-label={`Check ${app.name}'s tokens with Google`}
                      title="Ask Google which connected tokens still work" loading={checkingId === app.id}
                      disabled={checkingId !== null} onClick={() => void checkTokens(app)}>
                      <RefreshCw size={14} />
                    </Button>
                  </Flex>
                  {check && (
                    <Box mt="1" fontSize="xs">
                      <Text fontWeight="semibold" color={check.valid > 0 ? "green.700" : "gray.700"}>
                        {check.valid} active token{check.valid === 1 ? "" : "s"}
                      </Text>
                      {check.invalid > 0 && (
                        <Text color="red.600" title={notValid.filter((profile) => profile.result === "invalid").map((profile) => `#${profile.id} ${profile.name ?? ""} (${profile.detail})`).join("\n")}>
                          {check.invalid} expired
                        </Text>
                      )}
                      {check.unknown > 0 && (
                        <Text color="orange.600" title={notValid.filter((profile) => profile.result === "unknown").map((profile) => `#${profile.id} ${profile.name ?? ""} (${profile.detail})`).join("\n")}>
                          {check.unknown} not checked
                        </Text>
                      )}
                      <Text color="gray.400">checked {new Date(check.checkedAt).toLocaleTimeString()}</Text>
                    </Box>
                  )}
                </Table.Cell>
                <Table.Cell p="4">
                  <Box display="inline-block" borderRadius="full" px="3" py="1" fontSize="xs" fontWeight="semibold"
                    bg={app.isActive ? "green.100" : "gray.100"} color={app.isActive ? "green.800" : "gray.600"}>
                    {app.isActive ? "Active" : "Inactive"}
                  </Box>
                </Table.Cell>
                <Table.Cell p="4" whiteSpace="nowrap">
                  <Text fontWeight="semibold">{app.includesGmailAccess ? "Yes" : "No"}</Text>
                  <Text fontSize="xs" color="gray.500">{app.includesGmailAccess ? "Gmail API" : "Gmail forwarding"}</Text>
                </Table.Cell>
                <Table.Cell p="4" maxW="380px">
                  <CopyableUrl label="Redirect URI to register in Google" url={app.googleRedirectUri} known={app.clientApiUrlKnown} />
                  {app.redirectUri && (
                    <Box mt="2">
                      <CopyableUrl label="REDIRECT_URI for the branding site" url={app.backendCallbackUrl} known={app.clientApiUrlKnown} />
                    </Box>
                  )}
                </Table.Cell>
                <Table.Cell p="4" textAlign="right">
                  <Flex justify="flex-end" gap="2" wrap="wrap">
                    <Button size="sm" variant="outline" onClick={() => openEdit(app)}>Edit</Button>
                    <Button size="sm" variant="outline" colorPalette={app.isActive ? "orange" : "green"} disabled={busyId === app.id} onClick={() => void toggleActive(app)}>
                      {app.isActive ? "Deactivate" : "Activate"}
                    </Button>
                    <Button size="sm" variant="outline" colorPalette="red" disabled={busyId === app.id || Boolean(blocker)}
                      title={blocker || "Delete this app"} onClick={() => void remove(app)}>Delete</Button>
                  </Flex>
                  {blocker && <Text mt="1" fontSize="xs" color="gray.500" whiteSpace="normal">{blocker}</Text>}
                </Table.Cell>
              </Table.Row>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>

      <Dialog.Root open={dialogOpen} onOpenChange={(details) => !details.open && closeDialog()}>
        <Portal>
          <Dialog.Backdrop bg="blackAlpha.600" />
          <Dialog.Positioner>
            <Dialog.Content maxW="2xl" borderRadius="2xl" p="6">
              <Dialog.Title fontSize="lg" fontWeight="bold">{adding ? "Add Google app" : `Edit ${editing?.name ?? "Google app"}`}</Dialog.Title>
              <Dialog.Description mt="2" color="gray.500">
                {adding
                  ? "The app is added inactive. Register its redirect URI in Google, then activate it."
                  : "The client ID cannot be changed: profiles on this app hold tokens that only work with it."}
              </Dialog.Description>
              {dialogError && <Box mt="4" borderRadius="lg" bg="red.50" p="3" fontSize="sm" color="red.700">{dialogError}</Box>}

              <Text mt="5" mb="1" fontSize="sm" fontWeight="semibold">Name</Text>
              <Input {...field("name")} placeholder="BidBot" aria-label="App name" maxLength={100} />

              {adding && (
                <>
                  <Text mt="4" mb="1" fontSize="sm" fontWeight="semibold">Google client JSON (optional)</Text>
                  <Textarea minH="90px" fontFamily="mono" fontSize="xs" value={clientJson} onChange={(event) => pasteClientJson(event.target.value)}
                    placeholder="Paste the JSON file downloaded from the Google console to fill the two fields below" aria-label="Google client JSON" />
                </>
              )}

              <Text mt="4" mb="1" fontSize="sm" fontWeight="semibold">Client ID</Text>
              <Input {...field("clientId")} fontFamily="mono" disabled={!adding} placeholder="1234567890-abc.apps.googleusercontent.com" aria-label="Client ID" />

              <Text mt="4" mb="1" fontSize="sm" fontWeight="semibold">Client secret</Text>
              <Input {...field("clientSecret")} type="password" autoComplete="new-password" aria-label="Client secret"
                placeholder={adding ? "Client secret" : "Leave empty to keep the current secret"} />

              <Text mt="4" mb="1" fontSize="sm" fontWeight="semibold">Branding site callback (optional)</Text>
              <Input {...field("redirectUri")} fontFamily="mono" placeholder="https://bidbot.example.com/google/callback" aria-label="Redirect URI" />
              <Text mt="1" fontSize="xs" color="gray.500">
                The redirect URI registered in Google when it is the app's branding site. That site must send the browser on to
                this app's REDIRECT_URI (shown in the table). Leave empty when Google returns straight to the client API.
              </Text>

              <Flex as="label" mt="4" align="flex-start" gap="2" cursor="pointer">
                <input type="checkbox" checked={gmailAccess} onChange={(event) => setGmailAccess(event.target.checked)}
                  aria-label="Includes Gmail access" style={{ marginTop: "3px" }} />
                <Box>
                  <Text fontSize="sm" fontWeight="semibold">Includes Gmail access</Text>
                  <Text fontSize="xs" color="gray.500">
                    Checked: the app's Google project allows the Gmail scope, so its profiles sign in for Gmail and calendar
                    and their verification emails are read through the Gmail API. Unchecked: calendar only, and each
                    profile sets up Gmail forwarding during activation.
                  </Text>
                </Box>
              </Flex>

              <Flex mt="4" gap="4">
                <Box flex="1">
                  <Text mb="1" fontSize="sm" fontWeight="semibold">Used (Google accounts)</Text>
                  <Input {...field("userCount")} type="number" min={0} aria-label="Used" />
                </Box>
                <Box flex="1">
                  <Text mb="1" fontSize="sm" fontWeight="semibold">Max users</Text>
                  <Input {...field("maxUsers")} type="number" min={0} aria-label="Max users" />
                </Box>
              </Flex>
              <Text mt="1" fontSize="xs" color="gray.500">
                Used goes up by one for each new Google account and never down. Set it to the number the Google console shows.
              </Text>

              <Text mt="4" mb="1" fontSize="sm" fontWeight="semibold">Notes</Text>
              <Textarea {...field("notes")} minH="60px" aria-label="Notes" placeholder="Google Cloud project, owner account, ..." />

              <Flex mt="6" justify="flex-end" gap="3">
                <Button variant="outline" onClick={closeDialog} disabled={saving}>Cancel</Button>
                <Button colorPalette="green" onClick={() => void save()} disabled={saving} loading={saving}>{adding ? "Add app" : "Save"}</Button>
              </Flex>
            </Dialog.Content>
          </Dialog.Positioner>
        </Portal>
      </Dialog.Root>
    </>
  );
}
