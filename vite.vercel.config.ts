import {addressSearchPlugin} from './scripts/vite/address-search.mjs';
import {defineConfig,loadEnv} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,process.cwd(),'NEXT_PUBLIC_');
 const key=(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim();
 if(key&&!key.startsWith('sb_publishable_')){
   let role;
   try {role=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role} catch {}
   if(role!=='anon')throw new Error('Use only a Supabase publishable key or legacy anon key for the browser.');
 }
 return {plugins:[react(),addressSearchPlugin()],define:{
 'process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY':JSON.stringify(process.env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY||env.NEXT_PUBLIC_GOOGLE_MAPS_JS_KEY||''),
 'process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY':JSON.stringify(process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY||env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY||''),
 'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify((process.env.NEXT_PUBLIC_SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL||'').trim()),
 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':JSON.stringify(key)
 },build:{outDir:'vercel-dist'},css:{postcss:{plugins:[]}}};
});
