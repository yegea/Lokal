import {localFetch} from './access.js';
import {today} from './core.js';
export async function seedMinihub(save){
 const response=await localFetch(new URL('../local-context/minihub',import.meta.url));if(!response.ok)throw new Error('Prior project context is available on Windows. Use a backup to transfer the project.');const context=await response.json();if(!context.title||!Array.isArray(context.stages))throw new Error('Could not load project context.');
 const project=await save({type:'project',area:'projects',title:context.title,body:context.body,nextStep:context.nextStep,fields:{purpose:context.purpose,sourceMinihub:true,stage:context.version?'Development':'',success:'To be confirmed'},date:today()});
 if(context.version)return project;
 await save({type:'journal',area:'projects',parentId:project.id,title:'Starting context from earlier conversations',date:today(),body:context.journal,fields:{source:'ChatGPT conversations',importedContext:true}});
 const stages=context.stages;
 for(let i=0;i<stages.length;i++)await save({type:'milestone',area:'projects',parentId:project.id,title:stages[i],status:'open',body:'Suggested earlier. Confirm progress manually.',fields:{order:i+1,criterion:'Define acceptance criteria and current status.'}});
 return project;
}
