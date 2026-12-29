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
    <div className={`arena-leader-row ${isMe ? "arena-leader-row--self" : ""}`}>
      <div className="arena-leader-heading">
        <span
          aria-hidden="true"
          className="arena-player-avatar arena-player-avatar--small"
        >
          {username.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span
              className={`arena-leader-name truncate ${isLeader ? "is-leading" : isMe ? "is-self" : ""}`}
            >
              {username}
              {isMe ? " (you)" : ""}
            </span>
            {isLeader && (
              <span className="arena-player-tag arena-player-tag--leading">
                Leading
              </span>
            )}
            {!connected && (
              <span className="arena-player-tag">Reconnecting</span>
            )}
          </div>
          <span className="arena-leader-stat">{correctChars} characters</span>
        </div>
        <span className="arena-wpm-value">
          {wpm}
          <small>WPM</small>
        </span>
      </div>
      <div className="arena-progress-track h-2 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`arena-progress-fill h-full rounded-full transition-[width] duration-150 ${isLeader ? "is-leading bg-cyan-300" : "bg-indigo-400"}`}
          style={{ width: `${relativePercent}%` }}
        />
      </div>
    </div>
  );
}
