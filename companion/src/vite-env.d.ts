/// <reference types="vite/client" />
import type { DiscoApi } from '../electron/preload';

declare global {
  interface Window {
    discoApi?: DiscoApi;
  }
}
