import { randomInt } from "crypto";
import { JOIN_CODE_ALPHABET } from "@ayna/shared";
import type { Db } from "./db";

function randomCode(): string {
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  }
  return code;
}

/**
 * Generate a unique 8-character join code using Crockford Base32.
 * Retries up to 20 times on the rare collision.
 */
export function generateJoinCode(db: Db): string {
  for (let i = 0; i < 20; i++) {
    const code = randomCode();
    const existing = db
      .prepare("SELECT 1 FROM groups WHERE join_code = ?")
      .get(code);
    if (!existing) return code;
  }
  throw new Error("Failed to generate a unique join code after 20 attempts");
}
