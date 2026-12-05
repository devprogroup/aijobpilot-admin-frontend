import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { useSearchParams } from "react-router-dom";
import { CommonProxiesTab } from "./components/CommonProxiesTab";
import { UserProxiesTab } from "./components/UserProxiesTab";

/** Applications > Proxies: a profile's applications can go out through a proxy, one of the user's
 * own or one of the common list kept here. A submitted application through a proxy costs extra. */
export function ProxiesPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get("tab") === "users" ? "users" : "common";

  const selectTab = (tab: "common" | "users") => {
    setSearchParams(tab === "users" ? { tab: "users" } : {}, { replace: true });
  };

  return (
    <Box>
      <Box as="header" mb="6">
        <Text as="h1" fontSize="3xl" fontWeight="bold">Proxies</Text>
        <Text color="gray.500">Common proxies every user can choose, and the proxies users added themselves.</Text>
      </Box>
      <Flex gap="2" mb="6" borderBottom="1px solid" borderColor="gray.200" role="tablist" aria-label="Proxy lists">
        <Button role="tab" aria-selected={activeTab === "common"} onClick={() => selectTab("common")} variant="ghost" borderBottom="2px solid" borderColor={activeTab === "common" ? "green.600" : "transparent"} borderRadius="0" color={activeTab === "common" ? "green.700" : "gray.600"}>Common proxies</Button>
        <Button role="tab" aria-selected={activeTab === "users"} onClick={() => selectTab("users")} variant="ghost" borderBottom="2px solid" borderColor={activeTab === "users" ? "green.600" : "transparent"} borderRadius="0" color={activeTab === "users" ? "green.700" : "gray.600"}>User proxies</Button>
      </Flex>
      {activeTab === "users" ? <UserProxiesTab /> : <CommonProxiesTab />}
    </Box>
  );
}
