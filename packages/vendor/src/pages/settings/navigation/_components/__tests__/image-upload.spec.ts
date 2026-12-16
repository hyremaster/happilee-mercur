import { describe, expect, test } from "bun:test";

import {
  checkImageFile,
  MAX_IMAGE_BYTES,
  uploadImage,
  type UploadFiles,
} from "../image-upload";

const file = (name: string, type: string, size = 1024) =>
  new File([new Uint8Array(size)], name, { type });

describe("checkImageFile", () => {
  test("accepts JPEG, PNG, WebP and SVG images within the size limit", () => {
    expect(checkImageFile(file("tile.jpg", "image/jpeg"))).toBeNull();
    expect(checkImageFile(file("tile.png", "image/png"))).toBeNull();
    expect(checkImageFile(file("tile.webp", "image/webp"))).toBeNull();
    expect(checkImageFile(file("tile.svg", "image/svg+xml"))).toBeNull();
  });

  test("refuses files that aren't images", () => {
    expect(checkImageFile(file("menu.pdf", "application/pdf"))).toBe("wrongType");
  });

  test("refuses images over the size limit", () => {
    expect(checkImageFile(file("huge.png", "image/png", MAX_IMAGE_BYTES + 1))).toBe("tooLarge");
  });
});

describe("uploadImage", () => {
  test("uploads the file and returns its URL", async () => {
    const sent: File[] = [];
    const upload: UploadFiles = async (files) => {
      sent.push(...files.map((f) => f.file));
      return { files: [{ url: "https://cdn.example.com/tile.png" }] };
    };
    const tile = file("tile.png", "image/png");

    expect(await uploadImage(tile, upload)).toEqual({ url: "https://cdn.example.com/tile.png" });
    expect(sent).toEqual([tile]);
  });

  test("does not upload a file that fails the checks", async () => {
    let called = false;
    const upload: UploadFiles = async () => {
      called = true;
      return { files: [] };
    };

    expect(await uploadImage(file("menu.pdf", "application/pdf"), upload)).toEqual({ error: "wrongType" });
    expect(called).toBe(false);
  });

  test("reports a failed upload when the server returns no URL or throws", async () => {
    expect(await uploadImage(file("tile.png", "image/png"), async () => null)).toEqual({ error: "failed" });
    expect(await uploadImage(file("tile.png", "image/png"), async () => ({ files: [] }))).toEqual({ error: "failed" });
    expect(
      await uploadImage(file("tile.png", "image/png"), async () => {
        throw new Error("network");
      })
    ).toEqual({ error: "failed" });
  });
});
