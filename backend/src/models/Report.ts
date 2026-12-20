/**
 * A generated report, and the passcode that opens it.
 *
 * Reports are the one thing in this app meant to leave it. A chat thread is private to
 * the account that made it; a report gets a URL you send to someone who has no account at
 * all. That changes what the record has to carry: a share id that is unguessable, a
 * passcode that is never stored in the clear, and a way to revoke both.
 *
 * The HTML is stored whole rather than regenerated on view. A report is a statement of
 * what the filings said on the day it was written — re-running the agent later could
 * produce different prose from a corpus that has since changed, which is precisely what
 * a shared document must not do.
 */
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from 'node:crypto';
import { Schema, model, type Model } from 'mongoose';
import { env } from '../config/env.js';

export interface ReportAttrs {
  ownerId: string;
  /** The thread it was written from, when there was one. Reports can also stand alone. */
  threadId?: string;
  title: string;
  /** A complete HTML document, as the agent produced it. Rendered in a sandbox. */
  /** Empty until `status` is 'ready'. */
  html: string;
  /** The public half of the URL. Unguessable, so the link alone is one of two factors. */
  shareId: string;
  /** The passcode, encrypted. See the note on `encrypt` below for why not a hash. */
  passcodeEnc: string;
  /**
   * Rows written before passcodes were encrypted. A hash cannot be turned into a
   * readable passcode — that is what a hash is for — so these keep working for anyone
   * who already has the code, and the owner is told to issue a new one to see it.
   */
  passcodeHash?: string;
  passcodeSalt?: string;
  /**
   * Reports are written by a model over whole filings, which takes minutes. The row is
   * created first and filled in when the work finishes, so the page can show a queue
   * instead of a spinner nobody can navigate away from.
   */
  status: 'generating' | 'ready' | 'failed';
  /** Why it failed, for the owner. Never shown on the public share page. */
  error?: string | null;
  /** Set when sharing is withdrawn. The row stays so the owner can still read it. */
  revokedAt?: Date | null;
  viewCount: number;
  /** Supplied by `timestamps: true`; declared so callers can read them typed. */
  createdAt?: Date;
  updatedAt?: Date;
}

// 16 bytes of base64url. Long enough that guessing is not a strategy, short enough that
// the resulting URL can be read down a phone.
const SHARE_ID_BYTES = 16;

/**
 * Why the passcode is encrypted and not hashed.
 *
 * A hash is the right default for a credential, and it was the first implementation
 * here. It is the wrong one for this: a hashed passcode cannot be shown again, so the
 * owner who closes the dialog before copying it has no way back except invalidating the
 * link for everyone who already has it.
 *
 * The usual argument for hashing is that a stolen database should not yield credentials.
 * That argument does not apply here, because the thing this passcode protects — the
 * report HTML — is stored in the same document. Anyone who can read `passcodeEnc` can
 * already read `html` and has no need of the passcode at all.
 *
 * So it is encrypted rather than hashed: a database dump on its own still yields
 * nothing, because the key is derived from the application secret and is not in the
 * database. What it buys over a hash is that the owner can read their own passcode back.
 *
 * This is a sharing convenience, not an account credential. Account passwords are Better
 * Auth's and remain hashed.
 */
const KEY = createHash('sha256').update(`report-passcode:${env.JWT_SECRET}`).digest();

function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', KEY, iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  // iv:tag:ciphertext — everything needed to decrypt except the key.
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), body.toString('hex')].join(':');
}

function decrypt(stored: string): string | null {
  try {
    const [iv, tag, body] = stored.split(':');
    if (!iv || !tag || !body) return null;
    const decipher = createDecipheriv('aes-256-gcm', KEY, Buffer.from(iv, 'hex'));
    decipher.setAuthTag(Buffer.from(tag, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(body, 'hex')), decipher.final()]).toString(
      'utf8',
    );
  } catch {
    // Wrong key, or a tampered value. Both mean "cannot be read", and the auth tag is
    // what makes the second case an error rather than silent garbage.
    return null;
  }
}

export function sealPasscode(passcode: string): { passcodeEnc: string } {
  return { passcodeEnc: encrypt(passcode) };
}

/** What a row may hold: the current encrypted form, or the superseded hashed one. */
type LegacyOrSealed = {
  passcodeEnc?: string | null;
  passcodeHash?: string | null;
  passcodeSalt?: string | null;
};

/**
 * The passcode in the clear, for the owner only.
 *
 * Null for a legacy hashed row — genuinely unrecoverable rather than merely unavailable,
 * which is why the UI offers to issue a new one rather than pretending to retry.
 */
export function revealPasscode(report: LegacyOrSealed): string | null {
  return report.passcodeEnc ? decrypt(report.passcodeEnc) : null;
}

export function newShareId(): string {
  return randomBytes(SHARE_ID_BYTES).toString('base64url');
}

/**
 * A passcode a person can read aloud.
 *
 * Deliberately not a random 32-character string: this gets typed by hand, often from a
 * message in another application, and a passcode that is painful to enter gets replaced
 * by no passcode at all. Two groups of four, with the characters that are mistaken for
 * each other removed.
 */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no I, O, 0, 1

export function newPasscode(): string {
  const bytes = randomBytes(8);
  const chars = [...bytes].map((byte) => ALPHABET[byte % ALPHABET.length]).join('');
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

/**
 * Constant-time check, on normalised values.
 *
 * Length is compared first and separately: `timingSafeEqual` throws on a mismatch, and
 * the lengths here are of user input, so that would be an error rather than a `false`.
 */
export function passcodeMatches(report: LegacyOrSealed, attempt: string): boolean {
  // Legacy rows: verify against the old scrypt hash so a link already in someone's
  // inbox does not stop working because the storage format changed.
  if (!report.passcodeEnc && report.passcodeHash && report.passcodeSalt) {
    const derived = scryptSync(attempt.trim().toUpperCase(), report.passcodeSalt, 64);
    const stored = Buffer.from(report.passcodeHash, 'hex');
    if (derived.length !== stored.length) return false;
    return timingSafeEqual(derived, stored);
  }

  const actual = report.passcodeEnc ? decrypt(report.passcodeEnc) : null;
  if (actual === null) return false;

  const a = Buffer.from(actual.trim().toUpperCase(), 'utf8');
  const b = Buffer.from(attempt.trim().toUpperCase(), 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

const reportSchema = new Schema<ReportAttrs>(
  {
    ownerId: { type: String, required: true, index: true },
    threadId: { type: String },
    title: { type: String, required: true, trim: true },
    html: { type: String, default: '' },
    shareId: { type: String, required: true, unique: true },
    passcodeEnc: { type: String },
    // Superseded. Read, never written.
    passcodeHash: { type: String },
    passcodeSalt: { type: String },
    status: {
      type: String,
      enum: ['generating', 'ready', 'failed'],
      // Deliberately no default. Mongoose applies a default when *hydrating* a document
      // that lacks the field, not only when creating one — so a default here would
      // silently relabel every row written before this field existed as 'generating',
      // and the share gate would refuse links that had been working for weeks.
      // Creation sets it explicitly; a missing value means "written before this existed",
      // which the routes read as 'ready'.
      index: true,
    },
    error: { type: String, default: null },
    revokedAt: { type: Date, default: null },
    viewCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export const ReportModel: Model<ReportAttrs> = model<ReportAttrs>('Report', reportSchema);

export default ReportModel;
