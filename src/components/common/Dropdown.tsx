import { useEffect, useRef, useState, type ReactNode } from 'react';

interface DropdownProps {
  trigger: (props: { isOpen: boolean; toggle: () => void }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  menuClassName?: string;
}

export function Dropdown({
  trigger,
  children,
  align = 'right',
  menuClassName = 'w-72',
}: DropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      {trigger({ isOpen, toggle: () => setIsOpen((prev) => !prev) })}
      {isOpen && (
        <div
          className={`absolute z-40 mt-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          } ${menuClassName} rounded-xl border border-slate-200 bg-white shadow-elevated ring-1 ring-slate-900/5 focus:outline-none`}
        >
          {children(() => setIsOpen(false))}
        </div>
      )}
    </div>
  );
}
