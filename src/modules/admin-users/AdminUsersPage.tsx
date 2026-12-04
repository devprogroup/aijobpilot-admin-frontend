import { useCallback, useEffect, useState } from "react";
import { Box, Button, Flex, NativeSelect, Table, Text } from "@chakra-ui/react";
import { Plus } from "lucide-react";
import { api } from "../../api";
import type { AdminUser, AdminUserRole } from "../../types";
import { useAuth } from "../../auth/AuthContext";
import { AdminUserPasswordDialog } from "./AdminUserPasswordDialog";
import { AddAdminUserDialog } from "./AddAdminUserDialog";

const roleLabels: Record<AdminUserRole, string> = { super_admin: "Super admin", technical: "Technical" };

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth();
  // Super admins manage the technical admins (the API answers super admins only).
  const canManageAdmins = currentAdmin?.role === "super_admin";
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const visibleAdmins = admins.filter((admin) => admin.role !== "super_admin");
  const [passwordAdmin, setPasswordAdmin] = useState<AdminUser | null>(null);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    void api.adminUsers().then(({ adminUsers }) => setAdmins(adminUsers))
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load admin accounts."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  const updateAdmin = (updated: AdminUser) => setAdmins((current) => current.map((entry) => entry.id === updated.id ? updated : entry));

  const updateStatus = async (admin: AdminUser, status: "active" | "inactive") => {
    if (status === admin.status) return;
    setError(""); setMessage(""); setBusyId(admin.id);
    try {
      const result = await api.setAdminUserStatus(admin.id, status);
      updateAdmin(result.adminUser);
      setMessage(`${admin.email} ${status === "active" ? "activated" : "deactivated"}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update account status."); }
    finally { setBusyId(null); }
  };

  const deleteAdmin = async (admin: AdminUser) => {
    if (!window.confirm(`Delete the admin account for ${admin.email}? This action cannot be undone.`)) return;
    setError(""); setMessage(""); setBusyId(admin.id);
    try {
      await api.deleteAdminUser(admin.id);
      setAdmins((current) => current.filter((entry) => entry.id !== admin.id));
      setMessage(`Admin account deleted for ${admin.email}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to delete admin account."); }
    finally { setBusyId(null); }
  };

  return <>
    {adding && <AddAdminUserDialog roles={["technical"]} onClose={() => setAdding(false)} onCreated={(admin) => {
      setAdding(false);
      setAdmins((current) => [admin, ...current.filter((entry) => entry.id !== admin.id)]);
      setError("");
      setMessage(`Admin account created for ${admin.email}.`);
    }} />}
    {passwordAdmin && <AdminUserPasswordDialog admin={passwordAdmin} onClose={() => setPasswordAdmin(null)} onSaved={() => { setPasswordAdmin(null); setMessage(`Password updated for ${passwordAdmin.email}; existing sessions have been signed out.`); }} />}
    <Flex mb="6" align={{ base: "start", md: "end" }} justify="space-between" gap="4" flexDir={{ base: "column", md: "row" }}>
      <Box><Text mb="2" fontSize="xs" fontWeight="bold" letterSpacing="0.18em" textTransform="uppercase" color="#498366">Access control</Text><Text as="h1" m="0" fontSize="3xl" fontWeight="bold">Admin users</Text><Text mt="2" maxW="720px" fontSize="sm" color="gray.500">Manage the technical admins' details, passwords and account status.</Text></Box>
      {canManageAdmins && <Button colorPalette="green" onClick={() => { setError(""); setMessage(""); setAdding(true); }}><Plus size={16} />Add</Button>}
    </Flex>
    {(error || message) && <Box mb="5" borderRadius="xl" bg={error ? "red.50" : "green.50"} p="4" fontSize="sm" color={error ? "red.700" : "green.700"} role={error ? "alert" : "status"}>{error || message}</Box>}
    <Box overflow="hidden" border="1px solid" borderColor="gray.200" borderRadius="2xl" bg="white">
      <Flex px="5" py="4" borderBottom="1px solid" borderColor="gray.100" justify="space-between" align="center"><Text fontWeight="semibold">Admin accounts</Text><Text fontSize="sm" color="gray.500">{visibleAdmins.length} total</Text></Flex>
      {loading ? <Text p="8" textAlign="center" color="gray.500">Loading admin accounts…</Text> : visibleAdmins.length === 0 ? <Text p="8" textAlign="center" color="gray.500">No admin accounts found.</Text> : <Box overflowX="auto"><Table.Root minW="900px" size="sm">
        <Table.Header><Table.Row>
          <Table.ColumnHeader>Name</Table.ColumnHeader><Table.ColumnHeader>Email</Table.ColumnHeader><Table.ColumnHeader>Role</Table.ColumnHeader><Table.ColumnHeader>Active status</Table.ColumnHeader><Table.ColumnHeader>Added date</Table.ColumnHeader><Table.ColumnHeader>Actions</Table.ColumnHeader>
        </Table.Row></Table.Header>
        <Table.Body>{visibleAdmins.map((admin) => <Table.Row key={admin.id}>
          <Table.Cell fontWeight="medium">{admin.name || "—"}{admin.id === currentAdmin?.id ? " (you)" : ""}</Table.Cell>
          <Table.Cell>{admin.email}</Table.Cell>
          <Table.Cell>{roleLabels[admin.role] ?? admin.role}</Table.Cell>
          <Table.Cell><NativeSelect.Root size="sm" disabled={!canManageAdmins || busyId === admin.id || admin.id === currentAdmin?.id} minW="28"><NativeSelect.Field aria-label={`Status for ${admin.email}`} value={admin.status} onChange={(event) => void updateStatus(admin, event.target.value as "active" | "inactive")}><option value="active">Active</option><option value="inactive">Inactive</option></NativeSelect.Field><NativeSelect.Indicator /></NativeSelect.Root></Table.Cell>
          <Table.Cell whiteSpace="nowrap">{new Date(admin.createdAt).toLocaleDateString()}</Table.Cell>
          <Table.Cell><Flex gap="2"><Button size="xs" variant="outline" disabled={!canManageAdmins || busyId === admin.id || admin.id === currentAdmin?.id} onClick={() => setPasswordAdmin(admin)}>Update password</Button><Button size="xs" variant="outline" colorPalette="red" disabled={!canManageAdmins || busyId === admin.id || admin.id === currentAdmin?.id} loading={busyId === admin.id} onClick={() => void deleteAdmin(admin)}>Delete</Button></Flex></Table.Cell>
        </Table.Row>)}</Table.Body>
      </Table.Root></Box>}
    </Box>
  </>;
}
