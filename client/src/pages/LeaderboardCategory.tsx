import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, ChevronDown } from "lucide-react";
import { GAME_MODES } from "@leap/shared";

const categories = [{ id: "overall", name: "Overall" }, ...GAME_MODES] as const;
export type Category = (typeof categories)[number]["id"];

export function LeaderboardCategory({
  value,
  onChange,
}: {
  value: Category;
  onChange: (category: Category) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = categories.findIndex((item) => item.id === value);
  // Previewing options with the keyboard must not request another leaderboard.
  const [active, setActive] = useState<number | null>(null);
  const open = active !== null;

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setActive(null);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function choose(index: number) {
    setActive(null);
    trigger.current?.focus({ preventScroll: true });
    onChange(categories[index].id);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    const last = categories.length - 1;
    switch (event.key) {
      case "ArrowDown":
        setActive(open ? Math.min(active + 1, last) : selected);
        break;
      case "ArrowUp":
        setActive(open ? Math.max(active - 1, 0) : selected);
        break;
      case "Home":
        setActive(0);
        break;
      case "End":
        setActive(last);
        break;
      case "Enter":
      case " ":
        if (open) choose(active);
        else setActive(selected);
        break;
      case "Escape":
        if (!open) return;
        setActive(null);
        break;
      default: {
        if (
          event.ctrlKey ||
          event.altKey ||
          event.metaKey ||
          event.key.length !== 1
        )
          return;
        const index = categories.findIndex((item) =>
          item.name.toLowerCase().startsWith(event.key.toLowerCase()),
        );
        if (index === -1) return;
        setActive(index);
      }
    }
    event.preventDefault();
  }

  return (
    <div className="leaderboard-category" ref={root}>
      <button
        type="button"
        ref={trigger}
        className="leaderboard-select"
        role="combobox"
        aria-label="Category"
        aria-expanded={open}
        aria-controls="leaderboard-categories"
        aria-activedescendant={
          open ? "category-" + categories[active].id : undefined
        }
        onKeyDown={navigate}
        onBlur={() => setActive(null)}
        onClick={() => setActive(open ? null : selected)}
      >
        {categories[selected].name}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <ul
        id="leaderboard-categories"
        role="listbox"
        aria-label="Category"
        aria-hidden={!open}
      >
        {categories.map((item, index) => (
          <li
            key={item.id}
            id={"category-" + item.id}
            role="option"
            aria-selected={index === selected}
            data-active={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => choose(index)}
          >
            {item.name}
            {index === selected && <Check size={13} aria-hidden="true" />}
          </li>
        ))}
      </ul>
    </div>
  );
}
