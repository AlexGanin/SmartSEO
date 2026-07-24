import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';

import { cn } from './utils';

const controlClasses =
  'w-full rounded-xl border border-white/12 bg-[#0b1714] px-3.5 py-2.5 text-sm text-stone-100 outline-none transition placeholder:text-stone-600 hover:border-white/20 focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/15 disabled:cursor-not-allowed disabled:opacity-60';

export interface FieldProps {
  children: ReactNode;
  error?: string | undefined;
  hint?: string | undefined;
  label: string;
  name: string;
}

export function Field({ children, error, hint, label, name }: FieldProps) {
  const descriptionId = `${name}-description`;
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium text-stone-200" htmlFor={name}>
        {label}
      </label>
      {children}
      {(error ?? hint) ? (
        <p
          className={cn('text-xs leading-5', error ? 'text-rose-300' : 'text-stone-400')}
          id={descriptionId}
          role={error ? 'alert' : undefined}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, ComponentPropsWithoutRef<'input'>>(
  ({ className, ...props }, ref) => (
    <input ref={ref} className={cn(controlClasses, className)} {...props} />
  ),
);
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, ComponentPropsWithoutRef<'textarea'>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(controlClasses, 'min-h-28 resize-y', className)} {...props} />
  ),
);
Textarea.displayName = 'Textarea';

export const Select = forwardRef<HTMLSelectElement, ComponentPropsWithoutRef<'select'>>(
  ({ className, ...props }, ref) => (
    <select ref={ref} className={cn(controlClasses, className)} {...props} />
  ),
);
Select.displayName = 'Select';
