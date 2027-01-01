export function HomeBackgroundBubbles() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      {/* Subtle top-left blue aura */}
      <div className="animate-bubble-slow absolute -left-24 top-10 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(12,85,163,0.22),rgba(7,59,116,0.06)_55%,transparent_72%)] sm:h-96 sm:w-96" />

      {/* Soft orange glow right of hero */}
      <div
        className="animate-bubble-alt absolute -right-24 top-28 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(255,121,0,0.24),rgba(249,115,22,0.07)_55%,transparent_72%)] sm:h-[26rem] sm:w-[26rem]"
        style={{ animationDelay: '-4s' }}
      />

      {/* Crisp glossy floating bubbles — upper section */}
      <div className="animate-bubble-rise absolute left-[6%] top-20 h-12 w-12 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.9),rgba(147,197,253,0.38)_55%,rgba(7,59,116,0.12)_100%)] shadow-[inset_-4px_-6px_12px_rgba(7,59,116,0.12)] ring-1 ring-white/80 sm:h-16 sm:w-16" />
      <div
        className="animate-bubble-rise absolute left-[18%] top-[19rem] h-6 w-6 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.95),rgba(253,186,116,0.5)_60%,rgba(255,121,0,0.18)_100%)] ring-1 ring-white/80 sm:h-8 sm:w-8"
        style={{ animationDelay: '-3s' }}
      />
      <div
        className="animate-bubble-slow absolute right-[9%] top-[15rem] h-14 w-14 rounded-full bg-[radial-gradient(circle_at_28%_28%,rgba(255,255,255,0.9),rgba(254,215,170,0.52)_55%,rgba(249,115,22,0.16)_100%)] shadow-[inset_-4px_-6px_14px_rgba(234,88,12,0.12)] ring-1 ring-white/80 sm:h-20 sm:w-20"
        style={{ animationDelay: '-6s' }}
      />
      <div
        className="animate-bubble-rise absolute right-[24%] top-12 h-7 w-7 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.92),rgba(125,211,252,0.45)_60%,rgba(12,85,163,0.14)_100%)] ring-1 ring-white/80"
        style={{ animationDelay: '-1.5s' }}
      />

      {/* Mid-page soft ambient orbs */}
      <div
        className="animate-bubble-alt absolute -left-28 top-[34rem] h-80 w-80 rounded-full bg-[radial-gradient(circle_at_40%_40%,rgba(255,121,0,0.18),rgba(251,146,60,0.06)_55%,transparent_72%)] sm:h-[24rem] sm:w-[24rem]"
        style={{ animationDelay: '-7s' }}
      />
      <div
        className="animate-bubble-slow absolute -right-28 top-[46rem] h-80 w-80 rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(12,85,163,0.2),rgba(7,59,116,0.06)_55%,transparent_72%)] sm:h-[28rem] sm:w-[28rem]"
        style={{ animationDelay: '-9s' }}
      />

      {/* Mid-page crisp glass bubbles */}
      <div
        className="animate-bubble-rise absolute left-[4%] top-[44rem] h-10 w-10 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.9),rgba(191,219,254,0.45)_58%,rgba(7,59,116,0.12)_100%)] ring-1 ring-white/80 sm:h-14 sm:w-14"
        style={{ animationDelay: '-5s' }}
      />
      <div
        className="animate-bubble-slow absolute right-[5%] top-[36rem] h-9 w-9 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.92),rgba(147,197,253,0.4)_58%,rgba(7,59,116,0.12)_100%)] ring-1 ring-white/80 sm:h-12 sm:w-12"
        style={{ animationDelay: '-2.5s' }}
      />
      <div
        className="animate-bubble-rise absolute left-[42%] top-[54rem] h-6 w-6 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.95),rgba(253,186,116,0.5)_60%,rgba(255,121,0,0.15)_100%)] ring-1 ring-white/80 sm:h-8 sm:w-8"
        style={{ animationDelay: '-8s' }}
      />

      {/* Lower-page ambient glows & bubbles */}
      <div
        className="animate-bubble-slow absolute -left-20 bottom-[18rem] h-72 w-72 rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(12,85,163,0.18),rgba(7,59,116,0.05)_55%,transparent_72%)] sm:h-96 sm:w-96"
        style={{ animationDelay: '-11s' }}
      />
      <div
        className="animate-bubble-alt absolute -right-20 bottom-16 h-72 w-72 rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(255,121,0,0.2),rgba(249,115,22,0.05)_55%,transparent_72%)] sm:h-96 sm:w-96"
        style={{ animationDelay: '-3.5s' }}
      />
      <div
        className="animate-bubble-rise absolute right-[12%] bottom-[22rem] h-12 w-12 rounded-full bg-[radial-gradient(circle_at_28%_28%,rgba(255,255,255,0.9),rgba(254,215,170,0.48)_58%,rgba(249,115,22,0.14)_100%)] ring-1 ring-white/80 sm:h-16 sm:w-16"
        style={{ animationDelay: '-6.5s' }}
      />
      <div
        className="animate-bubble-slow absolute left-[10%] bottom-24 h-10 w-10 rounded-full bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.9),rgba(147,197,253,0.42)_58%,rgba(7,59,116,0.12)_100%)] ring-1 ring-white/80 sm:h-14 sm:w-14"
        style={{ animationDelay: '-4.5s' }}
      />
    </div>
  );
}
