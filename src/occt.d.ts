declare module 'occt-import-js' {
  interface OcctOptions {
    locateFile?: (path: string) => string
  }
  const factory: (options?: OcctOptions) => Promise<any>
  export default factory
}
