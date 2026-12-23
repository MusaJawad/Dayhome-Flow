const LONGEST_EDGE = 2400;

/**
 * Step 1 of the scan pipeline: turns any photo into an upright JPEG that is big enough to
 * read and small enough to send. Redrawing also strips hidden details such as GPS location.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This photo type can't be opened here. Use a JPEG or PNG, or take the photo again.");
  }

  const scale = Math.min(1, LONGEST_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);

  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser can't prepare photos. Try another one.");
  pen.imageSmoothingQuality = "high";
  pen.fillStyle = "#fff";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
  if (!blob) throw new Error("This photo couldn't be prepared. Try another one.");
  return blob;
}
