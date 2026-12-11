import type { ChapterSummary } from '@saha/shared';
import { api, ApiRequestError } from '../api';
import { database, type ChapterBundle } from './db';

export interface LoadedBundle extends ChapterBundle {
  /** network: fresh from the school server; device: the copy saved on this device. */
  from: 'network' | 'device';
}

/** Server first (saving a fresh copy on the device), falling back to the saved copy offline. */
export async function loadChapterBundle(id: number, signal?: AbortSignal): Promise<LoadedBundle> {
  try {
    const [chapter, tutor, quiz, diagrams] = await Promise.all([
      api.chapter(id, signal),
      api.tutorPack(id, signal),
      api.quiz(id, signal),
      api.diagrams(id, signal),
    ]);
    const bundle: ChapterBundle = {
      chapter,
      tutor,
      quiz,
      diagrams,
      savedAt: new Date().toISOString(),
    };
    await (await database()).put('chapters', bundle);
    return { ...bundle, from: 'network' };
  } catch (error) {
    if (!(error instanceof ApiRequestError && error.offline)) throw error;
    const saved = await (await database()).get('chapters', id);
    if (!saved) {
      throw new ApiRequestError(
        'You are offline and this chapter has not been opened on this device yet.',
        0,
      );
    }
    // Copies saved before diagrams existed (P4) have none; the rest still works offline.
    const diagrams = (saved as Partial<ChapterBundle>).diagrams ?? {
      extractor: { kind: 'diagram', name: 'Pre-verified graph', simulated: true },
      diagrams: [],
    };
    return { ...saved, diagrams, from: 'device' };
  }
}

export interface ChapterList {
  chapters: ChapterSummary[];
  from: 'network' | 'device';
}

/** All chapters from the server, or the ones saved on this device when offline. */
export async function listChapters(signal?: AbortSignal): Promise<ChapterList> {
  try {
    return { chapters: await api.chapters(signal), from: 'network' };
  } catch (error) {
    if (!(error instanceof ApiRequestError && error.offline)) throw error;
    const saved = await (await database()).getAll('chapters');
    return {
      chapters: saved.map(({ chapter: { id, subject, title, created_at } }) => ({
        id,
        subject,
        title,
        created_at,
      })),
      from: 'device',
    };
  }
}
