import { Avatar, AvatarFallback, AvatarImage } from '@shadcnstack/react/components/avatar';
import { cn } from '@shadcnstack/react/lib/utils';
import { AVATAR_TONES, MARK_SIZES } from './patterns.constants';
import type { MarkSize } from './patterns.types';

// A customer's picture: the photo the API gives (an account's avatarUrl), else up to two
// initials on a soft colour that stays the same for the same id everywhere. Organizations are
// square, people round.
export function EntityAvatar({
  seed,
  label,
  imageUrl,
  shape = 'circle',
  size = 'md',
  className,
}: {
  // A stable id: it picks the colour.
  seed: string;
  // The words the initials come from (a name, else an email).
  label: string;
  imageUrl?: string | null;
  shape?: 'circle' | 'square';
  size?: MarkSize;
  className?: string;
}) {
  const tone = AVATAR_TONES[hash(seed) % AVATAR_TONES.length] ?? AVATAR_TONES[0];
  const dims = MARK_SIZES[size];
  return (
    // Decorative: the name next to it is what a screen reader reads.
    <span aria-hidden="true" className={cn('inline-flex shrink-0', className)}>
      <Avatar
        shape={shape === 'square' ? 'square' : 'circle'}
        className="shrink-0"
        style={{ width: dims.tile, height: dims.tile }}
      >
        {imageUrl && <AvatarImage src={imageUrl} alt="" />}
        <AvatarFallback
          className={cn('font-semibold', dims.text)}
          style={tone ? { backgroundColor: tone.bg, color: tone.fg } : undefined}
        >
          {initials(label)}
        </AvatarFallback>
      </Avatar>
    </span>
  );
}

// Two letters: the first of two words, else the first two of one (an email's local part).
function initials(label: string): string {
  const words =
    label
      .split('@')[0]
      ?.split(/[\s._-]+/)
      .filter(Boolean) ?? [];
  const letters =
    words.length > 1
      ? `${words[0]?.[0] ?? ''}${words[1]?.[0] ?? ''}`
      : (words[0] ?? '').slice(0, 2);
  return letters.toUpperCase() || '?';
}

function hash(value: string): number {
  let result = 0;
  for (const char of value) result = (result * 31 + char.charCodeAt(0)) >>> 0;
  return result;
}
