function relative(files: Record<string, unknown>, folder: string): Record<string, unknown> {
  const prefix = '../../../data/' + folder + '/'
  return Object.fromEntries(Object.entries(files).map(([file, value]) => [file.slice(prefix.length), value]))
}

export const definitions = relative(import.meta.glob('../../../data/events/**/*.json', {
  eager: true, import: 'default',
}), 'events')
export const recordings = relative(import.meta.glob('../../../data/recordings/**/*.json', {
  eager: true, import: 'default',
}), 'recordings')
export const transports = relative(import.meta.glob('../../../data/transport/**/*.json', {
  eager: true, import: 'default',
}), 'transport')
