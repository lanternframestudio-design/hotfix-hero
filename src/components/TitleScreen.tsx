import { AttractArena } from './Arena.tsx'

export function TitleScreen({ onStart }: { onStart: () => void }) {
  return (
    <main className="relative flex min-h-dvh items-end overflow-hidden">
      <AttractArena />
      <div className="absolute inset-0 bg-linear-to-t from-ground via-ground/60 to-transparent" />
      <div className="relative w-full max-w-5xl p-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] sm:p-12 lg:p-16">
        <h1>
          <span className="block text-[clamp(3.25rem,13vw,9rem)] leading-[0.86] font-black tracking-[-0.045em] text-balance italic">
            HOTFIX HERO
          </span>
          <span className="sr-only"> — </span>
          <span className="mt-5 block text-lg font-semibold text-c9-ice sm:text-2xl">
            Cloud9 x JetBrains Booth Edition
          </span>
        </h1>
        <p className="mt-6 max-w-[52ch] text-base text-pretty text-ink sm:text-xl">
          Patch 14.25 broke the game. Fix the Assassin's dash cooldown so the fight is fair.
        </p>
        <button
          type="button"
          autoFocus
          onClick={onStart}
          className="mt-8 min-h-16 w-full rounded-lg bg-c9 px-8 text-lg font-bold text-ground transition-colors hover:bg-c9-ice sm:w-auto"
        >
          WATCH BROKEN REPLAY
        </button>
      </div>
    </main>
  )
}
