import { useState } from "react";
import { Box, Button, Flex, NativeSelect, Text } from "@chakra-ui/react";
import { api } from "../../api";
import type { LlmModelsResponse, LlmUseCaseConfig, LlmUseCaseRow } from "../../types";

function Select({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <Box flex="1" minW="200px">
      <Text mb="1" fontSize="xs" fontWeight="semibold" color="gray.500">{label}</Text>
      <NativeSelect.Root size="sm" bg="white">
        <NativeSelect.Field aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
          {children}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    </Box>
  );
}

function sameConfig(a: LlmUseCaseConfig, b: LlmUseCaseConfig): boolean {
  return a.provider === b.provider && a.model === b.model && a.effort === b.effort && (a.textEffort ?? null) === (b.textEffort ?? null);
}

/** The provider, model and thinking effort one LLM task runs with. A save reaches the bot and the
 * resume parser within seconds, no restart. */
export function ModelCard({ data, useCase, onSaved, onMessage }: {
  data: LlmModelsResponse;
  useCase: LlmUseCaseRow;
  onSaved: () => Promise<unknown>;
  onMessage: (message: { error?: string; success?: string }) => void;
}) {
  const [draft, setDraft] = useState<LlmUseCaseConfig>(useCase.config);
  const [busy, setBusy] = useState(false);

  const providerOf = (id: string) => data.providers.find((provider) => provider.id === id);
  const modelOf = (provider: string, model: string) => providerOf(provider)?.models.find((option) => option.id === model);

  // A provider change picks its first model; a model change keeps an effort the new model takes
  // and otherwise falls back to the model's default.
  const change = (patch: Partial<LlmUseCaseConfig>) =>
    setDraft((current) => {
      const next: LlmUseCaseConfig = { ...current, ...patch };
      const provider = providerOf(next.provider);
      if (!provider) return current;
      if (!provider.models.some((option) => option.id === next.model)) next.model = provider.models[0]!.id;
      const model = modelOf(next.provider, next.model)!;
      if (!model.efforts.includes(next.effort)) next.effort = model.defaultEffort;
      if (useCase.textEffortLabel) {
        const textEffort = next.textEffort ?? next.effort;
        next.textEffort = model.efforts.includes(textEffort) ? textEffort : model.efforts.includes("low") ? "low" : model.defaultEffort;
      } else {
        delete next.textEffort;
      }
      return next;
    });

  const save = async () => {
    onMessage({});
    setBusy(true);
    try {
      await api.updateLlmModel(useCase.id, draft);
      await onSaved();
      onMessage({ success: `${useCase.label} now uses ${modelOf(draft.provider, draft.model)?.label ?? draft.model}.` });
    } catch (reason) {
      onMessage({ error: reason instanceof Error ? reason.message : "Unable to save the model settings." });
    } finally {
      setBusy(false);
    }
  };

  const provider = providerOf(draft.provider);
  const model = modelOf(draft.provider, draft.model);
  const dirty = !sameConfig(draft, useCase.config);
  const effortOptions = (model?.efforts ?? [draft.effort]).map((effort) => (
    <option key={effort} value={effort}>{data.effortLabels[effort] ?? effort}</option>
  ));

  return (
    <Box mb="5" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white" p="5">
      <Flex justify="space-between" align="start" gap="4" flexWrap="wrap">
        <Box>
          <Text fontWeight="bold">Model</Text>
          <Text mt="1" fontSize="sm" color="gray.500">
            Which AI provider, model and thinking effort this task runs with. A change applies to the next request within seconds; running applications finish with the old setting.
          </Text>
        </Box>
        <Text fontSize="xs" color="gray.400">
          {useCase.updatedAt ? `Saved ${new Date(useCase.updatedAt).toLocaleString()}` : "Not saved yet (built-in default)"}
        </Text>
      </Flex>
      <Flex mt="4" gap="3" align="end" flexWrap="wrap">
        <Select label="Provider" value={draft.provider} onChange={(value) => change({ provider: value as LlmUseCaseConfig["provider"] })}>
          {data.providers.map((option) => (
            <option key={option.id} value={option.id}>{option.label}{option.credentialConfigured ? "" : " (no API key)"}</option>
          ))}
        </Select>
        <Select label="Model" value={draft.model} onChange={(value) => change({ model: value })}>
          {(provider?.models ?? []).map((option) => <option key={option.id} value={option.id}>{option.label} ({option.id})</option>)}
        </Select>
        <Select label={useCase.textEffortLabel ? "Reasoning for choices and facts" : "Reasoning"} value={draft.effort} onChange={(value) => change({ effort: value })}>
          {effortOptions}
        </Select>
        {useCase.textEffortLabel && (
          <Select label={useCase.textEffortLabel} value={draft.textEffort ?? draft.effort} onChange={(value) => change({ textEffort: value })}>
            {effortOptions}
          </Select>
        )}
        <Button bg="green.600" color="white" _hover={{ bg: "green.700" }} disabled={!dirty || busy} loading={busy} onClick={() => void save()}>
          Save
        </Button>
      </Flex>
      {provider && !provider.credentialConfigured && (
        <Text mt="3" fontSize="sm" color="red.600">
          Add {provider.credentialKey} under Settings &gt; Credentials before saving {provider.label}.
        </Text>
      )}
      {model?.note && <Text mt="3" fontSize="sm" color="gray.500">{model.note}</Text>}
    </Box>
  );
}
