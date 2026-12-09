/**
 * A tiny PDF writer: one picture per page (JPEG), no dependencies.
 * Used for the Book of the World (one chapter per page), so it can be
 * scrolled and printed like a real book instead of one very long image.
 */

export interface PdfPage {
  /** The page as a JPEG file. */
  jpeg: Uint8Array;
  /** Size of the picture in pixels. */
  w: number;
  h: number;
}

/** Only plain characters in the PDF metadata (the strings there are not UTF-8). */
const ascii = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\x20-\x7e]/g, '')
    .replace(/[\\()]/g, (c) => `\\${c}`);

/** A PDF whose pages are the given pictures, `width` points wide each (the height follows the picture). */
export function picturesToPdf(pages: PdfPage[], title: string, width = 720): Blob {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (x: string | Uint8Array) => {
    const b = typeof x === 'string' ? enc.encode(x) : x;
    parts.push(b);
    size += b.length;
  };
  const obj = (n: number, body: () => void) => {
    offsets[n] = size;
    put(`${n} 0 obj\n`);
    body();
    put('\nendobj\n');
  };

  // Objects: 1 catalog, 2 page tree, 3 info, then per page: page, content, picture
  const first = 4;
  const ids = pages.map((_, k) => ({ page: first + k * 3, content: first + k * 3 + 1, image: first + k * 3 + 2 }));
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => put('<< /Type /Catalog /Pages 2 0 R /PageMode /UseNone /PageLayout /OneColumn >>'));
  obj(2, () => put(`<< /Type /Pages /Kids [${ids.map((i) => `${i.page} 0 R`).join(' ')}] /Count ${pages.length} >>`));
  obj(3, () => put(`<< /Title (${ascii(title)}) /Producer (Tiny Island) >>`));
  pages.forEach((p, k) => {
    const pw = width;
    const ph = Math.round((p.h / p.w) * width);
    const id = ids[k];
    obj(id.page, () =>
      put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /P${k} ${id.image} 0 R >> >> /Contents ${id.content} 0 R >>`),
    );
    const draw = `q ${pw} 0 0 ${ph} 0 0 cm /P${k} Do Q`;
    obj(id.content, () => put(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    obj(id.image, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      put(p.jpeg);
      put('\nendstream');
    });
  });
  const count = first + pages.length * 3;
  const xref = size;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts as BlobPart[], { type: 'application/pdf' });
}

/** A canvas as JPEG bytes. */
export function jpegOf(c: HTMLCanvasElement, quality = 0.88): Promise<PdfPage> {
  return new Promise((resolve, reject) =>
    c.toBlob(
      async (b) => {
        if (!b) return reject(new Error('no picture'));
        resolve({ jpeg: new Uint8Array(await b.arrayBuffer()), w: c.width, h: c.height });
      },
      'image/jpeg',
      quality,
    ),
  );
}
