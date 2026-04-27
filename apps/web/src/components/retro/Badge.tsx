interface Props {
  id: string;
}

const LABELS: Record<string, string> = {
  founder: '★ FOUNDER',
  early: 'EARLY-BIRD',
  artist: 'ARTIST',
  hostess: 'HOSTESS',
  blink: 'BLINK',
};

export function Badge({ id }: Props) {
  return <span className="bc-badge" title={id}>{LABELS[id] ?? id.toUpperCase()}</span>;
}
