/**
 * Everagentic integration — optional, dormant, and imported by nothing.
 *
 * Read `./INTEGRATION.md` before using any of this, and `../README.md` for the rule about
 * writes. Delete the whole `src/integrations/` folder if this app will never talk to
 * Everagentic; nothing else references it.
 */
export {
  EveragenticClient,
  EveragenticNotConfiguredError,
  everagenticAdminApi,
  type EveragenticClientOptions,
  type InvokeOptions,
} from './client.js';
export type {
  DefinitionKind,
  EveragenticErrorBody,
  InvokeRequest,
  InvokeResponse,
  InvokeTrace,
  WorkspaceListResponse,
  WorkspaceManifest,
  WorkspaceSummary,
} from './types.js';
