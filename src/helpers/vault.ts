import { StrKey } from "@stellar/stellar-sdk";

import {
  ASSET_DECIMALS,
  ZERO_STROOPS,
  vaultTokenDecimalsOverride,
  vaultTokenSymbolOverride,
} from "@/constants/vault";

import { Errors } from "@/contracts/disbursementVault";

/** Discriminated result of validating a single form field. */
export type FieldValidation = { isValid: true } | { isValid: false; message: string };

const valid: FieldValidation = { isValid: true };
const invalid = (message: string): FieldValidation => ({ isValid: false, message });

/**
 * Validates a recipient address.
 *
 * Accepts both classic account ids (`G...`) and contract addresses (`C...`),
 * since the vault's `register` takes a Soroban `Address` and either is a legal
 * recipient. `StrKey` does the checksum validation, so a transposed character
 * is rejected rather than silently registering the wrong recipient.
 */
export const validateRecipientAddress = (value: string): FieldValidation => {
  const address = value.trim();

  if (!address) {
    return invalid("Recipient address is required.");
  }
  if (StrKey.isValidEd25519PublicKey(address) || StrKey.isValidContract(address)) {
    return valid;
  }
  if (address.startsWith("S")) {
    // Catch this explicitly: pasting a secret key into a public address field
    // is a credential leak, not a typo, and deserves a pointed message.
    return invalid("That looks like a secret key. Enter a public address starting with G or C.");
  }
  return invalid("Enter a valid Stellar address starting with G or C.");
};

/**
 * Validates a decimal amount string against a token's own decimals.
 *
 * Rejects more decimal places than the token supports rather than rounding,
 * because rounding a disbursement amount silently changes what a recipient
 * is owed. `decimals` is required, not defaulted: a caller that does not yet
 * know the token's decimals must not validate (or submit) at all — see
 * `FundVaultForm`, which disables the field in that case instead of guessing.
 */
export const validateAmount = (
  value: string,
  decimals: number,
  available?: bigint,
): FieldValidation => {
  const amount = value.trim();

  if (!amount) {
    return invalid("Amount is required.");
  }
  if (!/^\d*\.?\d*$/.test(amount) || amount === ".") {
    return invalid("Enter a number, for example 100.50.");
  }

  const [, fraction = ""] = amount.split(".");
  if (fraction.length > decimals) {
    return invalid(`At most ${decimals} decimal places are supported.`);
  }

  let stroops: bigint;
  try {
    stroops = unitsToStroopsWithDecimals(amount, decimals);
  } catch {
    return invalid("Enter a valid amount.");
  }

  if (stroops <= ZERO_STROOPS) {
    return invalid("Amount must be greater than zero.");
  }
  if (available !== undefined && stroops > available) {
    return invalid(
      `Amount exceeds the ${stroopsToUnitsWithDecimals(available, decimals)} available.`,
    );
  }
  return valid;
};

/**
 * Converts a decimal unit string to base units (stroops for a 7-decimal
 * asset, but exact for any decimals count a token reports).
 *
 * Done with BigInt string manipulation rather than floating point: `0.1 * 1e7`
 * is not exactly 1000000 in IEEE-754, and an off-by-one base unit on a
 * disbursement is a real accounting error.
 */
export const unitsToStroopsWithDecimals = (value: string, decimals: number): bigint => {
  const [whole, fraction = ""] = value.trim().split(".");
  const padded = fraction.padEnd(decimals, "0").slice(0, decimals);
  const unit = BigInt(10) ** BigInt(decimals);
  return BigInt(whole || "0") * unit + BigInt(padded || "0");
};

/** {@link unitsToStroopsWithDecimals} fixed to this app's on-chain convention of 7 decimals. */
export const unitsToStroops = (value: string): bigint =>
  unitsToStroopsWithDecimals(value, ASSET_DECIMALS);

/**
 * Converts base units to a trimmed decimal unit string for an arbitrary
 * decimals count — the token's own, when known, rather than an assumed 7.
 */
export const stroopsToUnitsWithDecimals = (stroops: bigint, decimals: number): string => {
  const isNegative = stroops < ZERO_STROOPS;
  const absolute = isNegative ? -stroops : stroops;

  const unit = BigInt(10) ** BigInt(decimals);
  const whole = absolute / unit;
  const fraction = (absolute % unit).toString().padStart(decimals, "0");
  const trimmed = fraction.replace(/0+$/, "");

  return `${isNegative ? "-" : ""}${whole}${trimmed ? `.${trimmed}` : ""}`;
};

/** {@link stroopsToUnitsWithDecimals} fixed to this app's on-chain convention of 7 decimals. */
export const stroopsToUnits = (stroops: bigint): string =>
  stroopsToUnitsWithDecimals(stroops, ASSET_DECIMALS);

/** What to show for a vault amount, and why, when the token isn't fully known. */
export type VaultAmountDisplay = {
  /** The amount, with a unit suffix only when a symbol is known. */
  text: string;
  /** Set when something about the token had to be guessed or is missing. */
  note: string | null;
};

/**
 * Resolves the token's decimals/symbol against the env fallbacks, and the
 * note that choice implies. Shared by {@link formatVaultAmount} (one amount
 * at a time) and {@link vaultAmountNote} (a caller, such as a table of many
 * rows, that wants the explanation once rather than repeated per row).
 */
const resolveVaultToken = (
  apiDecimals: number | null,
  apiSymbol: string | null,
): { decimals: number | null; symbol: string | null; note: string | null } => {
  const decimals = apiDecimals ?? vaultTokenDecimalsOverride;
  const symbol = apiSymbol ?? vaultTokenSymbolOverride;
  const note =
    decimals === null
      ? "Token details are unavailable."
      : symbol === null
        ? "Token symbol is unavailable."
        : null;

  return { decimals, symbol, note };
};

/**
 * Formats a stroops amount using the token's own decimals and symbol, read
 * from the vault overview (backend PR #27, VAULT_DESIGN.md §11).
 *
 * `VAULT_TOKEN_SYMBOL` / `VAULT_TOKEN_DECIMALS` are used only as an explicit,
 * operator-configured fallback for whichever of the two the API sent as
 * null — never a silent default. Decimals is the one that actually gates
 * correctness: without it, the stroop integer cannot be placed at the right
 * magnitude, so this never assumes 7 the way the old hardcoded default did.
 * When decimals is unknown even after the fallback, the raw integer is shown
 * with no unit and a note, rather than a number that might be off by a power
 * of ten. A missing symbol alone is a smaller problem: the amount is still
 * shown in units, just without a unit name, also with a note.
 */
export const formatVaultAmount = (
  stroops: bigint,
  apiDecimals: number | null,
  apiSymbol: string | null,
): VaultAmountDisplay => {
  const { decimals, symbol, note } = resolveVaultToken(apiDecimals, apiSymbol);

  if (decimals === null) {
    return { text: stroops.toString(), note };
  }

  const units = stroopsToUnitsWithDecimals(stroops, decimals);
  return { text: symbol === null ? units : `${units} ${symbol}`, note };
};

/**
 * The note {@link formatVaultAmount} would attach to any amount for this
 * token, on its own: every amount in one vault shares the same decimals and
 * symbol, so a caller showing many amounts (a table of allocations) can ask
 * for this once instead of getting the same note back from every row.
 */
export const vaultAmountNote = (
  apiDecimals: number | null,
  apiSymbol: string | null,
): string | null => resolveVaultToken(apiDecimals, apiSymbol).note;

/** Shortens an address for display, keeping enough to be recognisable. */
export const truncateAddress = (address: string, visible = 4): string =>
  address.length <= visible * 2
    ? address
    : `${address.slice(0, visible)}…${address.slice(-visible)}`;

/**
 * Maps a thrown contract error onto its declared message.
 *
 * The bindings surface failures as `Error(Contract, #N)`; `Errors` is the
 * generated code -> message map, so this stays in sync with the contract's
 * error enum automatically when the bindings are regenerated.
 */
export const vaultErrorMessage = (error: unknown): string => {
  const raw = error instanceof Error ? error.message : String(error);
  const code = raw.match(/Error\(Contract,\s*#(\d+)\)/)?.[1];

  if (code) {
    const known = (Errors as Record<string, { message: string }>)[code];
    if (known) {
      return vaultErrorExplanation(known.message);
    }
  }
  return raw;
};

/** Turns a contract error name into something an operator can act on. */
const vaultErrorExplanation = (name: string): string => {
  switch (name) {
    case "AlreadyInitialized":
      return "This vault has already been initialized.";
    case "NotInitialized":
      return "This vault has not been initialized yet.";
    case "InvalidAmount":
      return "The amount must be greater than zero.";
    case "InvalidDeadline":
      return "The deadline must be in the future.";
    case "AllocationExists":
      return "That recipient already has an allocation. Cancel it before registering a new one.";
    case "AllocationNotFound":
      return "That recipient has no allocation in this vault.";
    case "AlreadyClaimed":
      return "That allocation has already been claimed.";
    case "AllocationCancelled":
      return "That allocation was cancelled.";
    case "InsufficientFunds":
      return "The vault does not have enough unallocated funds for this operation.";
    case "DeadlineNotReached":
      return "Allocations can only be cancelled after the deadline has passed.";
    case "DeadlinePassed":
      return "The deadline has passed, so this is no longer allowed.";
    case "MathOverflow":
      return "The amount is too large.";
    default:
      return name;
  }
};
