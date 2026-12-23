import { useEffect, useState, type FormEvent } from "react";
import { Box, Button, Flex, Input, Text } from "@chakra-ui/react";
import { api } from "../../../api";
import type { ProxyPrices } from "../../../types";
import { proxyErrorMessage } from "../proxies";

/** A price as the field shows it: no trailing zeros, at most six decimals. */
const asText = (value: number) => (Number.isFinite(value) ? String(Number(value.toFixed(6))) : "");
/** Digits with up to six decimals: the credit ledger keeps six. */
const isPrice = (value: string) => /^\d{1,4}(\.\d{1,6})?$/.test(value.trim());

/**
 * Applications > Proxies > Common proxies: what a submitted application costs extra when it went
 * through a proxy -- one price for the user's own proxy and the common ones, fixed or rotating.
 * Saved as the `proxy` of app_config APPLICATION_PRICING_DEFAULT (base and tailor are edited under
 * Settings > Constants).
 */
export function ProxyPricesForm({ prices, onSaved }: { prices: ProxyPrices; onSaved: (prices: ProxyPrices) => void }) {
  const [draft, setDraft] = useState(() => asText(prices.own));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  // A refresh of the page's data shows what is stored now.
  useEffect(() => { setDraft(asText(prices.own)); }, [prices]);

  const stored = asText(prices.own);
  const changed = draft.trim() !== stored;
  const invalid = !isPrice(draft);

  const change = (value: string) => {
    setSaved(false);
    setError("");
    setDraft(value);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!changed || invalid || saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await api.updateProxyPrices({ proxy: Number(draft) });
      onSaved(result.prices);
      setSaved(true);
    } catch (reason) {
      setError(proxyErrorMessage(reason, "Unable to save the proxy fee."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box as="form" onSubmit={save} mb="5" borderRadius="2xl" border="1px solid" borderColor="gray.200" bg="white" p="5" aria-labelledby="proxy-prices-title">
      <Text id="proxy-prices-title" fontWeight="semibold">Proxy fee</Text>
      <Text mt="1" fontSize="sm" color="gray.600">
        Added to the price of a submitted application that went through a proxy (the user's own or a common one,
        fixed or rotating), in USD. Nothing is added when the application is not submitted or uses no proxy.
      </Text>
      <Box mt="4" maxW="64">
        <label htmlFor="proxy-price">
          <Text mb="1" fontSize="sm" fontWeight="medium">Fee per application</Text>
        </label>
        <Flex align="center" gap="2">
          <Text color="gray.500" aria-hidden="true">+$</Text>
          <Input
            id="proxy-price"
            fontFamily="mono"
            inputMode="decimal"
            autoComplete="off"
            maxLength={12}
            disabled={saving}
            aria-invalid={invalid}
            aria-describedby="proxy-price-hint"
            value={draft}
            onChange={(event) => change(event.target.value)}
          />
        </Flex>
        <Text id="proxy-price-hint" mt="1" fontSize="xs" color={invalid ? "red.600" : "gray.500"}>
          {invalid ? "Enter a price such as 0.003 (0 or more, up to six decimals)." : "The proxy part of APPLICATION_PRICING_DEFAULT."}
        </Text>
      </Box>
      <Flex mt="4" gap="3" align="center" wrap="wrap">
        <Button type="submit" colorPalette="green" loading={saving} disabled={!changed || invalid || saving}>Save fee</Button>
        <Button type="button" variant="outline" disabled={!changed || saving} onClick={() => { setDraft(stored); setError(""); setSaved(false); }}>Reset</Button>
        {error && <Text role="alert" fontSize="sm" color="red.700">{error}</Text>}
        {saved && !changed && <Text role="status" fontSize="sm" color="green.700">Saved. Applications submitted from now on use this fee.</Text>}
      </Flex>
    </Box>
  );
}
