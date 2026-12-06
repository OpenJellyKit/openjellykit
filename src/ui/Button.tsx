import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { cx } from '@/lib/cx';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

// A button is an action, never part of a result: it is left off a printed page.
const BASE =
  'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md font-medium whitespace-nowrap select-none disabled:pointer-events-none disabled:opacity-50 print:hidden';

/**
 * A finger needs 44 px. Every button is at least that tall on a touch screen
 * and on a narrow one, whatever size it is drawn at with a mouse.
 */
const TOUCH_HEIGHT = 'max-sm:min-h-11 pointer-coarse:min-h-11';
const TOUCH_SQUARE = 'max-sm:size-11 pointer-coarse:size-11';

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-[13px]',
  md: 'h-9 px-3.5 text-sm',
  lg: 'h-11 px-5 text-[15px]',
};

// What can be pressed stands on the page: a contact shadow under it, and on the
// filled button a lit top edge. A ghost button is flat until it is pointed at.
const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-on-accent shadow-lift inset-shadow-key hover:bg-accent-strong',
  secondary: 'border border-field bg-surface text-ink shadow-lift hover:bg-sunken',
  ghost: 'text-ink-soft hover:bg-sunken hover:text-ink',
  danger: 'border border-field bg-surface text-danger shadow-lift hover:bg-danger-soft',
};

export function buttonClass(
  variant: ButtonVariant = 'secondary',
  size: ButtonSize = 'md',
  className?: string,
): string {
  return cx(BASE, 'press', SIZES[size], TOUCH_HEIGHT, VARIANTS[variant], className);
}

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** An icon element placed before the label. */
  icon?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} {...rest}>
      {icon ? <span className="-ml-0.5 flex [&>svg]:size-4">{icon}</span> : null}
      {typeof children === 'string' || typeof children === 'number' ? (
        <span>{children}</span>
      ) : (
        children
      )}
    </button>
  );
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & {
  /** Accessible name. Also shown as the tooltip. Required. */
  label: string;
  icon: ReactNode;
  /**
   * The action in a word or two ("Paste"), shown beside the icon on screens
   * 1024 px and wider, where there is room for it. It must be part of `label`
   * ("Paste from clipboard"), so that what is seen is what is announced.
   */
  caption?: string;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  ref?: Ref<HTMLButtonElement>;
};

/**
 * A square button that shows only an icon. `label` is its accessible name.
 * With a `caption` it carries its word too, where the screen is wide enough.
 */
export function IconButton({
  label,
  icon,
  caption,
  variant = 'ghost',
  size = 'sm',
  className,
  type = 'button',
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        BASE,
        'press-small',
        VARIANTS[variant],
        size === 'sm' ? 'size-8' : 'size-9',
        TOUCH_SQUARE,
        // Important, so that the touch square above does not hold the width at 44 px.
        caption && 'text-[13px] lg:w-auto! lg:px-2.5',
        '[&>svg]:size-4',
        className,
      )}
      {...rest}
    >
      {icon}
      {caption ? <span className="max-lg:hidden">{caption}</span> : null}
    </button>
  );
}
