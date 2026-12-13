/**
 * Source-owned ARC Button primitive (Tailwind + ARC tokens).
 * Variants consume semantic utilities only — no theme-id logic.
 */
import React from 'react';

const VARIANTS = {
  primary: 'bg-primary text-primary-foreground hover:brightness-110',
  secondary: 'bg-card text-foreground border border-border hover:border-primary/50',
  ghost: 'bg-transparent text-foreground hover:bg-[var(--hover)]',
  destructive: 'bg-destructive text-destructive-foreground hover:brightness-110',
  // Tinted outline actions (ARC settings/menu pattern): bordered, no fill shift.
  outline: 'bg-primary/[0.07] text-[var(--accent-soft)] border border-primary/25 hover:bg-primary/[0.13] whitespace-nowrap',
  'danger-outline': 'bg-destructive/10 text-[var(--destructive-soft)] border border-destructive/40 hover:bg-destructive/20 whitespace-nowrap',
};

const SIZES = {
  sm: 'h-8 px-3 text-xs rounded-[var(--radius-sm)]',
  md: 'h-10 px-4 text-sm rounded-[var(--radius-md)]',
  lg: 'h-12 px-6 text-base rounded-[var(--radius-md)]',
};

export const Button = React.forwardRef(function Button(
  { variant = 'primary', size = 'md', className = '', ...props },
  ref
) {
  return (
    <button
      ref={ref}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all cursor-pointer disabled:bg-[var(--disabled)] disabled:text-[var(--disabled-text)] disabled:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2 ${VARIANTS[variant] || VARIANTS.primary} ${SIZES[size] || SIZES.md} ${className}`}
      {...props}
    />
  );
});

export default Button;
