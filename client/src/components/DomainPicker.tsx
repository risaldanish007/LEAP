import { DOMAINS, type DomainId } from "@leap/shared";

interface DomainPickerProps {
  value: DomainId;
  onChange: (domain: DomainId) => void;
}

export function DomainPicker({ value, onChange }: DomainPickerProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {DOMAINS.map((domain) => (
        <button
          aria-pressed={value === domain.id}
          className={`rounded-xl border p-4 text-left transition ${
            value === domain.id
              ? "border-cyan-400 bg-cyan-400/10 ring-1 ring-cyan-400"
              : "border-slate-700 bg-slate-900 hover:border-slate-500"
          }`}
          key={domain.id}
          onClick={() => onChange(domain.id)}
          type="button"
        >
          <span className="block font-semibold text-white">{domain.name}</span>
          <span className="mt-1 block text-sm leading-5 text-slate-400">
            {domain.description}
          </span>
        </button>
      ))}
    </div>
  );
}
