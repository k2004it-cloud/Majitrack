export type PlatformFooterProps = {
  variant?: 'public'|'auth'|'staff';
};

export default function PlatformFooter({ variant = 'staff' }: PlatformFooterProps) {
  return (
    <footer className={`platform-footer platform-footer-${variant}`}>
      <small>© 2026 NextMind Technologies. All rights reserved.</small>
    </footer>
  );
}
