export function formatDateShort(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatHeaderDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export interface DeadlineEvaluation {
  isOverdue: boolean;
  isDueToday: boolean;
  label: string;
  tone: 'overdue' | 'today' | 'soon' | 'upcoming';
}

export function evaluateDeadline(
  dueDateIso: string,
  status: string,
  referenceDate: Date = new Date()
): DeadlineEvaluation {
  if (status === 'Completed') {
    return {
      isOverdue: false,
      isDueToday: false,
      label: 'Completed',
      tone: 'upcoming',
    };
  }

  const today = new Date(referenceDate);
  today.setHours(0, 0, 0, 0);

  const due = new Date(`${dueDateIso}T00:00:00`);
  due.setHours(0, 0, 0, 0);

  const diffDays = Math.round((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      isOverdue: true,
      isDueToday: false,
      label: overdueDays === 1 ? '1 day overdue' : `${overdueDays} days overdue`,
      tone: 'overdue',
    };
  }

  if (diffDays === 0) {
    return {
      isOverdue: false,
      isDueToday: true,
      label: 'Due today',
      tone: 'today',
    };
  }

  if (diffDays <= 3) {
    return {
      isOverdue: false,
      isDueToday: false,
      label: diffDays === 1 ? 'Due tomorrow' : `Due in ${diffDays} days`,
      tone: 'soon',
    };
  }

  return {
    isOverdue: false,
    isDueToday: false,
    label: `In ${diffDays} days`,
    tone: 'upcoming',
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return 'SA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
