/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_SYNC_INTERVAL_MS?: string;
  readonly VITE_API_TIMEOUT_MS?: string;
  readonly VITE_MOCK_LATENCIA_MS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
