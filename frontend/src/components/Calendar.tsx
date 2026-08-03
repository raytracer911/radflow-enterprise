import React from 'react';

export interface CalendarProps {
  currentDate?: Date;
  events?: { date: string; title: string; type?: string }[];
  className?: string;
  onDateClick?: (dateStr: string) => void;
}

export default function Calendar({
  currentDate = new Date(),
  events = [],
  className = '',
  onDateClick,
}: CalendarProps) {
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Helper: number of days in the month
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Helper: start day of the month (0 = Sunday, 6 = Saturday)
  const startDay = new Date(year, month, 1).getDay();

  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const paddingArray = Array.from({ length: startDay }, (_, i) => i);

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  return (
    <div className={`clay-card p-6 ${className}`}>
      <div className="flex items-center justify-between mb-6">
        <h3 className="text-base font-extrabold text-[var(--foreground)] tracking-wide">
          {monthNames[month]} {year}
        </h3>
      </div>

      <div className="grid grid-cols-7 gap-2 text-center text-xs font-bold text-[var(--foreground)] opacity-70 mb-2">
        <span>Sun</span>
        <span>Mon</span>
        <span>Tue</span>
        <span>Wed</span>
        <span>Thu</span>
        <span>Fri</span>
        <span>Sat</span>
      </div>

      <div className="grid grid-cols-7 gap-2">
        {paddingArray.map((_, i) => (
          <div key={`pad-${i}`} className="h-16 clay-input opacity-20" />
        ))}
        {daysArray.map((day) => {
          const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const dayEvents = events.filter((e) => e.date === dateStr);

          return (
            <div
              key={day}
              onClick={() => onDateClick?.(dateStr)}
              className="h-16 clay-card p-2 flex flex-col justify-between cursor-pointer hover:scale-[1.03] transition-all"
            >
              <span className="text-xs font-bold text-[var(--foreground)]/90">{day}</span>
              <div className="flex flex-col gap-0.5 mt-1 overflow-hidden">
                {dayEvents.slice(0, 2).map((ev, i) => (
                  <span
                    key={i}
                    className="text-[8px] font-black uppercase tracking-wider text-ellipsis overflow-hidden whitespace-nowrap bg-hospital-blue/15 text-hospital-blue px-1 py-0.5 rounded"
                  >
                    {ev.title}
                  </span>
                ))}
                {dayEvents.length > 2 && (
                  <span className="text-[7px] font-medium text-[var(--foreground)] opacity-60">
                    +{dayEvents.length - 2} more
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
