import "server-only";
import { inflateRawSync } from "node:zlib";
import { PaymentError } from "./server";

const MAX_EXPANDED_BYTES = 40 * 1024 * 1024;

/** Bound actual inflation before ExcelJS/JSZip allocates XML strings and objects. */
export function validateWorkbookArchive(bytes: Buffer): void {
  let eocd = -1;
  for (let position = bytes.length - 22; position >= Math.max(0, bytes.length - 65557); position--) {
    if (bytes.readUInt32LE(position) === 0x06054b50) { eocd = position; break; }
  }
  if (eocd < 0 || eocd + 22 + bytes.readUInt16LE(eocd + 20) !== bytes.length || bytes.readUInt16LE(eocd + 4) !== 0 || bytes.readUInt16LE(eocd + 6) !== 0) throw new PaymentError("invalid_xlsx");
  const entries = bytes.readUInt16LE(eocd + 10);
  const directorySize = bytes.readUInt32LE(eocd + 12);
  const directoryStart = bytes.readUInt32LE(eocd + 16);
  if (!entries || entries !== bytes.readUInt16LE(eocd + 8) || directoryStart + directorySize !== eocd) throw new PaymentError("invalid_xlsx");
  if (entries > 1000) throw new PaymentError("statement_too_large");
  let offset = directoryStart;
  let expanded = 0;
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > eocd || bytes.readUInt32LE(offset) !== 0x02014b50) throw new PaymentError("invalid_xlsx");
    const flags = bytes.readUInt16LE(offset + 8);
    const method = bytes.readUInt16LE(offset + 10);
    const compressed = bytes.readUInt32LE(offset + 20);
    const declared = bytes.readUInt32LE(offset + 24);
    const local = bytes.readUInt32LE(offset + 42);
    const entryEnd = offset + 46 + bytes.readUInt16LE(offset + 28) + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
    if (entryEnd > eocd || bytes.readUInt16LE(offset + 34) !== 0 || flags & 1 || ![0, 8].includes(method) || local + 30 > directoryStart || bytes.readUInt32LE(local) !== 0x04034b50 || bytes.readUInt16LE(local + 8) !== method || bytes.readUInt16LE(local + 6) !== flags) throw new PaymentError("invalid_xlsx");
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    if (start + compressed > directoryStart || declared > MAX_EXPANDED_BYTES - expanded) throw new PaymentError("statement_too_large");
    const content = bytes.subarray(start, start + compressed);
    let actual: number;
    try {
      actual = method === 0 ? content.length : inflateRawSync(content, { maxOutputLength: Math.max(1, MAX_EXPANDED_BYTES - expanded) }).length;
    } catch {
      throw new PaymentError("invalid_or_oversized_xlsx");
    }
    expanded += actual;
    if (expanded > MAX_EXPANDED_BYTES) throw new PaymentError("statement_too_large");
    if (actual !== declared) throw new PaymentError("invalid_xlsx");
    offset = entryEnd;
  }
  if (offset !== eocd) throw new PaymentError("invalid_xlsx");
}
