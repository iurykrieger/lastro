import { call } from "./engine.js";
import { toBase64 } from "./bundle.js";

/** SHA-256 in hex, of a text (as UTF-8) or of bytes. */
export function sha256Hex(text: string | Uint8Array): string {
  return typeof text === "string" ? call("sha256", text) : call("sha256", toBase64(text), "base64");
}
