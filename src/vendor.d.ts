declare module 'utif' {
  interface IFD {
    width: number
    height: number
    [key: string]: unknown
  }
  export function decode(buffer: Uint8Array): IFD[]
  export function decodeImage(buffer: Uint8Array, ifd: IFD): void
  export function toRGBA8(ifd: IFD): Uint8Array
  const UTIF: {
    decode: typeof decode
    decodeImage: typeof decodeImage
    toRGBA8: typeof toRGBA8
  }
  export default UTIF
}

declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const url: string
  export default url
}

declare module 'mammoth/mammoth.browser.js' {
  export interface MammothResult {
    value: string
    messages: Array<{ type: string; message: string }>
  }
  export function convertToHtml(options: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>
}
