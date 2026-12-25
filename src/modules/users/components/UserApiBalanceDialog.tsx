import { useState } from "react";
import { Box, Button, Dialog, Field, Flex, Input, Portal, Text } from "@chakra-ui/react";
import type { User } from "../../../types";
import { api } from "../../../api";

/** Sets a client's developer API balance (requests left; super admins only, like the credit). */
export function UserApiBalanceDialog({ user, onClose, onSaved }: { user: User; onClose: () => void; onSaved: (user: User) => void }) {
  const current = user.developerApiBalance ?? 0;
  const [balance, setBalance] = useState(String(current));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const updated = Number(balance);
      if (!balance.trim() || !Number.isInteger(updated) || updated < 0) throw new Error("Enter a whole number of requests, 0 or more.");
      onSaved((await api.updateUser(user.id, { developerApiBalance: updated })).user);
    }
    catch (error) { setError(error instanceof Error ? error.message : "Unable to update the API balance"); }
    finally { setSaving(false); }
  };
  return <Dialog.Root open onOpenChange={({ open }) => { if (!open && !saving) onClose(); }}><Portal><Dialog.Backdrop /><Dialog.Positioner><Dialog.Content p="6" mx="4" maxW="md" borderRadius="2xl">
    <Dialog.Title mb="4">API balance · Account #{user.id}</Dialog.Title>
    <Box as="form" onSubmit={save}>
      <Text mb="1">{user.name || user.username}</Text>
      <Text mb="3" fontSize="sm" color="gray.600">{user.email || "No email"}</Text>
      <Text fontSize="sm">Current: {current.toLocaleString()} developer API requests left</Text>
      <Field.Root mt="4"><Field.Label>New balance (requests)</Field.Label><Input type="number" min={0} step={1} value={balance} required disabled={saving} onChange={(event) => setBalance(event.target.value)} /></Field.Root>
      {error && <Text role="alert" mt="3" color="red.600">{error}</Text>}
      <Flex justify="flex-end" gap="3" mt="5"><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Close</Button><Button type="submit" bg="green.600" color="white" disabled={saving}>{saving ? "Saving..." : "Save"}</Button></Flex>
    </Box>
  </Dialog.Content></Dialog.Positioner></Portal></Dialog.Root>;
}
