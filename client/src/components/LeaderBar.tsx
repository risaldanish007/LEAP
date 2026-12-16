interface LeaderBarProps {
  username: string;
  wpm: number;
  correctChars: number;
  relativePercent: number;
  isMe: boolean;
  isLeader: boolean;
  connected: boolean;
}

export function LeaderBar({
  username,
  wpm,
  correctChars,
  relativePercent,
  isMe,
  isLeader,
  connected,
}: LeaderBarProps) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-sm">
        <span
          className={isMe ? "font-semibold text-cyan-200" : "text-slate-200"}
        >
          {username}
          {isMe ? " (you)" : ""}
          {isLeader ? " · leading" : ""}
          {!connected ? " · reconnecting" : ""}
        </span>
        <span className="text-slate-400">{wpm} WPM</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full transition-[width] duration-150 ${isLeader ? "bg-cyan-300" : "bg-indigo-400"}`}
          style={{ width: `${relativePercent}%` }}
        />
      </div>
      <span className="sr-only">{correctChars} correct characters</span>
    </div>
  );
}
