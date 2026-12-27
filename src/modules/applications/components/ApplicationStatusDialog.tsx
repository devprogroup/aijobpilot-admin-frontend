import { useState } from "react";
import { Box, Button, Checkbox, Dialog, Field, Flex, NativeSelect, Portal, Text, Textarea } from "@chakra-ui/react";
import { api } from "../../../api";
import type { AdminApplication, ApplicationStatus } from "../../../types";

const STATUSES: { value: ApplicationStatus; label: string }[] = [
  { value: "queued", label: "Queued" },
  { value: "applying", label: "Applying" },
  { value: "applied", label: "Applied" },
  { value: "failed", label: "Failed" },
  { value: "closed", label: "Closed" },
  { value: "shortlisted", label: "Shortlisted" },
  { value: "rejected", label: "Rejected" },
];

export type ApplicationStatusChange = Pick<AdminApplication, "status" | "clientVisible" | "clientNote" | "shownToClient">;

/** The admin Applications page's "Change": the status, whether the client sees the application, and a
 * note the client reads under a failed application. Setting it to applied charges the client (once). */
export function ApplicationStatusDialog({ application, onClose, onSaved }: {
  application: AdminApplication;
  onClose: () => void;
  onSaved: (change: ApplicationStatusChange) => void;
}) {
  const [status, setStatus] = useState<ApplicationStatus>(application.status);
  const [shown, setShown] = useState(application.shownToClient ?? true);
  const [note, setNote] = useState(application.clientNote ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (status === "applied" && application.status !== "applied"
      && !window.confirm(`Mark application #${application.id} as applied?\n\nThe client is charged for it, as for a submission by the bot (only once per application).`)) return;
    setSaving(true);
    setError("");
    try {
      const saved = await api.setApplicationStatus(application.id, status, { shownToClient: shown, clientNote: note.trim() || null });
      onSaved({ status: saved.status, clientVisible: saved.clientVisible ?? null, clientNote: saved.clientNote ?? null, shownToClient: saved.shownToClient ?? shown });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to change the application.");
    } finally { setSaving(false); }
  };

  return <Dialog.Root open onOpenChange={({ open }) => { if (!open && !saving) onClose(); }}><Portal><Dialog.Backdrop /><Dialog.Positioner><Dialog.Content p="6" mx="4" maxW="md" borderRadius="2xl">
    <Dialog.Title mb="1">Change application #{application.id}</Dialog.Title>
    <Text mb="4" fontSize="sm" color="gray.600">{[application.job?.positionName, application.job?.company?.name || application.job?.companyName].filter(Boolean).join(" · ") || "—"}</Text>
    <Box as="form" onSubmit={save}>
      <Field.Root>
        <Field.Label>Status</Field.Label>
        <NativeSelect.Root size="sm" disabled={saving}>
          <NativeSelect.Field aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value as ApplicationStatus)}>
            {STATUSES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        {status === "applied" && application.status !== "applied" && <Field.HelperText>Marking it applied charges the client (once).</Field.HelperText>}
      </Field.Root>
      <Checkbox.Root mt="4" checked={shown} disabled={saving} onCheckedChange={(details) => setShown(details.checked === true)}>
        <Checkbox.HiddenInput />
        <Checkbox.Control />
        <Checkbox.Label fontSize="sm">Show to the client</Checkbox.Label>
      </Checkbox.Root>
      <Field.Root mt="4">
        <Field.Label>Note for the client</Field.Label>
        <Textarea rows={4} maxLength={2000} value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} placeholder="e.g. The employer's site rejected the application; please apply on their website." />
        <Field.HelperText>Shown to the client under the application when it is failed.</Field.HelperText>
      </Field.Root>
      {error && <Text role="alert" mt="3" color="red.600" fontSize="sm">{error}</Text>}
      <Flex justify="flex-end" gap="3" mt="5">
        <Button type="button" variant="outline" disabled={saving} onClick={onClose}>Close</Button>
        <Button type="submit" bg="green.600" color="white" loading={saving}>Save</Button>
      </Flex>
    </Box>
  </Dialog.Content></Dialog.Positioner></Portal></Dialog.Root>;
}
