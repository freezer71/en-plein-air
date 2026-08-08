/** État vide d'une liste : un message centré, éventuellement une action. */
export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-contour px-6 py-12 text-center">
      <p className="text-sm text-ink-soft">{message}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
