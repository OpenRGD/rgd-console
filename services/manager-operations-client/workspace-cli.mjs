/** Fixed lab-only entrypoint. Input is exactly one action; configuration
 * and private intent custody directory are trusted server argv, not browser.
 */
import {workspace} from './workspace.mjs';
try{
 if(process.argv.length!==5)throw Error('CONFIGURATION');
 const value=await workspace(process.argv[2],process.argv[3],process.argv[4]);
 process.stdout.write(JSON.stringify(value));
}catch{
 // No private path, credential, parser exception or subprocess output.
 process.stdout.write(JSON.stringify({contract:'console.install-workspace.v0.1-candidate',grants_authority:false,mode:'unavailable',error:'WORKSPACE_HOLD'}));
}
