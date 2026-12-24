import {installationWorkspace} from '@/lib/manager-install-workspace-server';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request){return installationWorkspace(request);}
export async function POST(request:Request){return installationWorkspace(request,true);}
export function HEAD(){return new Response(null,{status:405,headers:{Allow:'GET, POST','Cache-Control':'no-store'}});}
