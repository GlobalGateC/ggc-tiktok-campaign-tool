import { LoginForm } from './LoginForm'

export default function LoginPage() {
  return (
    <main className="grid min-h-screen md:grid-cols-[minmax(0,5fr)_minmax(0,4fr)]">
      <section className="flex flex-col justify-between bg-ink px-8 py-10 text-sheet md:px-14 md:py-14">
        <p className="text-sm text-sheet/70">Global Gate Consulting</p>
        <div className="max-w-xl py-16 md:py-0">
          <h1 className="font-display text-4xl font-bold md:text-6xl">TikTok campaigns for international trade</h1>
          <p className="mt-6 max-w-md text-lg text-sheet/80">
            Plan a campaign, review every video, and approve it. Nothing goes live until someone on your team says yes.
          </p>
        </div>
        <p className="text-sm text-sheet/60">Private tool. Team members only.</p>
      </section>

      <section className="flex items-center bg-sheet px-8 py-14 md:px-16">
        <div className="mx-auto w-full max-w-sm">
          <h2 className="font-display text-3xl font-bold">Sign in</h2>
          <p className="mb-10 mt-2 text-steel">Use the email your administrator added.</p>
          <LoginForm />
        </div>
      </section>
    </main>
  )
}
