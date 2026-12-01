import { useEffect, useState } from "react";
import { Box, Button, Flex, NativeSelect, SimpleGrid, Table, Text } from "@chakra-ui/react";
import { api } from "../../../api";
import type { CreditTransactionType } from "../../../types";
import { PagePicker } from "../../../components/PagePicker";
import { StatusBadge } from "../../../components/ui/StatusBadge";

const TYPE_LABELS: Record<CreditTransactionType, string> = {
  topup: "Top-up",
  adjustment: "Admin adjustment",
  bonus: "Bonus",
  referral: "Referral reward",
};

function transactionLink(network: "erc20" | "bep20" | null, hash: string | null): string | null {
  if (!network || !hash) return null;
  return network === "erc20" ? `https://etherscan.io/tx/${encodeURIComponent(hash)}` : `https://bscscan.com/tx/${encodeURIComponent(hash)}`;
}

function money(value: number): string {
  return `${value < 0 ? "−" : ""}$${Math.abs(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function signedMoney(value: number): string {
  return value > 0 ? `+${money(value)}` : money(value);
}

/** Admin > Users > details: the client's whole credit ledger (top-ups, admin adjustments, bonuses,
 * referral rewards) with per-type totals. Pending top-ups are listed but not counted in the totals. */
export function UserPaymentHistory({ userId }: { userId: number }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.userPayments>> | null>(null);
  const [page, setPage] = useState(1);
  const [type, setType] = useState<CreditTransactionType | "">("");
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api.userPayments(userId, page, type || undefined).then((result) => {
      if (!active) return;
      const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize));
      if (page > lastPage) setPage(lastPage);
      else setData(result);
    }).catch((error: unknown) => { if (active) setError(error instanceof Error ? error.message : "Unable to load transactions"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId, page, type, revision]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const summary = data?.summary ?? [];
  const netTotal = summary.reduce((sum, item) => sum + item.net, 0);
  const transactionCount = summary.reduce((sum, item) => sum + item.count, 0);
  return <Box bg="white" borderRadius="2xl" p="5" mt="6">
    <Flex justify="space-between" align="center" mb="4" gap="3" wrap="wrap">
      <Box><Text fontWeight="bold">Credit transactions{data ? ` (${data.total})` : ""}</Text><Text fontSize="xs" color="gray.500">Top-ups, admin adjustments, bonuses and referral rewards</Text></Box>
      <Flex gap="2" align="center">
        <NativeSelect.Root size="sm" width="200px">
          <NativeSelect.Field aria-label="Transaction type" value={type} onChange={(event) => { setType(event.currentTarget.value as CreditTransactionType | ""); setPage(1); }}>
            <option value="">All types</option>
            {(Object.keys(TYPE_LABELS) as CreditTransactionType[]).map((key) => <option key={key} value={key}>{TYPE_LABELS[key]}</option>)}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button size="sm" variant="outline" disabled={loading} onClick={() => setRevision((value) => value + 1)}>Refresh</Button>
      </Flex>
    </Flex>
    {summary.length > 0 && <SimpleGrid columns={{ base: 1, sm: 2, lg: 5 }} gap="3" mb="5">
      {summary.map((item) => <Box key={item.type} borderWidth="1px" borderColor="gray.200" borderRadius="xl" p="3">
        <Text fontSize="xs" color="gray.500">{TYPE_LABELS[item.type]} · {item.count}</Text>
        <Text fontWeight="bold" fontSize="lg">{money(item.net)}</Text>
        {item.debited !== 0 && <Text fontSize="xs" color="gray.500">{signedMoney(item.credited)} / {signedMoney(item.debited)}</Text>}
      </Box>)}
      <Box borderWidth="1px" borderColor="green.200" bg="green.50" borderRadius="xl" p="3">
        <Text fontSize="xs" color="gray.600">Total added · {transactionCount}</Text>
        <Text fontWeight="bold" fontSize="lg">{money(netTotal)}</Text>
        <Text fontSize="xs" color="gray.500">Pending top-ups not counted</Text>
      </Box>
    </SimpleGrid>}
    {error && <Text role="alert" color="red.600" mb="3">{error}</Text>}
    <Box overflowX="auto"><Table.Root size="sm" minW="900px">
      <Table.Header><Table.Row>{["Transaction", "Date", "Type", "Amount", "Balance after", "Network", "Status", "By", "Block explorer"].map((label) => <Table.ColumnHeader key={label}>{label}</Table.ColumnHeader>)}</Table.Row></Table.Header>
      <Table.Body>
        {loading || error || !data?.payments.length ? <Table.Row><Table.Cell colSpan={9} py="6">{loading ? "Loading transactions..." : error ? "Use Refresh to retry." : "No transactions yet."}</Table.Cell></Table.Row> : data.payments.map((payment) => {
          const href = transactionLink(payment.network, payment.txHash);
          return <Table.Row key={payment.id}>
            <Table.Cell>#{payment.id}</Table.Cell>
            <Table.Cell>{new Date(payment.createdAt).toLocaleString()}</Table.Cell>
            <Table.Cell>{TYPE_LABELS[payment.type] ?? payment.type}</Table.Cell>
            <Table.Cell color={payment.amount < 0 ? "red.600" : "green.700"} fontWeight="semibold">{signedMoney(payment.amount)}</Table.Cell>
            <Table.Cell>{money(payment.balanceAfter)}</Table.Cell>
            <Table.Cell>{payment.network?.toUpperCase() || "—"}</Table.Cell>
            <Table.Cell>{payment.status ? <StatusBadge status={payment.status} /> : "—"}</Table.Cell>
            <Table.Cell>{payment.adminName ?? "—"}</Table.Cell>
            <Table.Cell>{href ? <a href={href} target="_blank" rel="noopener noreferrer" style={{ color: "#15803d", textDecoration: "underline" }}>View transaction</a> : "—"}</Table.Cell>
          </Table.Row>;
        })}
      </Table.Body>
    </Table.Root></Box>
    <Flex mt="4" justify="space-between" align="center" gap="3" wrap="wrap"><Text fontSize="sm">Page {page} of {pages}</Text><Flex gap="2" align="center"><PagePicker page={page} totalPages={pages} onChange={setPage} disabled={loading || !!error} /><Button size="sm" variant="outline" disabled={loading || !!error || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><Button size="sm" variant="outline" disabled={loading || !!error || page >= pages} onClick={() => setPage(page + 1)}>Next</Button></Flex></Flex>
  </Box>;
}
