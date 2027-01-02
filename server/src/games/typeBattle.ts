import { randomBytes, randomUUID } from "node:crypto";
import {
  GAME_COUNTDOWN_SECONDS,
  GAME_PROGRESS_THROTTLE_MS,
  gameProgressRequestSchema,
  TYPE_BATTLE_MAX_CHARS_PER_SECOND,
  TYPE_BATTLE_TEXT_CHUNK_WORDS,
  type GameProgress,
  type GameText,
  type MatchEndReason,
  type TimerOptions,
} from "@leap/shared";
import type { Game, GameEvents, GamePlayer, GameResult } from "./Game.js";

const WORDS =
  `about after again against almost along also always among another answer around because before begin below between both change city close come common company country course current different during early each end enough even every example fact family few find first following form found friend general give good great group hand help high house important include into issue keep kind large last later learn leave life line little live long look main make many market matter mean member might more most move much must name near need never new next number often once only open order other over own part people place point possible present problem program public real reason result right same school science second seem several should show small some something state still story student study such system take tell than that their them then there these thing think those through time together toward turn under until use very want water way well what when where which while who why without word work world would write year young able accept across act action activity add address affect age agree allow appear area ask build call care case cause center certain child class clear community continue control data decide develop down draw drive effect effort either else energy engineer enjoy enter establish event experience face field figure final focus force free further game goal government grow half head health hear history hold home hour idea indicate industry information interest international itself job join key knowledge land language law lead least letter level likely list local low machine manage material measure memory message mind model month music nature necessary network note occur offer once opportunity option organization original page paper parent pattern perform period person physical picture plan play practice prepare price private process produce professional product public purpose question record remember report require research rest review role room run sample save say section security select sell service set share side simple since site skill social society software source space specific speech speed sport staff standard start step structure support surface team technology test text theory today total trade travel tree type understand value view voice walk watch week whether whole window winner wish woman`.split(
    " ",
  );

interface ProgressEntry {
  correctChars: number;
  reachedAt: number;
  forfeited: boolean;
}

export class TypeBattleGame implements Game {
  readonly matchId: string;
  private readonly events: GameEvents;
  private readonly seed: number;
  private readonly players = new Map<string, GamePlayer>();
  private readonly progress = new Map<string, ProgressEntry>();
  private readonly sentLengths = new Map<string, number>();
  private readonly sentWordCounts = new Map<string, number>();
  private readonly sentText = new Map<string, string>();
  private timerSeconds: TimerOptions = 30;
  private startsAt = 0;
  private endsAt = 0;
  private started = false;
  private finished = false;
  private lastProgressSentAt = 0;
  private pendingProgress = false;

  constructor(events: GameEvents, seed = randomBytes(4).readUInt32LE()) {
    this.events = events;
    this.seed = seed >>> 0;
    this.matchId = randomUUID();
  }

  start(
    players: GamePlayer[],
    options: { timerSeconds: TimerOptions | null },
    startsAt: number,
  ): void {
    this.timerSeconds = options.timerSeconds ?? 60;
    this.startsAt = startsAt;
    this.endsAt = startsAt + this.timerSeconds * 1000;
    for (const player of players) {
      this.players.set(player.userId, player);
      this.progress.set(player.userId, {
        correctChars: 0,
        reachedAt: startsAt,
        forfeited: false,
      });
      this.sentLengths.set(player.userId, 0);
      this.sentWordCounts.set(player.userId, 0);
      this.sentText.set(player.userId, "");
    }
    this.events.room("game:countdown", {
      startsAt,
      serverNow: startsAt - GAME_COUNTDOWN_SECONDS * 1000,
      durationSeconds: this.timerSeconds,
    });
  }

  onPlayerEvent(playerId: string, event: unknown): void {
    if (!this.started || this.finished || !this.players.has(playerId)) return;
    // The shared game interface can also receive answers from other modes.
    const parsed = gameProgressRequestSchema.safeParse(event);
    if (!parsed.success || parsed.data.matchId !== this.matchId) return;
    const payload = parsed.data;
    const entry = this.progress.get(playerId)!;
    const now = Date.now();
    if (now >= this.endsAt) {
      this.finish("completed");
      return;
    }
    const elapsedSeconds = Math.max(0, (now - this.startsAt) / 1000);
    const speedLimit =
      Math.floor(elapsedSeconds * TYPE_BATTLE_MAX_CHARS_PER_SECOND) + 5;
    const sentLimit = this.sentLengths.get(playerId) ?? 0;
    if (
      payload.correctChars < entry.correctChars ||
      payload.correctChars > sentLimit ||
      payload.correctChars > speedLimit
    ) {
      console.warn(`[type-battle] Ignored invalid progress from ${playerId}.`);
      return;
    }
    if (payload.correctChars === entry.correctChars) return;
    entry.correctChars = payload.correctChars;
    entry.reachedAt = now;
    this.sendTextIfNeeded(playerId);
    this.pendingProgress = true;
    this.flushProgress(now);
  }

  tick(nowMs: number): void {
    if (this.finished) return;
    if (!this.started && nowMs >= this.startsAt) {
      this.started = true;
      this.events.status("playing");
      for (const playerId of this.players.keys()) this.sendNextChunk(playerId);
    }
    if (this.pendingProgress) this.flushProgress(nowMs);
    if (this.started && nowMs >= this.endsAt) this.finish("completed");
  }

  getView(playerId: string): {
    countdown?: unknown;
    text?: unknown;
    progress?: unknown;
  } {
    const text = this.sentText.get(playerId);
    const entry = this.progress.get(playerId);
    if (!entry) return {};
    return {
      countdown: {
        startsAt: this.startsAt,
        serverNow: Date.now(),
        durationSeconds: this.timerSeconds,
      },
      ...(text ? { text: { startIndex: 0, text } } : {}),
      progress: {
        players: [...this.progress.entries()].map(([userId, value]) => ({
          userId,
          correctChars: value.correctChars,
          wpm: this.calculateWpm(value.correctChars),
        })),
        leaderId: this.getLeaderId(),
      },
    };
  }
  isFinished(): boolean {
    return this.finished;
  }

  dispose(): void {
    this.finished = true;
    this.pendingProgress = false;
  }

  getResults(): GameResult[] {
    return this.buildResults();
  }

  forfeit(playerId: string): void {
    const entry = this.progress.get(playerId);
    if (!entry || entry.forfeited || this.finished) return;
    entry.forfeited = true;
    const remaining = [...this.progress.values()].filter(
      (player) => !player.forfeited,
    );
    if (remaining.length <= 1) {
      this.finish(remaining.length === 1 ? "default_win" : "forfeit");
    } else {
      this.pendingProgress = true;
      this.flushProgress(Date.now());
    }
  }

  private sendTextIfNeeded(playerId: string): void {
    const sentLength = this.sentLengths.get(playerId) ?? 0;
    if (sentLength - (this.progress.get(playerId)?.correctChars ?? 0) <= 60)
      this.sendNextChunk(playerId);
  }

  private sendNextChunk(playerId: string): void {
    const startIndex = this.sentLengths.get(playerId) ?? 0;
    const wordStart = this.sentWordCounts.get(playerId) ?? 0;
    const words = this.generateWords(wordStart, TYPE_BATTLE_TEXT_CHUNK_WORDS);
    const text = words.join(" ") + " ";
    this.sentLengths.set(playerId, startIndex + text.length);
    this.sentWordCounts.set(playerId, wordStart + words.length);
    this.sentText.set(playerId, `${this.sentText.get(playerId) ?? ""}${text}`);
    this.events.player(playerId, "game:text", {
      startIndex,
      text,
    } satisfies GameText);
  }

  private generateWords(startWord: number, count: number): string[] {
    let state = this.seed || 1;
    const random = () => {
      state = (state + 0x6d2b79f5) | 0;
      let value = Math.imul(state ^ (state >>> 15), 1 | state);
      value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
      return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
    const words: string[] = [];
    for (let index = 0; index < startWord + count; index += 1) {
      const word = WORDS[Math.floor(random() * WORDS.length)];
      if (index >= startWord) words.push(word);
    }
    return words;
  }

  private flushProgress(now: number): void {
    if (
      !this.pendingProgress ||
      now - this.lastProgressSentAt < GAME_PROGRESS_THROTTLE_MS
    )
      return;
    this.pendingProgress = false;
    this.lastProgressSentAt = now;
    const entries = [...this.progress.entries()];
    const payload: GameProgress = {
      players: entries.map(([userId, value]) => ({
        userId,
        correctChars: value.correctChars,
        wpm: this.calculateWpm(value.correctChars),
      })),
      leaderId: this.getLeaderId(),
    };
    this.events.room("game:progress", payload);
  }

  private finish(endReason: MatchEndReason): void {
    if (this.finished) return;
    this.finished = true;
    this.events.end(this.buildResults(), endReason);
  }

  private buildResults(): GameResult[] {
    const sorted = [...this.progress.entries()].sort(
      (a, b) =>
        Number(a[1].forfeited) - Number(b[1].forfeited) ||
        b[1].correctChars - a[1].correctChars ||
        a[1].reachedAt - b[1].reachedAt,
    );
    return sorted.map(([userId, value], index) => ({
      userId,
      username: this.players.get(userId)?.username ?? "Player",
      score: value.correctChars,
      wpm: this.calculateWpm(value.correctChars),
      placement: index + 1,
      forfeited: value.forfeited,
    }));
  }

  private calculateWpm(correctChars: number): number {
    return Math.round((correctChars / 5 / this.timerSeconds) * 60 * 10) / 10;
  }

  private getLeaderId(): string | null {
    return (
      [...this.progress.entries()]
        .filter(([, value]) => !value.forfeited)
        .sort(
          (a, b) =>
            b[1].correctChars - a[1].correctChars ||
            a[1].reachedAt - b[1].reachedAt,
        )[0]?.[0] ?? null
    );
  }
}
