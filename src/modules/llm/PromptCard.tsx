import { useState } from "react";
import { Box, Button, Flex, Text, Textarea } from "@chakra-ui/react";
import { api } from "../../api";
import type { LlmPrompt } from "../../types";

/** One task's prompt file (admin-backend routes/llm-prompts.ts): read on every call, so a save
 * applies to the next request; the previous text is kept as a backup beside the file. */
export function PromptCard({ prompt, maxLength, onSaved, onMessage }: {
  prompt: LlmPrompt;
  maxLength: number;
  onSaved: () => Promise<unknown>;
  onMessage: (message: { error?: string; success?: string }) => void;
}) {
  const [draft, setDraft] = useState(prompt.content);
  const [busy, setBusy] = useState(false);
  const dirty = draft.trim() !== prompt.content;
  const tooLong = draft.length > maxLength;

  const save = async () => {
    onMessage({});
    setBusy(true);
    try {
      const result = await api.updateLlmPrompt(prompt.id, draft);
      await onSaved();
      onMessage({ success: result.changed ? `${prompt.label} saved; the next request uses them.` : "No changes to save." });
    } catch (reason) {
      onMessage({ error: reason instanceof Error ? reason.message : "Unable to save the prompt." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box mb="5" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white" p="5">
      <Flex justify="space-between" align="start" gap="4" flexWrap="wrap">
        <Box>
          <Text fontWeight="bold">{prompt.label}</Text>
          <Text mt="1" fontSize="sm" color="gray.500">{prompt.description}</Text>
        </Box>
        <Text fontSize="xs" color="gray.400" textAlign="right">
          {prompt.updatedAt ? `Saved ${new Date(prompt.updatedAt).toLocaleString()}` : "Not saved yet (built-in text)"}
          <br />
          {prompt.file}{prompt.backups ? ` · ${prompt.backups} backup${prompt.backups === 1 ? "" : "s"}` : ""}
        </Text>
      </Flex>
      <Textarea
        mt="4" rows={22} fontFamily="mono" fontSize="xs" bg="white"
        value={draft}
        placeholder={prompt.updatedAt ? "" : "No file yet: the built-in text in code is used until one is saved."}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Flex mt="3" gap="3" align="center" justify="space-between" flexWrap="wrap">
        <Text fontSize="xs" color={tooLong ? "red.600" : "gray.400"}>
          {draft.length.toLocaleString("en-US")} / {maxLength.toLocaleString("en-US")} characters
        </Text>
        <Flex gap="2">
          <Button variant="outline" disabled={!dirty || busy} onClick={() => setDraft(prompt.content)}>Discard changes</Button>
          <Button bg="green.600" color="white" _hover={{ bg: "green.700" }} disabled={!dirty || busy || tooLong || !draft.trim()} loading={busy} onClick={() => void save()}>
            Save
          </Button>
        </Flex>
      </Flex>
    </Box>
  );
}
