import {managerRead} from '@/lib/manager-bridge-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request){return managerRead(request);}
export function HEAD(){return new Response(null,{status:405,headers:{Allow:'GET'}});}
