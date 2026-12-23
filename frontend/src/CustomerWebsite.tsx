import React, { useEffect, useState } from 'react';
import { Bell, Building2, CircleHelp, Droplet, FileText, Phone, Wrench } from 'lucide-react';
import PlatformFooter from './components/PlatformFooter';

type Section = 'Home'|'About'|'Water services'|'Announcements'|'Maintenance'|'Customer services'|'FAQs'|'Contact';
type PublicUpdate = { id:number; type:'announcement'|'maintenance'; title:string; message:string; serviceArea:string; startsAt?:string; endsAt?:string; publishedAt:string };

export default function CustomerWebsite({ reportIssue, trackIssue }: {
  reportIssue: () => void;
  trackIssue: () => void;
}) {
  const [section,setSection]=useState<Section>('Home');
  const [publicUpdates,setPublicUpdates]=useState<PublicUpdate[]>([]);
  useEffect(()=>{
    void fetch(`${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/public/updates`)
      .then(response=>response.ok?response.json():[])
      .then((updates:PublicUpdate[])=>setPublicUpdates(updates))
      .catch(()=>setPublicUpdates([]));
  },[]);
  const go=(next:Section)=>{setSection(next);window.scrollTo({top:0,behavior:'smooth'})};

  const cards=[
    ['Report a water issue','Leak, pipe burst, low pressure or interruption.',reportIssue,FileText],
    ['Track a complaint','View status and updates for your own incident reports.',trackIssue,Bell],
    ['Water service information','Distribution, supply guidance and service notices.',()=>go('Water services'),Droplet],
    ['Planned maintenance','View approved maintenance and affected service areas.',()=>go('Maintenance'),Wrench],
  ] as const;

  return <div className="customer-site">
    <header className="customer-site-header">
      <button className="customer-brand" onClick={()=>go('Home')}><img src="/majitrack-logo-tight.webp" alt="MajiTrack" /></button>
      <nav aria-label="Public website navigation">
        {(['Home','About','Water services','Announcements','Maintenance','Customer services','FAQs','Contact'] as Section[]).map(item=><button className={section===item?'active':''} key={item} onClick={()=>go(item)}>{item}</button>)}
      </nav>
    </header>

    <main>
      {section==='Home'&&<>
        <section className="customer-hero">
          <div>
            <p className="eyebrow">NAIROBI WATER SERVICES</p>
            <h1>Reliable information. Faster water service response.</h1>
            <p>Report water issues, follow your requests and receive service updates from MajiTrack.</p>
            <div className="hero-actions"><button className="primary" onClick={reportIssue}>Report an issue</button><button className="customer-outline" onClick={trackIssue}>Track your report</button></div>
          </div>
          <div className="customer-hero-art" aria-label="MajiTrack customer services"><img src="/majitrack-emblem.png" alt="" /><b>Customer service</b><small>Report. Track. Resolve.</small></div>
        </section>
        <section className="customer-section"><div className="customer-section-heading"><div><p className="eyebrow">CUSTOMER SERVICES</p><h2>What would you like to do?</h2></div></div><div className="customer-card-grid">{cards.map(([title,body,action,Icon])=><article className="customer-card" key={title}><span><Icon/></span><h3>{title}</h3><p>{body}</p><button className="text-button" onClick={action}>Open service</button></article>)}</div></section>
      </>}

      {section==='About'&&<section className="customer-content"><p className="eyebrow">ABOUT MAJITRACK</p><h1>Connected water service operations</h1><p>MajiTrack helps customers submit service incidents and enables authorised teams to coordinate investigation, field response and resolution.</p><div className="customer-info-grid"><article><Building2/><h2>Customer access</h2><p>Public browsing and transparent service information, with account access for personal reports.</p></article><article><Wrench/><h2>Operational response</h2><p>Role-based staff tools for verification, team assignment, inspections and repairs.</p></article></div></section>}
      {section==='Water services'&&<section className="customer-content"><p className="eyebrow">WATER SERVICES</p><h1>Service information</h1><div className="customer-info-grid"><article><Droplet/><h2>Water supply</h2><p>Check and report supply interruptions, low pressure and service restoration.</p></article><article><Wrench/><h2>Network incidents</h2><p>Report leaks, pipe bursts and distribution network faults.</p></article><article><CircleHelp/><h2>Customer support</h2><p>Use the customer report channel for help and service follow-up.</p></article></div></section>}
      {section==='Announcements'&&<section className="customer-content"><p className="eyebrow">SERVICE ANNOUNCEMENTS</p><h1>Current announcements</h1>{publicUpdates.filter(update=>update.type==='announcement').map(update=><article className="customer-notice" key={update.id}><b>{update.title}</b><p>{update.message}</p>{update.serviceArea&&<small>Service area: {update.serviceArea}</small>}<time>{new Date(update.publishedAt).toLocaleString()}</time></article>)}{publicUpdates.filter(update=>update.type==='announcement').length===0&&<article className="customer-notice"><b>No current announcements</b><p>There are no published service announcements at this time.</p></article>}</section>}
      {section==='Maintenance'&&<section className="customer-content"><p className="eyebrow">PLANNED MAINTENANCE</p><h1>Maintenance notices</h1>{publicUpdates.filter(update=>update.type==='maintenance').map(update=><article className="customer-notice" key={update.id}><b>{update.title}</b><p>{update.message}</p>{update.serviceArea&&<small>Service area: {update.serviceArea}</small>}{update.startsAt&&<small>Starts: {new Date(update.startsAt).toLocaleString()}</small>}{update.endsAt&&<small>Ends: {new Date(update.endsAt).toLocaleString()}</small>}</article>)}{publicUpdates.filter(update=>update.type==='maintenance').length===0&&<article className="customer-notice"><b>No planned maintenance</b><p>There are no published maintenance notices at this time.</p></article>}</section>}
      {section==='Customer services'&&<section className="customer-content"><p className="eyebrow">CUSTOMER SERVICES</p><h1>Available services</h1><div className="customer-card-grid"><article className="customer-card"><FileText/><h3>Incident reporting</h3><p>Submit and manage water service complaints.</p><button className="text-button" onClick={reportIssue}>Report issue</button></article><article className="customer-card"><Bell/><h3>Incident tracking</h3><p>View progress and service updates.</p><button className="text-button" onClick={trackIssue}>Track report</button></article></div></section>}
      {section==='FAQs'&&<section className="customer-content"><p className="eyebrow">FREQUENTLY ASKED QUESTIONS</p><h1>Customer FAQs</h1><details open><summary>Do I need an account to explore MajiTrack?</summary><p>No. Public information remains available without registration. Sign in is required for personal reports and account activity.</p></details><details><summary>How do I report an issue?</summary><p>Select Report an issue, sign in or create a customer account, then complete the incident form.</p></details><details><summary>How can I track a report?</summary><p>Sign in and open Track report, or use the incident reference in your customer portal.</p></details></section>}
      {section==='Contact'&&<section className="customer-content"><p className="eyebrow">CONTACT AND SUPPORT</p><h1>Contact MajiTrack</h1><div className="customer-info-grid"><article><Phone/><h2>Customer support</h2><p>Use the incident reporting channel for the fastest operational response.</p></article><article><CircleHelp/><h2>Service questions</h2><p>Browse water service information and maintenance notices before reporting.</p></article></div></section>}
    </main>

    <footer className="customer-site-footer"><div><b>MajiTrack</b><p>Customer water service platform</p></div><nav><button onClick={()=>go('About')}>About</button><button onClick={()=>go('FAQs')}>FAQs</button><button onClick={()=>go('Contact')}>Contact</button></nav></footer>
    <PlatformFooter variant="public" />
  </div>;
}
