interface NotificationBadgeProps {
  count: number;
  tone?: 'unread' | 'unresolved';
  label?: string;
}

/**
 * Compact numeric pill badge for authorized admin notifications.
 * Capped at 99+ and renders nothing when count is zero or negative.
 */
export default function NotificationBadge({
  count,
  tone = 'unread',
  label,
}: NotificationBadgeProps) {
  if (!Number.isFinite(count) || count <= 0) return null;
  const display = count > 99 ? '99+' : String(Math.floor(count));
  const colorClasses =
    tone === 'unread'
      ? 'bg-red-600 text-white'
      : 'bg-[#0F5E4D]/15 text-[#0F5E4D]';

  return (
    <span
      aria-label={label ?? `${count} ${tone}`}
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums ${colorClasses}`}
    >
      {display}
    </span>
  );
}
