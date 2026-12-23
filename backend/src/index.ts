import cors from 'cors';
import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import helmet from 'helmet';
import { isStrongPassword, isValidEmail, normalizeEmail } from './validation.js';

type Role = 'super_administrator' | 'administrator' | 'executive' | 'regional_manager' | 'technical_officer' | 'field_technician' | 'customer_service' | 'customer';
type User = { id: number; name: string; email: string; role: Role; mustChangePassword?: boolean };
type Incident = { id: string; type: string; location: string; details: string; contact: string; status: 'Open' | 'In progress' | 'Resolved'; priority: 'High' | 'Medium' | 'Low'; submitted: string; assignedTeam: string; reportedBy: number; latitude?: number; longitude?: number };
type PermissionAction = 'read' | 'create' | 'update' | 'assign';
type RolePermissions = Record<Role, Record<PermissionAction, boolean>>;
declare global { namespace Express { interface Request { user?: User } } }

const app = express();
const port = Number(process.env.PORT ?? 3000);
const secret = process.env.JWT_SECRET ?? 'majitrack-development-secret-change-before-deploying';
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)) throw new Error('Set JWT_SECRET to a unique value of at least 32 characters in production');
const dbPath = path.resolve(process.cwd(), 'data', 'majitrack.sqlite');
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY, type TEXT NOT NULL, location TEXT NOT NULL, details TEXT NOT NULL, contact TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL, submitted TEXT NOT NULL, assigned_team TEXT NOT NULL, reported_by INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, incident_id TEXT NOT NULL, actor_id INTEGER NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS app_settings(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS user_preferences(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, email_notifications INTEGER NOT NULL DEFAULT 1, in_app_notifications INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS incident_sequences(year INTEGER PRIMARY KEY, next_number INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS work_orders(id TEXT PRIMARY KEY, incident_id TEXT, title TEXT NOT NULL, description TEXT NOT NULL, assigned_to INTEGER REFERENCES users(id), status TEXT NOT NULL, priority TEXT NOT NULL, due_at TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telemetry_readings(id INTEGER PRIMARY KEY, site_name TEXT NOT NULL, sensor_id TEXT NOT NULL, metric TEXT NOT NULL, value REAL NOT NULL, unit TEXT NOT NULL, status TEXT NOT NULL, recorded_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,title TEXT NOT NULL,message TEXT NOT NULL,incident_id TEXT,read_at TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS published_updates(id INTEGER PRIMARY KEY,type TEXT NOT NULL,title TEXT NOT NULL,message TEXT NOT NULL,service_area TEXT NOT NULL DEFAULT '',starts_at TEXT,ends_at TEXT,published_at TEXT NOT NULL,published_by INTEGER NOT NULL REFERENCES users(id),active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS account_tokens(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL,token_hash TEXT NOT NULL,expires_at TEXT NOT NULL,used_at TEXT,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS login_attempts(key TEXT PRIMARY KEY,count INTEGER NOT NULL,reset_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS password_reset_requests(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,staff_id TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'Pending',created_at TEXT NOT NULL,resolved_at TEXT);
CREATE INDEX IF NOT EXISTS idx_incidents_reported_by ON incidents(reported_by);
CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
CREATE INDEX IF NOT EXISTS idx_activity_incident_id ON activity(incident_id);`);
db.exec('CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_at ON telemetry_readings(recorded_at)');
try { db.exec('ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1'); } catch { /* existing database already has the migration */ }
try { db.exec('ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0'); } catch { /* existing database already has the migration */ }
try { db.exec('ALTER TABLE users ADD COLUMN temp_password INTEGER NOT NULL DEFAULT 0'); } catch { /* existing database already has the migration */ }
try { db.exec('ALTER TABLE users ADD COLUMN staff_id TEXT'); } catch { /* existing database already has the migration */ }
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_staff_id ON users(staff_id)');
try { db.exec('ALTER TABLE incidents ADD COLUMN latitude REAL'); } catch { /* migration already applied */ }
try { db.exec('ALTER TABLE incidents ADD COLUMN longitude REAL'); } catch { /* migration already applied */ }
db.prepare("UPDATE users SET active=0 WHERE email LIKE '%@majitrack.demo'").run();
const assignStaffIds=db.transaction(()=>{
  const staff=db.prepare("SELECT id,role,staff_id AS staffId FROM users WHERE role!='customer' AND (staff_id IS NULL OR staff_id='') ORDER BY id").all() as Array<{id:number,role:Role,staffId:string|null}>;
  for(const account of staff){
    const prefix=account.role==='super_administrator'?'SA':account.role==='administrator'?'ADM':account.role==='executive'?'EXE':account.role==='regional_manager'?'RM':account.role==='technical_officer'?'TO':account.role==='field_technician'?'FT':'CS';
    db.prepare('UPDATE users SET staff_id=? WHERE id=?').run(`${prefix}-${String(account.id).padStart(5,'0')}`,account.id);
  }
});
assignStaffIds();
const initializeIncidentSequences = db.transaction(() => {
  const years = db.prepare("SELECT DISTINCT CAST(substr(id,4,4) AS INTEGER) AS year FROM incidents").all() as Array<{ year: number }>;
  for (const { year } of years) {
    const current = db.prepare("SELECT COALESCE(MAX(CAST(substr(id,-5) AS INTEGER)),0) AS number FROM incidents WHERE substr(id,4,4)=?").get(String(year)) as { number: number };
    db.prepare('INSERT INTO incident_sequences(year,next_number) VALUES(?,?) ON CONFLICT(year) DO UPDATE SET next_number=CASE WHEN excluded.next_number>incident_sequences.next_number THEN excluded.next_number ELSE incident_sequences.next_number END').run(year, current.number);
  }
});
initializeIncidentSequences();
const bootstrapEmail = process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
const bootstrapPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
const bootstrapName = process.env.BOOTSTRAP_ADMIN_NAME?.trim() || 'MajiTrack Administrator';
if (bootstrapEmail && bootstrapPassword) {
  db.prepare(`INSERT INTO users(name,email,password_hash,role,active,temp_password,staff_id) VALUES(?,?,?,'administrator',1,1,?)
    ON CONFLICT(email) DO UPDATE SET name=excluded.name,password_hash=excluded.password_hash,role='administrator',active=1,temp_password=1,staff_id=excluded.staff_id WHERE users.active=0`)
    .run(bootstrapName, bootstrapEmail, bcrypt.hashSync(bootstrapPassword, 12), 'ADM-00001');
}
const superEmail = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const superPassword = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD;
const superName = process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() || 'MajiTrack Super Administrator';
if (superEmail && superPassword) {
  db.prepare(`INSERT INTO users(name,email,password_hash,role,active,temp_password,staff_id) VALUES(?,?,?,'super_administrator',1,1,?)
    ON CONFLICT(email) DO UPDATE SET name=excluded.name,password_hash=excluded.password_hash,role='super_administrator',active=1,temp_password=1,staff_id=excluded.staff_id`)
    .run(superName, superEmail, bcrypt.hashSync(superPassword, 12), 'SA-00001');
}
const settingDefaults = {
  organization: { name: 'MajiTrack', serviceArea: 'Nairobi County', contactEmail: '', supportPhone: '', timezone: 'Africa/Nairobi' },
  rolePermissions: {
    executive: { read: true, create: false, update: false, assign: false },
    regional_manager: { read: true, create: true, update: true, assign: true },
    technical_officer: { read: true, create: false, update: true, assign: true },
    field_technician: { read: true, create: false, update: true, assign: false },
    customer_service: { read: true, create: true, update: true, assign: false },
    customer: { read: true, create: true, update: false, assign: false },
  },
};
const saveDefaultSetting = db.prepare('INSERT OR IGNORE INTO app_settings(key,value,updated_at) VALUES(?,?,?)');
for (const [key, value] of Object.entries(settingDefaults)) saveDefaultSetting.run(key, JSON.stringify(value), new Date().toISOString());
const listIncidents = db.prepare('SELECT i.id,i.type,i.location,i.details,i.status,i.priority,i.submitted,i.assigned_team AS assignedTeam,i.reported_by AS reportedBy,i.latitude,i.longitude FROM incidents i ORDER BY submitted DESC');
const getIncident = db.prepare('SELECT i.id,i.type,i.location,i.details,i.status,i.priority,i.submitted,i.assigned_team AS assignedTeam,i.reported_by AS reportedBy,i.latitude,i.longitude FROM incidents i WHERE id=?');
const audit = db.prepare('INSERT INTO activity(incident_id,actor_id,action,created_at) VALUES(?,?,?,?)');
const allowed: Record<string,Role[]> = { read: ['super_administrator','administrator','executive','regional_manager','technical_officer','field_technician','customer_service','customer'], update: ['super_administrator','administrator','regional_manager','technical_officer','field_technician','customer_service'], assign: ['super_administrator','administrator','regional_manager','technical_officer'], create: ['super_administrator','administrator','customer_service','customer'] };
const staffActionMandate: Record<PermissionAction,Role[]> = {
  read:['super_administrator','administrator','executive','regional_manager','technical_officer','field_technician','customer_service'],
  create:['super_administrator','administrator','customer_service'],
  update:['super_administrator','administrator','regional_manager','technical_officer','field_technician','customer_service'],
  assign:['super_administrator','administrator','regional_manager','technical_officer'],
};
const allowedOrigins = (process.env.FRONTEND_ORIGIN ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
app.use(helmet({crossOriginResourcePolicy:{policy:'cross-origin'}}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) return callback(null, true);
    callback(new Error('Origin is not allowed'));
  },
  credentials: true,
}));
app.use(express.json({limit:'100kb'}));
app.use((req,res,next)=>{
  const started=Date.now();
  res.on('finish',()=>{
    if(req.path.startsWith('/api/'))console.log(JSON.stringify({method:req.method,path:req.path,status:res.statusCode,durationMs:Date.now()-started}));
  });
  next();
});

const loginRateLimit = (req: Request, res: Response, next: NextFunction) => {
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const attempt=db.prepare('SELECT count,reset_at AS resetAt FROM login_attempts WHERE key=?').get(key) as {count:number,resetAt:number}|undefined;
  if (!attempt || attempt.resetAt <= now) {
    db.prepare('INSERT INTO login_attempts(key,count,reset_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET count=1,reset_at=excluded.reset_at').run(key,1,now+15*60*1000);
    return next();
  }
  if (attempt.count >= 10) return res.status(429).json({ error: 'Too many login attempts. Try again later.' });
  db.prepare('UPDATE login_attempts SET count=count+1 WHERE key=?').run(key);
  next();
};
app.get('/api/health',(_req,res)=>{
  try{db.prepare('SELECT 1').get();res.json({status:'ok',service:'majitrack-api',storage:'sqlite',database:'connected',mode:process.env.NODE_ENV==='production'?'production':'development'});}
  catch{res.status(503).json({status:'unhealthy',service:'majitrack-api',database:'disconnected'});}
});
const sessionCookie = 'majitrack_session';
const setSession = (res:Response,user:User) => res.cookie(sessionCookie,jwt.sign(user,secret,{expiresIn:'12h'}),{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:12*60*60*1000,path:'/'});
const cookieToken = (req:Request) => req.headers.cookie?.split(';').map(part=>part.trim()).find(part=>part.startsWith(`${sessionCookie}=`))?.slice(sessionCookie.length+1);
app.post('/api/auth/login',loginRateLimit,(req,res)=>{
  const {email,staffId,password,audience}=req.body as {email?:string,staffId?:string,password?:string,audience?:'customer'|'staff'};
  if(!password)return res.status(400).json({error:'Password is required'});
  let record: (User&{passwordHash:string,tempPassword:number})|undefined;
  if(audience==='staff'){
    if(!staffId?.trim())return res.status(400).json({error:'Staff ID is required'});
    record=db.prepare('SELECT id,name,email,password_hash AS passwordHash,role,temp_password AS tempPassword FROM users WHERE upper(staff_id)=upper(?) AND role!=? AND active=1').get(staffId.trim(),'customer') as (User&{passwordHash:string,tempPassword:number})|undefined;
  }else{
    if(!email?.trim())return res.status(400).json({error:'Email is required'});
    const normalizedEmail=normalizeEmail(email);
    if(!isValidEmail(normalizedEmail))return res.status(400).json({error:'Enter a valid email address'});
    record=db.prepare("SELECT id,name,email,password_hash AS passwordHash,role,temp_password AS tempPassword FROM users WHERE email=? AND role='customer' AND active=1").get(normalizedEmail) as (User&{passwordHash:string,tempPassword:number})|undefined;
  }
  if(!record||!bcrypt.compareSync(password,record.passwordHash))return res.status(401).json({error:audience==='staff'?'Staff ID or password is incorrect':'Email or password is incorrect'});
  db.prepare('DELETE FROM login_attempts WHERE key=?').run(req.ip||req.socket.remoteAddress||'unknown');
  const user:User={id:record.id,name:record.name,email:record.email,role:record.role,mustChangePassword:record.tempPassword===1};
  setSession(res,user);res.json({user});
});
app.post('/api/auth/register',(req,res)=>{const {name,email,password}=req.body as {name?:string,email?:string,password?:string};if(!name?.trim()||!email?.trim()||!password)return res.status(400).json({error:'Name, email and password are required'});const normalizedEmail=normalizeEmail(email);if(name.trim().length>100||!isValidEmail(normalizedEmail))return res.status(400).json({error:'Enter a valid email and a name of 100 characters or fewer'});if(!isStrongPassword(password))return res.status(400).json({error:'Use at least 12 characters with upper and lower case letters and a number'});try{const result=db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'customer')").run(name.trim(),normalizedEmail,bcrypt.hashSync(password,12));const user={id:Number(result.lastInsertRowid),name:name.trim(),email:normalizedEmail,role:'customer' as Role};db.prepare('INSERT INTO user_preferences(user_id) VALUES(?)').run(user.id);setSession(res,user);res.status(201).json({user});}catch(error){if(error instanceof Error&&error.message.includes('UNIQUE'))return res.status(409).json({error:'An account with this email already exists'});res.status(500).json({error:'Could not create account'});}});
app.post('/api/auth/forgot',(req,res)=>{
  const normalizedEmail=normalizeEmail(typeof req.body?.email==='string'?req.body.email:'');
  const user=db.prepare('SELECT id FROM users WHERE email=? AND active=1').get(normalizedEmail) as {id:number}|undefined;
  if(user){
    db.prepare('UPDATE account_tokens SET used_at=? WHERE user_id=? AND type=? AND used_at IS NULL').run(new Date().toISOString(),user.id,'password-reset');
    const token=randomBytes(32).toString('hex');
    const tokenHash=createHash('sha256').update(token).digest('hex');
    const now=new Date();
    db.prepare('INSERT INTO account_tokens(user_id,type,token_hash,expires_at,created_at) VALUES(?,?,?,?,?)')
      .run(user.id,'password-reset',tokenHash,new Date(now.getTime()+30*60*1000).toISOString(),now.toISOString());
    if(process.env.NODE_ENV!=='production')return res.json({status:'If an account exists, a reset token has been issued.',resetToken:token});
  }
  res.json({status:'If an account exists, a reset token has been issued.'});
});
app.post('/api/auth/staff/forgot',(req,res)=>{
  const {staffId,email}=req.body as {staffId?:string,email?:string};
  if(!staffId?.trim()||!email?.trim())return res.status(400).json({error:'Staff ID and email are required'});
  const normalizedEmail=normalizeEmail(email);
  const user=db.prepare("SELECT id FROM users WHERE upper(staff_id)=upper(?) AND lower(email)=? AND role!='customer' AND active=1").get(staffId.trim(),normalizedEmail) as {id:number}|undefined;
  if(user){
    db.prepare('UPDATE account_tokens SET used_at=? WHERE user_id=? AND type=? AND used_at IS NULL').run(new Date().toISOString(),user.id,'password-reset');
    const token=randomBytes(32).toString('hex');
    db.prepare('INSERT INTO account_tokens(user_id,type,token_hash,expires_at,created_at) VALUES(?,?,?,?,?)')
      .run(user.id,'password-reset',createHash('sha256').update(token).digest('hex'),new Date(Date.now()+30*60*1000).toISOString(),new Date().toISOString());
    if(process.env.NODE_ENV!=='production')return res.json({status:'If the staff details match, a reset token has been issued.',resetToken:token});
  }
  res.json({status:'If the staff details match, a reset token has been issued.'});
});
app.post('/api/auth/reset',(req,res)=>{
  const {token,password}=req.body as {token?:string,password?:string};
  if(!token||!isStrongPassword(password??''))return res.status(400).json({error:'A valid reset token and strong password are required'});
  const tokenHash=createHash('sha256').update(token).digest('hex');
  const record=db.prepare("SELECT id,user_id,expires_at FROM account_tokens WHERE type='password-reset' AND token_hash=? AND used_at IS NULL").get(tokenHash) as {id:number,user_id:number,expires_at:string}|undefined;
  if(!record||new Date(record.expires_at).getTime()<Date.now())return res.status(400).json({error:'Reset token is invalid or expired'});
  db.transaction(()=>{
    db.prepare('UPDATE users SET password_hash=?,temp_password=1 WHERE id=?').run(bcrypt.hashSync(password!,12),record.user_id);
    db.prepare('UPDATE account_tokens SET used_at=? WHERE id=?').run(new Date().toISOString(),record.id);
  })();
  res.json({status:'Password reset successfully'});
});
const auth=(req:Request,res:Response,next:NextFunction)=>{const token=req.headers.authorization?.replace(/^Bearer\s+/i,'')??cookieToken(req);if(!token)return res.status(401).json({error:'Sign in required'});try{const claims=jwt.verify(token,secret) as User;const user=db.prepare('SELECT id,name,email,role,temp_password AS tempPassword FROM users WHERE id=? AND active=1').get(claims.id) as (User&{tempPassword:number})|undefined;if(!user)return res.status(401).json({error:'Account is unavailable. Sign in again.'});const authenticatedUser:User={id:user.id,name:user.name,email:user.email,role:user.role,mustChangePassword:user.tempPassword===1};req.user=authenticatedUser;if(authenticatedUser.mustChangePassword&&!['/api/account/password','/api/auth/me','/api/auth/logout','/api/auth/verify/request'].includes(req.path))return res.status(403).json({error:'Password change required'});next();}catch{return res.status(401).json({error:'Session expired. Sign in again.'});}};
app.post('/api/auth/verify/request',auth,(req,res)=>{
  db.prepare('UPDATE account_tokens SET used_at=? WHERE user_id=? AND type=? AND used_at IS NULL').run(new Date().toISOString(),req.user!.id,'email-verification');
  const token=randomBytes(32).toString('hex');
  const now=new Date();
  db.prepare('INSERT INTO account_tokens(user_id,type,token_hash,expires_at,created_at) VALUES(?,?,?,?,?)')
    .run(req.user!.id,'email-verification',createHash('sha256').update(token).digest('hex'),new Date(now.getTime()+24*60*60*1000).toISOString(),now.toISOString());
  const response:Record<string,string>={status:'Verification token issued'};
  if(process.env.NODE_ENV!=='production')response.verificationToken=token;
  res.json(response);
});
app.post('/api/auth/verify',(req,res)=>{
  const {token}=req.body as {token?:string};
  if(!token)return res.status(400).json({error:'Verification token is required'});
  const record=db.prepare("SELECT id,user_id,expires_at FROM account_tokens WHERE type='email-verification' AND token_hash=? AND used_at IS NULL").get(createHash('sha256').update(token).digest('hex')) as {id:number,user_id:number,expires_at:string}|undefined;
  if(!record||new Date(record.expires_at).getTime()<Date.now())return res.status(400).json({error:'Verification token is invalid or expired'});
  db.transaction(()=>{db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(record.user_id);db.prepare('UPDATE account_tokens SET used_at=? WHERE id=?').run(new Date().toISOString(),record.id);})();
  res.json({status:'Email verified'});
});
app.post('/api/auth/logout',(_req,res)=>res.clearCookie(sessionCookie,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'}).json({status:'signed out'}));
app.get('/api/auth/me',auth,(req,res)=>res.json({user:req.user}));
const permissionFor=(role:Role,action:PermissionAction)=>{
  if(!staffActionMandate[action].includes(role))return false;
  if(role==='super_administrator'||role==='administrator')return true;
  const saved=db.prepare('SELECT value FROM app_settings WHERE key=?').get('rolePermissions') as {value:string}|undefined;
  let configured: RolePermissions = settingDefaults.rolePermissions as RolePermissions;
  if(saved){try{configured=JSON.parse(saved.value) as RolePermissions;}catch{configured=settingDefaults.rolePermissions as RolePermissions;}}
  return configured[role]?.[action]===true;
};
const roleCheck=(action:PermissionAction)=>(req:Request,res:Response,next:NextFunction)=>req.user&&permissionFor(req.user.role,action)?next():res.status(403).json({error:'Your role does not have permission for this action'});
app.get('/api/account',auth,(req,res)=>{const user=db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(req.user!.id);const preferences=db.prepare('SELECT email_notifications AS emailNotifications,in_app_notifications AS inAppNotifications FROM user_preferences WHERE user_id=?').get(req.user!.id)??{emailNotifications:1,inAppNotifications:1};res.json({user,preferences});});
app.patch('/api/account',auth,(req,res)=>{const {name}=req.body as {name?:string};if(!name?.trim()||name.trim().length>100)return res.status(400).json({error:'Name is required and must be 100 characters or fewer'});db.prepare('UPDATE users SET name=? WHERE id=?').run(name.trim(),req.user!.id);res.json({user:db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(req.user!.id)});});
app.put('/api/account/password',auth,(req,res)=>{const {currentPassword,newPassword}=req.body as {currentPassword?:string,newPassword?:string};const row=db.prepare('SELECT password_hash AS passwordHash,temp_password AS tempPassword FROM users WHERE id=?').get(req.user!.id) as {passwordHash:string,tempPassword:number}|undefined;if(!row||!currentPassword||!bcrypt.compareSync(currentPassword,row.passwordHash))return res.status(401).json({error:'Current or temporary password is incorrect'});if(!newPassword||!isStrongPassword(newPassword))return res.status(400).json({error:'Use at least 12 characters with upper and lower case letters and a number'});if(currentPassword===newPassword)return res.status(400).json({error:'New password must be different from the temporary password'});db.prepare('UPDATE users SET password_hash=?,temp_password=0 WHERE id=?').run(bcrypt.hashSync(newPassword,12),req.user!.id);const updated=db.prepare('SELECT id,name,email,role,temp_password AS tempPassword FROM users WHERE id=?').get(req.user!.id) as {id:number,name:string,email:string,role:Role,tempPassword:number};const user:User={id:updated.id,name:updated.name,email:updated.email,role:updated.role,mustChangePassword:false};setSession(res,user);res.json({status:'password updated',mustChangePassword:false,user});});
app.put('/api/account/preferences',auth,(req,res)=>{const {emailNotifications,inAppNotifications}=req.body as {emailNotifications?:boolean,inAppNotifications?:boolean};if(typeof emailNotifications!=='boolean'||typeof inAppNotifications!=='boolean')return res.status(400).json({error:'Both notification preferences must be boolean values'});db.prepare('INSERT INTO user_preferences(user_id,email_notifications,in_app_notifications) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET email_notifications=excluded.email_notifications,in_app_notifications=excluded.in_app_notifications').run(req.user!.id,emailNotifications?1:0,inAppNotifications?1:0);res.json({emailNotifications,inAppNotifications});});
app.get('/api/notifications',auth,(req,res)=>{
  res.json(db.prepare('SELECT id,title,message,incident_id AS incidentId,read_at AS readAt,created_at AS createdAt FROM notifications WHERE user_id=? ORDER BY created_at DESC').all(req.user!.id));
});
app.patch('/api/notifications/:id/read',auth,(req,res)=>{
  const id=Number(req.params.id);
  if(!Number.isInteger(id))return res.status(400).json({error:'Invalid notification id'});
  const result=db.prepare('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE id=? AND user_id=?').run(new Date().toISOString(),id,req.user!.id);
  if(result.changes===0)return res.status(404).json({error:'Notification not found'});
  res.json(db.prepare('SELECT id,title,message,incident_id AS incidentId,read_at AS readAt,created_at AS createdAt FROM notifications WHERE id=?').get(id));
});
app.post('/api/notifications/read-all',auth,(req,res)=>{
  const now=new Date().toISOString();
  db.prepare('UPDATE notifications SET read_at=COALESCE(read_at,?) WHERE user_id=?').run(now,req.user!.id);
  res.json({status:'all notifications read'});
});
app.get('/api/public/updates',(req,res)=>{
  const type=typeof req.query.type==='string'?req.query.type:undefined;
  if(type&&!['announcement','maintenance'].includes(type))return res.status(400).json({error:'Invalid update type'});
  const now=new Date().toISOString();
  const rows=db.prepare(`SELECT id,type,title,message,service_area AS serviceArea,starts_at AS startsAt,ends_at AS endsAt,published_at AS publishedAt
    FROM published_updates
    WHERE active=1
      AND (starts_at IS NULL OR starts_at<=?)
      AND (ends_at IS NULL OR ends_at>=?)
      ${type?'AND type=?':''}
    ORDER BY published_at DESC`).all(...(type?[now,now,type]:[now,now])) as unknown[];
  res.json(rows);
});
app.get('/api/updates',auth,(req,res)=>{
  const now=new Date().toISOString();
  const rows=db.prepare(`SELECT id,type,title,message,service_area AS serviceArea,starts_at AS startsAt,ends_at AS endsAt,published_at AS publishedAt,published_by AS publishedBy,active
    FROM published_updates
    WHERE (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>=?)
    ORDER BY published_at DESC`).all(now,now);
  res.json(rows);
});
app.post('/api/updates',auth,(req,res)=>{
  if(req.user?.role!=='super_administrator'&&req.user?.role!=='administrator')return res.status(403).json({error:'Only administrators can publish public updates'});
  const {type,title,message,serviceArea,startsAt,endsAt}=req.body as {type?:string,title?:string,message?:string,serviceArea?:string,startsAt?:string,endsAt?:string};
  if(!type||!['announcement','maintenance'].includes(type))return res.status(400).json({error:'Type must be announcement or maintenance'});
  if(!title?.trim()||!message?.trim())return res.status(400).json({error:'Title and message are required'});
  if(title.trim().length>150||message.trim().length>2000||((serviceArea?.trim().length??0)>150))return res.status(400).json({error:'One or more update fields are too long'});
  if(startsAt&&Number.isNaN(Date.parse(startsAt)))return res.status(400).json({error:'Invalid start date'});
  if(endsAt&&Number.isNaN(Date.parse(endsAt)))return res.status(400).json({error:'Invalid end date'});
  if(startsAt&&endsAt&&Date.parse(endsAt)<Date.parse(startsAt))return res.status(400).json({error:'End date cannot precede start date'});
  const publishedAt=new Date().toISOString();
  const result=db.prepare('INSERT INTO published_updates(type,title,message,service_area,starts_at,ends_at,published_at,published_by,active) VALUES(?,?,?,?,?,?,?,?,1)')
    .run(type,title.trim(),message.trim(),serviceArea?.trim()??'',startsAt?new Date(startsAt).toISOString():null,endsAt?new Date(endsAt).toISOString():null,publishedAt,req.user!.id);
  const staff=db.prepare("SELECT id FROM users WHERE role!='customer' AND active=1").all() as Array<{id:number}>;
  const insert=db.prepare('INSERT INTO notifications(user_id,title,message,created_at) VALUES(?,?,?,?)');
  for(const account of staff)insert.run(account.id,title.trim(),message.trim(),publishedAt);
  res.status(201).json(db.prepare('SELECT id,type,title,message,service_area AS serviceArea,starts_at AS startsAt,ends_at AS endsAt,published_at AS publishedAt,published_by AS publishedBy,active FROM published_updates WHERE id=?').get(Number(result.lastInsertRowid)));
});
app.patch('/api/updates/:id',auth,(req,res)=>{
  if(req.user?.role!=='super_administrator'&&req.user?.role!=='administrator')return res.status(403).json({error:'Only administrators can update public updates'});
  const id=Number(req.params.id);
  const existing=db.prepare('SELECT id FROM published_updates WHERE id=?').get(id);
  if(!existing)return res.status(404).json({error:'Published update not found'});
  const {active,title,message,serviceArea,startsAt,endsAt}=req.body as {active?:boolean,title?:string,message?:string,serviceArea?:string,startsAt?:string|null,endsAt?:string|null};
  if(active!==undefined&&typeof active!=='boolean')return res.status(400).json({error:'Active must be boolean'});
  db.transaction(()=>{
    if(title!==undefined)db.prepare('UPDATE published_updates SET title=? WHERE id=?').run(title.trim());
    if(message!==undefined)db.prepare('UPDATE published_updates SET message=? WHERE id=?').run(message.trim());
    if(serviceArea!==undefined)db.prepare('UPDATE published_updates SET service_area=? WHERE id=?').run(serviceArea.trim());
    if(startsAt!==undefined)db.prepare('UPDATE published_updates SET starts_at=? WHERE id=?').run(startsAt?new Date(startsAt).toISOString():null);
    if(endsAt!==undefined)db.prepare('UPDATE published_updates SET ends_at=? WHERE id=?').run(endsAt?new Date(endsAt).toISOString():null);
    if(active!==undefined)db.prepare('UPDATE published_updates SET active=? WHERE id=?').run(active?1:0,id);
  })();
  res.json(db.prepare('SELECT id,type,title,message,service_area AS serviceArea,starts_at AS startsAt,ends_at AS endsAt,published_at AS publishedAt,published_by AS publishedBy,active FROM published_updates WHERE id=?').get(id));
});
app.get('/api/reports/summary',auth,roleCheck('read'),(req,res)=>{
  const rows=listIncidents.all() as Incident[];
  let visible=req.user?.role==='customer'?rows.filter(row=>row.reportedBy===req.user!.id):rows;
  if(req.user?.role==='field_technician'){
    const assignedIds=new Set((db.prepare('SELECT incident_id AS incidentId FROM work_orders WHERE assigned_to=? AND incident_id IS NOT NULL').all(req.user.id) as Array<{incidentId:string}>).map(row=>row.incidentId));
    visible=visible.filter(row=>assignedIds.has(row.id));
  }
  const summary={
    total:visible.length,
    open:visible.filter(row=>row.status==='Open').length,
    inProgress:visible.filter(row=>row.status==='In progress').length,
    resolved:visible.filter(row=>row.status==='Resolved').length,
    highPriority:visible.filter(row=>row.priority==='High').length,
    withCoordinates:visible.filter(row=>row.latitude!==undefined&&row.longitude!==undefined).length,
  };
  res.json(summary);
});
app.get('/api/reports/incidents.csv',auth,roleCheck('read'),(req,res)=>{
  let rows=listIncidents.all() as Incident[];
  if(req.user?.role==='customer')rows=rows.filter(row=>row.reportedBy===req.user!.id);
  if(req.user?.role==='field_technician'){
    const assignedIds=new Set((db.prepare('SELECT incident_id AS incidentId FROM work_orders WHERE assigned_to=? AND incident_id IS NOT NULL').all(req.user.id) as Array<{incidentId:string}>).map(row=>row.incidentId));
    rows=rows.filter(row=>assignedIds.has(row.id));
  }
  const escape=(value:unknown)=>`"${String(value??'').replace(/"/g,'""')}"`;
  const header=['Reference','Type','Location','Status','Priority','Submitted','Assigned Team','Latitude','Longitude'];
  const data=rows.map(row=>[row.id,row.type,row.location,row.status,row.priority,row.submitted,row.assignedTeam,row.latitude,row.longitude].map(escape).join(','));
  res.type('text/csv').set('Content-Disposition','attachment; filename="majitrack-incidents.csv"').send([header.map(escape).join(','),...data].join('\n'));
});
app.get('/api/settings',auth,(req,res)=>{const rows=db.prepare('SELECT key,value FROM app_settings').all() as Array<{key:string,value:string}>;const settings=Object.fromEntries(rows.map(row=>[row.key,JSON.parse(row.value)]));const privileged=req.user?.role==='administrator'||req.user?.role==='super_administrator';res.json({settings,isAdministrator:privileged,isSuperAdministrator:req.user?.role==='super_administrator'});});
app.put('/api/settings/organization',auth,(req,res)=>{if(req.user?.role!=='administrator'&&req.user?.role!=='super_administrator')return res.status(403).json({error:'Administrator access required'});const {name,serviceArea,contactEmail,supportPhone,timezone}=req.body as Record<string,string>;if(!name?.trim()||!serviceArea?.trim())return res.status(400).json({error:'Organization name and service area are required'});if(name.trim().length>150||serviceArea.trim().length>150||contactEmail?.trim().length>254||supportPhone?.trim().length>30||timezone?.trim().length>100)return res.status(400).json({error:'One or more organization fields are too long'});if(contactEmail?.trim()&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail.trim()))return res.status(400).json({error:'Enter a valid contact email'});const organization={name:name.trim(),serviceArea:serviceArea.trim(),contactEmail:contactEmail?.trim()??'',supportPhone:supportPhone?.trim()??'',timezone:timezone?.trim()||'Africa/Nairobi'};db.prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').run('organization',JSON.stringify(organization),new Date().toISOString());res.json(organization);});
app.put('/api/settings/role-permissions',auth,(req,res)=>{if(req.user?.role!=='administrator'&&req.user?.role!=='super_administrator')return res.status(403).json({error:'Administrator access required'});const permissions=req.body as Record<string,Record<string,boolean>>;const roles=Object.keys(settingDefaults.rolePermissions);const actions=['read','create','update','assign'];if(!permissions||roles.some(role=>!permissions[role]||actions.some(action=>typeof permissions[role][action]!=='boolean')))return res.status(400).json({error:'Provide permissions for each supported staff role and action'});if(permissions.administrator||permissions.super_administrator)return res.status(400).json({error:'Administrator permissions are always enabled'});db.prepare('INSERT INTO app_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at').run('rolePermissions',JSON.stringify(permissions),new Date().toISOString());res.json(permissions);});
app.get('/api/admin/users',auth,(req,res)=>{
  if(req.user?.role!=='administrator'&&req.user?.role!=='super_administrator')return res.status(403).json({error:'Administrator access required'});
  res.json(db.prepare('SELECT id,staff_id AS staffId,name,email,role,active,temp_password AS tempPassword FROM users ORDER BY name COLLATE NOCASE').all());
});
app.post('/api/admin/users',auth,(req,res)=>{
  if(req.user?.role!=='administrator'&&req.user?.role!=='super_administrator')return res.status(403).json({error:'Administrator access required'});
  const {name,email,password,role}=req.body as {name?:string,email?:string,password?:string,role?:Role};
  const operationalRoles: Role[]=['executive','regional_manager','technical_officer','field_technician','customer_service'];
  const allowedRoles: Role[]=req.user?.role==='super_administrator'?['super_administrator','administrator',...operationalRoles]:operationalRoles;
  if(!name?.trim()||!email?.trim()||!password||!allowedRoles.includes(role as Role))return res.status(400).json({error:'Name, email, role and a temporary password are required'});
  const normalizedEmail=normalizeEmail(email);
  if(name.trim().length>100||!isValidEmail(normalizedEmail)||!isStrongPassword(password))return res.status(400).json({error:'Enter a valid name, email and strong temporary password'});
  try{
    const result=db.prepare('INSERT INTO users(name,email,password_hash,role,active,temp_password) VALUES(?,?,?,?,1,1)').run(name.trim(),normalizedEmail,bcrypt.hashSync(password,12),role);
    const accountId=Number(result.lastInsertRowid);
    const prefix=role==='super_administrator'?'SA':role==='administrator'?'ADM':role==='executive'?'EXE':role==='regional_manager'?'RM':role==='technical_officer'?'TO':role==='field_technician'?'FT':'CS';
    const staffId=`${prefix}-${String(accountId).padStart(5,'0')}`;
    db.prepare('UPDATE users SET staff_id=? WHERE id=?').run(staffId,accountId);
    db.prepare('INSERT INTO user_preferences(user_id) VALUES(?)').run(accountId);
    res.status(201).json(db.prepare('SELECT id,staff_id AS staffId,name,email,role,active,temp_password AS tempPassword FROM users WHERE id=?').get(accountId));
  }catch(error){
    if(error instanceof Error&&error.message.includes('UNIQUE'))return res.status(409).json({error:'A user with this email already exists'});
    res.status(500).json({error:'Could not create staff account'});
  }
});
app.patch('/api/admin/users/:id',auth,(req,res)=>{
  if(req.user?.role!=='administrator'&&req.user?.role!=='super_administrator')return res.status(403).json({error:'Administrator access required'});
  const id=Number(req.params.id);
  if(!Number.isInteger(id)||id<=0)return res.status(400).json({error:'Invalid user id'});
  const existing=db.prepare('SELECT id,name,email,role,active FROM users WHERE id=?').get(id);
  if(!existing)return res.status(404).json({error:'User not found'});
  if(id===req.user!.id)return res.status(400).json({error:'Privileged users cannot deactivate or change their own role through this endpoint'});
  const {name,role,active,password}=req.body as {name?:string,role?:Role,active?:boolean,password?:string};
  const existingRecord=existing as {id:number,name:string,email:string,role:Role,active:number};
  if(req.user?.role==='administrator'&&(existingRecord.role==='super_administrator'||existingRecord.role==='administrator'))return res.status(403).json({error:'Only a super administrator can manage privileged accounts'});
  const operationalRoles: Role[]=['executive','regional_manager','technical_officer','field_technician','customer_service','customer','administrator'];
  const allowedRoles: Role[]=req.user?.role==='super_administrator'?['super_administrator',...operationalRoles]:operationalRoles.filter(item=>item!=='administrator');
  if(name!==undefined&&(typeof name!=='string'||!name.trim()||name.trim().length>100))return res.status(400).json({error:'Name must contain 1 to 100 characters'});
  if(role!==undefined&&!allowedRoles.includes(role))return res.status(400).json({error:'Invalid role'});
  if(active!==undefined&&typeof active!=='boolean')return res.status(400).json({error:'Active must be boolean'});
  if(password!==undefined&&!isStrongPassword(password))return res.status(400).json({error:'Enter a strong password of at least 12 characters'});
  db.transaction(()=>{
    if(name!==undefined)db.prepare('UPDATE users SET name=? WHERE id=?').run(name.trim(),id);
    if(role!==undefined)db.prepare('UPDATE users SET role=? WHERE id=?').run(role,id);
    if(active!==undefined)db.prepare('UPDATE users SET active=? WHERE id=?').run(active?1:0,id);
    if(password!==undefined)db.prepare('UPDATE users SET password_hash=?,temp_password=1 WHERE id=?').run(bcrypt.hashSync(password,12),id);
  })();
  res.json(db.prepare('SELECT id,staff_id AS staffId,name,email,role,active,temp_password AS tempPassword FROM users WHERE id=?').get(id));
});
app.post('/api/admin/users/:id/reset-password',auth,(req,res)=>{
  if(req.user?.role!=='super_administrator')return res.status(403).json({error:'Only a super administrator can reset staff passwords'});
  const id=Number(req.params.id);
  const account=db.prepare("SELECT id,staff_id AS staffId,name,email,role FROM users WHERE id=? AND role!='customer' AND active=1").get(id) as {id:number,staffId:string,name:string,email:string,role:Role}|undefined;
  if(!account)return res.status(404).json({error:'Staff account not found'});
  const temporaryPassword=`Temp-${randomBytes(6).toString('hex')}-A1`;
  db.prepare('UPDATE users SET password_hash=?,temp_password=1 WHERE id=?').run(bcrypt.hashSync(temporaryPassword,12),id);
  db.prepare("UPDATE password_reset_requests SET status='Resolved',resolved_at=? WHERE user_id=? AND status='Pending'").run(new Date().toISOString(),id);
  res.json({status:'Temporary password reset',staffId:account.staffId,temporaryPassword,mustChangePassword:true});
});
app.post('/api/auth/staff/reset-request',(req,res)=>{
  const {staffId}=req.body as {staffId?:string};
  if(!staffId?.trim())return res.status(400).json({error:'Staff ID is required'});
  const account=db.prepare("SELECT id,staff_id AS staffId FROM users WHERE upper(staff_id)=upper(?) AND role!='customer' AND active=1").get(staffId.trim()) as {id:number,staffId:string}|undefined;
  if(account){
    db.prepare("INSERT INTO password_reset_requests(user_id,staff_id,status,created_at) VALUES(?,?, 'Pending',?)").run(account.id,account.staffId,new Date().toISOString());
  }
  res.json({status:'If the staff account exists, a password reset request was sent to the super administrator.'});
});
app.get('/api/admin/password-reset-requests',auth,(req,res)=>{
  if(req.user?.role!=='super_administrator')return res.status(403).json({error:'Super administrator access required'});
  res.json(db.prepare(`SELECT r.id,r.staff_id AS staffId,u.name,u.email,r.status,r.created_at AS createdAt,r.resolved_at AS resolvedAt
    FROM password_reset_requests r JOIN users u ON u.id=r.user_id ORDER BY r.created_at DESC`).all());
});
app.get('/api/incidents',auth,roleCheck('read'),(req,res)=>{
  let rows=listIncidents.all() as Incident[];
  if(req.user?.role==='customer')rows=rows.filter(i=>i.reportedBy===req.user?.id);
  if(req.user?.role==='field_technician'){
    const assignedIds=new Set((db.prepare('SELECT incident_id AS incidentId FROM work_orders WHERE assigned_to=? AND incident_id IS NOT NULL').all(req.user!.id) as Array<{incidentId:string}>).map(row=>row.incidentId));
    rows=rows.filter(row=>assignedIds.has(row.id));
  }
  const limit=Math.min(Math.max(Number(req.query.limit)||500,1),1000);const page=Math.max(Number(req.query.page)||1,1);const offset=(page-1)*limit;
  res.set('X-Total-Count',String(rows.length));res.set('X-Page',String(page));res.set('X-Page-Size',String(limit));res.json(rows.slice(offset,offset+limit));
});
app.get('/api/incidents/:id',auth,(req,res)=>{
  const item=getIncident.get(req.params.id) as Incident|undefined;
  if(!item)return res.status(404).json({error:'Incident not found'});
  if(req.user?.role==='customer'&&item.reportedBy!==req.user.id)return res.status(404).json({error:'Incident not found'});
  if(req.user?.role==='field_technician'){
    const assigned=db.prepare('SELECT id FROM work_orders WHERE incident_id=? AND assigned_to=?').get(item.id,req.user.id);
    if(!assigned)return res.status(404).json({error:'Incident not found or not assigned to you'});
  }
  res.json(item);
});
app.post('/api/incidents',auth,roleCheck('create'),(req,res)=>{
  const {type,location,details,contact,latitude,longitude}=req.body as Partial<Incident>;
  if(!type?.trim()||!location?.trim()||!details?.trim()||!contact?.trim())return res.status(400).json({error:'Type, location, details and contact are required'});
  if((latitude!==undefined&&(!Number.isFinite(latitude)||latitude<-90||latitude>90))||(longitude!==undefined&&(!Number.isFinite(longitude)||longitude<-180||longitude>180)))return res.status(400).json({error:'Invalid coordinates'});
  if(type.trim().length>80||location.trim().length>200||details.trim().length>2000||contact.trim().length>254)return res.status(400).json({error:'One or more incident fields are too long'});
  const createIncident=db.transaction(()=>{
    const year=new Date().getUTCFullYear();
    db.prepare('INSERT INTO incident_sequences(year,next_number) VALUES(?,1) ON CONFLICT(year) DO UPDATE SET next_number=next_number+1').run(year);
    const sequence=db.prepare('SELECT next_number AS number FROM incident_sequences WHERE year=?').get(year) as {number:number};
    const number=sequence.number;
    const id=`MT-${year}-${String(number).padStart(5,'0')}`;
    const created:Incident={id,type:type.trim(),location:location.trim(),details:details.trim(),contact:contact.trim(),status:'Open',priority:type.trim()==='Pipe burst'?'High':'Medium',submitted:new Date().toISOString(),assignedTeam:'Unassigned',reportedBy:req.user!.id,latitude,longitude};
    db.prepare('INSERT INTO incidents VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(created.id,created.type,created.location,created.details,created.contact,created.status,created.priority,created.submitted,created.assignedTeam,created.reportedBy,latitude??null,longitude??null);
    audit.run(id,req.user!.id,'Incident reported',created.submitted);
    db.prepare('INSERT INTO notifications(user_id,title,message,incident_id,created_at) VALUES(?,?,?,?,?)')
      .run(req.user!.id,`Incident ${id} submitted`,`Your report for ${created.location} has been received.`,id,created.submitted);
    return created;
  });
  res.status(201).json(createIncident());
});
app.patch('/api/incidents/:id',auth,roleCheck('update'),(req,res)=>{
  const item=getIncident.get(req.params.id) as Incident|undefined;
  if(!item)return res.status(404).json({error:'Incident not found'});
  const {status,assignedTeam,latitude,longitude}=req.body as Partial<Incident>;
  if(req.user?.role==='field_technician'){
    const assigned=db.prepare('SELECT id FROM work_orders WHERE incident_id=? AND assigned_to=?').get(item.id,req.user.id);
    if(!assigned)return res.status(403).json({error:'This incident is not assigned to you'});
  }
  if(req.user?.role==='customer_service'&&assignedTeam!==undefined)return res.status(403).json({error:'Customer service cannot assign response teams'});
  if(req.user?.role==='field_technician'&&assignedTeam!==undefined)return res.status(403).json({error:'Field technicians cannot assign teams'});
  const hasStatus=typeof status==='string';
  const hasAssignment=typeof assignedTeam==='string';
  const hasCoordinates=latitude!==undefined||longitude!==undefined;
  if(!hasStatus&&!hasAssignment&&!hasCoordinates)return res.status(400).json({error:'Provide a status, assigned team or coordinates'});
  if(hasStatus&&!['Open','In progress','Resolved'].includes(status))return res.status(400).json({error:'Invalid status'});
  if(hasAssignment&&!assignedTeam?.trim())return res.status(400).json({error:'Assigned team is required'});
  if(hasAssignment&&!permissionFor(req.user!.role,'assign'))return res.status(403).json({error:'Your role cannot assign teams'});
  if(hasCoordinates&&((latitude!==undefined&&(!Number.isFinite(latitude)||latitude<-90||latitude>90))||(longitude!==undefined&&(!Number.isFinite(longitude)||longitude<-180||longitude>180))))return res.status(400).json({error:'Invalid coordinates'});
  const now=new Date().toISOString();
  const patchIncident=db.transaction(()=>{
    if(hasStatus)db.prepare('UPDATE incidents SET status=? WHERE id=?').run(status,item.id);
    if(hasAssignment)db.prepare('UPDATE incidents SET assigned_team=? WHERE id=?').run(assignedTeam.trim(),item.id);
    if(latitude!==undefined)db.prepare('UPDATE incidents SET latitude=? WHERE id=?').run(latitude,item.id);
    if(longitude!==undefined)db.prepare('UPDATE incidents SET longitude=? WHERE id=?').run(longitude,item.id);
    if(hasStatus)audit.run(item.id,req.user!.id,`Status changed to ${status}`,now);
    if(hasAssignment)audit.run(item.id,req.user!.id,`Assigned to ${assignedTeam!.trim()}`,now);
  });
  patchIncident();
  if(hasStatus){
    db.prepare('INSERT INTO notifications(user_id,title,message,incident_id,created_at) VALUES(?,?,?,?,?)')
      .run(item.reportedBy,`Incident ${item.id} updated`,`The status changed to ${status}.`,item.id,now);
  }
  res.json(getIncident.get(item.id));
});
app.get('/api/incidents/:id/activity',auth,(req,res)=>{const item=getIncident.get(req.params.id) as Incident|undefined;if(!item||(req.user?.role==='customer'&&item.reportedBy!==req.user.id))return res.status(404).json({error:'Incident not found'});res.json(db.prepare('SELECT action,created_at AS createdAt FROM activity WHERE incident_id=? ORDER BY id DESC').all(item.id));});
app.get('/api/telemetry',auth,roleCheck('read'),(req,res)=>{
  if(!['super_administrator','administrator','executive','regional_manager','technical_officer'].includes(req.user!.role))return res.status(403).json({error:'Your role cannot access water telemetry'});
  const limit=Math.min(Math.max(Number(req.query.limit)||100,1),500);
  res.json(db.prepare('SELECT id,site_name AS siteName,sensor_id AS sensorId,metric,value,unit,status,recorded_at AS recordedAt FROM telemetry_readings ORDER BY recorded_at DESC LIMIT ?').all(limit));
});
app.post('/api/telemetry',auth,roleCheck('update'),(req,res)=>{
  if(!['super_administrator','administrator','regional_manager','technical_officer'].includes(req.user!.role))return res.status(403).json({error:'Your role cannot submit water telemetry'});
  const {siteName,sensorId,metric,value,unit,status,recordedAt}=req.body as {siteName?:string,sensorId?:string,metric?:string,value?:number,unit?:string,status?:string,recordedAt?:string};
  if(!siteName?.trim()||!sensorId?.trim()||!metric?.trim()||typeof value!=='number'||!Number.isFinite(value)||!unit?.trim())return res.status(400).json({error:'Site, sensor, metric, value and unit are required'});
  if(!['Normal','Warning','Critical'].includes(status??'Normal'))return res.status(400).json({error:'Invalid telemetry status'});
  const time=recordedAt?.trim()||new Date().toISOString();
  if(Number.isNaN(Date.parse(time)))return res.status(400).json({error:'Invalid recorded time'});
  const result=db.prepare('INSERT INTO telemetry_readings(site_name,sensor_id,metric,value,unit,status,recorded_at) VALUES(?,?,?,?,?,?,?)')
    .run(siteName.trim(),sensorId.trim(),metric.trim(),value,unit.trim(),status??'Normal',new Date(time).toISOString());
  res.status(201).json(db.prepare('SELECT id,site_name AS siteName,sensor_id AS sensorId,metric,value,unit,status,recorded_at AS recordedAt FROM telemetry_readings WHERE id=?').get(Number(result.lastInsertRowid)));
});
app.get('/api/work-orders',auth,roleCheck('read'),(req,res)=>{
  if(req.user?.role==='customer'||req.user?.role==='customer_service')return res.status(403).json({error:'This role cannot access work orders'});
  if(req.user?.role==='field_technician'){
    return res.json(db.prepare(`SELECT w.id,w.incident_id AS incidentId,w.title,w.description,w.assigned_to AS assignedTo,
      u.name AS assignee,w.status,w.priority,w.due_at AS dueAt,w.created_at AS createdAt,w.updated_at AS updatedAt
      FROM work_orders w LEFT JOIN users u ON u.id=w.assigned_to WHERE w.assigned_to=? ORDER BY w.updated_at DESC`).all(req.user.id));
  }
  res.json(db.prepare(`SELECT w.id,w.incident_id AS incidentId,w.title,w.description,w.assigned_to AS assignedTo,
    u.name AS assignee,w.status,w.priority,w.due_at AS dueAt,w.created_at AS createdAt,w.updated_at AS updatedAt
    FROM work_orders w LEFT JOIN users u ON u.id=w.assigned_to ORDER BY w.updated_at DESC`).all());
});
app.post('/api/work-orders',auth,roleCheck('assign'),(req,res)=>{
  const {incidentId,title,description,assignedTo,priority,dueAt}=req.body as {incidentId?:string,title?:string,description?:string,assignedTo?:number,priority?:string,dueAt?:string};
  if(!title?.trim()||!description?.trim())return res.status(400).json({error:'Title and description are required'});
  if(title.trim().length>150||description.trim().length>2000)return res.status(400).json({error:'Title or description is too long'});
  if(incidentId&&!getIncident.get(incidentId))return res.status(400).json({error:'Incident not found'});
  if(priority&&!['High','Medium','Low'].includes(priority))return res.status(400).json({error:'Invalid priority'});
  if(assignedTo!==undefined){const assignee=db.prepare("SELECT id FROM users WHERE id=? AND role!='customer' AND active=1").get(assignedTo);if(!assignee)return res.status(400).json({error:'Assigned staff account not found'});}
  const now=new Date().toISOString();
  const year=new Date().getUTCFullYear();
  const row=db.prepare("SELECT COALESCE(MAX(CAST(substr(id,-5) AS INTEGER)),0)+1 AS number FROM work_orders WHERE substr(id,4,4)=?").get(String(year)) as {number:number};
  const id=`WO-${year}-${String(row.number).padStart(5,'0')}`;
  db.prepare('INSERT INTO work_orders(id,incident_id,title,description,assigned_to,status,priority,due_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run(id,incidentId?.trim()||null,title.trim(),description.trim(),assignedTo??null,'Open',priority??'Medium',dueAt?.trim()||null,now,now);
  audit.run(incidentId?.trim()||id,req.user!.id,`Work order ${id} created`,now);
  res.status(201).json(db.prepare(`SELECT w.id,w.incident_id AS incidentId,w.title,w.description,w.assigned_to AS assignedTo,u.name AS assignee,w.status,w.priority,w.due_at AS dueAt,w.created_at AS createdAt,w.updated_at AS updatedAt FROM work_orders w LEFT JOIN users u ON u.id=w.assigned_to WHERE w.id=?`).get(id));
});
app.patch('/api/work-orders/:id',auth,roleCheck('update'),(req,res)=>{
  const id=req.params.id;
  const existing=db.prepare('SELECT * FROM work_orders WHERE id=?').get(id) as {assigned_to:number|null}|undefined;
  if(!existing)return res.status(404).json({error:'Work order not found'});
  if(req.user?.role==='field_technician'&&existing.assigned_to!==req.user.id)return res.status(403).json({error:'This work order is not assigned to you'});
  if(req.user?.role==='customer_service'||req.user?.role==='executive')return res.status(403).json({error:'Your role cannot update work orders'});
  if(req.user?.role==='field_technician'){
    const {status,assignedTo,priority,dueAt}=req.body as {status?:string,assignedTo?:number|null,priority?:string,dueAt?:string|null};
    if(assignedTo!==undefined||priority!==undefined||dueAt!==undefined)return res.status(403).json({error:'Field technicians can only update work status'});
  }
  const {status,assignedTo,priority,dueAt}=req.body as {status?:string,assignedTo?:number|null,priority?:string,dueAt?:string|null};
  if(status!==undefined&&!['Open','In progress','Resolved','Cancelled'].includes(status))return res.status(400).json({error:'Invalid work-order status'});
  if(priority!==undefined&&!['High','Medium','Low'].includes(priority))return res.status(400).json({error:'Invalid priority'});
  if(status===undefined&&assignedTo===undefined&&priority===undefined&&dueAt===undefined)return res.status(400).json({error:'Provide a field to update'});
  if(assignedTo!==undefined&&assignedTo!==null){const assignee=db.prepare("SELECT id FROM users WHERE id=? AND role!='customer' AND active=1").get(assignedTo);if(!assignee)return res.status(400).json({error:'Assigned staff account not found'});}
  const now=new Date().toISOString();
  db.transaction(()=>{
    if(status!==undefined)db.prepare('UPDATE work_orders SET status=?,updated_at=? WHERE id=?').run(status,now,id);
    if(assignedTo!==undefined)db.prepare('UPDATE work_orders SET assigned_to=?,updated_at=? WHERE id=?').run(assignedTo,now,id);
    if(priority!==undefined)db.prepare('UPDATE work_orders SET priority=?,updated_at=? WHERE id=?').run(priority,now,id);
    if(dueAt!==undefined)db.prepare('UPDATE work_orders SET due_at=?,updated_at=? WHERE id=?').run(dueAt?.trim()||null,now,id);
  })();
  res.json(db.prepare(`SELECT w.id,w.incident_id AS incidentId,w.title,w.description,w.assigned_to AS assignedTo,u.name AS assignee,w.status,w.priority,w.due_at AS dueAt,w.created_at AS createdAt,w.updated_at AS updatedAt FROM work_orders w LEFT JOIN users u ON u.id=w.assigned_to WHERE w.id=?`).get(id));
});
app.use((_req,res)=>res.status(404).json({error:'API route not found'}));
app.use((error: unknown,_req:Request,res:Response,_next:NextFunction)=>{
  const message=error instanceof Error?error.message:'Unexpected API error';
  console.error(message);
  res.status(500).json({error: process.env.NODE_ENV==='production'?'Unexpected API error':message});
});
export { app };
if(process.env.NODE_ENV!=='test')app.listen(port,()=>console.log(`Majitrack API listening on port ${port} (${process.env.NODE_ENV??'development'})`));
