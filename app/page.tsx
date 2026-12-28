import Win from './win';
export default function Home() {
  return <Win url={process.env.NEXT_PUBLIC_SUPABASE_URL || ''} publicKey={process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''} />;
}
