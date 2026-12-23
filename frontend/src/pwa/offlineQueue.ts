export type PendingMutation = {
  id:string;
  url:string;
  method:string;
  body:string;
  createdAt:string;
};

const KEY='majitrack-pending-mutations';

export const getPendingMutations=():PendingMutation[]=>{
  try{return JSON.parse(localStorage.getItem(KEY)??'[]') as PendingMutation[];}catch{return [];}
};

export const enqueueMutation=(mutation:Omit<PendingMutation,'id'|'createdAt'>)=>{
  const pending=getPendingMutations();
  pending.push({...mutation,id:crypto.randomUUID(),createdAt:new Date().toISOString()});
  localStorage.setItem(KEY,JSON.stringify(pending));
};

export const clearPendingMutation=(id:string)=>{
  localStorage.setItem(KEY,JSON.stringify(getPendingMutations().filter(item=>item.id!==id)));
};
