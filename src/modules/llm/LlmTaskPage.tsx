import { useCallback, useEffect, useState } from "react";
import { Box, Text } from "@chakra-ui/react";
import { api } from "../../api";
import type { LlmModelsResponse, LlmPromptsResponse } from "../../types";
import { ModelCard } from "./ModelCard";
import { PromptCard } from "./PromptCard";

export type LlmTask = "resume_parser" | "resume_tailor" | "cover_letter" | "application_answer";

export const LLM_TASK_PAGES: Array<{ task: LlmTask; path: string; title: string }> = [
  { task: "resume_parser", path: "/llm/resume-parsing", title: "Resume parsing" },
  { task: "resume_tailor", path: "/llm/resume-tailoring", title: "Resume tailoring" },
  { task: "cover_letter", path: "/llm/cover-letter", title: "Cover letter" },
  { task: "application_answer", path: "/llm/application-answers", title: "Application answers" },
];

/** LLM > one task: the model it runs with (app_config LLM_* row) and its prompt (a file under
 * AIJOBPILOT_FILES_ROOT). */
export function LlmTaskPage({ task }: { task: LlmTask }) {
  const page = LLM_TASK_PAGES.find((entry) => entry.task === task)!;
  const [models, setModels] = useState<LlmModelsResponse | null>(null);
  const [prompts, setPrompts] = useState<LlmPromptsResponse | null>(null);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  // Bumped after a save, so the cards start again from what the server now holds.
  const [version, setVersion] = useState(0);

  const load = useCallback(() =>
    Promise.all([api.llmModels(), api.llmPrompts()]).then(([modelResult, promptResult]) => {
      setModels(modelResult);
      setPrompts(promptResult);
      setVersion((value) => value + 1);
    }), []);

  useEffect(() => {
    setMessage({});
    load().catch((reason) => setMessage({ error: reason.message }));
  }, [load, task]);

  const useCase = models?.useCases.find((entry) => entry.id === task);
  const prompt = prompts?.prompts.find((entry) => entry.id === task);

  return (
    <>
      <Box as="header" mb="8">
        <Text mb="2" fontSize="xs" fontWeight="bold" letterSpacing="0.18em" textTransform="uppercase" color="#498366">
          LLM
        </Text>
        <Text as="h1" m="0" fontSize="3xl" fontWeight="bold" letterSpacing="tight">{page.title}</Text>
        {useCase && <Text mt="2" fontSize="sm" color="gray.500">{useCase.description}</Text>}
      </Box>

      {(message.error || message.success) && (
        <Box mb="5" borderRadius="xl" bg={message.error ? "red.50" : "green.50"} p="4" fontSize="sm" color={message.error ? "red.700" : "green.700"}>
          {message.error || message.success}
        </Box>
      )}

      {models && useCase && <ModelCard key={`model-${task}-${version}`} data={models} useCase={useCase} onSaved={load} onMessage={setMessage} />}
      {prompts && prompt && <PromptCard key={`prompt-${task}-${version}`} prompt={prompt} maxLength={prompts.maxLength} onSaved={load} onMessage={setMessage} />}
    </>
  );
}
