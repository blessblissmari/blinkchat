import type { ButtonHTMLAttributes } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'default' | 'danger';
}

export function Button({ variant = 'default', className = '', ...rest }: Props) {
  const cls = [
    'bc-button',
    variant === 'primary' && 'bc-button-primary',
    variant === 'danger' && 'border-bc-danger text-bc-danger',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return <button {...rest} className={cls} />;
}
