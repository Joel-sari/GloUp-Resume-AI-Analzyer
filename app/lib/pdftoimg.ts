export interface PdfConversionResult {
  imageUrl: string;
  file: File | null;
  error?: string;
}

type PdfJsLib = typeof import("pdfjs-dist");

let pdfjsLib: PdfJsLib | null = null;
let loadPromise: Promise<PdfJsLib> | null = null;

/**
 * pdf.js 5 reads text with `for await (... of readableStream)`. Safari's
 * ReadableStream can't be looped over that way yet, so text extraction threw
 * "undefined is not a function" there (no quick checks, no saved resume text).
 * Add the missing piece, only where it's missing.
 */
function allowStreamIteration() {
  if (typeof ReadableStream === "undefined") return;
  const proto = ReadableStream.prototype as ReadableStream & { [Symbol.asyncIterator]?: unknown };
  if (typeof proto[Symbol.asyncIterator] === "function") return;
  proto[Symbol.asyncIterator] = async function* (this: ReadableStream) {
    const reader = this.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) return;
        yield value;
      }
    } finally {
      reader.releaseLock();
    }
  };
}

// pdf.js touches browser globals, so it is loaded lazily on the client only
// (this app is server-rendered by React Router). The promise is cached so the
// library and its worker are only set up once.
export async function loadPdfJs(): Promise<PdfJsLib> {
  if (pdfjsLib) return pdfjsLib;
  if (loadPromise) return loadPromise;

  allowStreamIteration();
  loadPromise = import("pdfjs-dist").then((lib) => {
    // Worker lives in /public and must match the installed pdfjs-dist version.
    lib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    pdfjsLib = lib;
    return lib;
  });

  return loadPromise;
}

/**
 * Renders the first page of a PDF to a PNG image.
 *
 * Returns an object URL for previewing the image plus a `File` that can be
 * uploaded to storage. On failure `file` is null and `error` describes why.
 */
export async function convertPdfToImage(file: File): Promise<PdfConversionResult> {
  try {
    const lib = await loadPdfJs();

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await lib.getDocument({ data: arrayBuffer }).promise;
    const page = await pdf.getPage(1);

    // The image is only the on-screen preview (the AI reads the PDF itself).
    // 2.5x stays sharp on retina screens at the sizes we show it, at about a
    // quarter of the bytes of 4x and several times faster to render.
    const viewport = page.getViewport({ scale: 2.5 });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");

    if (!context) {
      return { imageUrl: "", file: null, error: "Could not create canvas context" };
    }

    canvas.width = viewport.width;
    canvas.height = viewport.height;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";

    await page.render({ canvas, canvasContext: context, viewport }).promise;

    // WebP is a fraction of PNG's size; browsers that can't encode it give PNG back
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", 0.9)
    );

    if (!blob) {
      return { imageUrl: "", file: null, error: "Failed to create image blob" };
    }

    const originalName = file.name.replace(/\.pdf$/i, "");
    const extension = blob.type === "image/webp" ? "webp" : "png";
    const imageFile = new File([blob], `${originalName}.${extension}`, { type: blob.type || "image/png" });

    return {
      imageUrl: URL.createObjectURL(blob),
      file: imageFile,
    };
  } catch (err) {
    return {
      imageUrl: "",
      file: null,
      error: `Failed to convert PDF: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
