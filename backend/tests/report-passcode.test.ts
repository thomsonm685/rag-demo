/**
 * The passcode is the only thing standing between a share link and the report behind it.
 *
 * It is encrypted rather than hashed, which is the unusual choice here and the one worth
 * pinning down. The reasoning is in `models/Report.ts`; what these check is that the
 * choice was implemented properly — that the stored form is not readable, that it round
 * trips, that a tampered value fails closed rather than open, and that comparison is
 * forgiving of how a person retypes something from a message.
 */
import { describe, expect, it } from 'vitest';
import {
  newPasscode,
  newShareId,
  passcodeMatches,
  revealPasscode,
  sealPasscode,
} from '../src/models/Report.js';

describe('passcodes', () => {
  it('round trips, so the owner can be shown it again', () => {
    // The whole reason for encrypting instead of hashing. Without this the only recovery
    // from a closed dialog is invalidating the link for everyone who already has it.
    const passcode = newPasscode();
    expect(revealPasscode(sealPasscode(passcode))).toBe(passcode);
  });

  it('accepts the passcode it was made from', () => {
    const passcode = newPasscode();
    expect(passcodeMatches(sealPasscode(passcode), passcode)).toBe(true);
  });

  it('rejects anything else', () => {
    const sealed = sealPasscode('ABCD-EFGH');
    expect(passcodeMatches(sealed, 'ABCD-EFGJ')).toBe(false);
    expect(passcodeMatches(sealed, '')).toBe(false);
    expect(passcodeMatches(sealed, 'ABCD-EFGHX')).toBe(false);
  });

  it('is forgiving about case and surrounding space', () => {
    // It gets copied out of a chat message and retyped. Rejecting ' abcd-efgh ' is
    // security theatre that only ever annoys the person holding the right code.
    expect(passcodeMatches(sealPasscode('ABCD-EFGH'), '  abcd-efgh  ')).toBe(true);
  });

  it('does not store the passcode in a readable form', () => {
    const sealed = sealPasscode('ABCD-EFGH');
    expect(sealed.passcodeEnc).not.toContain('ABCD-EFGH');
    expect(sealed.passcodeEnc.toUpperCase()).not.toContain('ABCD-EFGH');
  });

  it('produces a different ciphertext each time for the same passcode', () => {
    // A fresh IV per seal. Otherwise two reports sharing a passcode would be visibly
    // identical in the database.
    expect(sealPasscode('ABCD-EFGH').passcodeEnc).not.toBe(sealPasscode('ABCD-EFGH').passcodeEnc);
  });

  it('fails closed when the stored value has been tampered with', () => {
    // GCM's auth tag is what makes this an error rather than silent garbage, and the
    // important half is that a corrupted record denies access instead of granting it.
    const sealed = sealPasscode('ABCD-EFGH');
    const flipped = {
      passcodeEnc:
        sealed.passcodeEnc.slice(0, -2) + (sealed.passcodeEnc.endsWith('00') ? '11' : '00'),
    };
    expect(revealPasscode(flipped)).toBeNull();
    expect(passcodeMatches(flipped, 'ABCD-EFGH')).toBe(false);
  });

  it('fails closed on a malformed stored value', () => {
    expect(revealPasscode({ passcodeEnc: 'nonsense' })).toBeNull();
    expect(passcodeMatches({ passcodeEnc: '' }, 'ABCD-EFGH')).toBe(false);
  });

  it('generates passcodes without the characters people confuse', () => {
    // I/1 and O/0 are the ones that come back wrong when read aloud or off a screen.
    for (let i = 0; i < 200; i += 1) {
      expect(newPasscode()).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
    }
  });

  it('generates share ids that are url-safe and unguessable', () => {
    const ids = new Set(Array.from({ length: 500 }, newShareId));
    expect(ids.size).toBe(500);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{20,}$/);
  });
});
