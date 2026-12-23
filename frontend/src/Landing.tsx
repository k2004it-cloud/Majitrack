import React from 'react';
import PlatformFooter from './components/PlatformFooter';
import { Activity, Bell, Building2, Droplet, CircleHelp, MapPin } from 'lucide-react';

export default function Landing({ staffSignIn, reportIssue, customerPortal }: {
  staffSignIn: () => void;
  reportIssue: () => void;
  customerPortal: () => void;
}) {
  return (
    <div className="public-app">
      <header className="public-app-header">
        <button className="public-app-brand" onClick={() => window.scrollTo({ top: 0 })}><img src="/majitrack-logo.webp" alt="MajiTrack" /></button>
        <nav className="public-customer-nav" aria-label="Customer services">
          <button className="active">Customer portal</button>
          <button onClick={reportIssue}>Report an issue</button>
          <button onClick={customerPortal}>Track a report</button>
          <button onClick={customerPortal}>Notifications</button>
        </nav>
      </header>

      <main className="public-app-main">
        <section className="public-app-heading">
          <div>
            <p className="eyebrow">CUSTOMER PORTAL</p>
            <h1>Water service assistance</h1>
            <p>Report issues, review reports and follow updates from MajiTrack.</p>
          </div>
          <button className="primary" onClick={reportIssue}>Submit a report</button>
        </section>

        <section className="public-app-grid">
          <article className="public-app-panel public-app-feature">
            <span className="public-app-icon"><CircleHelp /></span>
            <h2>Report a water problem</h2>
            <p>Report a leak, pipe burst, interruption, low pressure or sewer problem.</p>
            <button className="text-button" onClick={reportIssue}>Report an issue</button>
          </article>
          <article className="public-app-panel public-app-feature">
            <span className="public-app-icon"><Activity /></span>
            <h2>Track an incident</h2>
            <p>Check status, assigned team and incident updates using your report reference.</p>
            <button className="text-button" onClick={customerPortal}>Track report</button>
          </article>
          <article className="public-app-panel public-app-feature">
            <span className="public-app-icon"><MapPin /></span>
            <h2>Include the location</h2>
            <p>Add an estate or landmark and optional latitude and longitude coordinates.</p>
            <button className="text-button" onClick={reportIssue}>Add a report</button>
          </article>
          <article className="public-app-panel public-app-feature">
            <span className="public-app-icon"><Bell /></span>
            <h2>Track the response</h2>
            <p>Receive updates when incident status or assigned response changes.</p>
            <button className="text-button" onClick={customerPortal}>View updates</button>
          </article>
        </section>

        <section className="public-app-help">
          <div>
            <p className="eyebrow">CUSTOMER SERVICE</p>
            <h2>Manage your water service requests</h2>
            <p>You can submit reports, track progress and view notifications from this customer area.</p>
          </div>
          <button className="primary" onClick={reportIssue}>Submit a report</button>
        </section>
      </main>

      <footer className="public-app-footer">
        <span>MajiTrack Customer Service</span>
        <button onClick={staffSignIn}>Staff sign in</button>
      </footer>
      <PlatformFooter variant="public" />
    </div>
  );
}
