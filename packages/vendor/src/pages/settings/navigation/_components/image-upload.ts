/** Image types the navigation images accept, the same as store logos and product media. */
export const IMAGE_FORMATS = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/svg+xml",
];

/** 5 MB: tiles and mega-menu promos are shown small, so larger files only slow the storefront. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImageFileProblem = "wrongType" | "tooLarge";
export type ImageUploadError = ImageFileProblem | "failed";

/** The vendor upload call (`uploadFilesQuery`): takes `{ file }` entries, returns the stored files. */
export type UploadFiles = (
  files: { file: File }[]
) => Promise<{ files?: { url?: string | null }[] } | null>;

export function checkImageFile(file: File): ImageFileProblem | null {
  if (!IMAGE_FORMATS.includes(file.type)) {
    return "wrongType";
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "tooLarge";
  }
  return null;
}

/** Checks and uploads one image; returns its public URL or why it couldn't. */
export async function uploadImage(
  file: File,
  upload: UploadFiles
): Promise<{ url: string } | { error: ImageUploadError }> {
  const problem = checkImageFile(file);
  if (problem) {
    return { error: problem };
  }
  try {
    const url = (await upload([{ file }]))?.files?.[0]?.url;
    return url ? { url } : { error: "failed" };
  } catch {
    return { error: "failed" };
  }
}
