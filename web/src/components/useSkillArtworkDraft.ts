import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { SkillArtwork, StudioModState } from '../types/game';
import { skillArtworkIds } from '../services/skillArtwork';
import { artworkKey, cleanArtworkBackground, draftArtwork, imageSource, readArtwork, type StudioImages } from '../services/studioArtwork';
import { extractVideoFrames, type VideoFrameOptions } from '../services/videoFrames';

type Draft = { art: SkillArtwork; images: StudioImages };

export function useSkillArtworkDraft(mods: StudioModState, skillId: number, support: boolean, onPrepared: () => void) {
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController>();
  useEffect(() => () => request.current?.abort(), []);

  const saved = mods.skillArtwork?.[skillId];
  const art = draft?.art ?? saved;
  const images = useMemo(() => draft ? { ...mods.customAssets, ...draft.images } : mods.customAssets,
    [mods.customAssets, draft?.images]);

  function start() {
    setDraft({ art: saved ?? {}, images: {} });
    setMessage('');
  }

  function cancel() {
    request.current?.abort();
    setDraft(undefined);
    setBusy(false);
    setMessage('');
  }

  function changeArt(change: Partial<SkillArtwork>) {
    setDraft((current) => current && { ...current, art: { ...current.art, ...change } });
  }

  async function prepare(make: (signal: AbortSignal) => Promise<(draft: Draft) => Draft>) {
    if (busy || !draft) return false;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const update = await make(controller.signal);
      if (controller.signal.aborted) return false;
      setDraft((current) => current && update(current));
      onPrepared();
      return true;
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Không đọc được tài nguyên.');
      return false;
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function updateIcon(name: string, read: () => Promise<string>) {
    return prepare(async () => {
      const data = await read();
      return (current) => {
        const id = artworkKey(name, { ...mods.customAssets, ...current.images });
        return { art: { ...current.art, iconAssetId: id }, images: { ...current.images, [id]: data } };
      };
    });
  }

  function uploadIcon(file: File) {
    return updateIcon(file.name, () => readArtwork(file));
  }

  function cleanIconBackground() {
    const id = draft?.art.iconAssetId;
    const source = imageSource(images, id);
    if (!source) return;
    return updateIcon(id + '-nen-trong.png', async () => {
      const data = await cleanArtworkBackground(source, 'white');
      if (!data) throw new Error('Không tìm thấy nền trắng nối với mép biểu tượng.');
      return data;
    });
  }

  function uploadVideo(file: File, options: VideoFrameOptions) {
    return prepare(async (signal) => {
      const { uploads, frameMs } = await extractVideoFrames(file, options, signal);
      return (current) => {
        const pool: StudioImages = Object.assign(Object.create(null), mods.customAssets, current.images);
        const images: StudioImages = Object.assign(Object.create(null), current.images);
        const frames = uploads.map(({ name, data }) => {
          const id = artworkKey(name, pool);
          pool[id] = data;
          images[id] = data;
          return id;
        });
        return { images, art: { ...current.art, effect: { frames, frameMs,
          placement: current.art.effect?.placement ?? (support ? 'caster' : 'target') } } };
      };
    });
  }

  const buildPreviewMods = useCallback(() => {
    if (!draft) return mods;
    const skillArtwork = { ...mods.skillArtwork };
    if (draft.art.iconAssetId || draft.art.effect) skillArtwork[skillId] = draft.art;
    else delete skillArtwork[skillId];
    return { ...mods, skillArtwork,
      customAssets: { ...mods.customAssets, ...draftArtwork(draft.images, skillArtworkIds(draft.art)) } };
  }, [draft, mods, skillId]);
  const latestPreview = useRef(buildPreviewMods);
  useLayoutEffect(() => { latestPreview.current = buildPreviewMods; }, [buildPreviewMods]);
  const previewMods = useCallback(() => latestPreview.current(), []);

  async function commit(onSave: (next: StudioModState) => Promise<boolean>) {
    try {
      if (!await onSave(previewMods())) return false;
      setDraft(undefined);
      setMessage('Đã lưu hình ảnh kỹ năng.');
      return true;
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được thay đổi.');
      return false;
    }
  }

  return { draft, art, images, busy, message, start, cancel, changeArt, uploadIcon, cleanIconBackground, uploadVideo, previewMods, commit };
}
