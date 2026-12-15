export interface PdfExtraction {
  text: string
  pages: number
}

export async function extractPdfText(
  data: Uint8Array,
  password?: string
): Promise<PdfExtraction> {
  const { extractText, getDocumentProxy } = await import('unpdf')

  const document = await getDocumentProxy(data, password ? { password } : undefined)
  const { text, totalPages } = await extractText(document, { mergePages: true })

  return {
    text: Array.isArray(text) ? text.join('\n') : text,
    pages: totalPages,
  }
}

export function pdfFallbackMessage(): string {
  return 'This PDF has no readable text (it may be scanned or password-protected). Export a CSV statement from your bank and upload that instead.'
}
