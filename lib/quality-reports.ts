import type {SupabaseClient} from '@supabase/supabase-js';
export async function validateQualityPdf(file:File) {
 if(!file.name.toLowerCase().endsWith('.pdf') || file.size<5 || file.size>10*1024*1024 || (file.type && file.type!=='application/pdf')) throw new Error('Choose a PDF quality report no larger than 10 MB.');
 if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-') throw new Error('This file is not a valid PDF document.');
}
export async function uploadQualityPdf(client:SupabaseClient,userId:string,file:File) {
 await validateQualityPdf(file);
 const path=`${userId}/${crypto.randomUUID()}.pdf`;
 const {error}=await client.storage.from('quality-reports').upload(path,file,{contentType:'application/pdf',upsert:false});
 if(error)throw error;
 return path;
}
export async function downloadQualityPdf(client:SupabaseClient|null,path?:string) {
 if(!client||!path||path.startsWith('demo:'))throw new Error('Demo PDFs are not uploaded. Sign in to view a real supplier report.');
 const {data,error}=await client.storage.from('quality-reports').download(path);
 if(error)throw error;
 const url=URL.createObjectURL(data),a=document.createElement('a');
 a.href=url;a.download='material-quality-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
}
