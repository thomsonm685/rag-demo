/**
 * Everstream integration — optional, dormant, and imported by nothing.
 *
 * Read `./INTEGRATION.md` before using any of this, and `../README.md` for the rule about
 * writes. Delete the whole `src/integrations/` folder if this app will never talk to
 * Everstream; nothing else references it.
 */
export {
  EverstreamClient,
  EverstreamNotConfiguredError,
  type EverstreamClientOptions,
} from './client.js';
export {
  buildConnectUrl,
  createConnectState,
  readConnectCallback,
  type ConnectResult,
  type ConnectUrlOptions,
} from './connect.js';
export type {
  AsyncJob,
  ConnectCallbackParams,
  EverstreamErrorCode,
  ToolInvokeEnvelope,
  ToolInvokeResult,
  ToolListResponse,
  ToolManifest,
  ToolResponse,
} from './types.js';
