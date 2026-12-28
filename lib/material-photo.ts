const extensions=new Map([['image/jpeg','jpg'],['image/png','png'],['image/webp','webp']]);

export async function validateMaterialPhoto(file:File){
 const ext=extensions.get(file.type);
 if(!ext||!file.size||file.size>3*1024*1024)throw new Error('Choose a JPEG, PNG or WebP photo up to 3 MB.');
 const bytes=new Uint8Array(await file.slice(0,12).arrayBuffer());
 const starts=(offset:number,...header:number[])=>header.every((value,index)=>bytes[offset+index]===value);
 const matches=ext==='jpg'?starts(0,255,216,255)
  :ext==='png'?starts(0,137,80,78,71,13,10,26,10)
  :starts(0,82,73,70,70)&&starts(8,87,69,66,80);
 if(!matches)throw new Error('The photo format does not match the file. Try another JPEG, PNG or WebP.');
 const bitmap=await createImageBitmap(file).catch(()=>null);
 if(!bitmap)throw new Error('This photo could not be read. Try another image.');
 bitmap.close();
 return ext;
}
