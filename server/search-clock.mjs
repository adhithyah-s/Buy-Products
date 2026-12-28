import {get,put,BlobPreconditionFailedError} from '@vercel/blob';

// One shared timestamp for all instances. Do not send queries or coordinates to Blob.
const path='search-clock.txt';
export async function reserveSearch(read=get,write=put,now=Date.now){
 const options={access:'private',abortSignal:AbortSignal.timeout(3500)};
 const current=await read(path,{...options,useCache:false});
 const last=current?Number(await new Response(current.stream).text()):0;
 const start=now();
 if(!Number.isSafeInteger(last)||start-last<1600)return false;
 try{
  await write(path,String(start),{
   ...options,addRandomSuffix:false,allowOverwrite:!!current,
   ...(current?{ifMatch:current.blob.etag}:{})
  });
  // Don't start a delayed lookup too close to the next reservation.
  return now()-start<550;
 }catch(error){
  if(error instanceof BlobPreconditionFailedError)return false;
  throw error;
 }
}
