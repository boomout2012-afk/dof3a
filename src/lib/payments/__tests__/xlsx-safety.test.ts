import { deflateRawSync } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { validateWorkbookArchive } from "../xlsx-safety";

function archive(actualSize: number, declaredSize: number): Buffer {
  const content = deflateRawSync(Buffer.alloc(actualSize, 65));
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt16LE(8, 8);
  local.writeUInt32LE(content.length, 18); local.writeUInt32LE(declaredSize, 22);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50); central.writeUInt16LE(8, 10);
  central.writeUInt32LE(content.length, 20); central.writeUInt32LE(declaredSize, 24);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(local.length + content.length, 16);
  return Buffer.concat([local, content, central, end]);
}

describe("workbook inflation limits", () => {
  it("rejects false expanded-size declarations before loading ExcelJS", () => {
    expect(() => validateWorkbookArchive(archive(2 * 1024 * 1024, 1))).toThrow("invalid_xlsx");
  });
  it("aborts actual inflation at the limit even when the archive declares one byte", () => {
    expect(() => validateWorkbookArchive(archive(41 * 1024 * 1024, 1))).toThrow("invalid_or_oversized_xlsx");
  });
  it("rejects offsets pointing outside the uploaded file", () => {
    const bytes = archive(10, 10); const central = bytes.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
    bytes.writeUInt32LE(0xffffffff, central + 42);
    expect(() => validateWorkbookArchive(bytes)).toThrow("invalid_xlsx");
  });
});
