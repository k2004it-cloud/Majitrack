export type PlatformFooterProps = {
  variant?: 'public'|'auth'|'staff';
};

export default function PlatformFooter({ variant = 'staff' }: PlatformFooterProps) {
  return (
    <footer className={`platform-footer platform-footer-${variant}`}>
      <span>MajiTrack</span>
      <small>NextMind Technologies</small>
    </footer>
  );
}
