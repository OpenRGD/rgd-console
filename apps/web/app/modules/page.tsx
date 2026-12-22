import {ConsoleShell} from '@/components/console-shell';
import {AuthorizedInstallWorkspace} from '@/components/authorized-install-workspace';

// Only this route uses runtime mode selection. The usual Modules surface
// is unchanged by default. An explicit but broken lab configuration never
// falls back to the legacy installer.
export const dynamic='force-dynamic';
export default function ModulesPage(){
 const lab=!!process.env.CONSOLE_INSTALL_WORKSPACE||process.env.CONSOLE_MANAGER_BRIDGE==='operation-lab-v1';
 return lab?<main className="mx-auto max-w-[1180px] px-4 py-10 sm:px-8"><AuthorizedInstallWorkspace/></main>:<ConsoleShell section="modules"/>;
}
