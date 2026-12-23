import { FormEvent, useEffect, useState } from 'react';
import type { AccountUser } from './Auth';
import { apiRequest } from './api';

type Role = AccountUser['role'];
type Organization = { name: string; serviceArea: string; contactEmail: string; supportPhone: string; timezone: string };
type Permissions = Record<string, Record<string, boolean>>;
type StaffAccount = { id: number; staffId?: string; name: string; email: string; role: Role; active: boolean; tempPassword?: boolean };
type PublishedUpdate = { id:number; type:'announcement'|'maintenance'; title:string; message:string; serviceArea:string; startsAt?:string; endsAt?:string; active:boolean };
const staffRoles: Array<[Role, string]> = [
  ['executive', 'Executive'], ['regional_manager', 'Regional manager'], ['technical_officer', 'Technical officer'],
  ['field_technician', 'Field technician'], ['customer_service', 'Customer service'], ['customer', 'Customer'],
];
const actions = [['read', 'View records'], ['create', 'Create reports'], ['update', 'Update incidents'], ['assign', 'Assign teams']];
const defaultOrg: Organization = { name: '', serviceArea: '', contactEmail: '', supportPhone: '', timezone: 'Africa/Nairobi' };

export default function Settings({ user, onUserChange }: { user: AccountUser; onUserChange: (user: AccountUser) => void }) {
  const [name, setName] = useState(user.name);
  const [organization, setOrganization] = useState(defaultOrg);
  const [permissions, setPermissions] = useState<Permissions>({});
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [inAppNotifications, setInAppNotifications] = useState(true);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [staffForm, setStaffForm] = useState({ name: '', email: '', password: '', role: 'field_technician' as Role });
  const [publishedUpdates,setPublishedUpdates]=useState<PublishedUpdate[]>([]);
  const [updateForm,setUpdateForm]=useState({type:'announcement' as 'announcement'|'maintenance',title:'',message:'',serviceArea:'',startsAt:'',endsAt:''});

  const request = async <T,>(path: string, init: RequestInit = {}) => {
    const { response, body } = await apiRequest<T & { error?: string }>(path, init);
    if (!response.ok) throw new Error(body.error ?? 'Could not save settings');
    return body;
  };

  useEffect(() => {
    void Promise.all([
      request<{ user: AccountUser; preferences: { emailNotifications: boolean; inAppNotifications: boolean } }>('/api/account'),
      request<{ settings: { organization: Organization; rolePermissions: Permissions } }>('/api/settings'),
      (user.role==='administrator'||user.role==='super_administrator')
        ? request<StaffAccount[]>('/api/admin/users')
        : Promise.resolve([] as StaffAccount[]),
      (user.role==='administrator'||user.role==='super_administrator')
        ? request<PublishedUpdate[]>('/api/updates')
        : Promise.resolve([] as PublishedUpdate[]),
    ]).then(([account, result, staffAccounts, updates]) => {
      setName(account.user.name);
      setEmailNotifications(Boolean(account.preferences.emailNotifications));
      setInAppNotifications(Boolean(account.preferences.inAppNotifications));
      setOrganization({ ...defaultOrg, ...result.settings.organization });
      setPermissions(result.settings.rolePermissions ?? {});
      setStaff(staffAccounts);
      setPublishedUpdates(updates);
    }).catch(err => setError(err instanceof Error ? err.message : 'Could not load settings'));
  }, []);

  const submit = (work: () => Promise<void>) => async (event: FormEvent) => {
    event.preventDefault(); setError(''); setNotice('');
    try { await work(); } catch (err) { setError(err instanceof Error ? err.message : 'Could not save settings'); }
  };
  const saveProfile = submit(async () => {
    const result = await request<{ user: AccountUser }>('/api/account', { method: 'PATCH', body: JSON.stringify({ name }) });
    onUserChange(result.user); setNotice('Profile saved.');
  });
  const saveNotifications = submit(async () => {
    await request('/api/account/preferences', { method: 'PUT', body: JSON.stringify({ emailNotifications, inAppNotifications }) });
    setNotice('Notification preferences saved.');
  });
  const saveOrganization = submit(async () => {
    const saved = await request('/api/settings/organization', { method: 'PUT', body: JSON.stringify(organization) });
    setOrganization(saved as Organization); setNotice('Organization settings saved.');
  });
  const savePermissions = submit(async () => {
    const saved = await request('/api/settings/role-permissions', { method: 'PUT', body: JSON.stringify(permissions) });
    setPermissions(saved as Permissions); setNotice('Role permissions saved.');
  });
  const savePassword = submit(async () => {
    await request('/api/account/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) });
    setCurrentPassword(''); setNewPassword(''); setNotice('Password updated.');
  });
  const createStaff = submit(async () => {
    const created = await request<StaffAccount>('/api/admin/users', { method: 'POST', body: JSON.stringify(staffForm) });
    setStaff(items => [...items, created].sort((a,b)=>a.name.localeCompare(b.name)));
    setStaffForm({ name: '', email: '', password: '', role: 'field_technician' });
    setNotice('Staff account created.');
  });
  const updateStaff = async (id: number, patch: Partial<Pick<StaffAccount,'name'|'role'|'active'>>) => {
    setError('');
    try {
      const updated = await request<StaffAccount>(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setStaff(items=>items.map(item=>item.id===id?updated:item));
      setNotice('Staff account updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update staff account');
    }
  };
  const resetStaffPassword = async (account: StaffAccount) => {
    if(user.role!=='super_administrator')return;
    setError('');
    try{
      const result=await request<{staffId:string;temporaryPassword:string}>(`/api/admin/users/${account.id}/reset-password`,{method:'POST'});
      setNotice(`Temporary password reset for ${result.staffId}: ${result.temporaryPassword}`);
      setStaff(items=>items.map(item=>item.id===account.id?{...item,tempPassword:true}:item));
    }catch(err){setError(err instanceof Error?err.message:'Could not reset staff password')}
  };
  const publishUpdate = submit(async () => {
    const created=await request<PublishedUpdate>('/api/updates',{method:'POST',body:JSON.stringify(updateForm)});
    setPublishedUpdates(items=>[created,...items]);
    setUpdateForm({type:'announcement',title:'',message:'',serviceArea:'',startsAt:'',endsAt:''});
    setNotice(`${created.type==='maintenance'?'Maintenance notice':'Announcement'} published.`);
  });
  const setUpdateActive = async (update: PublishedUpdate, active: boolean) => {
    try{
      const saved=await request<PublishedUpdate>(`/api/updates/${update.id}`,{method:'PATCH',body:JSON.stringify({active})});
      setPublishedUpdates(items=>items.map(item=>item.id===update.id?saved:item));
      setNotice(active?'Update published.':'Update deactivated.');
    }catch(err){setError(err instanceof Error?err.message:'Could not update published notice')}
  };

  return <div className="settings-stack">
    {notice&&<div className="settings-message" role="status">{notice}</div>}{error&&<div className="settings-error" role="alert">{error}</div>}
    <form className="panel settings-card" onSubmit={saveProfile}>
      <div><h2>Profile</h2><p>Manage the name shown in your MajiTrack account.</p></div>
      <label>Full name<input required maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></label>
      <label>Email address<input value={user.email} readOnly/></label>
      <button className="primary">Save profile</button>
    </form>
    <form className="panel settings-card" onSubmit={savePassword}>
      <div><h2>Password</h2><p>Use a unique password with at least 12 characters.</p></div>
      <label>Current password<input type="password" required autoComplete="current-password" value={currentPassword} onChange={event=>setCurrentPassword(event.target.value)}/></label>
      <label>New password<input type="password" required minLength={12} autoComplete="new-password" value={newPassword} onChange={event=>setNewPassword(event.target.value)}/></label>
      <button className="primary">Update password</button>
    </form>
    <form className="panel settings-card" onSubmit={saveNotifications}>
      <div><h2>Notifications</h2><p>Choose how MajiTrack should contact you about your account.</p></div>
      <label className="settings-check"><input type="checkbox" checked={emailNotifications} onChange={event=>setEmailNotifications(event.target.checked)}/> Email notifications</label>
      <label className="settings-check"><input type="checkbox" checked={inAppNotifications} onChange={event=>setInAppNotifications(event.target.checked)}/> In-app notifications</label>
      <button className="primary">Save notification settings</button>
    </form>
    {(user.role==='administrator'||user.role==='super_administrator')&&<>
      <form className="panel settings-card" onSubmit={saveOrganization}>
        <div><h2>Organization</h2><p>Configure the organization details displayed across the operations workspace.</p></div>
        <label>Organization name<input required value={organization.name} onChange={event=>setOrganization({...organization,name:event.target.value})}/></label>
        <label>Service area<input required value={organization.serviceArea} onChange={event=>setOrganization({...organization,serviceArea:event.target.value})}/></label>
        <label>Contact email<input type="email" value={organization.contactEmail} onChange={event=>setOrganization({...organization,contactEmail:event.target.value})}/></label>
        <label>Support phone<input value={organization.supportPhone} onChange={event=>setOrganization({...organization,supportPhone:event.target.value})}/></label>
        <label>Time zone<input required value={organization.timezone} onChange={event=>setOrganization({...organization,timezone:event.target.value})}/></label>
        <button className="primary">Save organization</button>
      </form>
      <form className="panel settings-card" onSubmit={createStaff}>
        <div><h2>Staff accounts</h2><p>Create staff accounts and assign an operational role.</p></div>
        <label>Full name<input required maxLength={100} value={staffForm.name} onChange={event=>setStaffForm({...staffForm,name:event.target.value})}/></label>
        <label>Email address<input required type="email" value={staffForm.email} onChange={event=>setStaffForm({...staffForm,email:event.target.value})}/></label>
        <label>Temporary password<input required type="password" minLength={12} value={staffForm.password} onChange={event=>setStaffForm({...staffForm,password:event.target.value})}/></label>
        <label>Role<select value={staffForm.role} onChange={event=>setStaffForm({...staffForm,role:event.target.value as Role})}>{user.role==='super_administrator'&&<><option value="super_administrator">Super administrator</option><option value="administrator">Administrator</option></>}<option value="executive">Executive</option><option value="regional_manager">Regional manager</option><option value="technical_officer">Technical officer</option><option value="field_technician">Field technician</option><option value="customer_service">Customer service</option></select></label>
        <button className="primary">Create staff account</button>
        <div className="settings-table-wrap">
          <table className="settings-permissions"><thead><tr><th>Staff ID</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Password</th></tr></thead><tbody>
            {staff.map(account=><tr key={account.id}><td><b>{account.staffId??'—'}</b></td><td>{account.name}</td><td>{account.email}</td><td><select aria-label={`Role for ${account.name}`} value={account.role} onChange={event=>void updateStaff(account.id,{role:event.target.value as Role})}>{user.role==='super_administrator'&&<><option value="super_administrator">Super administrator</option><option value="administrator">Administrator</option></>}<option value="customer">Customer</option>{staffRoles.map(([role,label])=><option key={role} value={role}>{label}</option>)}</select></td><td><label className="settings-check"><input type="checkbox" checked={account.active} onChange={event=>void updateStaff(account.id,{active:event.target.checked})}/> Active</label>{account.tempPassword&&<small> Temporary password pending</small>}</td><td>{user.role==='super_administrator'&&account.role!=='customer'&&<button type="button" className="text-button" onClick={()=>void resetStaffPassword(account)}>Reset password</button>}</td></tr>)}
          </tbody></table>
        </div>
      </form>
      <form className="panel settings-card" onSubmit={publishUpdate}>
        <div><h2>Public announcements and maintenance</h2><p>Publish verified notices for customers and all staff. Published notices require no customer sign-in.</p></div>
        <label>Notice type<select value={updateForm.type} onChange={event=>setUpdateForm({...updateForm,type:event.target.value as 'announcement'|'maintenance'})}><option value="announcement">Announcement</option><option value="maintenance">Planned maintenance</option></select></label>
        <label>Title<input required maxLength={150} value={updateForm.title} onChange={event=>setUpdateForm({...updateForm,title:event.target.value})}/></label>
        <label>Message<textarea required maxLength={2000} value={updateForm.message} onChange={event=>setUpdateForm({...updateForm,message:event.target.value})}/></label>
        <label>Service area<input maxLength={150} value={updateForm.serviceArea} onChange={event=>setUpdateForm({...updateForm,serviceArea:event.target.value})}/></label>
        {updateForm.type==='maintenance'&&<><label>Starts at<input type="datetime-local" value={updateForm.startsAt} onChange={event=>setUpdateForm({...updateForm,startsAt:event.target.value})}/></label><label>Ends at<input type="datetime-local" value={updateForm.endsAt} onChange={event=>setUpdateForm({...updateForm,endsAt:event.target.value})}/></label></>}
        <button className="primary">Publish notice</button>
        <div className="settings-table-wrap"><table className="settings-permissions"><thead><tr><th>Type</th><th>Title</th><th>Area</th><th>Status</th></tr></thead><tbody>{publishedUpdates.map(update=><tr key={update.id}><td>{update.type==='maintenance'?'Maintenance':'Announcement'}</td><td>{update.title}</td><td>{update.serviceArea||'All areas'}</td><td><label className="settings-check"><input type="checkbox" checked={update.active} onChange={event=>void setUpdateActive(update,event.target.checked)}/> Published</label></td></tr>)}</tbody></table></div>
      </form>
      <form className="panel settings-card" onSubmit={savePermissions}>
        <div><h2>Team roles and permissions</h2><p>{user.role==='super_administrator'?'Super administrators can provision administrators and all staff roles.':'Configure operational staff role permissions.'}</p></div>
        <div className="settings-table-wrap"><table className="settings-permissions"><thead><tr><th>Role</th>{actions.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tbody>{staffRoles.filter(([role])=>role!=='customer').map(([role,label])=><tr key={role}><th>{label}</th>{actions.map(([action])=><td key={action}><input type="checkbox" aria-label={`${label}: ${action}`} checked={permissions[role]?.[action]===true} onChange={event=>setPermissions({...permissions,[role]:{...permissions[role],[action]:event.target.checked}})}/></td>)}</tr>)}</tbody></table></div>
        <button className="primary">Save role permissions</button>
      </form>
    </>}
  </div>;
}
