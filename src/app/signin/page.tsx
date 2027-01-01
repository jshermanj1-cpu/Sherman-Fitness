import { SignIn } from '@/client/Start';
export default async function Page({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return <main className="page"><h1>Sign in</h1><SignIn next={typeof next === 'string' && /^\/t\/[\w\-/?=]+$/.test(next) ? next : null} /></main>;
}
