import { getTheme } from '../data/appearance.js';
import './AppearanceSettings.css';

export default function AppearanceSettings({ activeTheme }) {
  const currentTheme = getTheme(activeTheme);

  return (
    <section className="appearance-panel" aria-labelledby="appearance-heading">
      <div className="appearance-panel-heading">
        <div className="appearance-heading-copy">
          <span className="appearance-eyebrow">PAYCHASE WORKSPACE DESIGN</span>
          <h3 id="appearance-heading">Appearance</h3>
          <p>Your entire workspace follows one unified visual identity.</p>
        </div>

        <div className="appearance-active" aria-live="polite">
          <span className="appearance-active-dot" aria-hidden="true" />
          <span>ACTIVE WORKSPACE THEME</span>
          <strong>{currentTheme.name}</strong>
        </div>
      </div>

      <div className="electric-storm-showcase">
        <div className="electric-storm-preview">
          <div className="electric-storm-preview-top">
            <div className="electric-storm-orb" aria-hidden="true">
              <span />
            </div>

            <div className="electric-storm-brand">
              <strong>PayChase</strong>
              <span>Premium workspace experience</span>
            </div>

            <span className="electric-storm-status">
              <span />
              ACTIVE
            </span>
          </div>

          <div className="electric-storm-preview-content">
            <span className="electric-storm-preview-label">YOUR WORKSPACE</span>
            <h4>Business management, refined.</h4>
            <p>A unified experience across every part of your business.</p>

            <div className="electric-storm-preview-cards" aria-hidden="true">
              <div className="electric-storm-preview-card">
                <span className="preview-card-icon">◈</span>
                <span>Workspace</span>
                <strong>Midnight charcoal</strong>
              </div>

              <div className="electric-storm-preview-card">
                <span className="preview-card-icon">✦</span>
                <span>Primary accent</span>
                <strong>Champagne gold</strong>
              </div>

              <div className="electric-storm-preview-card">
                <span className="preview-card-icon">◇</span>
                <span>Surface style</span>
                <strong>Glass finish</strong>
              </div>
            </div>
          </div>

          <div className="electric-storm-preview-footer">
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>

        <div className="electric-storm-description">
          <span className="appearance-description-tag">THE PAYCHASE DESIGN SYSTEM</span>
          <h4>One identity. Every section.</h4>
          <p>
            A sophisticated dark workspace with layered glass surfaces,
            champagne-gold lighting, subtle depth and carefully balanced contrast.
          </p>

          <div className="appearance-feature-list">
            <div>
              <span className="appearance-feature-check">✓</span>
              <span>Consistent champagne-gold styling</span>
            </div>
            <div>
              <span className="appearance-feature-check">✓</span>
              <span>Premium glass-style surfaces</span>
            </div>
            <div>
              <span className="appearance-feature-check">✓</span>
              <span>Unified across all app sections</span>
            </div>
          </div>

          <p className="appearance-demo-disclaimer">
            Your theme changes only the visual presentation of PayChase.
            Your account data and business settings remain unchanged.
          </p>
        </div>
      </div>
    </section>
  );
}

