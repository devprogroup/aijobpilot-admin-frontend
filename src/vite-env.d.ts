/// <reference types="vite/client" />

declare module "*.css";

interface ImportMetaEnv {
  /** Where the crawler fleet is managed: "remote", "local" or unset (src/crawler-fleet.ts). */
  readonly VITE_CRAWLER_FLEET?: string;
}
