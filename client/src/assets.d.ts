declare module '*/assets/atlas.json' {
  const atlas: Awaited<ReturnType<typeof import('../scripts/atlas.ts').packAtlas>>
  export default atlas
}

declare module '*/assets/geometry.json' {
  const packs: ReturnType<typeof import('../scripts/pack.ts').packAssets>
  export default packs
}
