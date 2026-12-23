import { FormEvent, useState } from 'react';
import { apiRequest } from './api';
import PlatformFooter from './components/PlatformFooter';

export type AccountUser = { id: number; name: string; email: string; role: 'super_administrator' | 'administrator' | 'executive' | 'regional_manager' | 'technical_officer' | 'field_technician' | 'customer_service' | 'customer'; mustChangePassword?: boolean };

export default function Auth({ mode, onSuccess, onMode, onLanding, audience='customer' }: {
  mode: 'Login' | 'Register';
  onSuccess: (user: AccountUser) => void;
  onMode: (mode: 'Login' | 'Register') => void;
  onLanding: () => void;
  audience?: 'customer'|'staff';
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [staffId,setStaffId]=useState('');
  const [recoveryMode,setRecoveryMode]=useState<'email'|'request'>('email');
  const register = mode === 'Register';

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if(forgot&&!register){
        if(audience==='staff'){
          if(recoveryMode==='request'){
            const {response,body}=await apiRequest<{status:string;error?:string}>('/api/auth/staff/reset-request',{method:'POST',body:JSON.stringify({staffId})});
            if(!response.ok)throw new Error(body.error??'Could not submit reset request');
            setError('');
            setBusy(false);
            return;
          }
          const {response,body}=await apiRequest<{status:string;resetToken?:string;error?:string}>('/api/auth/staff/forgot',{method:'POST',body:JSON.stringify({staffId,email})});
          if(!response.ok)throw new Error(body.error??'Could not process password recovery');
          setError('');
          setBusy(false);
          if(body.resetToken){
            const resetPassword=window.prompt('A development reset token was issued. Enter it below to reset password.');
            if(resetPassword){
              const newPassword=window.prompt('Enter your new strong password.');
              if(newPassword)await apiRequest('/api/auth/reset',{method:'POST',body:JSON.stringify({token:resetPassword,password:newPassword})});
            }
          }
          return;
        }
        const {response,body}=await apiRequest<{status:string;resetToken?:string;error?:string}>('/api/auth/forgot',{method:'POST',body:JSON.stringify({email})});
        if(!response.ok)throw new Error(body.error??'Could not process password recovery');
        setError('');
        setBusy(false);
        if(body.resetToken){
          const resetPassword=window.prompt('A development reset token was issued. Enter it below to reset password.');
          if(resetPassword){
            const newPassword=window.prompt('Enter your new strong password.');
            if(newPassword){
              await apiRequest('/api/auth/reset',{method:'POST',body:JSON.stringify({token:resetPassword,password:newPassword})});
            }
          }
        }
        return;
      }
      const { response, body } = await apiRequest<{ user?: AccountUser; error?: string }>(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        body: JSON.stringify(register ? { name, email, password } : audience==='staff'?{staffId,password,audience:'staff'}:{email,password,audience:'customer'}),
      });
      if (!response.ok || !body.user) throw new Error(body.error ?? 'Could not sign in');
      onSuccess(body.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect to MajiTrack');
    } finally {
      setBusy(false);
    }
  };

  return <>
  <main className="auth-page">
    <section className="auth-card">
      <button className="auth-brand" onClick={onLanding} aria-label="Open MajiTrack public site"><img src="/majitrack-logo.webp" alt="MajiTrack" /></button>
      <p className="eyebrow">{audience==='staff'?'STAFF APPLICATION':'MAJI TRACK ACCOUNT'}</p>
      <h1>{forgot?'Recover your password':audience==='staff'?'Sign in to MajiTrack Staff':register?'Create your customer account':'Sign in to MajiTrack'}</h1>
      <p className="auth-intro">{forgot?'Enter your email to issue a password reset in development.':audience==='staff'?'Access the role-assigned operations workspace.':register?'Register to report water service issues and follow updates.':'Access your customer services.'}</p>
      <form onSubmit={submit} className="auth-form">
        {register && <label>Full name<input required autoComplete="name" maxLength={100} value={name} onChange={event=>setName(event.target.value)}/></label>}
        {audience==='staff'&&!forgot&&<label>Staff ID<input required autoComplete="username" value={staffId} onChange={event=>setStaffId(event.target.value)} placeholder="FT-00001"/></label>}
        {audience==='staff'&&forgot&&<label>Staff ID<input required value={staffId} onChange={event=>setStaffId(event.target.value)} placeholder="FT-00001"/></label>}
        {(!audience || audience==='customer' || (audience==='staff'&&forgot&&recoveryMode==='email'))&&<label>Email address<input required type="email" autoComplete="email" value={email} onChange={event=>setEmail(event.target.value)}/></label>}
        {!forgot&&<label>Password<input required type="password" autoComplete={register?'new-password':'current-password'} minLength={register?12:1} value={password} onChange={event=>setPassword(event.target.value)}/>{register&&<small>Use at least 12 characters with upper and lower case letters and a number.</small>}</label>}
        {audience==='staff'&&forgot&&<label>Recovery method<select value={recoveryMode} onChange={e=>setRecoveryMode(e.target.value as 'email'|'request')}><option value="email">Reset through registered email</option><option value="request">Request password reset from super administrator</option></select></label>}
        {error&&<p className="auth-error" role="alert">{error}</p>}
        <button className="primary auth-submit" disabled={busy}>{busy?'Please wait…':forgot?(recoveryMode==='request'?'Submit reset request':'Issue reset'):register?'Create account':'Sign in'}</button>
      </form>
      {!register&&<p className="auth-switch"><button type="button" onClick={()=>setForgot(value=>!value)}>{forgot?'Back to sign in':'Forgot password?'}</button></p>}
      {audience==='customer'&&<p className="auth-switch">{register?'Already have an account?':'New customer?'} <button onClick={()=>onMode(register?'Login':'Register')}>{register?'Sign in':'Create an account'}</button></p>}
      {audience==='customer'&&<button className="auth-back" onClick={onLanding}>Back to MajiTrack</button>}
    </section>
  </main>
  <PlatformFooter variant="auth" />
  </>;
}
