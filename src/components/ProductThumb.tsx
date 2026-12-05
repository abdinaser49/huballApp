import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';

interface ProductThumbProps {
  imageUrl?: string | null;
  name: string;
  isLow?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', { box: string; icon: string }> = {
  sm: { box: 'w-9 h-9 rounded-lg', icon: 'w-4 h-4' },
  md: { box: 'w-11 h-11 rounded-xl', icon: 'w-5 h-5' },
  lg: { box: 'w-20 h-20 rounded-2xl', icon: 'w-7 h-7' },
};

export const ProductThumb: React.FC<ProductThumbProps> = ({
  imageUrl,
  name,
  isLow = false,
  size = 'md',
}) => {
  const [failed, setFailed] = useState(false);
  const trimmed = (imageUrl || '').trim();

  useEffect(() => {
    setFailed(false);
  }, [trimmed]);

  const { box, icon } = SIZE_CLASSES[size];

  if (trimmed && !failed) {
    return (
      <div
        className={`${box} shrink-0 overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800`}
      >
        <img
          src={trimmed}
          alt={name}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
          loading="lazy"
        />
      </div>
    );
  }

  return (
    <div
      className={`${box} flex items-center justify-center shrink-0 ${
        isLow
          ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400'
          : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
      }`}
    >
      <Package className={icon} />
    </div>
  );
};
