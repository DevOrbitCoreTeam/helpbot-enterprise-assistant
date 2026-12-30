export interface DocxRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export type DocxBlock =
  | { type: "heading"; level: 1 | 2 | 3; runs: DocxRun[] }
  | { type: "paragraph"; runs: DocxRun[] }
  | { type: "list-item"; runs: DocxRun[] }
  | { type: "table"; rows: DocxRun[][][] };

async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser does not support DecompressionStream for DOCX preview.");
  }
  const stream = new Blob([new Uint8Array(compressed).buffer]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const arrayBuffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

/**
 * Extracts a single named entry (e.g. "word/document.xml") from a ZIP archive ArrayBuffer.
 */
async function extractZipEntry(buffer: ArrayBuffer, targetPath: string): Promise<Uint8Array | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder("utf-8");

  // Locate End of Central Directory (EOCD) signature: 0x06054b50
  const minEocdOffset = Math.max(0, bytes.length - 65557);
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= minEocdOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error("Invalid DOCX archive structure.");
  }

  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);
  const centralDirEnd = Math.min(bytes.length, centralDirOffset + centralDirSize);

  let offset = centralDirOffset;
  while (offset + 46 <= centralDirEnd) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      break;
    }
    const compressionMethod = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const fileNameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const nameBytes = bytes.subarray(offset + 46, offset + 46 + fileNameLength);
    const entryName = decoder.decode(nameBytes);

    if (entryName === targetPath) {
      if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
        throw new Error("Corrupted DOCX local file header.");
      }
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) {
        throw new Error("Truncated DOCX archive entry.");
      }
      const rawData = bytes.subarray(dataStart, dataEnd);
      if (compressionMethod === 0) {
        return rawData;
      }
      if (compressionMethod === 8) {
        return inflateRaw(rawData);
      }
      throw new Error(`Unsupported DOCX compression method (${compressionMethod}).`);
    }

    offset += 46 + fileNameLength + extraLength + commentLength;
  }

  return null;
}

function getElementsByLocalName(root: Element | Document, localName: string): Element[] {
  const result: Element[] = [];
  const all = root.getElementsByTagName("*");
  for (let i = 0; i < all.length; i += 1) {
    const el = all[i];
    if (el.localName === localName) {
      result.push(el);
    }
  }
  return result;
}

function getDirectChildrenByLocalName(parent: Element, localName: string): Element[] {
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i];
    if (child.localName === localName) {
      result.push(child);
    }
  }
  return result;
}

function parseParagraphRuns(pEl: Element): DocxRun[] {
  const runs: DocxRun[] = [];
  const runEls = getElementsByLocalName(pEl, "r");
  for (const rEl of runEls) {
    const rPr = getDirectChildrenByLocalName(rEl, "rPr")[0];
    const bold = Boolean(rPr && getDirectChildrenByLocalName(rPr, "b").length > 0);
    const italic = Boolean(rPr && getDirectChildrenByLocalName(rPr, "i").length > 0);
    const underline = Boolean(rPr && getDirectChildrenByLocalName(rPr, "u").length > 0);

    let text = "";
    for (let i = 0; i < rEl.children.length; i += 1) {
      const child = rEl.children[i];
      if (child.localName === "t") {
        text += child.textContent || "";
      } else if (child.localName === "tab") {
        text += "\t";
      } else if (child.localName === "br" || child.localName === "cr") {
        text += "\n";
      }
    }
    if (text) {
      runs.push({ text, bold, italic, underline });
    }
  }
  return runs;
}

function parseParagraphBlock(pEl: Element): DocxBlock | null {
  const runs = parseParagraphRuns(pEl);
  if (runs.length === 0) return null;

  const pPr = getDirectChildrenByLocalName(pEl, "pPr")[0];
  if (pPr) {
    const pStyle = getDirectChildrenByLocalName(pPr, "pStyle")[0];
    const styleVal = (pStyle?.getAttribute("w:val") || pStyle?.getAttribute("val") || "").toLowerCase();
    if (styleVal.includes("heading1") || styleVal === "title") {
      return { type: "heading", level: 1, runs };
    }
    if (styleVal.includes("heading2") || styleVal === "subtitle") {
      return { type: "heading", level: 2, runs };
    }
    if (styleVal.includes("heading3") || styleVal.includes("heading")) {
      return { type: "heading", level: 3, runs };
    }
    if (getDirectChildrenByLocalName(pPr, "numPr").length > 0 || styleVal.includes("list")) {
      return { type: "list-item", runs };
    }
  }

  return { type: "paragraph", runs };
}

export async function parseDocxArrayBuffer(buffer: ArrayBuffer): Promise<DocxBlock[]> {
  const xmlBytes = await extractZipEntry(buffer, "word/document.xml");
  if (!xmlBytes) {
    throw new Error("DOCX file does not contain a readable document body.");
  }

  const xmlText = new TextDecoder("utf-8").decode(xmlBytes);
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("DOCX document XML could not be parsed.");
  }

  const body = getElementsByLocalName(doc, "body")[0];
  if (!body) {
    return [];
  }

  const blocks: DocxBlock[] = [];
  for (let i = 0; i < body.children.length; i += 1) {
    const node = body.children[i];
    if (node.localName === "p") {
      const block = parseParagraphBlock(node);
      if (block) blocks.push(block);
    } else if (node.localName === "tbl") {
      const trs = getDirectChildrenByLocalName(node, "tr");
      const rows: DocxRun[][][] = [];
      for (const tr of trs) {
        const tcs = getDirectChildrenByLocalName(tr, "tc");
        const cells: DocxRun[][] = tcs.map((tc) => {
          const cellRuns: DocxRun[] = [];
          const ps = getDirectChildrenByLocalName(tc, "p");
          ps.forEach((pEl, idx) => {
            if (idx > 0 && cellRuns.length > 0) {
              cellRuns.push({ text: "\n" });
            }
            cellRuns.push(...parseParagraphRuns(pEl));
          });
          return cellRuns;
        });
        if (cells.length > 0) {
          rows.push(cells);
        }
      }
      if (rows.length > 0) {
        blocks.push({ type: "table", rows });
      }
    }
  }

  return blocks;
}
