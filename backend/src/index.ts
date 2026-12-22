import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import path from 'node:path';
import { mkdirSync } from 'node:fs';

type Role = 'administrator' | 'executive' | 'regional_manager' | 'technical_officer' | 'field_technician' | 'customer_service' | 'customer';
type User = { id: number; name: string; email: string; role: Role };
type Incident = { id: string; type: string; location: string; details: string; contact: string; status: 'Open' | 'In progress' | 'Resolved'; priority: 'High' | 'Medium' | 'Low'; submitted: string; assignedTeam: string; reportedBy: number };
declare global { namespace Express { interface Request { user?: User } } }

const app = express();
const port = Number(process.env.PORT ?? 3000);
const secret = process.env.JWT_SECRET ?? 'majitrack-development-secret-change-before-deploying';
const dbPath = path.resolve(process.cwd(), 'data', 'majitrack.sqlite');
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY, type TEXT NOT NULL, location TEXT NOT NULL, details TEXT NOT NULL, contact TEXT NOT NULL, status TEXT NOT NULL, priority TEXT NOT NULL, submitted TEXT NOT NULL, assigned_team TEXT NOT NULL, reported_by INTEGER NOT NULL REFERENCES users(id));
CREATE TABLE IF NOT EXISTS activity(id INTEGER PRIMARY KEY, incident_id TEXT NOT NULL, actor_id INTEGER NOT NULL, action TEXT NOT NULL, created_at TEXT NOT NULL);`);
const demoUsers: Array<[string,string,Role]> = [
  ['Maya Administrator','admin@majitrack.demo','administrator'],['Eli Executive','executive@majitrack.demo','executive'],['Ruth Regional Manager','regional@majitrack.demo','regional_manager'],['Tariq Technical Officer','technical@majitrack.demo','technical_officer'],['David Field Technician','field@majitrack.demo','field_technician'],['Sam Customer Service','service@majitrack.demo','customer_service'],['Amina Customer','customer@majitrack.demo','customer'],
];
const addUser = db.prepare('INSERT OR IGNORE INTO users(name,email,password_hash,role) VALUES(?,?,?,?)');
for (const [name,email,role] of demoUsers) addUser.run(name,email,bcrypt.hashSync('MajiTrackDemo2026!',10),role);
const seed = db.prepare('INSERT OR IGNORE INTO incidents(id,type,location,details,contact,status,priority,submitted,assigned_team,reported_by) VALUES(?,?,?,?,?,?,?,?,?,?)');
const adminId = (db.prepare("SELECT id FROM users WHERE role='administrator'").get() as {id:number}).id;
[
  ['MT-2026-00486','Pipe burst','Kileleshwa','Pipe burst reported near Kileleshwa market.','demo contact','In progress','High','2026-12-22T08:42:00.000Z','Central Response',adminId],
  ['MT-2026-00485','Water leak','Westlands','Water leak reported in Westlands.','demo contact','Open','High','2026-12-22T08:16:00.000Z','Westlands Team',adminId],
  ['MT-2026-00484','Low pressure','Kibera','Low pressure reported in Kibera.','demo contact','In progress','Medium','2026-12-22T07:51:00.000Z','South Response',adminId],
].forEach(row=>seed.run(...row));
const listIncidents = db.prepare('SELECT i.id,i.type,i.location,i.details,i.status,i.priority,i.submitted,i.assigned_team AS assignedTeam,i.reported_by AS reportedBy FROM incidents i ORDER BY submitted DESC');
const getIncident = db.prepare('SELECT i.id,i.type,i.location,i.details,i.status,i.priority,i.submitted,i.assigned_team AS assignedTeam,i.reported_by AS reportedBy FROM incidents i WHERE id=?');
const audit = db.prepare('INSERT INTO activity(incident_id,actor_id,action,created_at) VALUES(?,?,?,?)');
const allowed: Record<string,Role[]> = { read: ['administrator','executive','regional_manager','technical_officer','field_technician','customer_service','customer'], update: ['administrator','regional_manager','technical_officer','field_technician','customer_service'], assign: ['administrator','regional_manager','technical_officer'], create: ['administrator','customer_service','customer'] };
app.use(cors({ origin: process.env.FRONTEND_ORIGIN ?? true })); app.use(express.json({limit:'100kb'}));
app.get('/api/health',(_req,res)=>res.json({status:'ok',service:'majitrack-api',storage:'sqlite',mode:process.env.NODE_ENV==='production'?'production':'development'}));
app.post('/api/auth/login',(req,res)=>{const {email,password}=req.body as {email?:string,password?:string};if(!email||!password)return res.status(400).json({error:'Email and password are required'});const record=db.prepare('SELECT id,name,email,password_hash AS passwordHash,role FROM users WHERE email=?').get(email.toLowerCase()) as (User&{passwordHash:string})|undefined;if(!record||!bcrypt.compareSync(password,record.passwordHash))return res.status(401).json({error:'Email or password is incorrect'});const user:User={id:record.id,name:record.name,email:record.email,role:record.role};res.json({token:jwt.sign(user,secret,{expiresIn:'12h'}),user});});
const auth=(req:Request,res:Response,next:NextFunction)=>{const token=req.headers.authorization?.replace(/^Bearer\s+/i,'');if(!token){if(process.env.NODE_ENV!=='production'){const role=(req.header('x-demo-role')??'administrator') as Role;const demoRole:Role[]=['administrator','executive','regional_manager','technical_officer','field_technician','customer_service','customer'];if(!demoRole.includes(role))return res.status(400).json({error:'Invalid demonstration role'});req.user=db.prepare('SELECT id,name,email,role FROM users WHERE role=? LIMIT 1').get(role) as User;return next();}return res.status(401).json({error:'Sign in required'});}try{req.user=jwt.verify(token,secret) as User;next();}catch{return res.status(401).json({error:'Session expired. Sign in again.'});}};
const roleCheck=(action:keyof typeof allowed)=>(req:Request,res:Response,next:NextFunction)=>req.user&&allowed[action].includes(req.user.role)?next():res.status(403).json({error:'Your role does not have permission for this action'});
app.get('/api/incidents',auth,roleCheck('read'),(req,res)=>{let rows=listIncidents.all() as Incident[];if(req.user?.role==='customer')rows=rows.filter(i=>i.reportedBy===req.user?.id);res.json(rows);});
app.get('/api/incidents/:id',auth,(req,res)=>{const item=getIncident.get(req.params.id) as Incident|undefined;if(!item)return res.status(404).json({error:'Incident not found'});if(req.user?.role==='customer'&&item.reportedBy!==req.user.id)return res.status(404).json({error:'Incident not found'});res.json(item);});
app.post('/api/incidents',auth,roleCheck('create'),(req,res)=>{const {type,location,details,contact}=req.body as Partial<Incident>;if(!type?.trim()||!location?.trim()||!details?.trim()||!contact?.trim())return res.status(400).json({error:'Type, location, details and contact are required'});const next=db.prepare("SELECT COALESCE(MAX(CAST(substr(id,-5) AS INTEGER)),0)+1 AS n FROM incidents").get() as {n:number};const id=`MT-${new Date().getFullYear()}-${String(next.n).padStart(5,'0')}`;const created:Incident={id,type:type.trim(),location:location.trim(),details:details.trim(),contact:contact.trim(),status:'Open',priority:type==='Pipe burst'?'High':'Medium',submitted:new Date().toISOString(),assignedTeam:'Unassigned',reportedBy:req.user!.id};db.prepare('INSERT INTO incidents VALUES(?,?,?,?,?,?,?,?,?,?)').run(created.id,created.type,created.location,created.details,created.contact,created.status,created.priority,created.submitted,created.assignedTeam,created.reportedBy);audit.run(id,req.user!.id,'Incident reported',created.submitted);res.status(201).json(created);});
app.patch('/api/incidents/:id',auth,roleCheck('update'),(req,res)=>{const item=getIncident.get(req.params.id) as Incident|undefined;if(!item)return res.status(404).json({error:'Incident not found'});const {status,assignedTeam}=req.body as Partial<Incident>;if(status&&!['Open','In progress','Resolved'].includes(status))return res.status(400).json({error:'Invalid status'});if(assignedTeam&&!allowed.assign.includes(req.user!.role))return res.status(403).json({error:'Your role cannot assign teams'});db.prepare('UPDATE incidents SET status=COALESCE(?,status), assigned_team=COALESCE(?,assigned_team) WHERE id=?').run(status??null,assignedTeam?.trim()||null,item.id);audit.run(item.id,req.user!.id,status?`Status changed to ${status}`:`Assigned to ${assignedTeam}`,new Date().toISOString());res.json(getIncident.get(item.id));});
app.get('/api/incidents/:id/activity',auth,(req,res)=>{const item=getIncident.get(req.params.id) as Incident|undefined;if(!item||(req.user?.role==='customer'&&item.reportedBy!==req.user.id))return res.status(404).json({error:'Incident not found'});res.json(db.prepare('SELECT action,created_at AS createdAt FROM activity WHERE incident_id=? ORDER BY id DESC').all(item.id));});
app.listen(port,()=>console.log(`Majitrack API listening on port ${port} (${process.env.NODE_ENV??'development'})`));
