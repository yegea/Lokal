import {uid} from './core.js';

export async function extractText(file){
  if(file.size>30*1024*1024)return {text:'',indexStatus:'Saved. Files over 30 MB are excluded from indexing.'};
  const ext=file.name.split('.').pop().toLowerCase();
  try{
    if(['txt','md','csv','tsv','json','log','xml','html','htm','svg','py','js','css'].includes(ext)||file.type.startsWith('text/')){
      const buffer=await file.arrayBuffer();let text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{text=new TextDecoder('windows-1254').decode(buffer);}
      if(['html','htm','svg','xml'].includes(ext))text=new DOMParser().parseFromString(text,'text/html').body.textContent;
      return {text:text.slice(0,2000000),indexStatus:text.length>2000000?'Searchable up to 2 million characters.':'Searchable'};
    }
    if(ext==='pdf'){
      const pdfjs=await import('../vendor/pdf.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('../vendor/pdf.worker.mjs',import.meta.url).href;
      const task=pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true});const pdf=await task.promise;const pages=[];
      try{for(let i=1;i<=pdf.numPages;i++){const content=await(await pdf.getPage(i)).getTextContent();pages.push({page:i,text:content.items.map(x=>x.str+(x.hasEOL?'\n':' ')).join('')});if(pages.reduce((n,p)=>n+p.text.length,0)>2000000)break;}}
      finally{await pdf.cleanup?.();await task.destroy?.();}
      const text=pages.map(p=>`[Page ${p.page}]\n${p.text}`).join('\n');return {text,pages,indexStatus:text.replace(/\[Page \d+\]/g,'').trim()?(pages.length<pdf.numPages?'Search limited to the first '+pages.length+' pages.':'Searchable'):'No text found. Scanned documents require OCR.'};
    }
    if(ext==='docx'){
      const data=new Uint8Array(await file.arrayBuffer());const view=new DataView(data.buffer);let eocd=-1;
      for(let i=data.length-22;i>=Math.max(0,data.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){eocd=i;break;}
      if(eocd<0)throw new Error('Could not read the document structure.');let offset=view.getUint32(eocd+16,true);const count=view.getUint16(eocd+10,true);const docs=[];
      for(let n=0;n<count;n++){
        if(view.getUint32(offset,true)!==0x02014b50)break;const method=view.getUint16(offset+10,true),size=view.getUint32(offset+20,true),expanded=view.getUint32(offset+24,true),nameLen=view.getUint16(offset+28,true),extraLen=view.getUint16(offset+30,true),commentLen=view.getUint16(offset+32,true),local=view.getUint32(offset+42,true);
        const name=new TextDecoder().decode(data.slice(offset+46,offset+46+nameLen));offset+=46+nameLen+extraLen+commentLen;
        if(!/^word\/(document|footnotes|endnotes)\.xml$/.test(name))continue;if(expanded>30*1024*1024)throw new Error('Uncompressed file too large.');
        const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true);let bytes=data.slice(start,start+size);
        if(method===8){const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));bytes=new Uint8Array(await new Response(stream).arrayBuffer());}
        else if(method!==0)throw new Error('Unsupported compression.');
        const xml=new DOMParser().parseFromString(new TextDecoder().decode(bytes),'application/xml');docs.push([...xml.getElementsByTagName('w:p')].map(p=>p.textContent).join('\n'));
      }return {text:docs.join('\n'),indexStatus:docs.length?'Searchable':'No text extracted. File saved.'};
    }
    return {text:'',indexStatus:/^(image\/)/.test(file.type)?'Image saved. OCR unavailable.':'File saved. Content search unavailable for this format.'};
  }catch(error){return {text:'',indexStatus:`File saved. Could not read content · ${error.message}`};}
}
export async function prepareFile(file,recordId){const extraction=await extractText(file);return {id:uid(),recordId,name:file.name,mime:file.type||'application/octet-stream',size:file.size,blob:file,pinnedForPhone:globalThis.location?.protocol==='https:',createdAt:new Date().toISOString(),...extraction};}
export function topicCandidates(text){
  const lines=text.split(/\n/).map(s=>s.trim()).filter(Boolean);const candidates=lines.filter(s=>s.length<140&&s.length>3&&(/^\d+(?:\.\d+)*[.)\s]\s*\S/.test(s)||/^(kapitel|bölüm|hafta|lektion|chapter|teil)\s+\d/i.test(s)));
  return [...new Set(candidates)].slice(0,200);
}
