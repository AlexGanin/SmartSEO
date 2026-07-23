import { forwardRef, type ButtonHTMLAttributes } from 'react';

import { cn } from './utils';

const variantClasses = {
  primary:
    'bg-emerald-300 text-emerald-950 shadow-sm hover:bg-emerald-200 focus-visible:outline-emerald-300',
  secondary:
    'border border-white/15 bg-white/5 text-stone-100 hover:bg-white/10 focus-visible:outline-stone-200',
  ghost: 'text-stone-200 hover:bg-white/8 focus-visible:outline-stone-200',
} as const;

const sizeClasses = {
  sm: 'h-9 rounded-lg px-3 text-sm',
  md: 'h-11 rounded-xl px-5 text-sm',
  lg: 'h-12 rounded-xl px-6 text-base',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  size?: keyof typeof sizeClasses;
  variant?: keyof typeof variantClasses;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, size = 'md', type = 'button', variant = 'primary', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 disabled:pointer-events-none disabled:opacity-50',
        variantClasses[variant],
        sizeClasses[size],
        className,
      )}
      {...props}
    />
  ),
);

Button.displayName = 'Button';
