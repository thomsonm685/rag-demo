/**
 * The integration scaffold is optional and dormant. These tests hold both halves of that:
 * the guard refuses what it should, and nothing in the app wires the scaffold up.
 *
 * No network. Nothing here constructs a working client.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EverstreamClient } from '../src/integrations/everstream/index.js';
import { EveragenticClient, everagenticAdminApi } from '../src/integrations/everagentic/index.js';
import {
  assertOperationAllowed,
  classifyOperation,
  UnsafeOperationError,
  type OperationDescriptor,
} from '../src/integrations/safety.js';

const srcDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

const everstreamTool = (toolId: string): OperationDescriptor => ({
  system: 'everstream',
  method: 'POST',
  path: `/api/tools/${toolId}/invoke`,
  target: toolId,
});

describe('risk classification', () => {
  it('treats discovery as a read', () => {
    expect(classifyOperation({ system: 'everstream', method: 'GET', path: '/api/tools' })).toBe(
      'read',
    );
    expect(classifyOperation({ system: 'everagentic', method: 'GET', path: '/api/acme' })).toBe(
      'read',
    );
  });

  it('reads a POSTed tool invoke by its tool id', () => {
    expect(classifyOperation(everstreamTool('athlete.get_profile'))).toBe('read');
    expect(classifyOperation(everstreamTool('modus.list_exercises'))).toBe('read');
    expect(classifyOperation(everstreamTool('modus.update_plan'))).toBe('write');
    expect(classifyOperation(everstreamTool('modus.delete_plan'))).toBe('destructive');
    expect(classifyOperation(everstreamTool('report.publish'))).toBe('destructive');
  });

  it('fails closed on a verb it does not recognise', () => {
    expect(classifyOperation(everstreamTool('modus.frobnicate_thing'))).toBe('write');
  });

  it('treats DELETE and PUT as destructive whatever they name', () => {
    expect(
      classifyOperation({ system: 'everstream', method: 'DELETE', path: '/api/anything' }),
    ).toBe('destructive');
    expect(
      classifyOperation({ system: 'everagentic', method: 'PUT', path: '/api/acme/thing' }),
    ).toBe('destructive');
  });

  it('treats credential minting and the Everagentic admin surface as destructive', () => {
    expect(
      classifyOperation({ system: 'everstream', method: 'POST', path: '/api/tokens/per-run' }),
    ).toBe('destructive');
    expect(
      classifyOperation({
        system: 'everstream',
        method: 'POST',
        path: '/api/modules/modus/sharing-kit/mint',
      }),
    ).toBe('destructive');
    expect(
      classifyOperation({
        system: 'everagentic',
        method: 'POST',
        path: '/admin/api/workspaces/acme/agent/support',
      }),
    ).toBe('destructive');
  });

  it('counts an agent run as a write, because its tools can write', () => {
    expect(
      classifyOperation({
        system: 'everagentic',
        method: 'POST',
        path: '/api/acme/agent/support',
        target: 'agent:support',
      }),
    ).toBe('write');
  });
});

describe('the guard', () => {
  const readOnly = { allowWrites: false };
  const writesOn = { allowWrites: true };

  it('always allows reads', () => {
    expect(
      assertOperationAllowed(
        { system: 'everstream', method: 'GET', path: '/api/tools' },
        readOnly,
        'EVERSTREAM_ALLOW_WRITES',
      ),
    ).toBe('read');
  });

  it('refuses a write when writes are off, and names the variable', () => {
    expect(() =>
      assertOperationAllowed(
        everstreamTool('modus.update_plan'),
        readOnly,
        'EVERSTREAM_ALLOW_WRITES',
      ),
    ).toThrow(/EVERSTREAM_ALLOW_WRITES/);
  });

  it('allows a write once writes are on', () => {
    expect(
      assertOperationAllowed(
        everstreamTool('modus.update_plan'),
        writesOn,
        'EVERSTREAM_ALLOW_WRITES',
      ),
    ).toBe('write');
  });

  it('still refuses a destructive call when writes are on', () => {
    expect(() =>
      assertOperationAllowed(
        everstreamTool('modus.delete_plan'),
        writesOn,
        'EVERSTREAM_ALLOW_WRITES',
      ),
    ).toThrow(UnsafeOperationError);
  });

  it('allows a destructive call only with an explicit human confirmation', () => {
    expect(
      assertOperationAllowed(
        everstreamTool('modus.delete_plan'),
        {
          allowWrites: true,
          confirmDestructive: { humanApproved: true, note: 'approved in #ops' },
        },
        'EVERSTREAM_ALLOW_WRITES',
      ),
    ).toBe('destructive');
  });

  it('carries the risk level and the operation on the error', () => {
    try {
      assertOperationAllowed(everstreamTool('report.publish'), readOnly, 'EVERSTREAM_ALLOW_WRITES');
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(UnsafeOperationError);
      expect((err as UnsafeOperationError).risk).toBe('destructive');
      expect((err as UnsafeOperationError).operation.target).toBe('report.publish');
    }
  });
});

describe('clients are inert without configuration', () => {
  it('Everstream refuses to build without a token', () => {
    expect(() => new EverstreamClient({ baseUrl: 'https://example.invalid', token: '' })).toThrow(
      /not configured/i,
    );
  });

  it('Everagentic refuses to build without an API key', () => {
    expect(() => new EveragenticClient({ baseUrl: 'https://example.invalid', apiKey: '' })).toThrow(
      /not configured/i,
    );
  });

  it('the Everagentic admin API is not callable', () => {
    expect(() => everagenticAdminApi()).toThrow(/not exposed by this scaffold/i);
  });
});

describe('the scaffold stays unwired', () => {
  /**
   * A tripwire, not a rule of nature. The scaffold is opt-in: an app should only reach
   * Everstream or Everagentic because its owner asked for it. If you mounted one
   * deliberately, update this test in the same commit and say so in the message.
   */
  it('is not imported by the app or the server', () => {
    for (const file of ['app.ts', 'server.ts']) {
      const source = readFileSync(path.join(srcDir, file), 'utf8');
      expect(source).not.toMatch(/integrations\//);
    }
  });
});
