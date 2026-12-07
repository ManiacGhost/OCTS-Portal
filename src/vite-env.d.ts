/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** CM360 API base, e.g. http://localhost:4360/dfareporting/v4 (the CM360 mock) */
  readonly VITE_CM360_API_BASE?: string;
  /** the CM360 web UI, linked from Help and after a sync */
  readonly VITE_CM360_UI_URL?: string;
  readonly VITE_CM360_PROFILE_ID?: string;
}
