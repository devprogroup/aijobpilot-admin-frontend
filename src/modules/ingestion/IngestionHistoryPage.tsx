import { useEffect, useState } from "react";
import { Box, Button, Flex, Table, Text } from "@chakra-ui/react";
import { api } from "../../api";
import { PagePicker } from "../../components/PagePicker";
import type { IngestionDay, IngestionSite, Pagination } from "../../types";

/** "Thu, Dec 4, 2026" for "2026-12-04" (a calendar day, so formatted in UTC to keep it). */
const dayLabel = (day: string) =>
  new Intl.DateTimeFormat(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(`${day}T00:00:00Z`));

/**
 * Ingestion history: the jobs ats-engine added as new jobs each day, in total and per application
 * site, newest day first (admin-backend routes/ingestion.ts). A day starts at the start of the settling
 * period (UTC), so it holds one crawler pass.
 */
export function IngestionHistoryPage() {
  const [data, setData] = useState<{ days: IngestionDay[]; sites: IngestionSite[]; dayStartsAt: string; pagination: Pagination } | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true); setError("");
    api.ingestionHistory(page).then((value) => {
      if (active) setData(value);
    }).catch((reason: unknown) => {
      if (active) setError(reason instanceof Error ? reason.message : "Unable to load the ingestion history");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [page, revision]);

  // Only the sites that ingested anything on this page get a column.
  const sites = (data?.sites ?? []).filter((site) => data?.days.some((day) => day.bySite[String(site.id)]));
  const columns = 2 + sites.length;

  return <>
    <Flex as="header" justify="space-between" align="center" gap="4" mb="8" wrap="wrap">
      <Box>
        <Text as="h1" fontSize="3xl" fontWeight="bold">Ingestion history</Text>
        <Text color="gray.500">New jobs added each day, per site.{data ? ` A day runs from ${data.dayStartsAt} UTC, the start of the settling period, to ${data.dayStartsAt} UTC the next day.` : ""}</Text>
      </Box>
      <Button variant="outline" disabled={loading} onClick={() => setRevision((value) => value + 1)}>Refresh</Button>
    </Flex>

    <Box bg="white" border="1px solid" borderColor="gray.200" borderRadius="2xl" overflow="hidden">
      {error && <Text role="alert" color="red.600" p="5">{error}</Text>}
      <Box overflowX="auto"><Table.Root size="sm">
        <Table.Header bg="gray.50"><Table.Row>
          <Table.ColumnHeader p="4" position="sticky" left="0" bg="gray.50">Day</Table.ColumnHeader>
          <Table.ColumnHeader p="4" textAlign="right">Ingested</Table.ColumnHeader>
          {sites.map((site) => <Table.ColumnHeader key={site.id} p="4" textAlign="right" whiteSpace="nowrap">{site.name}</Table.ColumnHeader>)}
        </Table.Row></Table.Header>
        <Table.Body>
          {loading || error || !data?.days.length
            ? <Table.Row><Table.Cell colSpan={columns} p="8" textAlign="center">
              {loading ? "Loading..." : error ? "Unable to load the ingestion history. Use Refresh to retry." : "No jobs have been ingested yet."}
            </Table.Cell></Table.Row>
            : data.days.map((day) => (
              <Table.Row key={day.day} _hover={{ bg: "gray.50" }}>
                <Table.Cell p="4" fontWeight="semibold" whiteSpace="nowrap" position="sticky" left="0" bg="white">{dayLabel(day.day)}</Table.Cell>
                <Table.Cell p="4" textAlign="right" fontWeight="bold" fontVariantNumeric="tabular-nums">{day.ingested.toLocaleString()}</Table.Cell>
                {sites.map((site) => {
                  const count = day.bySite[String(site.id)] ?? 0;
                  return <Table.Cell key={site.id} p="4" textAlign="right" fontVariantNumeric="tabular-nums" color={count ? undefined : "gray.300"}>{count.toLocaleString()}</Table.Cell>;
                })}
              </Table.Row>
            ))}
        </Table.Body>
      </Table.Root></Box>
      {data && data.pagination.totalPages > 1 && (
        <Flex p="4" justify="space-between" align="center" gap="3" wrap="wrap">
          <Text fontSize="sm">Page {page} of {data.pagination.totalPages}</Text>
          <Flex gap="2" align="center">
            <PagePicker page={page} totalPages={data.pagination.totalPages} onChange={setPage} disabled={loading} />
            <Button size="sm" variant="outline" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
            <Button size="sm" variant="outline" disabled={loading || page >= data.pagination.totalPages} onClick={() => setPage(page + 1)}>Older</Button>
          </Flex>
        </Flex>
      )}
    </Box>
  </>;
}
