'use client';

import { ImageUp, X } from 'lucide-react';
import { useState } from 'react';
import { decodeBitmap } from '@/engines/image-canvas';
import { canvasToBlob, context2d, createCanvas, releaseCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import { VisualShell } from '@/shells';
import { Dropzone, ErrorNotice, IconButton, Notice, Pane, useInputLimits } from '@/ui';
import {
  AVATAR_SIZE,
  buildPage,
  colorsFor,
  FONTS,
  initials,
  pageFileName,
  parseLinks,
  RADIUS,
  squareCrop,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type Avatar = { dataUrl: string; name: string; width: number; height: number };

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function makeAvatar(file: File): Promise<Avatar> {
  const bitmap = await decodeBitmap(file);
  try {
    const crop = squareCrop(bitmap.width, bitmap.height);
    const canvas = createCanvas(AVATAR_SIZE, AVATAR_SIZE);
    let blob: Blob;
    try {
      const context = context2d(canvas);
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        bitmap,
        crop.x,
        crop.y,
        crop.side,
        crop.side,
        0,
        0,
        AVATAR_SIZE,
        AVATAR_SIZE,
      );
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.85);
    } finally {
      releaseCanvas(canvas);
    }
    return {
      dataUrl: await blobToDataUrl(blob),
      name: file.name,
      width: bitmap.width,
      height: bitmap.height,
    };
  } finally {
    bitmap.close();
  }
}

function Preview({ values, avatar }: { values: Options; avatar: Avatar | null }) {
  const colors = colorsFor(values);
  const { links } = parseLinks(values.links);
  const name = values.name.trim() || s.untitled;
  const radius = RADIUS[values.shape];
  return (
    <section
      aria-label={s.previewLabel(name)}
      className="w-full overflow-hidden rounded-md px-4 py-8 text-center"
      style={{ background: colors.page, color: colors.text, fontFamily: FONTS[values.font] }}
    >
      <div className="mx-auto flex max-w-sm flex-col items-center gap-2">
        {avatar ? (
          <img
            src={avatar.dataUrl}
            alt=""
            width={96}
            height={96}
            className="size-24 rounded-full object-cover"
          />
        ) : values.name.trim() ? (
          <div
            aria-hidden="true"
            className="flex size-24 items-center justify-center rounded-full text-3xl font-bold"
            style={{ background: colors.button, color: colors.buttonText }}
          >
            {initials(values.name)}
          </div>
        ) : null}
        <p className="text-xl font-bold">{name}</p>
        {values.bio.trim() ? (
          <p className="text-sm whitespace-pre-line opacity-85">{values.bio.trim()}</p>
        ) : null}
        <ul className="mt-4 flex w-full flex-col gap-3">
          {links.map((link, index) => (
            <li
              key={`${index}-${link.href}`}
              className="px-4 py-3 font-semibold break-words"
              style={{
                background: colors.button,
                color: colors.buttonText,
                borderRadius: radius,
                border: code`2px solid ${colors.text}22`,
              }}
            >
              {link.label}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export default function LinkInBioBuilder() {
  const { checkFile } = useInputLimits();
  const [avatar, setAvatar] = useState<Avatar | null>(null);
  const [avatarError, setAvatarError] = useState<unknown>(null);

  async function loadAvatar(file: File | undefined) {
    if (!file) return;
    const tooLarge = checkFile(file);
    if (tooLarge) {
      setAvatarError(tooLarge);
      return;
    }
    try {
      setAvatar(await makeAvatar(file));
      setAvatarError(null);
    } catch (error) {
      setAvatarError(error);
    }
  }

  return (
    <VisualShell
      fields={fields}
      persist="none"
      preview={(values) => <Preview values={values} avatar={avatar} />}
      code={(values) => [
        {
          label: s.htmlLabel,
          text: buildPage(values, parseLinks(values.links).links, avatar?.dataUrl ?? null),
          filename: pageFileName(),
        },
      ]}
      footer={(values) => {
        const { links, problems } = parseLinks(values.links);
        return (
          <>
            {problems.map((problem) => (
              <Notice key={problem} tone="warn" role="status">
                {problem}
              </Notice>
            ))}
            {links.length > 0 ? (
              <Notice tone="info" role="status">
                {s.linkCount(links.length)}
              </Notice>
            ) : null}
            <Pane title={s.photo}>
              <div className="flex flex-col gap-3">
                <p className="text-sm text-ink-soft">{s.photoIntro}</p>
                {avatar ? (
                  <div className="flex items-center gap-3 rounded-lg border border-line bg-surface px-3 py-2.5">
                    <ImageUp aria-hidden="true" className="size-4 shrink-0 text-ink-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{avatar.name}</p>
                      <p className="font-mono text-xs text-ink-faint tabular">
                        {s.photoPixels(avatar.width, avatar.height)}
                      </p>
                    </div>
                    <IconButton
                      label={s.removePhoto}
                      icon={<X aria-hidden="true" />}
                      onClick={() => setAvatar(null)}
                    />
                  </div>
                ) : (
                  <Dropzone
                    accept={['image/*']}
                    multiple={false}
                    compact
                    paste={false}
                    title={s.choosePhoto}
                    hint={s.photoHint}
                    onFiles={([file]) => void loadAvatar(file)}
                  />
                )}
                {avatarError ? <ErrorNotice error={avatarError} /> : null}
              </div>
            </Pane>
          </>
        );
      }}
    />
  );
}
