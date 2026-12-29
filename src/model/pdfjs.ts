import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs'
import worker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'

// Загружается только при первом PDF. legacy — чтобы работало и на iPhone с iOS постарше
pdfjs.GlobalWorkerOptions.workerSrc = worker
export const open = (data: Uint8Array) => pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true })
