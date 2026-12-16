const policies = [
  { href: '/legal/terms.html', label: 'Terms and Conditions' },
  { href: '/legal/privacy.html', label: 'Privacy Policy' },
  { href: '/legal/refunds.html', label: 'Refund and Cancellation Policy' },
]

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <span className="site-footer-brand">PayChase</span>
      <a href="mailto:paychase.support@gmail.com" aria-label="Email PayChase support">
        paychase.support@gmail.com
      </a>
      <nav aria-label="Legal policies">
        {policies.map(policy => (
          <a key={policy.href} href={policy.href}>
            {policy.label}
          </a>
        ))}
      </nav>
    </footer>
  )
}

