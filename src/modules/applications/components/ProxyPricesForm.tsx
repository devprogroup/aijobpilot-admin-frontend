import { useEffect, useState, type FormEvent } from "react";
import { Box, Button, Flex, Input, Text } from "@chakra-ui/react";
import { api } from "../../../api";
import type { ProxyPrices } from "../../../types";
import { proxyErrorMessage } from "../proxies";

type Field = keyof ProxyPrices;

const FIELDS: { field: Field; label: string; hint: string }[] = [
  { field: "own", label: "User's own proxy", hint: "Rotating or fixed, the same price." },
  { field: "common", label: "Common proxy, fixed", hint: "The profile always uses the one common proxy it chose." },
  { field: "commonRotating", label: "Common proxy, rotating", hint: "A random working common proxy for each application." },
];

/** A price as the field shows it: no trailing zeros, at most six decimals. */
const asText = (value: number) => (Number.isFinite(value) ? String(Number(value.toFixed(6))) : "");
const toDraft = (prices: ProxyPrices): Record<Field, string> => ({ own: asText(prices.own), common: asText(prices.common), commonRotating: asText(prices.commonRotating) });
/** Digits with up to six decimals: the credit ledger keeps six. */
const isPrice = (value: string) => /^\d{1,4}(\.\d{1,6})?$/.test(value.trim());

/**
 * Applications > Proxies > Common proxies: what a submitted application costs extra by the proxy it
 * went through. Saved to app_config (PROXY_USER_EXTRA_PRICE, PROXY_COMMON_EXTRA_PRICE,
 * PROXY_COMMON_ROTATING_EXTRA_PRICE).
 */
export function ProxyPricesForm({ prices, onSaved }: { prices: ProxyPrices; onSaved: (prices: ProxyPrices) => void }) {
  const [draft, setDraft] = useState(() => toDraft(prices));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  // A refresh of the page's data shows what is stored now.
  useEffect(() => { setDraft(toDraft(prices)); }, [prices]);

  const stored = toDraft(prices);
  const changed = FIELDS.some(({ field }) => draft[field].trim() !== stored[field]);
  const invalid = FIELDS.filter(({ field }) => !isPrice(draft[field])).map(({ field }) => field);

  const change = (field: Field, value: string) => {
    setSaved(false);
    setError("");
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed || invalid.length || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await api.updateProxyPrices({ own: Number(draft.own), common: Number(draft.common), commonRotating: Number(draft.commonRotating) });
      onSaved(result.prices);
      setSaved(true);
    } catch (reason) {
      setError(proxyErrorMessage(reason, "Unable to save the proxy prices."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box as="form" onSubmit={save} mb="5" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white" p="5" aria-labelledby="proxy-prices-title">
      <Text id="proxy-prices-title" fontWeight="semibold">Proxy prices</Text>
      <Text mt="1" fontSize="sm" color="gray.600">
        Added to the price of a submitted application, in USD. Nothing is added when the application is not submitted
        or uses no proxy.
      </Text>
      <Flex mt="4" gap="4" wrap="wrap" align="flex-start">
        {FIELDS.map(({ field, label, hint }) => {
          const bad = invalid.includes(field);
          return (
            <Box key={field} flex="1" minW="56">
              <label htmlFor={`proxy-price-${field}`}>
                <Text mb="1" fontSize="sm" fontWeight="medium">{label}</Text>
              </label>
              <Flex align="center" gap="2">
                <Text color="gray.500" aria-hidden="true">+$</Text>
                <Input
                  id={`proxy-price-${field}`}
                  fontFamily="mono"
                  inputMode="decimal"
                  autoComplete="off"
                  maxLength={12}
                  disabled={saving}
                  aria-invalid={bad}
                  aria-describedby={`proxy-price-${field}-hint`}
                  value={draft[field]}
                  onChange={(event) => change(field, event.target.value)}
                />
              </Flex>
              <Text id={`proxy-price-${field}-hint`} mt="1" fontSize="xs" color={bad ? "red.600" : "gray.500"}>
                {bad ? "Enter a price such as 0.01 (0 or more, up to six decimals)." : hint}
              </Text>
            </Box>
          );
        })}
      </Flex>
      <Flex mt="4" gap="3" align="center" wrap="wrap">
        <Button type="submit" colorPalette="green" loading={saving} disabled={!changed || invalid.length > 0 || saving}>Save prices</Button>
        <Button type="button" variant="outline" disabled={!changed || saving} onClick={() => { setDraft(stored); setError(""); setSaved(false); }}>Reset</Button>
        {error && <Text role="alert" fontSize="sm" color="red.700">{error}</Text>}
        {saved && !changed && <Text role="status" fontSize="sm" color="green.700">Saved. Applications submitted from now on use these prices.</Text>}
      </Flex>
    </Box>
  );
}
