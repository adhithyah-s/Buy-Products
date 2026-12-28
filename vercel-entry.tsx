import React from 'react';
import {createRoot} from 'react-dom/client';
import Win from './app/win';
import './app/globals.css';
createRoot(document.getElementById('root')!).render(<Win url={process.env.NEXT_PUBLIC_SUPABASE_URL || ''} publicKey={process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''}/>);
