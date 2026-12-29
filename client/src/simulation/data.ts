import index from '../../assets/datasets.json' with { type: 'json' }
import { loadDataset } from '../config.ts'
import { openArchive } from './archive.ts'

export const definitions: Record<string, unknown> = index.definitions
export const changes = index.changes
export const archive = openArchive(index, loadDataset)
export const { recordings, transports } = archive
