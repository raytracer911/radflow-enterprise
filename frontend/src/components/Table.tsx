import React from 'react';

export interface TableProps {
  headers: string[];
  children: React.ReactNode;
  className?: string;
}

export default function Table({
  headers,
  children,
  className = '',
}: TableProps) {
  return (
    <div className="w-full overflow-x-auto rounded-xl border border-[var(--glass-border)] bg-[var(--glass-bg)] backdrop-blur-sm">
      <table className={`w-full text-sm text-left text-[var(--foreground)] ${className}`}>
        <thead className="text-xs uppercase bg-[var(--background)]/85 text-[var(--foreground)] opacity-95 border-b border-[var(--glass-border)] font-bold tracking-wider">
          <tr>
            {headers.map((h, i) => (
              <th key={i} scope="col" className="px-6 py-4">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--glass-border)]/50">
          {children}
        </tbody>
      </table>
    </div>
  );
}
