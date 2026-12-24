import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ISSUER = "Aawaz Speech & Hearing Centre";

function encodeBase32(bytes: Buffer) {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32[(value << (5 - bits)) & 31];
  return output;
}

function decodeBase32(text: string) {
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (const character of text.toUpperCase().replace(/=+$/, "")) {
    const digit = BASE32.indexOf(character);
    if (digit < 0) throw new Error("The stored MFA secret is not valid base32.");
    value = (value << 5) | digit;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function encryptionKey(keyHex: string) {
  if (!/^[a-f\d]{64}$/i.test(keyHex)) throw new Error("MFA_ENCRYPTION_KEY must be 64 hexadecimal characters.");
  return Buffer.from(keyHex, "hex");
}

export function createTotpSecret() {
  return encodeBase32(randomBytes(20));
}

export function totpCode(secret: string, time = Date.now()) {
  const counter = Math.floor(time / 30_000);
  const data = Buffer.alloc(8);
  data.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", decodeBase32(secret)).update(data).digest();
  const offset = digest[digest.length - 1] & 15;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, "0");
}

/** Returns the matched 30-second counter so the caller can reject code reuse. */
export function verifyTotp(secret: string, code: string, time = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const current = Math.floor(time / 30_000);
  for (const counter of [current - 1, current, current + 1]) {
    const data = Buffer.alloc(8);
    data.writeBigUInt64BE(BigInt(counter));
    const digest = createHmac("sha1", decodeBase32(secret)).update(data).digest();
    const offset = digest[digest.length - 1] & 15;
    const binary = digest.readUInt32BE(offset) & 0x7fffffff;
    const expected = String(binary % 1_000_000).padStart(6, "0");
    if (expected === code) return counter;
  }
  return null;
}

export function encryptTotpSecret(secret: string, keyHex: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(keyHex), iv);
  const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptTotpSecret(value: string, keyHex: string) {
  const [version, iv, tag, ciphertext, extra] = value.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext || extra) throw new Error("Stored MFA secret has an unsupported format.");
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(keyHex), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export function totpSetupUri(email: string, secret: string) {
  const label = encodeURIComponent(`${ISSUER}:${email}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(ISSUER)}&algorithm=SHA1&digits=6&period=30`;
}

export function createRecoveryCodes() {
  const codes = Array.from({ length: 10 }, () => randomBytes(8).toString("hex").toUpperCase());
  return { codes, hashes: codes.map(hashRecoveryCode) };
}

export function hashRecoveryCode(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}
