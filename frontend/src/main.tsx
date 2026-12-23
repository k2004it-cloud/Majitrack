import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Activity, BarChart3, Bell, BriefcaseBusiness, Building2, ChevronLeft, CircleHelp, ClipboardList, Droplet, FileBarChart2, Gauge, LayoutDashboard, LogOut, Map, Settings2, Users, Wrench } from 'lucide-react';
import CustomerWebsite from './CustomerWebsite';
import Auth, { AccountUser } from './Auth';
import Settings from './Settings';
import { apiRequest } from './api';
import { isStaffPath, pageFromPath, rolePages, route, staffPageFromPath, staffRoute, type Page, type Role } from './routes';
import { clearPendingMutation, getPendingMutations } from './pwa/offlineQueue';
import PlatformFooter from './components/PlatformFooter';
import './styles.css';

type Incident = { id: string; type: string; location: string; details?: string; contact?: string; status: 'Open' | 'In progress' | 'Resolved'; priority: 'High' | 'Medium' | 'Low'; submitted: string; assignedTeam?: string; latitude?:number; longitude?:number };
type ActivityItem = { action: string; createdAt: string };
type WorkOrder = { id:string; incidentId?:string; title:string; description:string; assignedTo?:number; assignee?:string; status:'Open'|'In progress'|'Resolved'|'Cancelled'; priority:'High'|'Medium'|'Low'; dueAt?:string; createdAt:string; updatedAt:string };
type TelemetryReading = { id:number; siteName:string; sensorId:string; metric:string; value:number; unit:string; status:'Normal'|'Warning'|'Critical'; recordedAt:string };
type NotificationItem = { id:number; title:string; message:string; incidentId?:string; readAt?:string; createdAt:string };
type ReportSummary = { total:number; open:number; inProgress:number; resolved:number; highPriority:number; withCoordinates:number };
const roleNames: Record<Role, string> = { super_administrator: 'Super administrator', administrator: 'Administrator', executive: 'Executive management', regional_manager: 'Regional manager', technical_officer: 'Technical officer', field_technician: 'Field technician', customer_service: 'Customer service', customer: 'Customer' };
const iconFor: Record<string, React.ReactNode> = { Dashboard:<LayoutDashboard/>, 'Executive View':<BarChart3/>, 'Water Monitoring':<Droplet/>, 'GIS Map':<Map/>, Incidents:<Activity/>, 'Work Orders':<ClipboardList/>, 'Field Operations':<Wrench/>, Customers:<Users/>, Reports:<FileBarChart2/>, Analytics:<Gauge/>, Notifications:<Bell/>, Settings:<Settings2/>, 'Customer Portal':<Building2/>, 'Report an Issue':<CircleHelp/>, 'Field Officer':<BriefcaseBusiness/> };

function App() {
  const [page,setPage]=useState<Page>(pageFromPath);
  const [role,setRole]=useState<Role>('administrator');
  const [authUser,setAuthUser]=useState<AccountUser|null>(null);
  const [authChecked,setAuthChecked]=useState(false);
  const [incidents,setIncidents]=useState<Incident[]>([]);
  const [apiState,setApiState]=useState<'loading'|'connected'|'offline'>('loading');
  const [collapsed,setCollapsed]=useState(false);
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('All statuses');
  const [sort,setSort]=useState('Newest first');
  const [tablePage,setTablePage]=useState(1);
  const [issueType,setIssueType]=useState('');
  const [step,setStep]=useState(1);
  const [report,setReport]=useState({location:'',details:'',contact:'',latitude:'',longitude:''});
  const [message,setMessage]=useState('');
  const [trackRef,setTrackRef]=useState('');
  const [tracked,setTracked]=useState<Incident|null>(null);
  const [historyFor,setHistoryFor]=useState('');
  const [activityItems,setActivityItems]=useState<ActivityItem[]>([]);
  const [notificationSearch,setNotificationSearch]=useState('');
  const [priorityFilter,setPriorityFilter]=useState('All priorities');
  const [readNotices,setReadNotices]=useState<string[]>([]);
  const [workOrders,setWorkOrders]=useState<WorkOrder[]>([]);
  const [telemetry,setTelemetry]=useState<TelemetryReading[]>([]);
  const [notifications,setNotifications]=useState<NotificationItem[]>([]);
  const [reportSummary,setReportSummary]=useState<ReportSummary|null>(null);
  const [mapSearch,setMapSearch]=useState('');
  const [customerAfterLogin,setCustomerAfterLogin]=useState<Page|null>(null);
  const [pendingSyncCount,setPendingSyncCount]=useState(0);
  const [temporaryPassword,setTemporaryPassword]=useState('');
  const [replacementPassword,setReplacementPassword]=useState('');
  const [passwordChangeError,setPasswordChangeError]=useState('');

  useEffect(()=>{
    if(!isStaffPath(location.pathname)||!('serviceWorker' in navigator))return;
    void navigator.serviceWorker.register('/service-worker.js');
  },[]);
  useEffect(()=>{
    if(!isStaffPath(location.pathname))return;
    const sync=async()=>{
      if(!navigator.onLine)return;
      for(const item of getPendingMutations()){
        try{
          const response=await fetch(`${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}${item.url}`,{method:item.method,credentials:'include',headers:{'Content-Type':'application/json'},body:item.body});
          if(response.ok)clearPendingMutation(item.id);
        }catch{break;}
      }
      setPendingSyncCount(getPendingMutations().length);
    };
    setPendingSyncCount(getPendingMutations().length);
    void sync();
    window.addEventListener('online',sync);
    return()=>window.removeEventListener('online',sync);
  },[authUser?.id]);

  const api = async (path:string,init:RequestInit={}) => fetch(`${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}${path}`,{...init,credentials:'include',headers:{'Content-Type':'application/json',...init.headers}});
  const refresh = async () => {
    setApiState('loading');
    try {
      const [incidentResponse, workOrderResponse, telemetryResponse, notificationResponse, reportResponse]=await Promise.all([api('/api/incidents'),api('/api/work-orders'),api('/api/telemetry'),api('/api/notifications'),api('/api/reports/summary')]);
      if(!incidentResponse.ok||!workOrderResponse.ok||!telemetryResponse.ok||!notificationResponse.ok||!reportResponse.ok) throw new Error();
      setIncidents(await incidentResponse.json() as Incident[]);
      setWorkOrders(await workOrderResponse.json() as WorkOrder[]);
      setTelemetry(await telemetryResponse.json() as TelemetryReading[]);
      setNotifications(await notificationResponse.json() as NotificationItem[]);
      setReportSummary(await reportResponse.json() as ReportSummary);
      setApiState('connected');
    } catch { setApiState('offline'); }
  };
  useEffect(()=>{let alive=true;void fetch(`${import.meta.env.VITE_API_URL ?? 'http://localhost:3000'}/api/auth/me`,{credentials:'include'}).then(async response=>{
    if(!alive)return;
    if(response.ok){
      const body=await response.json() as {user:AccountUser};
      setAuthUser(body.user);
      setRole(body.user.role);
      if(isStaffPath(location.pathname)&&body.user.mustChangePassword){
        history.replaceState({},'', '/staff/change-password');
        setAuthChecked(true);
        return;
      }
      if(isStaffPath(location.pathname)&&body.user.role==='customer'){
        history.replaceState({},'', '/staff/login');
        setPage('Login');
        setAuthChecked(true);
        return;
      }
      const requested=isStaffPath(location.pathname)?staffPageFromPath():pageFromPath();
      const allowed=rolePages[body.user.role].includes(requested);
      if(page==='Login'||page==='Register'||!allowed){
        const target=rolePages[body.user.role][0];
        history.replaceState({},'',route(target));
        setPage(target);
      }
    }else if(isStaffPath(location.pathname)){
      history.replaceState({},'', '/staff/login');
      setPage('Login');
    }else if(location.pathname==='/'||location.pathname.startsWith('/customer')&&!location.pathname.startsWith('/customer/login')&&!location.pathname.startsWith('/customer/register')){
      if(location.pathname.startsWith('/customer/report')||location.pathname.startsWith('/customer/portal')){
        history.replaceState({},'', '/customer/login');
        setPage('Login');
      }
    }else if(page!=='Landing'&&page!=='Login'&&page!=='Register'){
      history.replaceState({},'',route('Login'));setPage('Login');
    }
    setAuthChecked(true);
  }).catch(()=>{
    if(!alive)return;
    if(isStaffPath(location.pathname)){history.replaceState({},'', '/staff/login');setPage('Login')}
    else if(location.pathname.startsWith('/customer/report')||location.pathname.startsWith('/customer/portal')){history.replaceState({},'', '/customer/login');setPage('Login')}
    else if(page!=='Landing'&&page!=='Register'){history.replaceState({},'',route('Login'));setPage('Login')}
    setAuthChecked(true);
  });return()=>{alive=false}},[]);
  useEffect(()=>{
    const pop=()=>{
      if(!authUser){setPage(pageFromPath());return;}
      const requested=isStaffPath(location.pathname)?staffPageFromPath():pageFromPath();
      if(rolePages[authUser.role].includes(requested)){setPage(requested);}
      else{const target=rolePages[authUser.role][0];history.replaceState({},'',route(target));setPage(target);}
    };
    window.addEventListener('popstate',pop);
    if(authUser)void refresh();
    return()=>window.removeEventListener('popstate',pop);
  },[role,authUser?.id]);
  useEffect(()=>{
    if(!historyFor)return;
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setHistoryFor('')};
    window.addEventListener('keydown',closeOnEscape);
    return()=>window.removeEventListener('keydown',closeOnEscape);
  },[historyFor]);
  const go=(next:Page)=>{
    if(authUser && next!=='Landing'&&!rolePages[authUser.role].includes(next)){
      next=rolePages[authUser.role][0];
    }
    const target=isStaffPath(location.pathname)?staffRoute(next):route(next);
    history.pushState({},'',target);setPage(next);setMessage('');window.scrollTo(0,0);
  };
  const onAuthenticated=(user:AccountUser)=>{
    setAuthUser(user);
    setRole(user.role);
    if(isStaffPath(location.pathname)){
      if(user.role==='customer'){
        setAuthUser(null);
        history.replaceState({},'', '/staff/login');
        setMessage('Staff accounts only.');
        return;
      }
      if(user.mustChangePassword){
        history.replaceState({},'', '/staff/change-password');
        setPage('Dashboard');
        return;
      }
      const staffTarget=staffRoute(rolePages[user.role][0]);
      history.replaceState({},'',staffTarget);
      setPage(rolePages[user.role][0]);
      return;
    }
    const next=user.role==='customer'&&customerAfterLogin?customerAfterLogin:rolePages[user.role][0];
    setCustomerAfterLogin(null);
    const target=user.role==='customer'
      ? next==='Report an Issue'?'/customer/report':next==='Customer Portal'?'/customer/portal':route(next)
      : route(next);
    history.replaceState({},'',target);
    setPage(next);
  };
  const signOut=async()=>{try{await api('/api/auth/logout',{method:'POST'})}finally{setAuthUser(null);setIncidents([]);const staff=isStaffPath(location.pathname);history.replaceState({},'',staff?'/staff/login':'/customer/login');setPage('Login')}};
  const changeTemporaryPassword=async(event:FormEvent)=>{
    event.preventDefault();
    setPasswordChangeError('');
    try{
      const response=await api('/api/account/password',{method:'PUT',body:JSON.stringify({currentPassword:temporaryPassword,newPassword:replacementPassword})});
      const body=await response.json() as {status?:string;error?:string;user?:AccountUser};
      if(!response.ok||!body.user)throw new Error(body.error??'Could not change password');
      setAuthUser(body.user);
      setTemporaryPassword('');
      setReplacementPassword('');
      const staffTarget=staffRoute(rolePages[body.user.role][0]);
      history.replaceState({},'',staffTarget);
      setPage(rolePages[body.user.role][0]);
    }catch(error){setPasswordChangeError(error instanceof Error?error.message:'Could not change password')}
  };
  const update=async(id:string,patch:Partial<Incident>)=>{try{const response=await api(`/api/incidents/${encodeURIComponent(id)}`,{method:'PATCH',body:JSON.stringify(patch)});const body=await response.json() as Incident|{error:string};if(!response.ok||!('id'in body))throw new Error('error'in body?body.error:'Update failed');setIncidents(rows=>rows.map(row=>row.id===id?body:row))}catch(error){setMessage(error instanceof Error?error.message:'Could not save update')}};
  const openHistory=async(id:string)=>{try{const response=await api(`/api/incidents/${encodeURIComponent(id)}/activity`);if(!response.ok)throw new Error('Could not load incident history');setActivityItems(await response.json() as ActivityItem[]);setHistoryFor(id)}catch(error){setMessage(error instanceof Error?error.message:'Could not load incident history')}};
  const createReport=async(event:FormEvent)=>{event.preventDefault();if(step<3){setStep(step+1);return}try{const payload={type:issueType,...report,latitude:report.latitude?Number(report.latitude):undefined,longitude:report.longitude?Number(report.longitude):undefined};const response=await api('/api/incidents',{method:'POST',body:JSON.stringify(payload)});const body=await response.json() as Incident|{error:string};if(!response.ok||!('id'in body))throw new Error('error'in body?body.error:'Report failed');setMessage(`Report ${body.id} was submitted.`);setIncidents(rows=>[body,...rows]);setIssueType('');setReport({location:'',details:'',contact:'',latitude:'',longitude:''});setStep(1)}catch(error){setMessage(error instanceof Error?error.message:'Could not submit report')}};
  const filtered=useMemo(()=>{const rows=incidents.filter(i=>(statusFilter==='All statuses'||i.status===statusFilter)&&`${i.id} ${i.type} ${i.location}`.toLowerCase().includes(search.toLowerCase()));return rows.sort((a,b)=>sort==='Location'?a.location.localeCompare(b.location):sort==='Priority'?['High','Medium','Low'].indexOf(a.priority)-['High','Medium','Low'].indexOf(b.priority):b.submitted.localeCompare(a.submitted))},[incidents,statusFilter,search,sort]);
  const pageSize=8,pageCount=Math.max(1,Math.ceil(filtered.length/pageSize)),pageRows=filtered.slice((tablePage-1)*pageSize,tablePage*pageSize);
  useEffect(()=>{if(tablePage>pageCount)setTablePage(pageCount)},[pageCount,tablePage]);
  if(!authChecked)return <><div className="auth-loading">Connecting to your MajiTrack account…</div><PlatformFooter variant="auth" /></>;
  if(location.pathname==='/'||page==='Landing'||(location.pathname.startsWith('/customer')&&!location.pathname.startsWith('/customer/login')&&!location.pathname.startsWith('/customer/register')))return <CustomerWebsite
    reportIssue={()=>{if(authUser?.role==='customer'){go('Report an Issue')}else{setCustomerAfterLogin('Report an Issue');history.pushState({},'', '/customer/login');setPage('Login')}}}
    trackIssue={()=>{if(authUser?.role==='customer'){go('Customer Portal')}else{setCustomerAfterLogin('Customer Portal');history.pushState({},'', '/customer/login');setPage('Login')}}}
  />;
  if(!authUser){
    if(location.pathname.startsWith('/staff')){
      return <Auth mode="Login" audience="staff" onSuccess={onAuthenticated} onMode={()=>{}} onLanding={()=>go('Landing')}/>;
    }
    return <Auth mode={page==='Register'?'Register':'Login'} onSuccess={onAuthenticated} onMode={(mode)=>{history.pushState({},'',mode==='Register'?'/customer/register':'/customer/login');setPage(mode)}} onLanding={()=>go('Landing')}/>;
  }
  if(authUser.mustChangePassword&&isStaffPath(location.pathname)){
    return <><main className="auth-page"><section className="auth-card"><p className="eyebrow">FIRST-TIME SECURITY SETUP</p><h1>Change your temporary password</h1><p className="auth-intro">Before accessing the staff application, enter the temporary password provided by your administrator and choose a new strong password.</p><form className="auth-form" onSubmit={changeTemporaryPassword}><label>Temporary password<input type="password" required autoComplete="current-password" value={temporaryPassword} onChange={e=>setTemporaryPassword(e.target.value)}/></label><label>New password<input type="password" required minLength={12} autoComplete="new-password" value={replacementPassword} onChange={e=>setReplacementPassword(e.target.value)}/><small>Use at least 12 characters with upper and lower case letters and a number.</small></label>{passwordChangeError&&<p className="auth-error" role="alert">{passwordChangeError}</p>}<button className="primary auth-submit">Change password and continue</button></form></section></main><PlatformFooter variant="staff" /></>;
  }
  const title=page==='Dashboard'?`${roleNames[role]} overview`:page;
  const resolved=incidents.filter(i=>i.status==='Resolved').length,active=incidents.filter(i=>i.status==='In progress').length,open=incidents.filter(i=>i.status==='Open').length,high=incidents.filter(i=>i.priority==='High').length;

  return <div className={`app-shell ${collapsed?'sidebar-collapsed':''}`}>
    <header className="hero"><button className="brandmark" onClick={()=>go('Dashboard')} aria-label="MajiTrack home"><img src="/majitrack-emblem.png" alt="MajiTrack" /></button><div className="brand"><img className="staff-wordmark" src="/majitrack-logo.webp" alt="MajiTrack" /></div><button className="collapse-toggle" onClick={()=>setCollapsed(v=>!v)} aria-label={collapsed?'Expand navigation':'Collapse navigation'}><ChevronLeft/></button></header>
    <nav className="nav" aria-label="Workspace navigation">{rolePages[role].map(item=><button key={item} title={collapsed?item:undefined} className={page===item?'active':''} onClick={()=>go(item)}><span className="nav-icon">{iconFor[item]}</span><span className="nav-label">{item}</span></button>)}</nav>
    <main className="content"><div className="breadcrumbs"><button onClick={()=>go(rolePages[role][0])}>Workspace</button><span>/</span><span>{page}</span><span className={`api-indicator ${apiState}`}><i/>{apiState==='connected'?'API connected':apiState==='loading'?'Connecting':'API offline'}</span></div><div className="page-heading"><div><p className="eyebrow">NAIROBI WATER OPERATIONS</p><h1>{title}</h1><p>{role==='executive'?'Consolidated view of incident volume and service response.':role==='regional_manager'?'Regional workload, team assignment and incident progress.':role==='technical_officer'?'Technical incidents and monitoring tools for investigation.':role==='field_technician'?'Assigned work and field progress updates.':role==='customer_service'?'Customer reports and service follow-up.':'Monitor. Manage. Serve. Water services across Nairobi County.'}</p></div><div className="page-heading-actions account-actions"><div><b>{authUser.name}</b><small>{roleNames[role]}</small></div><button className="sign-out" onClick={()=>void signOut()}><LogOut size={15}/> Sign out</button></div></div>
      {pendingSyncCount>0&&<div className="success-banner" role="status">{pendingSyncCount} field update{pendingSyncCount===1?'':'s'} pending synchronisation.</div>}
      {message&&<div className="success-banner" role="status">{message}<button onClick={()=>setMessage('')} aria-label="Dismiss">Close</button></div>}

      {page==='Dashboard'&&<><section className="role-dashboard-brief"><div><span className="eyebrow">{roleNames[role]} workspace</span><h2>{role==='executive'?'Service performance at a glance':role==='regional_manager'?'Regional response overview':role==='technical_officer'?'Technical monitoring overview':role==='customer_service'?'Customer response overview':role==='customer'?'Your service requests':'Operations overview'}</h2><p>{role==='executive'?'Review incident volume and resolution from current records.':role==='regional_manager'?'Prioritise reports, assign response teams and review active workload.':role==='technical_officer'?'Review active incidents and open GIS monitoring for investigation.':role==='customer_service'?'Review customer reports and follow service response progress.':'Track reported incidents and coordinate service response.'}</p></div><div className="role-dashboard-stats"><span><b>{open}</b> open</span><span><b>{active}</b> in progress</span><span><b>{high}</b> high priority</span></div></section><Kpis incidents={incidents}/><section className="dashboard-grid"><article className="panel chart"><h2>Incident workload</h2><div className="workload-bars">{[['Open',open],['In progress',active],['Resolved',resolved]].map(([label,value])=><div key={label}><span>{label}</span><b>{value}</b><i style={{width:`${incidents.length?Number(value)/incidents.length*100:0}%`}}/></div>)}</div></article><article className="panel chart"><h2>Priority queue</h2><div className="priority-summary"><span className="pill high">{high} high</span><span className="pill medium">{incidents.filter(i=>i.priority==='Medium').length} medium</span><span className="pill low">{incidents.filter(i=>i.priority==='Low').length} low</span></div><p className="muted">Counts are calculated from incident records.</p><button className="text-button" onClick={()=>go('Incidents')}>Review incident queue</button></article></section><section className="panel table-panel recent"><div className="table-toolbar"><div><h2>Recent incidents</h2><p>Latest records from this workspace</p></div><button className="text-button" onClick={()=>go('Incidents')}>View incident queue</button></div><IncidentTable incidents={incidents.slice(0,5)} onHistory={openHistory}/></section></>}

      {(page==='Executive View'||page==='Analytics')&&<><Kpis incidents={incidents}/><section className="dashboard-grid"><article className="panel chart"><h2>{page==='Executive View'?'Service performance':'Incident volume by status'}</h2><div className="workload-bars">{[['Open',open],['In progress',active],['Resolved',resolved]].map(([label,value])=><div key={label}><span>{label}</span><b>{value}</b><i style={{width:`${incidents.length?Number(value)/incidents.length*100:0}%`}}/></div>)}</div><p className="muted">Derived from saved incident records. No operational targets are configured.</p></article><article className="panel chart"><h2>Incident priority mix</h2>{[['High',high],['Medium',incidents.filter(i=>i.priority==='Medium').length],['Low',incidents.filter(i=>i.priority==='Low').length]].map(([label,value])=><div className="issue-row" key={label}><span>{label}</span><b>{value}</b><div><i style={{width:`${incidents.length?Number(value)/incidents.length*100:0}%`}}/></div></div>)}</article></section><section className="panel table-panel"><h2>Recent operational records</h2><IncidentTable incidents={incidents.slice(0,5)} onHistory={openHistory}/></section></>}

      {page==='Incidents'&&<section className="panel table-panel"><div className="table-toolbar"><div><h2>Incident queue</h2><p>{filtered.length} matching records. Assign a response team, update status or inspect history.</p></div><button className="primary" onClick={()=>go('Report an Issue')}>New incident</button></div><div className="filters"><input aria-label="Search incidents" placeholder="Search reference, issue or location" value={search} onChange={e=>{setSearch(e.target.value);setTablePage(1)}}/><select aria-label="Filter by status" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setTablePage(1)}}><option>All statuses</option><option>Open</option><option>In progress</option><option>Resolved</option></select><select aria-label="Sort incidents" value={sort} onChange={e=>setSort(e.target.value)}><option>Newest first</option><option>Priority</option><option>Location</option></select></div><IncidentTable incidents={pageRows} editable role={role} onUpdate={update} onHistory={openHistory}/><Pagination page={tablePage} pageCount={pageCount} onPage={setTablePage}/></section>}

      {page==='Report an Issue'&&<section className="panel report"><div className="steps">{['Issue type','Details','Review'].map((name,index)=><span key={name} className={step===index+1?'selected':''}><b>{index+1}</b>{name}</span>)}</div><form onSubmit={createReport}><h2>{step===1?'Choose an issue type':step===2?'Where is it happening?':'Review your report'}</h2>{step===1?<div className="issue-grid">{['Water leak','Pipe burst','Low pressure','Supply interruption','Sewer problem','Other'].map(type=><button type="button" className={`issue ${issueType===type?'chosen':''}`} key={type} onClick={()=>setIssueType(type)}><Droplet/><b>{type}</b></button>)}</div>:step===2?<div className="form-grid"><label>Location<input required value={report.location} onChange={e=>setReport({...report,location:e.target.value})} placeholder="Street, estate or landmark"/></label><label>Issue details<textarea required value={report.details} onChange={e=>setReport({...report,details:e.target.value})} placeholder="Describe the problem"/></label><label>Contact details<input required value={report.contact} onChange={e=>setReport({...report,contact:e.target.value})} placeholder="Phone or email"/></label><label>Latitude<input type="number" min="-90" max="90" step="0.000001" value={report.latitude} onChange={e=>setReport({...report,latitude:e.target.value})} placeholder="-1.292066"/></label><label>Longitude<input type="number" min="-180" max="180" step="0.000001" value={report.longitude} onChange={e=>setReport({...report,longitude:e.target.value})} placeholder="36.821946"/></label></div>:<div className="review-card"><p><b>Issue:</b> {issueType}</p><p><b>Location:</b> {report.location}</p><p><b>Details:</b> {report.details}</p><p><b>Contact:</b> {report.contact}</p>{report.latitude&&report.longitude&&<p><b>Coordinates:</b> {report.latitude}, {report.longitude}</p>}</div>}<div className="form-actions">{step>1&&<button type="button" className="outline" onClick={()=>setStep(n=>n-1)}>Back</button>}<button className="primary" disabled={step===1&&!issueType}>{step===3?'Submit report':'Continue'}</button></div></form></section>}

      {page==='Customer Portal'&&<section className="portal panel"><div><p className="eyebrow">CUSTOMER PORTAL</p><h2>Report water problems</h2><p>Submit a service request or check the status of your report.</p><button className="primary" onClick={()=>go('Report an Issue')}>Report an issue</button></div><div className="track-box"><h3>Track a report</h3><form onSubmit={async e=>{e.preventDefault();try{const response=await api(`/api/incidents/${encodeURIComponent(trackRef)}`);if(!response.ok)throw new Error('Report not found or unavailable');setTracked(await response.json() as Incident)}catch(error){setMessage(error instanceof Error?error.message:'Could not look up report')}}}><input required aria-label="Report reference" placeholder="Incident reference" value={trackRef} onChange={e=>setTrackRef(e.target.value)}/><button className="primary">Check status</button></form>{tracked&&<div className="tracked"><b>{tracked.id}</b><span>{tracked.type} - {tracked.location}</span><span className={`pill ${tracked.status.toLowerCase().replace(' ','-')}`}>{tracked.status}</span><span>Assigned team: {tracked.assignedTeam??'Pending'}</span><button className="text-button" onClick={()=>void openHistory(tracked.id)}>View updates</button></div>}</div></section>}

      {page==='Work Orders'&&<section className="field-page"><div className="table-toolbar"><div><h2>Work orders</h2><p>Lifecycle tracking separate from incident records.</p></div></div>{workOrders.map(item=><article className="panel field-task" key={item.id}><div className="field-task-head"><div><span className={`pill ${item.priority.toLowerCase()}`}>{item.priority} priority</span><h3>{item.title}</h3><small>{item.id} | {item.incidentId?`Incident: ${item.incidentId}`:'No linked incident'} | Assignee: {item.assignee??'Unassigned'}</small></div><span className={`pill ${item.status.toLowerCase().replace(' ','-')}`}>{item.status}</span></div><p>{item.description}</p>{item.dueAt&&<small>Due: {new Date(item.dueAt).toLocaleString()}</small>}<div className="field-task-actions"><label>Work status<select value={item.status} onChange={async e=>{const response=await api(`/api/work-orders/${encodeURIComponent(item.id)}`,{method:'PATCH',body:JSON.stringify({status:e.target.value})});if(!response.ok){setMessage('Could not update work order');return}const updated=await response.json() as WorkOrder;setWorkOrders(rows=>rows.map(row=>row.id===item.id?updated:row))}}><option>Open</option><option>In progress</option><option>Resolved</option><option>Cancelled</option></select></label></div></article>)}{workOrders.length===0&&<div className="empty-state"><ClipboardList/><h2>No work orders</h2><p>Create work orders from the API or a future planning workflow.</p></div>}</section>}

      {(page==='Field Officer'||page==='Field Operations')&&<section className="field-page"><div className="table-toolbar"><div><h2>{page==='Field Officer'?'My assigned work':'Field operations'}</h2><p>Update field progress against current incident records.</p></div></div>{incidents.filter(i=>i.status!=='Resolved').map(item=><article className="panel field-task" key={item.id}><div className="field-task-head"><div><span className={`pill ${item.priority.toLowerCase()}`}>{item.priority} priority</span><h3>{item.type} - {item.location}</h3><small>{item.id} | Team: {item.assignedTeam??'Unassigned'}</small></div><span className={`pill ${item.status.toLowerCase().replace(' ','-')}`}>{item.status}</span></div><p>{item.details??'Field inspection and response required.'}</p><div className="field-task-actions"><label>Work status<select value={item.status} onChange={e=>void update(item.id,{status:e.target.value as Incident['status']})}><option>Open</option><option>In progress</option><option>Resolved</option></select></label><button className="text-button" onClick={()=>void openHistory(item.id)}>View task history</button></div></article>)}</section>}

      {page==='GIS Map'&&<><section className="map-panel panel"><div className="map-area"><div className="map-tools"><input aria-label="Search map location" placeholder="Search incident locations" value={mapSearch} onChange={e=>setMapSearch(e.target.value)}/><button aria-label="Zoom in">+</button><button aria-label="Zoom out">-</button></div>{incidents.filter(item=>(!mapSearch||`${item.location} ${item.type} ${item.id}`.toLowerCase().includes(mapSearch.toLowerCase()))&&item.latitude!==undefined&&item.longitude!==undefined).slice(0,50).map((item,index)=>{const left=36+(item.longitude!-36.821946)*220;const top=56+( -1.292066-item.latitude!)*220;return <button title={`${item.type} - ${item.location}`} className={`pin pin-${index%5} ${item.status==='Resolved'?'pin-resolved':''}`} style={{left:`${Math.max(5,Math.min(95,left))}%`,top:`${Math.max(12,Math.min(88,top))}%`}} key={item.id} onClick={()=>setMessage(`${item.id}: ${item.type} in ${item.location} (${item.status})`)}>!</button>})}<div className="map-caption"><b>Incident locations</b><br/>{incidents.filter(item=>item.latitude!==undefined&&item.longitude!==undefined).length} incidents have coordinates.<br/><button className="primary" onClick={()=>go('Incidents')}>View incidents</button></div></div><aside className="map-legend"><h3>Legend</h3><p>High priority incident</p><p>Other reported issue</p><p>Resolved incident</p></aside></section><p className="map-note">Pins use coordinates supplied with incident reports. Locations without coordinates are not displayed.</p></>}

      {page==='Water Monitoring'&&<section className="panel role-workspace-card"><h2>Water monitoring</h2><p>Approved telemetry readings received through the API.</p><div className="settings-table-wrap"><table className="settings-permissions"><thead><tr><th>Site</th><th>Sensor</th><th>Metric</th><th>Value</th><th>Status</th><th>Recorded</th></tr></thead><tbody>{telemetry.map(reading=><tr key={reading.id}><td>{reading.siteName}</td><td>{reading.sensorId}</td><td>{reading.metric}</td><td>{reading.value} {reading.unit}</td><td><span className={`pill ${reading.status.toLowerCase()}`}>{reading.status}</span></td><td>{new Date(reading.recordedAt).toLocaleString()}</td></tr>)}</tbody></table></div>{telemetry.length===0&&<p className="muted">No telemetry readings have been received.</p>}</section>}
      {page==='Customers'&&<section className="panel table-panel"><div className="table-toolbar"><div><h2>Customer reports</h2><p>Current service records.</p></div><button className="primary" onClick={()=>go('Report an Issue')}>Create report</button></div><IncidentTable incidents={incidents} onHistory={openHistory}/></section>}
      {page==='Reports'&&<section className="field-page"><div className="table-toolbar"><div><h2>Service reports</h2><p>Summary and export of current incident records.</p></div><button className="primary" onClick={async()=>{const response=await api('/api/reports/incidents.csv');if(!response.ok){setMessage('Could not export report');return}const blob=await response.blob();const url=URL.createObjectURL(blob);const link=document.createElement('a');link.href=url;link.download='majitrack-incidents.csv';link.click();URL.revokeObjectURL(url)}}>Export CSV</button></div>{reportSummary&&<section className="notification-counts"><span><b>{reportSummary.total}</b> Total</span><span><b>{reportSummary.open}</b> Open</span><span><b>{reportSummary.inProgress}</b> In progress</span><span><b>{reportSummary.resolved}</b> Resolved</span><span><b>{reportSummary.highPriority}</b> High priority</span><span><b>{reportSummary.withCoordinates}</b> With coordinates</span></section>}<IncidentTable incidents={incidents} onHistory={openHistory}/></section>}
      {page==='Settings'&&<Settings user={authUser} onUserChange={setAuthUser}/>}
      {page==='Notifications'&&<section className="panel notifications"><div className="table-toolbar"><div><h2>Notifications</h2><p>Persistent account activity and incident updates.</p></div><button className="text-button" onClick={async()=>{const response=await api('/api/notifications/read-all',{method:'POST'});if(response.ok)setNotifications(items=>items.map(item=>({...item,readAt:item.readAt??new Date().toISOString()})))}}>Mark all read</button></div><div className="notification-counts"><span><b>{notifications.length}</b> Total</span><span><b>{notifications.filter(item=>!item.readAt).length}</b> Unread</span></div><div className="notification-tools"><input aria-label="Search notifications" placeholder="Search notifications" value={notificationSearch} onChange={e=>setNotificationSearch(e.target.value)}/></div>{notifications.filter(item=>`${item.title} ${item.message} ${item.incidentId??''}`.toLowerCase().includes(notificationSearch.toLowerCase())).map(item=><article className={`notice ${item.readAt?'read':'unread'}`} key={item.id}><span className="notice-indicator">i</span><div><b>{item.title}</b><p>{item.message}</p><small>{new Date(item.createdAt).toLocaleString()}</small></div>{item.incidentId&&<button className="notice-open" onClick={async()=>{await api(`/api/notifications/${item.id}/read`,{method:'PATCH'});setNotifications(items=>items.map(row=>row.id===item.id?{...row,readAt:new Date().toISOString()}:row));go('Incidents');setSearch(item.incidentId??'')}}>Open incident</button>}</article>)}</section>}

      {page==='Executive View'&&null}
      {historyFor&&<div className="modal-backdrop" role="presentation" onClick={()=>setHistoryFor('')}><section className="activity-modal" role="dialog" aria-modal="true" aria-label={`History for ${historyFor}`} onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setHistoryFor('')} aria-label="Close history">Close</button><p className="eyebrow">INCIDENT HISTORY</p><h2>{historyFor}</h2>{activityItems.length===0?<p>No activity recorded yet.</p>:<ol className="activity-list">{activityItems.map((entry,index)=><li key={`${entry.createdAt}-${index}`}><b>{entry.action}</b><time>{new Date(entry.createdAt).toLocaleString()}</time></li>)}</ol>}</section></div>}
    </main><PlatformFooter variant="staff" />
  </div>;
}

function Kpis({incidents}:{incidents:Incident[]}){const data=[['Total incidents',incidents.length],['Resolved',incidents.filter(i=>i.status==='Resolved').length],['In progress',incidents.filter(i=>i.status==='In progress').length],['High priority',incidents.filter(i=>i.priority==='High').length]];return <section className="metrics">{data.map(([name,value])=><article className="metric panel" key={name}><span className="metric-icon blue"><Activity/></span><div><strong>{value}</strong><small>{name}</small><em>All records</em></div></article>)}</section>}
function Pagination({page,pageCount,onPage}:{page:number;pageCount:number;onPage:(p:number)=>void}){return <div className="pagination"><span>Page {page} of {pageCount}</span><div><button disabled={page<=1} onClick={()=>onPage(page-1)}>Previous</button><button disabled={page>=pageCount} onClick={()=>onPage(page+1)}>Next</button></div></div>}
function IncidentTable({incidents,editable=false,role='administrator',onUpdate,onHistory}:{incidents:Incident[];editable?:boolean;role?:Role;onUpdate?:(id:string,patch:Partial<Incident>)=>void;onHistory:(id:string)=>void}){return <div className="table-scroll"><table><thead><tr><th>Reference</th><th>Issue</th><th>Location</th><th>Priority</th><th>Team</th><th>Status</th><th>Reported</th><th>History</th></tr></thead><tbody>{incidents.map(item=><tr key={item.id}><td className="id-cell">{item.id}</td><td>{item.type}</td><td>{item.location}</td><td><span className={`pill ${item.priority.toLowerCase()}`}>{item.priority}</span></td><td>{editable?<select aria-label={`Assign team for ${item.id}`} disabled={!['super_administrator','administrator','regional_manager','technical_officer'].includes(role)} value={item.assignedTeam??'Unassigned'} onChange={e=>onUpdate?.(item.id,{assignedTeam:e.target.value})}><option>Unassigned</option><option>Central Response</option><option>Westlands Team</option><option>South Response</option><option>East Response</option></select>:item.assignedTeam??'Unassigned'}</td><td>{editable?<select aria-label={`Update status for ${item.id}`} value={item.status} onChange={e=>onUpdate?.(item.id,{status:e.target.value as Incident['status']})}><option>Open</option><option>In progress</option><option>Resolved</option></select>:<span className={`pill ${item.status.toLowerCase().replace(' ','-')}`}>{item.status}</span>}</td><td>{new Date(item.submitted).toLocaleDateString()}</td><td><button className="text-button" onClick={()=>void onHistory(item.id)}>History</button></td></tr>)}</tbody></table>{incidents.length===0&&<div className="empty-state"><Activity/><h2>No matching incidents</h2><p>Try changing the search or filters.</p></div>}</div>}
function ModulePanel({title,description,incidents,go}:{title:string;description:string;incidents:Incident[];go:(p:Page)=>void}){return <section className="panel role-workspace-card"><h2>{title}</h2><p>{description}</p><div className="notification-counts"><span><b>{incidents.filter(i=>i.status==='Open').length}</b> Open</span><span><b>{incidents.filter(i=>i.status==='In progress').length}</b> In progress</span><span><b>{incidents.filter(i=>i.status==='Resolved').length}</b> Resolved</span></div><div className="role-shortcuts"><button onClick={()=>go('Incidents')}>Open incident queue</button><button onClick={()=>go('GIS Map')}>Open GIS preview</button></div></section>}

createRoot(document.getElementById('root')!).render(<React.StrictMode><App/></React.StrictMode>);
