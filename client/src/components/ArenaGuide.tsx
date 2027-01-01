import { useLayoutEffect, useRef } from "react";
import {
  ArrowRight,
  Calculator,
  Keyboard,
  Terminal,
  Trophy,
} from "lucide-react";

const games = [
  {
    Icon: Keyboard,
    title: "Type Battle",
    description: "Compete in typing speed and accuracy.",
  },
  {
    Icon: Terminal,
    title: "CS Quiz",
    description: "Answer computer science questions before your opponents.",
  },
  {
    Icon: Calculator,
    title: "Math Duel",
    description: "Race a rival in a 1v1 arithmetic battle.",
  },
];

export function ArenaGuide({
  welcome = false,
  onDismiss,
}: {
  welcome?: boolean;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="arena-guide-title"
      onCancel={onDismiss}
      className="arena-guide m-auto max-h-[90svh] w-[min(31rem,92vw)] overflow-y-auto p-6 sm:p-9"
    >
      <h1
        id="arena-guide-title"
        className="text-2xl font-semibold tracking-tight sm:text-3xl"
      >
        {welcome ? (
          <>
            Welcome to <span className="text-[#bef264]">LEAP</span>.
          </>
        ) : (
          "How to Play"
        )}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-zinc-400">
        Create a room or join friends with a code to compete in LEAP’s
        multiplayer arena.
      </p>
      <ul className="my-5 divide-y divide-white/10">
        {games.map(({ Icon, title, description }) => (
          <li className="flex items-center gap-4 py-4" key={title}>
            <Icon
              aria-hidden="true"
              className="size-5 shrink-0 text-[#bef264]"
            />
            <div>
              <strong className="font-medium">{title}</strong>
              <p className="mt-1 text-sm text-zinc-400">{description}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-4 text-sm leading-relaxed text-zinc-300">
        <Trophy aria-hidden="true" className="size-5 shrink-0 text-[#bef264]" />
        Earn XP, unlock badges and climb the leaderboards.
      </p>
      <button
        type="button"
        className="auth-submit mt-7! w-full gap-2"
        onClick={onDismiss}
      >
        {welcome ? "Enter the Arena" : "Back to Settings"}
        <ArrowRight aria-hidden="true" size={16} />
      </button>
    </dialog>
  );
}
